# Vitesse de l'app

Demande de Marc du 22/12/2026 : rendre toute l'app rapide. Mesures d'abord, corrections ensuite.

## Ce qui ralentissait

| Cause | Mesure | Correction |
|---|---|---|
| React garde l'écran de chargement 300 ms à la première ouverture d'une page, même déjà téléchargée | environ 330 ms par page | pages principales préparées en silence après l'accueil (`prechargePages.ts`) et affichées sans écran de chargement (`preparerPage`, `appUpdate.ts`) : environ 25 ms |
| Au lancement, la cloche relisait tout le bloc commun, le prénom et les visites étaient lus deux fois | 4 demandes de trop | lectures partagées (`refreshAppState(5_000)`, `team.ts`, `navSeen.ts`) |
| Règles d'accès de la base recalculées pour chaque ligne | tâches : 52 ms | `2026-12-22-regles-acces-rapides.sql` : 0,7 ms, mêmes droits |
| Anciennes copies restées dans le bloc commun, relu au lancement puis toutes les 20 s | 1,1 Mo, dont 1 Mo en trop | `2026-12-20-blob-decoupe-nettoyage.sql` (prévu depuis le 13/12) |

## Lancé sur la base le 22/12/2026, sur le « oui » de Marc

1. `supabase/sql/2026-12-22-regles-acces-rapides.sql` : fait, plus aucune règle lente.
2. `supabase/sql/2026-12-20-blob-decoupe-nettoyage.sql` : fait, sauvegarde contrôlée juste avant, aucune ancienne copie
   restante. Conditions vérifiées le
   22/12 : `ttp-mcp`, `ig-sourcing` et `monthly-backup` remis en ligne après le 13/12.

## À lancer sur la base, après le « oui » de Marc

`supabase/sql/2026-12-25-radar-rapide.sql` : le radar à marques (75 000 marques) dépassait la limite de 8 secondes.
Mesures du 25/12 : marques chaudes 6 à 9 s, recherche d'une marque par son nom 4,5 s, tour de vérification de chaque
heure 6 s et plus. Quatre index et une condition de plus dans la fonction, même résultat vérifié (0 différence sur
68 365 marques). Durées à remesurer juste après.

## Ajouter une page à la préparation

Donner une clé à son `lazyImport` dans `src/App.tsx`, puis l'ajouter à `PAGES` dans
`src/lib/prechargePages.ts`. Seulement les pages ouvertes tous les jours.
