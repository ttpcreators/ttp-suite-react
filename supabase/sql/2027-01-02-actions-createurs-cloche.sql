-- ============================================================================
-- TOUT CE QU'UN CRÉATEUR FAIT ARRIVE DANS LA CLOCHE DE L'AGENCE (Marc, 2 janvier 2027 :
-- « que même si un créateur met un truc, que toutes les informations s'échangent bien »)
-- ----------------------------------------------------------------------------
-- Tâches, idées, briefs, documents et infos laissaient déjà une trace dans `activity_events`.
-- Il manquait : un rendez-vous déplacé ou annulé, un cadeau, un contact, un post publié et ses
-- chiffres, la cadence du mois. Si la notification du téléphone était coupée, personne ne le voyait.
--
-- Ces traces sont posées déjà « lues » : elles ne gonflent pas les pastilles du menu, et la
-- cloche les garde 7 jours (src/lib/clocheCreateurs.ts). Rien n'est noté quand c'est l'agence qui
-- agit. Jamais un montant. Une trace qui échoue ne bloque jamais l'écriture.
-- L'app marche avec ou sans ce fichier. Relançable sans risque.
-- ============================================================================

alter table public.activity_events drop constraint if exists activity_events_object_type_check;
alter table public.activity_events add constraint activity_events_object_type_check
  check (object_type in ('todo', 'idea', 'brief', 'mail', 'document', 'creator', 'event', 'gift', 'contact', 'post', 'roadmap'));

-- Une tâche : un fichier déposé par le créateur se voit aussi (« file »).
create or replace function public.todos_activity() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor text; who text; j jsonb; o jsonb; names text[]; nm text; sub text; title text;
  changes text[][] := '{}';
  i int;
  agence boolean; pour_toi boolean; devient_demandee boolean;
  anciens text[]; ajoutes text[] := '{}';
begin
  begin
    -- Tâche de l'étape d'une collab, créée par la base : rien à signaler.
    if pg_trigger_depth() > 1 and coalesce(current_setting('ttp.auto_step', true), '') = '1' then
      return new;
    end if;
    actor := public.activity_actor();
    if actor is null then return new; end if;
    who := public.activity_actor_name();
    j := to_jsonb(new);
    o := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
    agence := (j->>'source') is not distinct from 'agency';
    -- « Pour toi » : sa propre tâche, ou une tâche que l'agence lui demande (toujours visible).
    pour_toi := not agence or coalesce((j->>'pour_createur')::boolean, false);
    -- Tâche interne, ou seulement suivie par l'agence : rien pour le créateur.
    if actor = 'agency' and not pour_toi then return new; end if;
    devient_demandee := tg_op = 'UPDATE' and agence
      and coalesce((j->>'visible_createur')::boolean, false) and coalesce((j->>'pour_createur')::boolean, false)
      and not (coalesce((o->>'visible_createur')::boolean, false) and coalesce((o->>'pour_createur')::boolean, false));
    title := left(coalesce(j->>'text', ''), 120);
    select coalesce(array_agg(btrim(x)) filter (where btrim(x) <> ''), '{}') into names
      from jsonb_array_elements_text(case when jsonb_typeof(j->'creators') = 'array' and jsonb_array_length(j->'creators') > 0
                                          then j->'creators' else jsonb_build_array(coalesce(j->>'creator', '')) end) x;
    if coalesce(array_length(names, 1), 0) = 0 then return new; end if;

    -- Créateur ajouté par l'agence à une tâche « Pour toi » qui existait déjà : « nouveau »
    -- pour lui seul (elle arrive dans sa liste) ; les autres gardent les repères habituels.
    if tg_op = 'UPDATE' and actor = 'agency' and not devient_demandee then
      select coalesce(array_agg(lower(btrim(x))), '{}') into anciens
        from jsonb_array_elements_text(case when jsonb_typeof(o->'creators') = 'array' and jsonb_array_length(o->'creators') > 0
                                            then o->'creators' else jsonb_build_array(coalesce(o->>'creator', '')) end) x;
      foreach nm in array names loop
        if not (lower(nm) = any (anciens)) then
          perform public.log_activity_event('creator', nm, 'todo', new.id::text, title, 'new', who, title);
          ajoutes := ajoutes || nm;
        end if;
      end loop;
      names := array(select n from unnest(names) n where not (n = any (ajoutes)));
    end if;

    if tg_op = 'INSERT' or devient_demandee then
      changes := array[array['new', title]];
    else
      if (j->>'text') is distinct from (o->>'text') and coalesce(j->>'text', '') <> '' then
        changes := changes || array[array['text', j->>'text']];
      end if;
      if (j->>'descr') is distinct from (o->>'descr') and coalesce(btrim(j->>'descr'), '') <> '' then
        changes := changes || array[array['description', j->>'descr']];
      end if;
      sub := public.activity_new_subtask(o->'subtasks', j->'subtasks');
      if sub is not null then changes := changes || array[array['subtask', sub]]; end if;
      if (j->>'progress') is distinct from (o->>'progress') and length(coalesce(j->>'progress', '')) > length(coalesce(o->>'progress', '')) then
        changes := changes || array[array['progress', public.activity_last_line(j->>'progress')]];
      end if;
      -- Le créateur termine une tâche de l'agence : l'agence le voit (« Terminée »).
      if actor = 'creator' and agence
         and coalesce((j->>'done')::boolean, false) and not coalesce((o->>'done')::boolean, false) then
        changes := changes || array[array['done', title]];
      end if;
      -- Le créateur dépose un fichier sur une tâche.
      if actor = 'creator'
         and (case when jsonb_typeof(j->'attachments') = 'array' then jsonb_array_length(j->'attachments') else 0 end)
           > (case when jsonb_typeof(o->'attachments') = 'array' then jsonb_array_length(o->'attachments') else 0 end) then
        changes := changes || array[array['file', title]];
      end if;
    end if;
    if coalesce(array_length(changes, 1), 0) = 0 then return new; end if;

    for i in 1 .. array_length(changes, 1) loop
      if actor = 'agency' then
        foreach nm in array names loop
          perform public.log_activity_event('creator', nm, 'todo', new.id::text, title, changes[i][1], who, changes[i][2]);
        end loop;
      else
        perform public.log_activity_event('agency', public.my_creator(), 'todo', new.id::text, title, changes[i][1], who, changes[i][2]);
      end if;
    end loop;
  exception when others then
    null; -- jamais bloquant
  end;
  return new;
end $$;

-- Un brief : seulement ce que le créateur change lui-même. Le lien d'un post fait avancer la collab, puis le brief :
-- sans ce garde (pg_trigger_depth), la cloche disait « Du nouveau sur un brief » que personne n'avait touché.
create or replace function public.briefs_activity() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor text; who text; j jsonb; o jsonb; nm text; title text; changed boolean;
begin
  begin
    actor := public.activity_actor();
    if actor is null then return new; end if;
    who := public.activity_actor_name();
    j := to_jsonb(new);
    o := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
    nm := btrim(coalesce(j->>'creator', ''));
    if nm = '' then return new; end if;
    if actor = 'creator' then nm := public.my_creator(); end if;
    title := left(coalesce(nullif(j->>'brand', ''), 'Brief'), 120);
    if tg_op = 'INSERT' then
      if actor = 'agency' then
        perform public.log_activity_event('creator', nm, 'brief', new.id::text, title, 'new', who, j->>'deliverables');
      end if;
      return new;
    end if;
    if actor = 'agency' then
      changed := (j->'consignes') is distinct from (o->'consignes') or (j->'deliverables') is distinct from (o->'deliverables')
              or (j->'due') is distinct from (o->'due') or (j->'resume') is distinct from (o->'resume') or (j->'pdf') is distinct from (o->'pdf');
      if changed then
        perform public.log_activity_event('creator', nm, 'brief', new.id::text, title, 'update', who, j->>'deliverables');
      end if;
    elsif pg_trigger_depth() = 1 and (j - 'updated_at') is distinct from (o - 'updated_at') then
      perform public.log_activity_event('agency', nm, 'brief', new.id::text, title, 'update', who, j->>'status');
    end if;
  exception when others then
    null;
  end;
  return new;
end $$;

create or replace function public.action_createur_cloche() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n jsonb; o jsonb; v_nom text; v_type text; v_id text; v_titre text; v_quoi text; v_detail text; v_trace uuid;
begin
  begin
    if public.activity_actor() is distinct from 'creator' then return null; end if;
    v_nom := public.my_creator();
    n := to_jsonb(new);
    o := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
    v_id := n->>'id';
    v_quoi := case when tg_op = 'INSERT' then 'new' else 'update' end;

    if tg_table_name = 'events' then
      if tg_op = 'INSERT' then return null; end if; -- un nouveau rendez-vous a déjà sa ligne
      v_type := 'event';
      v_titre := n->>'title';
      if coalesce((n->>'deleted')::boolean, false) and not coalesce((o->>'deleted')::boolean, false) then
        v_quoi := 'deleted';
      elsif (n->'date', n->'time', n->'title', n->'description') is not distinct from (o->'date', o->'time', o->'title', o->'description') then
        return null;
      end if;
      v_detail := concat_ws(' à ', to_char(nullif(n->>'date', '')::date, 'DD/MM'), nullif(nullif(n->>'time', ''), '—'));
    elsif tg_table_name = 'gifting' then
      if tg_op = 'UPDATE' then
        if (n->>'status') is not distinct from (o->>'status') then return null; end if;
        v_quoi := 'status';
      end if;
      v_type := 'gift';
      v_titre := coalesce(nullif(btrim(n->>'brand'), ''), n->>'product');
      v_detail := n->>'status';
    elsif tg_table_name = 'contacts' then
      if tg_op = 'UPDATE' and (n->'brand', n->'person', n->'role', n->'email', n->'phone') is not distinct from (o->'brand', o->'person', o->'role', o->'email', o->'phone') then
        return null;
      end if;
      v_type := 'contact';
      v_titre := n->>'brand';
    elsif tg_table_name = 'collab_posts' then
      if (n->>'stats_at') is not null and (n->>'stats_at') is distinct from (o->>'stats_at') then
        v_quoi := 'stats';
      elsif tg_op = 'UPDATE' then
        return null;
      end if;
      v_type := 'post';
      v_id := n->>'collab_id';
      select c.brand into v_titre from public.collabs c where c.id::text = v_id;
    elsif tg_table_name = 'creator_roadmap' then
      if (n->'self_cadence') is not distinct from (o->'self_cadence') then return null; end if;
      v_type := 'roadmap';
      select c.id::text into v_id from public.creators c where c.name = v_nom limit 1;
    end if;
    if v_type is null or coalesce(v_id, '') = '' or coalesce(v_nom, '') = '' then return null; end if;

    -- Le même changement du même objet, à moins de 10 minutes : une seule trace.
    select e.id into v_trace from public.activity_events e
     where e.target = 'agency' and e.object_type = v_type and e.object_id = v_id and e.what = v_quoi
       and e.updated_at > now() - interval '10 minutes'
     order by e.updated_at desc limit 1;
    if v_trace is not null then
      update public.activity_events set updated_at = now(), count = count + 1, object_title = left(v_titre, 120), excerpt = left(v_detail, 200)
       where id = v_trace;
    else
      insert into public.activity_events (target, creator, object_type, object_id, object_title, what, actor, excerpt, read_at)
      values ('agency', v_nom, v_type, v_id, left(v_titre, 120), v_quoi, left(public.activity_actor_name(), 60), left(v_detail, 200), now());
    end if;
  exception when others then
    null; -- jamais bloquant
  end;
  return null;
end $$;
revoke all on function public.action_createur_cloche() from public, anon, authenticated;

drop trigger if exists action_createur_cloche on public.events;
create trigger action_createur_cloche after update on public.events
  for each row execute function public.action_createur_cloche();
drop trigger if exists action_createur_cloche on public.gifting;
create trigger action_createur_cloche after insert or update on public.gifting
  for each row execute function public.action_createur_cloche();
drop trigger if exists action_createur_cloche on public.contacts;
create trigger action_createur_cloche after insert or update on public.contacts
  for each row execute function public.action_createur_cloche();
drop trigger if exists action_createur_cloche on public.collab_posts;
create trigger action_createur_cloche after insert or update on public.collab_posts
  for each row execute function public.action_createur_cloche();
drop trigger if exists action_createur_cloche on public.creator_roadmap;
create trigger action_createur_cloche after insert or update on public.creator_roadmap
  for each row execute function public.action_createur_cloche();

-- Contrôle : 5 lignes attendues.
select tgrelid::regclass as sur, tgenabled as actif from pg_trigger where tgname = 'action_createur_cloche' order by 1;
