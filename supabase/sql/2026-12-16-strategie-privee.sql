-- TITRE : TTP Suite · Stratégie de l'agence rangée hors du dépôt public (2026-12-16)
-- ============================================================================
-- Le texte de la stratégie (dossiers en cours, montants, objectifs) était écrit en clair dans
-- supabase/functions/_shared/strategie.ts, donc lisible par tous sur GitHub. Il vit maintenant
-- ici, réservé aux fondateurs et au serveur (outils `strategie` et `methode_tarif`).
--   • id « strategie » : le texte complet, avec des repères {{…}} remplis à la lecture
--     (jour, temps forts, règles : _shared/strategie.ts) ;
--   • id « regles » : les règles de prix et d'offre.
-- Le contenu n'est JAMAIS dans ce fichier : il est copié à part, sur le oui de Marc.
-- À lancer et à remplir AVANT de déployer ttp-mcp. Rien de destructif, peut être relancé.
-- ============================================================================

create table if not exists agent.strategie (
  id      text primary key check (id in ('strategie', 'regles')),
  texte   text not null check (length(btrim(texte)) > 0),
  version date not null,
  maj_le  timestamptz not null default now()
);

drop trigger if exists agent_strategie_touch on agent.strategie;
create trigger agent_strategie_touch before update on agent.strategie
  for each row execute function agent.touch_maj();

alter table agent.strategie enable row level security;
drop policy if exists strategie_fondateurs on agent.strategie;
create policy strategie_fondateurs on agent.strategie for all to authenticated
  using (public.is_founder()) with check (public.is_founder());

revoke all on agent.strategie from anon, public;
grant select, insert, update on agent.strategie to authenticated, service_role;

-- Contrôle : RLS active, une règle, aucun droit pour anon.
select c.relrowsecurity as rls,
       (select count(*) from pg_policies p where p.schemaname = 'agent' and p.tablename = 'strategie') as regles,
       has_table_privilege('anon', 'agent.strategie', 'select') as anon_peut_lire
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'agent' and c.relname = 'strategie';
