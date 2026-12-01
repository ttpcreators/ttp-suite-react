-- TITRE : TTP Suite · Alerte Telegram quand un bug arrive dans le journal (2026-12-01)
-- ============================================================================
-- Demande de Marc (1er décembre 2026) : chaque nouveau bug enregistré dans public.error_log
-- (fonction report-error) prévient aussi le groupe Telegram, par le même chemin que les autres
-- alertes du serveur (agent.alerte → agent.alertes_telegram → validation-telegram /alertes,
-- SQL 2026-11-29-alertes-telegram.sql, à appliquer avant celui-ci).
--
-- Règles, comme la notification push de report-error :
--   • au plus une alerte par message sur 30 minutes (la 1re occurrence seulement) ;
--   • au plus une alerte toutes les 10 minutes, tous messages confondus.
-- Les erreurs de test (message qui commence par « [test] », bouton « Tester l'alerte » de
-- Diagnostic) ont leur propre compteur de 10 minutes et une alerte qui dit que c'est un test.
--
-- SÉCURITÉ : report-error ne demande pas de connexion ; le message, la page et l'adresse sont
-- écrits par l'appelant. Aucun de ces textes ne part dans Telegram : le texte est fixe, avec au
-- plus l'espace (agence ou créateur), lu dans une liste fermée. Le détail reste dans Diagnostic.
-- Le déclencheur ne bloque jamais l'écriture du journal (toute erreur est avalée).
-- Rien de destructif. Peut être relancé sans risque.
-- ============================================================================

create or replace function agent.alerte_bug() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
declare
  est_test boolean := left(coalesce(new.message, ''), 6) = '[test]';
  v_type   text    := case when left(coalesce(new.message, ''), 6) = '[test]' then 'bug_test' else 'bug' end;
  espace   text    := case new.role when 'agency' then 'espace agence' when 'creator' then 'espace créateur' else null end;
begin
  -- Deux bugs au même instant : l'un après l'autre, pour que le compteur de 10 minutes tienne.
  perform pg_advisory_xact_lock(hashtext('agent.alerte_bug'));
  -- Même message déjà reçu dans les 30 dernières minutes : pas de nouvelle alerte.
  if exists (
    select 1 from public.error_log e
    where e.message = new.message and e.id <> new.id and e.created_at > now() - interval '30 minutes'
  ) then
    return new;
  end if;
  -- Une alerte du même genre (bug ou test) dans les 10 dernières minutes : on s'arrête là.
  if exists (
    select 1 from agent.alertes_telegram a
    where a.type = v_type and a.cree_le > now() - interval '10 minutes'
  ) then
    return new;
  end if;
  if est_test then
    perform agent.alerte('bug_test', '🧪 Test de l''alerte bugs : l''erreur de test est bien arrivée dans le journal. Détail dans Diagnostic.');
  else
    perform agent.alerte('bug', '🐞 Bug dans l''app' || coalesce(' (' || espace || ')', '') || ', détail dans Diagnostic.');
  end if;
  return new;
exception when others then
  return new;
end $$;
revoke execute on function agent.alerte_bug() from public, anon, authenticated;

drop trigger if exists alerte_bug on public.error_log;
create trigger alerte_bug after insert on public.error_log
  for each row execute function agent.alerte_bug();

-- Contrôle (une ligne) : attendu « true · 1 · false »
select
  to_regprocedure('agent.alerte_bug()') is not null                                                    as fonction_ok,
  (select count(*) from pg_trigger where tgname = 'alerte_bug' and tgrelid = 'public.error_log'::regclass) as declencheur,
  has_function_privilege('authenticated', 'agent.alerte_bug()', 'execute')                             as connecte_execute;
