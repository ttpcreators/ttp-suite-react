-- TITRE : TTP Suite · Valider les envois d'Alfred depuis Telegram (2026-11-29)
-- ============================================================================
-- Demande de Marc (29 novembre 2026, option « A ») : un seul toucher sur « ✅ Confirmer » dans
-- Telegram, sans ouvrir de page. Un deuxième bot, « TTP Validation », géré seulement par le
-- serveur (fonction validation-telegram, jeton jamais sur l'iMac), poste dans le groupe à trois
-- (Marc, Alfred, TTP Validation) chaque proposition de l'agent de Marc, avec Confirmer et Refuser.
--
-- Le clic de Marc arrive sur la fonction (secret du webhook vérifié, identifiant Telegram de Marc
-- vérifié). Elle appelle agent.valider_par_telegram, qui passe la proposition à « valide » au nom
-- du compte de Marc. Le déclencheur agent.action_validation pose toujours valide_par lui même :
-- d'après la session (auth.uid()) comme avant, ou, sans session, d'après un réglage posé
-- seulement par cette fonction, le temps de sa transaction. Le reste du verrou ne change pas
-- (empreinte du brouillon, connexion, consommation avant l'envoi).
--
-- Garde-fous dans la fonction : seulement le rôle service ; seulement une proposition encore
-- « a_valider », de moins de 7 jours, déposée par une connexion « agent » qui APPARTIENT au compte
-- validant (jamais l'agent d'un autre membre de l'équipe), sans autre valideur choisi ; le compte
-- validant doit être un fondateur de l'agence. Rien de destructif. Peut être relancé sans risque.
-- ============================================================================

-- 1. Le déclencheur de validation : sans session, le compte posé par valider_par_telegram ----
create or replace function agent.action_validation() returns trigger
  language plpgsql set search_path = public, agent, pg_temp as $$
declare
  v_tg text;
begin
  if tg_op = 'INSERT' then
    -- Une proposition déposée « validée » d'office ne compte jamais comme validée.
    new.valide_par := null;
    new.valide_le := null;
    -- Écrite depuis l'app (session) : le compte connecté, jamais une connexion du connecteur.
    if auth.uid() is not null then
      new.cree_par := auth.uid();
      new.grant_id := null;
    end if;
    return new;
  end if;
  new.outil := old.outil;
  new.cree_par := old.cree_par;
  new.grant_id := old.grant_id;
  if new.statut = 'valide' and old.statut is distinct from 'valide' then
    v_tg := nullif(current_setting('agent.valideur_telegram', true), '');
    -- Une session (page Agents) l'emporte toujours ; sans session (rôle service), seulement le
    -- compte posé par agent.valider_par_telegram, sinon personne (la validation ne compte pas).
    new.valide_par := coalesce(auth.uid(), case when v_tg ~ '^[0-9a-f-]{36}$' then v_tg::uuid end);
    new.valide_le := now();
  else
    new.valide_par := old.valide_par;
    new.valide_le := old.valide_le;
  end if;
  return new;
end $$;
drop trigger if exists alfred_action_validation on agent.actions;
create trigger alfred_action_validation before insert or update on agent.actions
  for each row execute function agent.action_validation();

-- 2. La nouvelle « validé » pour Alfred : l'auteur, même sans session --------------------------
create or replace function agent.action_validee() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  if new.statut = 'valide' and coalesce(old.statut, '') <> 'valide' and new.valide_par is not null then
    insert into agent.evenements (type, cible, detail, lien, auteur)
    values ('valide_dans_app', new.cible, coalesce(new.contexte, '') || ' [action ' || new.id || ']', '/?open=view&view=agent',
      coalesce(agent.qui_agit(), (select coalesce(nullif(trim(p.display_name), ''), 'Marc') from public.profiles p where p.user_id = new.valide_par limit 1)));
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alfred_action_validee on agent.actions;
create trigger alfred_action_validee after update on agent.actions
  for each row execute function agent.action_validee();
revoke execute on function agent.action_validee() from public, anon, authenticated;

-- 3. Valider ou refuser depuis Telegram (rôle service seulement) ----------------------------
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
  if a.statut <> 'a_valider' then return jsonb_build_object('ok', false, 'raison', 'deja', 'statut', a.statut, 'cible', a.cible); end if;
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

-- Contrôle (une ligne) : attendu « true · true · false »
select
  exists (select 1 from pg_proc where proname = 'valider_par_telegram' and pronamespace = 'agent'::regnamespace)        as fonction_ok,
  has_function_privilege('service_role', 'agent.valider_par_telegram(uuid, boolean, uuid)', 'execute')                   as service_ok,
  has_function_privilege('authenticated', 'agent.valider_par_telegram(uuid, boolean, uuid)', 'execute')                  as connecte_peut;
