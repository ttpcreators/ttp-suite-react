-- TITRE : TTP Suite · Alfred apprend tout de suite ce qui change (lot 3 de docs/DONNEES-ET-ALFRED.md, 2026-12-06)
-- ============================================================================
-- Section 3.2 de docs/DONNEES-ET-ALFRED.md : ce qu'Alfred n'apprenait qu'au passage suivant, ou
-- jamais. Tout passe par des déclencheurs en base : ils marchent quel que soit l'écrivain (app,
-- connecteur, gmail-poll, ig-inbox, Telegram), sans redéployer ces fonctions.
--
--   1. agent.evenements.silencieux : une nouvelle « discrète » ne réveille pas Alfred ; l'iMac la
--      garde pour son passage suivant (telegram.mjs, etat/evenements-discrets.txt).
--   2. Nouveau mail (une ligne « in » de email_activity, écrite par gmail-poll seulement) :
--      expéditeur, sujet, boîte et lien du fil, jamais le contenu. Un seul signal par fil tant
--      qu'Alfred ne l'a pas reçu ; un avis de non-remise n'en donne pas ; un mail déjà lu dans
--      Gmail ou Spark à l'arrivée est discret.
--   3. Nouveau DM Instagram (une ligne de ig_messages reçue, pas envoyée, de moins d'un jour : un
--      import d'historique ne réveille personne) : le @ et le lien, jamais le texte. Un seul signal
--      par conversation tant qu'Alfred ne l'a pas reçu.
--   4. Proposition écartée (journal « marc_ecarte » : page Agents ou Refuser sur Telegram) ; celle
--      écartée par Claude lui même (« (via Claude) ») est discrète.
--   5. Texte modifié par Marc avant de valider (journal « marc_modifie », src/lib/aValiderDb.ts) :
--      Alfred en tire une leçon PROPOSÉE (fiches/organisation.md).
--   6. Leçon confirmée ou supprimée, info de la mémoire d'un créateur supprimée : discrètes.
--   7. Les gestes de Marc dans l'app (étape de collab, tâche, contact…, via agency_activity) entrent
--      aussi dans la file, discrets, au lieu d'être ignorés par agent.est_marc. Alfred lui même et
--      les automatismes restent hors de la file.
--   8. Le connecteur Claude (ttp-mcp, clé service) est noté dans agency_activity, au même format
--      que l'app : ttp-mcp envoie enfin l'en-tête « x-ttp-acteur » prévu par
--      sql/2026-11-27-acteur-connecteur.sql (déjà en prod, lu par public.acteur_connecteur(),
--      seulement pour le rôle service sans compte connecté) sur chaque appel d'outil qui écrit.
--      public.log_agency_activity le lit. Auteur : « Alfred », sinon « <prénom> (Claude) ». Ces
--      lignes ne déclenchent aucun push d'équipe (pushed_at posé d'office). Gianni par son Claude
--      réveille Alfred (comme Gianni dans l'app) ; Marc par son Claude, discret.
--      Effet voulu de la même vague du 27/11 : les repères « nouveau » du créateur
--      (activity_actor) voient aussi les écritures du connecteur.
--
-- Aucune contrainte sur agent.evenements.type (texte libre) : rien à élargir.
-- Chaque déclencheur est inoffensif : une erreur ne bloque JAMAIS l'écriture d'origine.
-- Rien de destructif. Peut être relancé sans risque. Replié dans SETUP.sql (fin du fichier).
-- ============================================================================

-- 1. Les nouvelles discrètes ------------------------------------------------------------------
alter table agent.evenements add column if not exists silencieux boolean not null default false;
comment on column agent.evenements.silencieux is
  'Nouvelle discrète : ne réveille pas Alfred, lue à son passage suivant (lot 3, 2026-12-06)';

-- 2. Nouveau mail reçu ------------------------------------------------------------------------
create or replace function agent.mail_vers_alfred() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
declare
  v_lien text := '/?open=mails';
begin
  if coalesce(new.direction, '') <> 'in' or coalesce(new.source, '') = 'inbox-rebond' then
    return null;
  end if;
  if coalesce(new.thread_id, '') ~ '^[A-Za-z0-9_-]{1,64}$' then
    v_lien := v_lien || '&thread=' || new.thread_id
      || case when new.box in ('partnerships', 'talent') then '&box=' || new.box else '' end;
  end if;
  if exists (select 1 from agent.evenements e where e.type = 'mail_recu' and e.lien = v_lien and e.livre_le is null) then
    return null;
  end if;
  insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
  values ('mail_recu',
    left(concat_ws(' ', nullif(trim(new.contact_name), ''), case when nullif(trim(new.contact_email), '') is not null then '<' || trim(new.contact_email) || '>' end), 200),
    left(concat_ws(' · ', coalesce(nullif(trim(new.subject), ''), '(sans objet)'),
      case new.box when 'partnerships' then 'boîte partnerships@' when 'talent' then 'boîte talent@' end,
      case when new.source = 'inbox-douteux' then 'expéditeur non vérifié' end), 300),
    v_lien, null, new.read_at is not null);
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists alfred_mail_recu on public.email_activity;
create trigger alfred_mail_recu after insert on public.email_activity
  for each row execute function agent.mail_vers_alfred();
revoke execute on function agent.mail_vers_alfred() from public, anon, authenticated;

-- 3. Nouveau DM Instagram reçu ------------------------------------------------------------------
create or replace function agent.dm_vers_alfred() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
declare
  v_cible text;
begin
  if new.me or new.id like 'sent:%' or new.at < now() - interval '1 day' then
    return null;
  end if;
  select '@' || nullif(trim(t.username), '') into v_cible from public.ig_threads t where t.id = new.thread_id;
  v_cible := coalesce(v_cible, 'conversation ' || left(new.thread_id, 40));
  if exists (select 1 from agent.evenements e where e.type = 'dm_recu' and e.cible = v_cible and e.livre_le is null) then
    return null;
  end if;
  insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
  values ('dm_recu', v_cible, 'DM Instagram reçu sur le compte de l''agence', '/?open=view&view=messages', null, false);
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists alfred_dm_recu on public.ig_messages;
create trigger alfred_dm_recu after insert on public.ig_messages
  for each row execute function agent.dm_vers_alfred();
revoke execute on function agent.dm_vers_alfred() from public, anon, authenticated;

-- 4 et 5. Proposition écartée, texte modifié par Marc (journal des agents) ----------------------
create or replace function agent.journal_vers_alfred() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
begin
  if new.action = 'marc_ecarte' then
    insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
    values ('proposition_ecartee', null, left(new.detail, 300), '/?open=view&view=agent',
      coalesce(agent.qui_agit(), case when coalesce(new.detail, '') like '%depuis Telegram' then 'TTP Validation (Telegram)' end, 'Claude'),
      coalesce(new.detail, '') like '%(via Claude)');
  elsif new.action = 'marc_modifie' then
    insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
    values ('texte_modifie', null, left(new.detail, 1000), '/?open=view&view=agent', coalesce(agent.qui_agit(), 'Marc'), false);
  end if;
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists alfred_journal on agent.journal;
create trigger alfred_journal after insert on agent.journal
  for each row execute function agent.journal_vers_alfred();
revoke execute on function agent.journal_vers_alfred() from public, anon, authenticated;

-- 6. Leçon confirmée ou supprimée, mémoire d'un créateur supprimée (discrètes) -------------------
create or replace function agent.lecon_vers_alfred() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    if coalesce((to_jsonb(new) ->> 'confirmee')::boolean, false) and not coalesce((to_jsonb(old) ->> 'confirmee')::boolean, false) then
      insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
      values ('lecon_confirmee', new.module, left(new.lecon, 300), '/?open=view&view=agent', agent.qui_agit(), true);
    end if;
  elsif tg_op = 'DELETE' then
    insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
    values ('lecon_supprimee', old.module, left(old.lecon, 300), '/?open=view&view=agent', agent.qui_agit(), true);
  end if;
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists alfred_lecon on agent.lecons;
create trigger alfred_lecon after update or delete on agent.lecons
  for each row execute function agent.lecon_vers_alfred();
revoke execute on function agent.lecon_vers_alfred() from public, anon, authenticated;

create or replace function agent.memoire_vers_alfred() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
begin
  insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
  values ('memoire_supprimee', old.creatrice, left(concat_ws(' · ', old.categorie, old.info), 300), '/?open=view&view=agent', agent.qui_agit(), true);
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists alfred_memoire on agent.memoire_createurs;
create trigger alfred_memoire after delete on agent.memoire_createurs
  for each row execute function agent.memoire_vers_alfred();
revoke execute on function agent.memoire_vers_alfred() from public, anon, authenticated;

-- 7. Les gestes de l'équipe (agency_activity) ----------------------------------------------------
-- Gianni ou un autre membre (dans l'app ou par son Claude) : réveille Alfred, comme avant.
-- Marc (dans l'app ou par son Claude) : discret, lu au passage suivant. Alfred et les
-- automatismes : rien (il le sait déjà).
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
  insert into agent.evenements (type, cible, detail, auteur, silencieux)
  values (case when agent.est_marc(new.actor_name) then 'geste_marc' else 'action_equipe' end,
    new.entity, left(v_quoi, 300), new.actor_name, agent.est_marc(new.actor_name));
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alfred_action_equipe on public.agency_activity;
create trigger alfred_action_equipe after insert on public.agency_activity
  for each row execute function agent.action_equipe();
revoke execute on function agent.action_equipe() from public, anon, authenticated;

-- 8. Le connecteur Claude dans le journal de l'équipe ------------------------------------------
-- Même corps qu'avant pour une session de l'app. Sans session : seulement l'en-tête du connecteur
-- lu par public.acteur_connecteur() (rôle service, format « alfred:<id> » ou « claude:<id> »), pour
-- un compte agence. Les crons, la synchro Google et les autres fonctions n'envoient pas cet
-- en-tête : toujours rien de noté pour eux.
create or replace function public.log_agency_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n jsonb;
  o jsonb;
  r jsonb;
  v text;
  d text;
  who text;
  lbl text;
  v_acteur text;
  v_connecteur boolean := false;
begin
  if uid is null then
    v_acteur := public.acteur_connecteur();
    if v_acteur is null then
      return null;
    end if;
    begin
      uid := nullif(substr(v_acteur, 8), '')::uuid;
    exception when others then
      uid := null;
    end;
    if uid is null or not exists (select 1 from public.profiles p where p.user_id = uid and p.role = 'agency') then
      return null;
    end if;
    v_connecteur := true;
  elsif not public.is_agency() then
    return null;
  end if;
  n := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  o := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  r := coalesce(n, o);
  if tg_op = 'INSERT' then
    v := 'add';
  elsif tg_op = 'DELETE' then
    v := 'delete';
  elsif tg_table_name = 'todos' then
    if coalesce(n->>'status', '') = 'Fait' and coalesce(o->>'status', '') <> 'Fait' then v := 'done';
    elsif coalesce(o->>'status', '') = 'Fait' and coalesce(n->>'status', '') <> 'Fait' then v := 'reopen';
    end if;
  elsif tg_table_name = 'todo_routines' then
    if jsonb_array_length(coalesce(n->'done_log', '[]'::jsonb)) > jsonb_array_length(coalesce(o->'done_log', '[]'::jsonb)) then
      v := 'done';
    end if;
  elsif tg_table_name = 'collabs' then
    if (n->>'status') is distinct from (o->>'status') then v := 'status'; d := n->>'status';
    elsif coalesce((n->>'step')::int, 0) > coalesce((o->>'step')::int, 0) then v := 'step'; d := n->>'step';
    end if;
  elsif tg_table_name = 'events' then
    if coalesce((n->>'deleted')::boolean, false) and not coalesce((o->>'deleted')::boolean, false) then v := 'delete'; end if;
  elsif n ? 'status' and (n->>'status') is distinct from (o->>'status') then
    v := 'status'; d := n->>'status';
  end if;
  if v is null then
    return null;
  end if;
  select coalesce(nullif(trim(p.display_name), ''), split_part(u.email::text, '@', 1))
    into who
    from auth.users u left join public.profiles p on p.user_id = u.id
   where u.id = uid;
  if v_connecteur then
    who := case when v_acteur like 'alfred%' then 'Alfred' else coalesce(nullif(trim(who), ''), 'Quelqu''un') || ' (Claude)' end;
  end if;
  lbl := case tg_table_name
    when 'invoices' then concat_ws(' · ', nullif(r->>'ref', ''), nullif(r->>'party', ''))
    else coalesce(nullif(r->>'text', ''), nullif(r->>'brand', ''), nullif(r->>'name', ''),
                  nullif(r->>'title', ''), nullif(r->>'person', ''), nullif(r->>'email', ''))
  end;
  -- Le connecteur : pushed_at posé d'office, team-notify (appelé par l'app) ne l'envoie jamais.
  insert into public.agency_activity (actor_id, actor_name, verb, entity, label, detail, creator, pushed_at)
  values (uid, left(coalesce(who, 'Quelqu''un'), 40), v, tg_table_name,
          left(coalesce(nullif(lbl, ''), '(sans titre)'), 200), d, r->>'creator',
          case when v_connecteur then now() end);
  return null;
exception when others then
  return null;
end $$;
revoke execute on function public.log_agency_activity() from public, anon, authenticated;

-- Contrôle (une ligne) : attendu « true · 6 · true »
select
  exists (select 1 from information_schema.columns
           where table_schema = 'agent' and table_name = 'evenements' and column_name = 'silencieux') as colonne_ok,
  (select count(*) from pg_trigger
    where not tgisinternal and tgname in ('alfred_mail_recu', 'alfred_dm_recu', 'alfred_journal', 'alfred_lecon', 'alfred_memoire', 'alfred_action_equipe')) as declencheurs,
  position('acteur_connecteur' in pg_get_functiondef('public.log_agency_activity()'::regprocedure)) > 0 as connecteur_note;
