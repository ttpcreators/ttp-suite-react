-- TITRE : TTP Suite · stockage « transferts » pour les fichiers lourds d'Alfred (2026-12-01)
-- Demande de Marc : Alfred doit pouvoir transmettre une vidéo ou un document « peu importe le
-- poids ». Jusqu'à 25 Mo, le stockage « documents » suffit ; au delà, ce stockage privé, jusqu'à
-- 5 Go par fichier. Aucune règle d'accès : seul le serveur (alfred-pont, clé de service) y dépose
-- et crée les liens de téléchargement signés (30 jours). Personne ne le lit depuis l'app.
-- À faire AUSSI dans le tableau de bord Supabase (Storage › Settings) : monter la « Global file
-- size limit » à 5 GB (le plan Pro le permet), sinon les fichiers de plus de 50 Mo sont refusés.
-- Relançable sans risque.

insert into storage.buckets (id, name, public, file_size_limit)
  values ('transferts', 'transferts', false, 5368709120)
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Contrôle : une ligne, privée, 5 Go.
select id, public, file_size_limit from storage.buckets where id = 'transferts';
