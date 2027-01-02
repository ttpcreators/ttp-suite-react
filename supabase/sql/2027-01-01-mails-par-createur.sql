-- ============================================================================
-- 2027-01-01 : mails, réponses et collabs, créateur par créateur
-- ----------------------------------------------------------------------------
-- Demande de Marc : savoir quel créateur intéresse les marques. La file d'envoi ne note presque jamais
-- le créateur (1 888 mails sur 1 917), mais l'objet le nomme : on le lit là, mails déjà partis compris.
-- Compté : une adresse à qui NOUS avons écrit en premier (le premier mail du fil n'est pas un « Re: »),
-- pour proposer ce créateur. Pas compté : le recrutement (« Tes collabs, … », ou une adresse de la base
-- des créateurs), nos propres adresses. Les réponses candidates reviennent avec leur objet et leur extrait :
-- _shared/mailsParCreateur.ts écarte les répondeurs et les réactions.
-- Lecture seule, droits de l'appelant (les règles des tables s'appliquent), relançable sans risque.
-- ============================================================================

create or replace function public.mails_par_createur(p_jours int default 90)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
with borne as (select now() - make_interval(days => least(greatest(coalesce(p_jours, 90), 7), 365)) as depuis),
roster as (
  select name, btrim(regexp_replace(regexp_replace(normalize(lower(name), NFD), '[\u0300-\u036f]', '', 'g'), '[^a-z0-9 -]+', ' ', 'g')) as plie,
         nullif(regexp_replace(lower(coalesce(handle, '')), '[^a-z0-9._]+', '', 'g'), '') as compte
  from creators
),
-- Le prénom seul s'il n'y en a qu'un au roster, sinon le nom entier ; ou le @.
mots as (
  select name, plie,
         '(^|[^a-z0-9@._-])' || case when length(split_part(plie, ' ', 1)) >= 3 and count(*) over (partition by split_part(plie, ' ', 1)) = 1 then split_part(plie, ' ', 1) else plie end || '(?![a-z0-9_@-])'
         || coalesce('|@' || replace(compte, '.', '\.') || '(?![a-z0-9_])', '') as motif
  from roster where plie <> ''
),
partis as (
  select lower(a.contact_email) as adresse, a.thread_id as fil, a.created_at as le,
         regexp_replace(normalize(lower(coalesce(a.subject, '')), NFD), '[\u0300-\u036f]', '', 'g') as objet,
         row_number() over (partition by a.thread_id order by a.created_at) as rang,
         lower(a.contact_email) in (select lower(c.email) from creator_pool c where c.email is not null) as recrue
  from email_activity a, borne
  where a.direction = 'out' and a.created_at >= borne.depuis and a.thread_id is not null and a.contact_email is not null
    and lower(a.contact_email) not like '%@ttpcreators.pro'
),
fils as (
  select p.fil, min(p.le) as le, count(distinct p.le) as mails, max(p.objet) filter (where p.rang = 1) as objet, array_agg(distinct p.adresse) as adresses, bool_or(p.recrue) as recrue
  from partis p group by p.fil
),
prospection as (
  select f.* from fils f
  where f.objet !~ '^\s*(re|rép|rep|tr|fwd?|fw|aw)\s*:'
    and f.objet !~ '^\s*(tes|ton|ta|vos|your) (collab|partenariat|video|compte|contenu|reel|post)'
    and not f.recrue
    and not exists (select 1 from email_activity i where i.thread_id = f.fil and i.direction = 'in' and i.created_at < f.le)
),
proposes as (select m.name, p.* from prospection p join mots m on p.objet ~ m.motif),
contacts_par as (
  select name, adresses[1] as adresse, min(le) as le, sum(mails) as mails, array_agg(fil) as fils
  from proposes group by name, adresses[1]
),
recues as (
  select c.name, c.adresse, jsonb_agg(jsonb_build_object('objet', i.subject, 'extrait', left(i.snippet, 220), 'de', i.contact_email, 'le', i.created_at) order by i.created_at) as messages
  from contacts_par c
  join email_activity i on i.thread_id = any (c.fils) and i.direction = 'in' and i.created_at > c.le
   and i.source is distinct from 'inbox-rebond' and i.source is distinct from 'inbox-douteux'
  group by c.name, c.adresse
)
select jsonb_build_object(
  'depuis', (select depuis from borne),
  'sans_nom', (select count(*) from prospection p where not exists (select 1 from mots m where p.objet ~ m.motif)),
  'createurs', coalesce((
    select jsonb_agg(jsonb_build_object(
      'nom', m.name,
      'contacts', coalesce((select jsonb_agg(jsonb_build_object('a', c.adresse, 'le', c.le, 'mails', c.mails, 'recus', r.messages) order by c.le)
                            from contacts_par c left join recues r on r.name = c.name and r.adresse = c.adresse where c.name = m.name), '[]'::jsonb),
      'collabs', (select count(*) from collabs k, borne where k.created_at >= borne.depuis and position(m.plie in regexp_replace(normalize(lower(coalesce(k.creator, '')), NFD), '[\u0300-\u036f]', '', 'g')) > 0),
      'discussions', (select count(*) from prospects d where d.collab_id is null and d.stage ~* 'n.gociation' and position(m.plie in regexp_replace(normalize(lower(coalesce(d.creator, '')), NFD), '[\u0300-\u036f]', '', 'g')) > 0)
    ) order by m.name) from mots m), '[]'::jsonb)
);
$$;

revoke all on function public.mails_par_createur(int) from public, anon;
grant execute on function public.mails_par_createur(int) to authenticated, service_role;

-- Contrôle attendu : false (anon fermé) · true (connectés, avec les règles des tables) · false (droits de l'appelant).
select has_function_privilege('anon', 'public.mails_par_createur(int)', 'execute') as anon,
       has_function_privilege('authenticated', 'public.mails_par_createur(int)', 'execute') as connectes,
       (select prosecdef from pg_proc where oid = 'public.mails_par_createur(int)'::regprocedure) as droits_proprio;
