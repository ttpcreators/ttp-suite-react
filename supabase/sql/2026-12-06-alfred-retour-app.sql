-- TITRE : TTP Suite · Ce qu'Alfred sait revient dans l'app (lot 4, 2026-12-06)
-- ============================================================================
-- Lot 4 de docs/DONNEES-ET-ALFRED.md (accord de Marc, 6 décembre 2026) :
--
--   1. agent.rappels : les rappels et délégations en cours d'Alfred (etat/rappels.md et
--      etat/delegations.md sur l'iMac), envoyés par alfred-pont (action « rappels ») quand ils
--      changent. Montrés en lecture dans la page Agents : Gianni voit ce qui est délégué.
--      Lecture : fondateurs (RLS, comme la page Agents). Écriture : le serveur seulement (service_role) ; aucun
--      droit d'écriture pour les comptes connectés.
--   2. agent.actions : le statut « reporte » (Marc a remis à plus tard), posé par Alfred avec
--      ecarter_proposition, et la colonne reporte_jusqu (l'heure où la remontrer). Remplace
--      etat/a-valider.md. La page Agents le montre à part, pas dans « À valider ».
--   3. TTP Validation : une proposition remise à plus tard garde son message et ses boutons dans
--      le groupe (le déclencheur ne la marque plus « Validé »), et Confirmer ou Refuser marche
--      encore dessus (agent.valider_par_telegram accepte « reporte »).
--
-- L'app, alfred-pont et ttp-mcp marchent avant ce SQL (table absente, statut refusé : repli).
-- Rien de destructif. Peut être relancé sans risque.
-- ============================================================================

-- 1. Rappels et délégations ---------------------------------------------------
create table if not exists agent.rappels (
  id             uuid primary key default gen_random_uuid(),
  genre          text not null check (genre in ('rappel', 'delegation')),
  quand          text,
  echeance       timestamptz,
  texte          text not null check (length(texte) between 1 and 400),
  envoi_autorise boolean not null default false,
  ordre          int not null default 0,
  maj_le         timestamptz not null default now()
);
comment on table agent.rappels is 'Rappels et délégations en cours d''Alfred (etat/rappels.md, etat/delegations.md), remplacés en bloc par alfred-pont ; lecture fondateurs, écriture serveur';
create index if not exists agent_rappels_ordre_idx on agent.rappels (genre, ordre);
alter table agent.rappels enable row level security;
drop policy if exists rappels_lire on agent.rappels;
create policy rappels_lire on agent.rappels for select to authenticated using (public.is_founder());
-- Le « grant … on all tables in schema agent to authenticated » (et les droits par défaut du
-- schéma) donneraient l'écriture aux comptes connectés : retirée ici, lecture seule.
revoke all on agent.rappels from public, anon, authenticated;
grant select on agent.rappels to authenticated;
grant select, insert, update, delete on agent.rappels to service_role;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'ttp_agent') then
    execute 'revoke all on agent.rappels from ttp_agent';
  end if;
end $$;

-- 2. « Remis à plus tard » ------------------------------------------------------
alter table agent.actions add column if not exists reporte_jusqu timestamptz;
comment on column agent.actions.reporte_jusqu is 'Statut reporte : l''heure à partir de laquelle Alfred la remontre à Marc';
alter table agent.actions drop constraint if exists actions_statut_check;
alter table agent.actions add constraint actions_statut_check
  check (statut = any (array['a_valider', 'valide', 'envoye', 'modifie_envoye', 'ecarte', 'reporte']));

-- 3. TTP Validation : une proposition remise à plus tard attend encore ----------------
create or replace function agent.maj_message_validation() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
begin
  if old.statut in ('a_valider', 'reporte') and new.statut not in ('a_valider', 'reporte') and new.telegram_message_id is not null then
    begin
      perform net.http_post(
        url := 'https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/validation-telegram/maj',
        body := jsonb_build_object('id', new.id),
        headers := '{"Content-Type": "application/json"}'::jsonb
      );
    exception when others then null;
    end;
  end if;
  return new;
exception when others then
  return new;
end $$;
revoke execute on function agent.maj_message_validation() from public, anon, authenticated;
drop trigger if exists maj_message_validation on agent.actions;
create trigger maj_message_validation after update of statut on agent.actions
  for each row execute function agent.maj_message_validation();

create or replace function agent.valider_par_telegram(p_action uuid, p_valider boolean, p_compte uuid)
returns jsonb
language plpgsql security definer set search_path = public, agent, pg_temp as $$
declare
  a agent.actions%rowtype;
  g record;
begin
  if not exists (select 1 from public.profiles p where p.user_id = p_compte and p.role = 'agency' and coalesce(p.agency_role, 'member') = 'founder') then
    return jsonb_build_object('ok', false, 'raison', 'compte');
  end if;
  select * into a from agent.actions where id = p_action for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'introuvable'); end if;
  -- « reporte » (lot 4) : remise à plus tard par Marc, elle attend toujours sa décision.
  if a.statut not in ('a_valider', 'reporte') then return jsonb_build_object('ok', false, 'raison', 'deja', 'statut', a.statut, 'cible', a.cible); end if;
  if a.cree_le < now() - interval '7 days' then return jsonb_build_object('ok', false, 'raison', 'perimee', 'cible', a.cible); end if;
  if a.grant_id is null then return jsonb_build_object('ok', false, 'raison', 'connexion', 'cible', a.cible); end if;
  select gr.user_id, gr.valideur, gr.agent, gr.revoked_at into g from public.mcp_grants gr where gr.id = a.grant_id;
  -- Seulement l'agent du compte qui valide (jamais celui d'un autre membre), sans autre valideur.
  if not found or g.revoked_at is not null or not g.agent or g.user_id <> p_compte or (g.valideur is not null and g.valideur <> p_compte) then
    return jsonb_build_object('ok', false, 'raison', 'connexion', 'cible', a.cible);
  end if;
  if not p_valider then
    update agent.actions set statut = 'ecarte', traite_le = now() where id = a.id;
    insert into agent.journal (action, detail) values ('marc_ecarte', coalesce(a.type, '') || ' · ' || coalesce(a.cible, '') || ' · depuis Telegram');
    return jsonb_build_object('ok', true, 'statut', 'ecarte', 'cible', a.cible, 'type', a.type);
  end if;
  -- Seulement les envois et appels que l'agent fait lui même (pas une étape de collab ni un message à copier).
  if a.type <> 'brouillon_mail' and a.outil is null then
    return jsonb_build_object('ok', false, 'raison', 'page_agents', 'cible', a.cible);
  end if;
  perform set_config('agent.valideur_telegram', p_compte::text, true);
  update agent.actions set statut = 'valide', traite_le = now() where id = a.id;
  perform set_config('agent.valideur_telegram', '', true);
  insert into agent.journal (action, detail) values ('marc_valide', coalesce(a.type, '') || ' · ' || coalesce(a.cible, '') || ' · depuis Telegram');
  return jsonb_build_object('ok', true, 'statut', 'valide', 'cible', a.cible, 'type', a.type);
end $$;
revoke all on function agent.valider_par_telegram(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function agent.valider_par_telegram(uuid, boolean, uuid) to service_role;

-- Contrôle (une ligne) : attendu « true · true · false · true · true »
select
  to_regclass('agent.rappels') is not null                                                                                         as table_ok,
  has_table_privilege('authenticated', 'agent.rappels', 'select')                                                                  as lecture_ok,
  has_table_privilege('authenticated', 'agent.rappels', 'insert')                                                                  as ecriture_app,
  exists (select 1 from information_schema.columns where table_schema = 'agent' and table_name = 'actions' and column_name = 'reporte_jusqu') as colonne_ok,
  pg_get_constraintdef((select oid from pg_constraint where conrelid = 'agent.actions'::regclass and conname = 'actions_statut_check')) like '%reporte%' as statut_ok;
