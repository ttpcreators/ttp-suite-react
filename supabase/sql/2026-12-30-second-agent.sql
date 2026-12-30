-- ============================================================================
-- 2026-12-30-second-agent.sql : un second agent (Muse) à côté d'Alfred
-- ----------------------------------------------------------------------------
-- Demande de Marc, 30 décembre 2026 : « connecter mon Muse en plus d'Alfred, donc que ça puisse
-- bosser en symbiose ». La clé et ses droits sont dans le connecteur (ttp-mcp, _shared/cleAgent.ts) ;
-- ici, seulement ce que la base écrit :
--   1. ce que Muse fait est signé « Muse · Prénom » dans le journal d'activité, plus « Claude » ;
--   2. Alfred le lit à son passage suivant, sans être réveillé à chaque geste ;
--   3. une proposition de Muse validée n'est plus annoncée à Alfred (elle ne sert qu'à Muse).
-- Relançable sans risque. Aucune table, aucune donnée changée. Peut passer avant ou après le
-- déploiement de ttp-mcp : l'un marche sans l'autre. Foldé dans SETUP.sql.
-- ============================================================================

-- 1. Le nom du second agent, lu dans l'en-tête x-ttp-agent (clé service_role seulement).
create or replace function public.agent_du_connecteur() returns text
  language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v text;
begin
  if public.acteur_connecteur() is null then
    return null;
  end if;
  v := btrim(nullif(current_setting('request.headers', true), '')::json ->> 'x-ttp-agent');
  return case when v ~ '^[A-Za-z][A-Za-z0-9 .-]{1,23}$' then v end;
exception when others then
  return null;
end $$;
revoke all on function public.agent_du_connecteur() from public, anon, authenticated;

create or replace function public.activity_actor_name() returns text
  language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v text;
  v_nom text;
begin
  if auth.uid() is null then
    v := public.acteur_connecteur();
    if v is null then return null; end if;
    if v like 'alfred%' then return 'Alfred'; end if;
    begin
      select nullif(btrim(p.display_name), '') into v_nom
        from public.profiles p
       where p.role = 'agency' and p.user_id = nullif(substr(v, 8), '')::uuid;
    exception when others then
      v_nom := null; -- id illisible
    end;
    -- Un second agent (Muse) signe de son nom, donné par le connecteur (sql/2026-12-30-second-agent.sql).
    v := coalesce(public.agent_du_connecteur(), 'Claude');
    return left(case when v_nom is null then v else v || ' · ' || v_nom end, 60);
  end if;
  return (select coalesce(nullif(btrim(p.display_name), ''), case when p.role = 'agency' then 'Agence' else p.creator_name end)
            from public.profiles p where p.user_id = auth.uid());
end $$;
revoke all on function public.activity_actor_name() from public, anon;

-- 2. Les gestes qui ne réveillent pas Alfred.
create or replace function agent.est_marc(nom text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(nom, '') ~* '^(marc|claude|automatique|alfred)|^[a-z0-9 .-]+ · ' ;
$$;

-- 3. « Validé dans l'app » : seulement pour ses propres propositions.
create or replace function agent.action_validee() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  -- Pas pour la proposition d'un second agent (Muse, clé « cle_… ») : la validation ne sert qu'à sa
  -- connexion, Alfred essaierait pour rien (sql/2026-12-30-second-agent.sql).
  if new.statut = 'valide' and coalesce(old.statut, '') <> 'valide' and new.valide_par is not null
    and not exists (select 1 from public.mcp_grants g where g.id = new.grant_id and g.client_id like 'cle\_%') then
    insert into agent.evenements (type, cible, detail, lien, auteur)
    values ('valide_dans_app', new.cible, coalesce(new.contexte, '') || ' [action ' || new.id || ']', '/?open=view&view=agent',
      coalesce(agent.qui_agit(), (select coalesce(nullif(trim(p.display_name), ''), 'Marc') from public.profiles p where p.user_id = new.valide_par limit 1)));
  end if;
  return new;
exception when others then
  return new;
end $$;
revoke execute on function agent.action_validee() from public, anon, authenticated;

-- Contrôle : quatre « true ».
select
  to_regprocedure('public.agent_du_connecteur()') is not null as nom_du_second_agent,
  position('agent_du_connecteur' in pg_get_functiondef('public.activity_actor_name()'::regprocedure)) > 0 as signature,
  agent.est_marc('Muse · Marc') and agent.est_marc('Marc') and not agent.est_marc('Gianni') as reveil,
  position('cle' in pg_get_functiondef('agent.action_validee()'::regprocedure)) > 0 as validations;
