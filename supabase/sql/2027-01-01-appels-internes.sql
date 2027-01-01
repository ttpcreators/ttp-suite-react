-- ============================================================================
-- LES APPELS INTERNES DANS LA PAGE « APPELS » (1er janvier 2027, demande de Marc)
-- ----------------------------------------------------------------------------
-- Un appel entre Marc et Gianni (type « Interne » dans Duo Calls App) se range comme les autres.
-- Seule la liste des types permis change : les droits restent ceux de 2027-01-01-appels.sql, deux comptes seulement.
-- Aucune donnée existante ne change. Relançable sans risque. À lancer après 2027-01-01-appels.sql.
-- ============================================================================
alter table public.appels_resumes drop constraint if exists appels_resumes_type_check;
alter table public.appels_resumes add constraint appels_resumes_type_check check (type in ('createur', 'marque', 'interne'));

-- CONTRÔLE : « interne_permis » doit être à true, « lecteurs » à 2.
select pg_get_constraintdef(oid) like '%interne%' as interne_permis, (select count(*) from public.appels_lecteurs) as lecteurs
from pg_constraint where conname = 'appels_resumes_type_check' and conrelid = 'public.appels_resumes'::regclass;
