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
