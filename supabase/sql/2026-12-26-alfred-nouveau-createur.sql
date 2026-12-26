-- TITRE : TTP Suite · Alfred apprend tout de suite l'arrivée d'un créateur (2026-12-26)
-- ============================================================================
-- Demande de Marc : « qu'il soit capable de créer des espaces créateurs et même des alias Gmail en
-- autonomie si jamais je rentre un nouveau créateur ».
--
-- Un geste de Marc dans l'app est « discret » : Alfred ne le lit qu'à son passage suivant. Un
-- créateur AJOUTÉ au roster devient une nouvelle à part (« createur_ajoute ») qui le réveille dans
-- la minute, que l'ajout vienne de Marc ou de Gianni. Les autres gestes ne changent pas. Seul le
-- nom de la fiche part dans la nouvelle : ni email, ni commission.
--
-- Une seule fonction remplacée (agent.action_equipe, sql/2026-12-06-alfred-evenements.sql). Rien de
-- destructif, relançable. Replié dans SETUP.sql (même endroit que l'ancienne version).
-- Retour en arrière : relancer la section 7 de sql/2026-12-06-alfred-evenements.sql.
-- ============================================================================

create or replace function agent.action_equipe() returns trigger
language plpgsql security definer set search_path = public, agent as $$
declare
  v_quoi text := concat_ws(' · ',
    case new.verb when 'add' then 'ajout' when 'done' then 'fait' when 'reopen' then 'rouvert'
      when 'delete' then 'suppression' when 'status' then 'statut' when 'step' then 'étape' else new.verb end,
    new.label, new.detail, new.creator);
begin
  if coalesce(new.actor_name, '') ~* '^(alfred|automatique)' then
    return new;
  end if;
  -- Un créateur ajouté au roster, par Marc aussi : Alfred s'en occupe tout de suite (son espace,
  -- son alias, son message de bienvenue).
  if new.entity = 'creators' and new.verb = 'add' then
    insert into agent.evenements (type, cible, detail, auteur, silencieux)
    values ('createur_ajoute', left(coalesce(new.label, ''), 200), null, new.actor_name, false);
    return new;
  end if;
  insert into agent.evenements (type, cible, detail, auteur, silencieux)
  values (case when agent.est_marc(new.actor_name) then 'geste_marc' else 'action_equipe' end,
    new.entity, left(v_quoi, 300), new.actor_name, agent.est_marc(new.actor_name));
  return new;
exception when others then
  return new;
end $$;
revoke execute on function agent.action_equipe() from public, anon, authenticated;

-- Contrôle (une ligne) : attendu « true · true »
select
  position('createur_ajoute' in pg_get_functiondef('agent.action_equipe()'::regprocedure)) > 0 as nouvelle_ok,
  exists (select 1 from pg_trigger where not tgisinternal and tgname = 'alfred_action_equipe') as declencheur_ok;
