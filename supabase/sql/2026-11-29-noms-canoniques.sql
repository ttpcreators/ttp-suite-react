-- ============================================================================
-- 2026-11-29 · Noms de créateurs : la base les remet comme le compte (casse, accents, espaces)
-- Titre Supabase : « Noms canoniques »
-- ----------------------------------------------------------------------------
-- Pourquoi : l'espace d'un créateur filtre par nom EXACT (règles `creator = my_creator()`,
-- my_creator() = profiles.creator_name du compte connecté). Une idée, une tâche, un brief,
-- une collab ou une facture qui porte son nom écrit autrement (MAJUSCULES, accent, espace en
-- trop) lui reste invisible. Le contrôle quotidien le signale (règle nom_sans_compte,
-- _shared/controleCreateurs.ts) ; décision de Marc du 29/11 : les noms doivent se reconnaître
-- sans renommer à la main. Les règles RLS ne changent pas.
--
-- Quoi :
--   1) pli_nom(texte) : le nom plié, minuscules, sans accents, ponctuation et espaces
--      ramenées à une seule espace. Miroir exact de foldName (_shared/exclusivites.ts).
--   2) nom_createur_canonique(texte) : le nom exact du compte créateur (profiles, rôle
--      creator) qui a le même pli, sinon le texte tel quel. Rien ne change si plusieurs noms
--      ont ce pli : deux comptes, ou un compte et une fiche du roster (creators.name) écrite
--      autrement, qui peut être une autre personne. Dans le doute : le texte d'origine.
--      Miroir TypeScript testé : nomCanonique (_shared/controleCreateurs.ts).
--   3) Déclencheur zz_creator_nom_canonique, BEFORE INSERT OR UPDATE, sur todos (creator et
--      creators[]), ideas, briefs, collabs, invoices (BROUILLONS seulement), collab_posts,
--      contacts, gifting, messages, documents. Nom en « zz_ » : il passe APRÈS les gardes
--      (todos_a_creators_guard, todos_b_creators_sync, collab_posts_guard, briefs_creator_guard),
--      sur la valeur qu'elles ont retenue. Il ne casse jamais une écriture : en cas d'erreur, la
--      valeur reçue reste.
--   4) Reprise unique de l'existant (générique, aucun nom écrit ici), mêmes tables, factures
--      en brouillon seulement.
--
-- Factures : une facture émise (statut autre que « brouillon ») n'est jamais touchée, ni par
-- le déclencheur ni par la reprise. Son nom s'imprime sur le PDF (« Créateur : … » et, en
-- mandat, le vendeur et la mention de mandat), qui est refait depuis la ligne à chaque
-- ouverture : changer ses accents changerait le document émis. Il n'existe pas de verrou en
-- base sur les factures émises (seulement invoices_no_delete) : la règle est donc portée ici.
-- Le contrôle continue de signaler une facture émise mal écrite (« Facture émise »).
--
-- Sécurité : un créateur connecté ne peut rien s'attribuer par ce biais. Le nom canonique a
-- toujours le même pli que le nom reçu, et les règles WITH CHECK (`creator = my_creator()`)
-- sont vérifiées APRÈS les déclencheurs BEFORE : écrire le nom d'un autre créateur, même en
-- minuscules, donne le nom exact de cet autre compte, refusé comme avant. Sur une mise à jour
-- par un créateur, les gardes remettent d'abord creator / creators d'avant, puis ce
-- déclencheur les remet seulement à leur forme canonique. Les deux fonctions sont SECURITY
-- DEFINER (lire tous les comptes malgré la RLS de profiles), search_path fixé, et
-- nom_createur_canonique n'est appelable par aucun rôle client (sinon on pourrait sonder
-- quels noms ont un compte).
--
-- Pas touchées (clé primaire = nom, ou liste de noms) : creator_roadmap, creator_mail_*,
-- events.who, activity_events (repères, écrits par la base à partir des lignes ci-dessus).
--
-- L'app marche avant et après ce SQL (aucun changement côté app).
-- Contrôle : la requête à la fin. Attendu : 10 · 0 · false · true
-- Relançable sans risque (create or replace, drop trigger if exists, reprise idempotente).
-- Replié dans SETUP.sql (fonctions et déclencheurs ; la reprise reste ici).
-- ============================================================================

-- 1) Pli d'un nom (miroir de foldName) -----------------------------------------------------
create or replace function public.pli_nom(p_nom text) returns text
  language sql immutable parallel safe set search_path = public, pg_temp as $$
  select btrim(regexp_replace(
           lower(translate(regexp_replace(normalize(coalesce(p_nom, ''), NFD), '[̀-ͯ]', '', 'g'), '’‘', '''''')),
           '[^a-z0-9'']+', ' ', 'g'));
$$;

-- 2) Nom canonique ---------------------------------------------------------------------------
create or replace function public.nom_createur_canonique(p_nom text) returns text
  language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  k text;
  noms text[];
begin
  if p_nom is null or btrim(p_nom) = '' then
    return p_nom;
  end if;
  -- Déjà le nom exact d'un compte : le cas courant, rien à faire.
  if exists (select 1 from public.profiles p where p.role = 'creator' and p.creator_name = p_nom) then
    return p_nom;
  end if;
  k := public.pli_nom(p_nom);
  if k = '' then
    return p_nom;
  end if;
  select array_agg(distinct x.n) into noms
    from (select p.creator_name as n from public.profiles p where p.role = 'creator' and p.creator_name is not null
          union
          select c.name from public.creators c where c.name is not null) x
   where public.pli_nom(x.n) = k;
  -- Un seul nom porte ce pli, et c'est un compte : c'est lui. Sinon (aucun, plusieurs, ou
  -- seulement une fiche sans compte) : le texte reçu.
  if cardinality(noms) = 1
     and exists (select 1 from public.profiles p where p.role = 'creator' and p.creator_name = noms[1]) then
    return noms[1];
  end if;
  return p_nom;
exception when others then
  return p_nom;
end $$;
revoke execute on function public.nom_createur_canonique(text) from public, anon, authenticated;

-- 3) Déclencheur -----------------------------------------------------------------------------
create or replace function public.creator_nom_canonique() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_creator text;
  v_creators text[];
begin
  begin
    -- Facture : seulement un brouillon (une facture émise garde son nom tel qu'imprimé).
    if tg_table_name = 'invoices' then
      if new.status is distinct from 'brouillon' then
        return new;
      end if;
    end if;
    v_creator := public.nom_createur_canonique(new.creator);
    if tg_table_name = 'todos' then
      v_creators := new.creators;
      if new.creators is not null then
        -- Chaque nom remis comme le compte, sans doublon, dans l'ordre (le 1er reste le
        -- créateur principal, comme todos_creators_sync).
        select coalesce(array_agg(y.n order by y.pos), '{}'::text[]) into v_creators
          from (select distinct on (x.n) x.n, x.pos
                  from (select public.nom_createur_canonique(u.n) as n, u.pos
                          from unnest(new.creators) with ordinality as u(n, pos)) x
                 order by x.n, x.pos) y;
      end if;
      new.creators := v_creators;
    end if;
    new.creator := v_creator;
  exception when others then
    null; -- jamais bloquant : la valeur reçue reste
  end;
  return new;
end $$;
revoke execute on function public.creator_nom_canonique() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['todos', 'ideas', 'briefs', 'collabs', 'invoices', 'collab_posts',
                           'contacts', 'gifting', 'messages', 'documents'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists zz_creator_nom_canonique on public.%I', t);
      execute format('create trigger zz_creator_nom_canonique before insert or update on public.%I '
                     'for each row execute function public.creator_nom_canonique()', t);
    end if;
  end loop;
end $$;

-- 4) Reprise unique de l'existant ------------------------------------------------------------
-- Seules les lignes dont un nom change sont réécrites (le déclencheur ci-dessus fait le même
-- calcul). Lancée dans le SQL Editor, sans compte connecté : les journaux et repères
-- (log_agency_activity, *_activity) ne se déclenchent pas.
update public.ideas        set creator = public.nom_createur_canonique(creator) where creator is distinct from public.nom_createur_canonique(creator);
update public.briefs       set creator = public.nom_createur_canonique(creator) where creator is distinct from public.nom_createur_canonique(creator);
update public.collabs      set creator = public.nom_createur_canonique(creator) where creator is distinct from public.nom_createur_canonique(creator);
update public.collab_posts set creator = public.nom_createur_canonique(creator) where creator is distinct from public.nom_createur_canonique(creator);
update public.contacts     set creator = public.nom_createur_canonique(creator) where creator is distinct from public.nom_createur_canonique(creator);
update public.gifting      set creator = public.nom_createur_canonique(creator) where creator is distinct from public.nom_createur_canonique(creator);
update public.messages     set creator = public.nom_createur_canonique(creator) where creator is distinct from public.nom_createur_canonique(creator);
update public.documents    set creator = public.nom_createur_canonique(creator) where creator is distinct from public.nom_createur_canonique(creator);
-- Factures : brouillons seulement.
update public.invoices     set creator = public.nom_createur_canonique(creator)
 where status = 'brouillon' and creator is distinct from public.nom_createur_canonique(creator);
-- Tâches : creator et creators[] (le déclencheur refait la liste sans doublon).
update public.todos t set creator = t.creator, creators = t.creators
 where exists (select 1 from unnest(coalesce(t.creators, '{}'::text[]) || t.creator) u(n)
                where u.n is distinct from public.nom_createur_canonique(u.n));

-- Contrôle (une ligne). Attendu : 10 · 0 · false · true
--   declencheurs        : 10 tables couvertes ;
--   noms_a_corriger     : noms qui ne sont toujours pas comme leur compte (factures émises
--                         exclues ; un nom ambigu n'est pas compté, il n'a pas de forme unique) ;
--   sondage_possible    : un compte client peut-il appeler nom_createur_canonique ? (false) ;
--   factures_emises_ok  : aucune facture émise n'a changé de nom ici (toujours true : la
--                         reprise ne les touche pas ; leurs noms mal écrits restent signalés
--                         par le contrôle quotidien).
select
  (select count(*) from pg_trigger where tgname = 'zz_creator_nom_canonique' and not tgisinternal) as declencheurs,
  (select count(*) from (
     select creator as n from public.ideas union all
     select creator from public.briefs union all
     select creator from public.collabs union all
     select creator from public.collab_posts union all
     select creator from public.contacts union all
     select creator from public.gifting union all
     select creator from public.messages union all
     select creator from public.documents union all
     select creator from public.invoices where status = 'brouillon' union all
     select creator from public.todos union all
     select unnest(creators) from public.todos) v
    where v.n is distinct from public.nom_createur_canonique(v.n)) as noms_a_corriger,
  has_function_privilege('authenticated', 'public.nom_createur_canonique(text)', 'execute') as sondage_possible,
  true as factures_emises_ok;

-- Essai annulé (facultatif, compte de test ZZZ seulement : remplacer les deux marqueurs).
-- Attendu : la première ligne lue porte le nom exact du compte de test (insertion en
-- minuscules acceptée) ; la seconde insertion, au nom d'un autre compte écrit en minuscules,
-- est refusée (row-level security), comme avant ce SQL.
-- begin;
--   set local role authenticated;
--   select set_config('request.jwt.claims', '{"sub":"<uuid du compte de test ZZZ>","role":"authenticated"}', true);
--   insert into public.ideas (text, creator) values ('essai noms canoniques', lower(public.my_creator()));
--   select creator = public.my_creator() as nom_du_compte from public.ideas where text = 'essai noms canoniques';
--   insert into public.ideas (text, creator) values ('essai autre compte', lower('<nom d''un autre compte>'));
-- rollback;
