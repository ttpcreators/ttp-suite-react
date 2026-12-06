-- ============================================================================
-- 2026-12-06 · Une leçon validée dans la page Agents est enregistrée confirmée
-- Titre Supabase : « Leçons · validée dans l'app = confirmée »
-- ----------------------------------------------------------------------------
-- Lot 2 de docs/DONNEES-ET-ALFRED.md (point 6). Relançable sans risque (create or replace,
-- drop trigger if exists). Ordre libre avec la fusion et le déploiement de ttp-mcp :
--   • SQL sans le nouveau ttp-mcp : le serveur demande toujours confirmee = false, rien ne change ;
--   • nouveau ttp-mcp sans le SQL : l'ancien déclencheur force confirmee = false, comme avant.
--
-- Pourquoi : une leçon proposée par Alfred (proposer_action avec l'appel noter_lecon) et validée
-- dans la page Agents arrivait quand même « à confirmer » : Marc devait la confirmer une deuxième
-- fois (agent.lecon_origine, SQL 2026-11-28-verrou-agents, posait confirmee = false à toute
-- écriture du serveur).
--
-- Désormais, une écriture du serveur (sans session) garde confirmee = true seulement si :
--   • ttp-mcp l'a demandé (appel d'agent dont la validation vient d'être consommée par verrou.ts) ;
--   • ET la base trouve la proposition qui le prouve : agent.actions avec l'appel noter_lecon,
--     de la même connexion (grant_id), validée par un compte (valide_par posé par la base),
--     consommée (statut « envoye ») depuis moins de 10 minutes, et le même texte de leçon.
-- Sinon : confirmee = false, comme avant. Écriture depuis l'app (session d'un fondateur) :
-- confirmée d'office, comme avant. Seule une session change la confirmation ensuite.
--
-- Pas encore reporté dans SETUP.sql : comme 2026-11-28-verrou-agents (colonnes cree_par,
-- grant_id et confirmee de agent.lecons), le fichier daté fait foi.
-- ============================================================================

create or replace function agent.lecon_origine() returns trigger
language plpgsql set search_path = public, agent, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      -- Écrite dans l'app (la RLS la réserve aux fondateurs) : confirmée d'office.
      new.cree_par := auth.uid();
      new.grant_id := null;
      new.confirmee := true;
    else
      -- Écrite par le serveur (connecteur) : à confirmer dans la page Agents, sauf si l'appel
      -- exact vient d'être validé dans la page Agents (proposition consommée par le verrou).
      new.confirmee := coalesce(new.confirmee, false) and new.grant_id is not null and exists (
        select 1 from agent.actions a
        where a.grant_id = new.grant_id
          and a.statut = 'envoye'
          and a.valide_par is not null
          and a.traite_le > now() - interval '10 minutes'
          and a.outil ->> 'nom' = 'noter_lecon'
          and (
            new.lecon = btrim(a.outil -> 'arguments' ->> 'lecon', E' \t\r\n')
            or (length(new.lecon) >= 990 and starts_with(btrim(a.outil -> 'arguments' ->> 'lecon', E' \t\r\n'), new.lecon))
          )
      );
    end if;
    return new;
  end if;
  new.cree_par := old.cree_par;
  new.grant_id := old.grant_id;
  -- Seule une session (un fondateur dans la page Agents) change la confirmation.
  if auth.uid() is null then
    new.confirmee := old.confirmee;
  end if;
  return new;
end $$;
drop trigger if exists alfred_lecon_origine on agent.lecons;
create trigger alfred_lecon_origine before insert or update on agent.lecons
  for each row execute function agent.lecon_origine();
revoke execute on function agent.lecon_origine() from public, anon, authenticated;

-- Contrôle (une ligne) : attendu « true · true »
-- Essai ensuite avec un compte de test ZZZ seulement : une leçon proposée par l'agent de test,
-- validée dans la page Agents puis notée, arrive confirmée ; notée sans validation, « proposée ».
select
  position('noter_lecon' in pg_get_functiondef('agent.lecon_origine()'::regprocedure)) > 0                       as lecon_validee_ok,
  exists (select 1 from pg_trigger where tgname = 'alfred_lecon_origine' and tgrelid = 'agent.lecons'::regclass) as declencheur_ok;
