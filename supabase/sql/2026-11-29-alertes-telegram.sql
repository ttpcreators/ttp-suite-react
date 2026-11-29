-- TITRE : TTP Suite · Alertes en direct dans le groupe Telegram (2026-11-29)
-- ============================================================================
-- Demande de Marc (29 novembre 2026) : le serveur prévient Marc dans le groupe Telegram (bot
-- « TTP Validation ») à la seconde où ça se passe, même quand l'iMac d'Alfred dort :
--   • une facture passe « payée » ;
--   • un deal est signé (une collab passe « gagnée ») ;
--   • un mail revient en erreur (avis de non-remise lu par gmail-poll, email_activity
--     source « inbox-rebond »).
-- Les alertes « Alfred ne répond plus » et « nouvelle réservation de visio » partent déjà du
-- serveur (agent-watchdog, rdv) : elles passent maintenant par le même chemin.
--
-- Chaque alerte est rangée dans agent.alertes_telegram (le carnet, serveur seulement), puis un
-- appel pg_net réveille la fonction validation-telegram (route /alertes) qui l'envoie. Si
-- l'appel se perd, agent-watchdog vide le carnet toutes les 5 minutes. Un déclencheur ne
-- bloque jamais l'écriture de l'app (toute erreur est avalée).
-- Rien de destructif. Peut être relancé sans risque.
-- ============================================================================

create table if not exists agent.alertes_telegram (
  id        uuid primary key default gen_random_uuid(),
  type      text not null,
  texte     text not null,
  cree_le   timestamptz not null default now(),
  envoye_le timestamptz,
  essais    int not null default 0
);
create index if not exists alertes_telegram_attente_idx on agent.alertes_telegram (cree_le) where envoye_le is null;
alter table agent.alertes_telegram enable row level security;
revoke all on agent.alertes_telegram from anon, authenticated;
grant select, insert, update, delete on agent.alertes_telegram to service_role;

-- Ranger une alerte et réveiller la fonction (jamais d'erreur vers l'appelant).
create or replace function agent.alerte(p_type text, p_texte text) returns void
language plpgsql security definer set search_path = public, agent, pg_temp as $$
begin
  insert into agent.alertes_telegram (type, texte) values (left(p_type, 40), left(p_texte, 1000));
  begin
    perform net.http_post(
      url := 'https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/validation-telegram/alertes',
      body := '{}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  exception when others then null;
  end;
exception when others then null;
end $$;
revoke execute on function agent.alerte(text, text) from public, anon, authenticated;
grant execute on function agent.alerte(text, text) to service_role;

-- 1. Facture payée
create or replace function agent.alerte_facture() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  if new.status = 'payee' and coalesce(old.status, '') <> 'payee' then
    perform agent.alerte('facture_payee', '💶 Facture payée : ' || coalesce(new.ref, '') || ' · ' || coalesce(new.party, '') || ' · ' || coalesce(new.amount::text, ''));
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alerte_facture on public.invoices;
create trigger alerte_facture after update on public.invoices
  for each row execute function agent.alerte_facture();

-- 2. Deal signé (collab gagnée)
create or replace function agent.alerte_deal() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  if new.status = 'gagnee' and (tg_op = 'INSERT' or coalesce(old.status, '') <> 'gagnee') then
    perform agent.alerte('deal_signe', '🤝 Deal signé : ' || coalesce(new.brand, '') || coalesce(' × ' || nullif(new.creator, ''), '') || coalesce(' · ' || nullif(new.cachet, ''), ''));
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alerte_deal on public.collabs;
create trigger alerte_deal after insert or update on public.collabs
  for each row execute function agent.alerte_deal();

-- 3. Mail revenu en erreur
create or replace function agent.alerte_rebond() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  if new.source = 'inbox-rebond' then
    perform agent.alerte('rebond', '⚠️ Mail revenu en erreur : ' || coalesce(nullif(new.contact_email, ''), 'adresse inconnue') || coalesce(' · ' || nullif(left(new.subject, 120), ''), ''));
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alerte_rebond on public.email_activity;
create trigger alerte_rebond after insert on public.email_activity
  for each row execute function agent.alerte_rebond();

revoke execute on function agent.alerte_facture(), agent.alerte_deal(), agent.alerte_rebond() from public, anon, authenticated;

-- Contrôle (une ligne) : attendu « true · 3 · false »
select
  to_regclass('agent.alertes_telegram') is not null                                                     as carnet_ok,
  (select count(*) from pg_trigger where tgname in ('alerte_facture', 'alerte_deal', 'alerte_rebond'))  as declencheurs,
  has_table_privilege('authenticated', 'agent.alertes_telegram', 'select')                              as connecte_lit;
