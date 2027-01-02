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

## Lancé sur la base le 25/12/2026, sur le « oui » de Marc

`supabase/sql/2026-12-25-radar-rapide.sql` : le radar à marques (75 000 marques) dépassait la limite de 8 secondes.
Quatre index et une condition de plus dans la fonction ; même résultat avant et après. `ttp-mcp` remis en ligne le même jour.

| Lecture | Avant | Après |
|---|---|---|
| Marques chaudes (30 jours) | 6 à 9 s | 0,6 s (4 s au tout premier appel, sur 7 jours) |
| Recherche d'une marque par son nom | 4,5 s | 0,01 s |
| Tour de vérification de chaque heure, « au moins 10 posts » | 5,9 s | 0,14 s |

Les durées bougent beaucoup avec la charge de la base : pour comparer, regarder aussi le nombre de blocs lus
(`explain (analyze, buffers)`), passé de 58 000 à 11 300 pour les marques chaudes.

## Alfred et Claude (connecteur `ttp-mcp`), 2 janvier 2027

La base est à Londres. Une fonction tourne près de celui qui l'appelle : claude.ai appelle depuis les États-Unis,
Alfred depuis Zurich. Une petite lecture de la base coûte 111 ms des États-Unis, 39 ms de Zurich, 26 ms de Londres,
et un outil en fait de 5 à 35.

| Région (24 heures avant la correction) | Appels | Médian | 9 sur 10 sous | Plus de 6 s |
|---|---|---|---|---|
| États-Unis (`us-east-1`) | 3 171 | 1,9 s | 5,1 s | 235 |
| Zurich (`eu-central-2`) | 1 440 | 0,6 s | 2,4 s | 29 |

Corrections :

- **Réglages** (`_shared/appState.ts`) : chaque outil relisait 1,3 Mo, dont 1,2 Mo d'historiques qui ne servent qu'à
  quatre outils. `readAppState(sb)` ne les lit plus ; un outil qui en a besoin les demande
  (`readAppState(sb, ["poolTracking"])`). Les lire sans les avoir demandés est une erreur, pas une liste vide.
- **Relais** (`ttp-mcp/relais.ts`) : servi hors d'Europe, un appel passe aussitôt à la même fonction à Londres.
  Essai avec deux serveurs locaux et les mêmes délais : carnet de contacts 1,18 s puis 0,39 s, exclusivités 0,92 s puis
  0,33 s. Une écriture n'est jamais refaite dans le doute.
- **Lectures ensemble** (`_shared/enAvance.ts`) : un brouillon faisait 35 lectures l'une après l'autre. `enAvance(requête)`
  la fait partir tout de suite ; elle s'attend là où elle sert, et les refus gardent leur ordre. `toutLire(…, 4)` demande
  quatre pages à la fois. Avec 39 ms par lecture et 180 ms par appel à Gmail : un brouillon 2,8 s puis 1,3 s, un dossier
  0,41 s puis 0,25 s, une exclusivité 0,29 s puis 0,17 s, le carnet 0,34 s puis 0,14 s.
- **Journal des appels** : deux index (`2027-01-02-journal-appels-rapide.sql`). Sur une base locale de 96 000 lignes :
  la recherche d'un mail déjà parti passe de 43 à 88 ms à 5 ms, celle d'une connexion de 15 à 52 ms à 0,5 ms.

Un appel de plus de 5 secondes laisse une ligne « ttp-mcp lent : <outil>, <durée> » dans Supabase › Functions ›
`ttp-mcp` › Logs, sans ce qui était demandé.

Pour refaire la mesure : Supabase › Logs (24 heures au plus). Un appel relayé y compte deux fois, une par région ; le
nombre d'appels se compte dans `mcp_log`.

```sql
select log_attributes['response.headers.x_sb_edge_region'] as region, count(*) as appels,
  round(quantile(0.5)(toFloat64OrZero(log_attributes['execution_time_ms']))) as median_ms,
  round(quantile(0.9)(toFloat64OrZero(log_attributes['execution_time_ms']))) as p90_ms,
  countIf(toFloat64OrZero(log_attributes['execution_time_ms']) > 6000) as plus_de_6s
from logs
where source = 'function_edge_logs' and log_attributes['request.pathname'] = '/functions/v1/ttp-mcp'
  and log_attributes['request.method'] = 'POST'
group by region order by appels desc
```

## Ajouter une page à la préparation

Donner une clé à son `lazyImport` dans `src/App.tsx`, puis l'ajouter à `PAGES` dans
`src/lib/prechargePages.ts`. Seulement les pages ouvertes tous les jours.
