-- TITRE : TTP Suite · Carnet de négociation et profils des interlocuteurs (2026-12-01)
-- ============================================================================
-- Demande de Marc (1er décembre 2026) : rendre Alfred plus fort en négociation et dans la
-- lecture des personnes.
--   • agent.negociations : chaque négociation avec une marque (prix demandé et obtenu,
--     livrables, objections, ce qui a débloqué, qui décidait, issue). Alfred négocie ensuite
--     avec les vrais chiffres de l'agence (outils noter_negociation, negociations). Réservé aux
--     fondateurs : il y a des prix.
--   • agent.profils_contacts : le profil PRO de chaque interlocuteur (style, délai de réponse,
--     qui décide, ce qui le fait avancer, ce qui le bloque). Jamais de vie privée. Interne à
--     l'agence (une table à part : la table contacts est aussi lue par les créateurs pour
--     leurs propres contacts).
-- Rien de destructif. Peut être relancé sans risque.
-- ============================================================================

create table if not exists agent.negociations (
  id            uuid primary key default gen_random_uuid(),
  marque        text not null,
  createur      text,
  collab_id     uuid,
  secteur       text,
  livrables     text,
  prix_demande  numeric,
  prix_obtenu   numeric,
  issue         text not null default 'en_cours' check (issue in ('en_cours', 'gagnee', 'perdue')),
  objections    text,
  deblocage     text,
  decideur      text,
  notes         text,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now()
);
create index if not exists agent_negociations_marque_idx on agent.negociations (lower(marque));
create index if not exists agent_negociations_secteur_idx on agent.negociations (lower(secteur));

create table if not exists agent.profils_contacts (
  id        uuid primary key default gen_random_uuid(),
  email     text not null unique,
  marque    text,
  personne  text,
  style     text,
  delai     text,
  decideur  text,
  leviers   text,
  freins    text,
  notes     text,
  cree_le   timestamptz not null default now(),
  maj_le    timestamptz not null default now()
);
create index if not exists agent_profils_contacts_marque_idx on agent.profils_contacts (lower(marque));

drop trigger if exists agent_negociations_touch on agent.negociations;
create trigger agent_negociations_touch before update on agent.negociations
  for each row execute function agent.touch_maj();
drop trigger if exists agent_profils_contacts_touch on agent.profils_contacts;
create trigger agent_profils_contacts_touch before update on agent.profils_contacts
  for each row execute function agent.touch_maj();

alter table agent.negociations enable row level security;
drop policy if exists negociations_fondateurs on agent.negociations;
create policy negociations_fondateurs on agent.negociations for all to authenticated
  using (public.is_founder()) with check (public.is_founder());

alter table agent.profils_contacts enable row level security;
drop policy if exists profils_contacts_agence on agent.profils_contacts;
create policy profils_contacts_agence on agent.profils_contacts for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

grant select, insert, update, delete on agent.negociations, agent.profils_contacts to authenticated, service_role;
revoke all on agent.negociations, agent.profils_contacts from anon;

-- Contrôle : deux lignes, RLS active.
select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'agent' and c.relname in ('negociations', 'profils_contacts');
