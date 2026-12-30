# Connecter Muse à TTP Suite, à côté d'Alfred

Demande de Marc, 30 décembre 2026 : « connecter mon Muse en plus d'Alfred, donc que ça puisse bosser
en symbiose ». Muse est l'agent de Meta. Il passe par le même connecteur que Claude et Alfred
(`ttp-mcp`), avec une clé au lieu de la page d'accord.

## Le brancher (fondateur, une fois)

1. Dans l'app : Paramètres › Assistants IA › « Relier Muse ».
2. « Copier le message », puis le coller dans la discussion avec Muse. Il lui demande d'ajouter un
   connecteur et ouvre une fenêtre pour la clé.
3. « Copier la clé », puis la coller dans cette fenêtre. Jamais dans la discussion.

La clé ne s'affiche qu'une fois. Une nouvelle clé coupe l'ancienne. Pour l'arrêter : Paramètres ›
Connexions Claude › Couper l'accès.

## Ce qu'il peut faire

| | Muse | Alfred |
|---|---|---|
| Lire l'app, préparer, noter | oui | oui |
| Envoyer un mail ou un DM, argent, accès, suppression | après validation dans la page Agents | pareil |
| Signature dans le journal | « Muse · Prénom » | « Alfred » |

- Les deux lisent le même journal et la même mémoire : l'un voit ce que l'autre a fait.
- L'anti-doublon s'applique entre eux : si l'un a écrit à une personne depuis 15 jours, l'autre est
  refusé.
- Une proposition de Muse, une fois validée, n'est annoncée qu'à Muse.
- Alfred n'est pas réveillé à chaque geste de Muse : il le lit à son passage suivant.

## Comment c'est fait

- `POST /ttp-mcp/cle` (`oauth.ts`, `creerCle`) : réservé aux fondateurs, crée une connexion
  `mcp_grants` cochée « agent », avec un `client_id` en `cle_…`, et un jeton `ttp_cle_…` gardé haché
  dans `mcp_tokens`. Il vaut 60 jours, prolongés à chaque usage. Règles pures : `_shared/cleAgent.ts`.
- Une clé est toujours traitée comme un agent, même si la case de la connexion est décochée.
- Le nom part à la base dans l'en-tête `x-ttp-agent` (`_shared/acteurConnecteur.ts`), lu par
  `agent_du_connecteur()` (SQL `2026-12-30-second-agent.sql`). « Alfred », « Claude » et « Marc » sont
  refusés comme noms.
- Côté app : `src/components/cle-muse.tsx` et `src/lib/cleAgentDb.ts`.

## Ce qui n'est pas sûr

- Meta documente les connecteurs pour Muse Code, pas pour l'application Muse grand public. La marche à
  suivre ci-dessus vient de deux éditeurs qui l'ont fait (Parallel, CData).
- D'après Parallel, les connecteurs personnels sont réservés aux États-Unis au lancement. À vérifier
  avec le compte de Marc.
- Jamais essayé avec le vrai Muse. Le connecteur a été essayé de bout en bout sur une base locale.
