# Plan : une validation encore plus fluide

**Spec** : `spec.md` (les 4 histoires, gardées par Marc le 2026-12-05)
**Constitution** : `../constitution.md`, vérifiée plus bas

## Résumé

Quatre changements qui réutilisent l'existant : les boutons de `telegram.mjs` (Alfred, sur l'iMac), le pont `whatsapp.mjs`, et le bot TTP Validation (fonctions `validation-telegram` et `ttp-mcp`). Un seul ajout en base : l'identifiant du message Telegram de chaque proposition (histoire 3). Une PR par histoire, dans l'ordre 1, 2, 3, 4. Chacune marche seule.

## Contexte technique

- **Alfred (iMac)** : Node, `agents/alfred/telegram.mjs` (dépôt des fichiers, boutons, touchers) et `whatsapp.mjs` (lecture et pont d'envoi). Il se met à jour la nuit, ou avec /maj.
- **Serveur** : Edge Functions Deno, `_shared/validationTelegram.ts` (règles pures), `validation-telegram/index.ts` (webhook), `ttp-mcp/tools.ts` (`proposer_action`). Postgres : `agent.actions`, `agent.demandes`, `agent.valider_par_telegram`.
- **Tests** : vitest (`agents/alfred/tests/`, `supabase/functions/_shared/*.test.ts`), plus `deno check` des fonctions.
- **Limite Telegram** : 64 octets par donnée de bouton. Un lot ne peut donc pas porter tous ses identifiants dans le bouton : il est rangé dans un fichier, et le bouton ne porte que l'identifiant du lot.

## Histoire 1 : Modifier et Tout envoyer pour WhatsApp (Alfred seulement)

**Tout envoyer**
- Dans `envoyerFichiers` (`telegram.mjs`) : on compte les textes WhatsApp que le pont peut envoyer dans ce dépôt. À partir de deux, le programme écrit `etat/whatsapp-lots/<lot>.json`, avec la liste des `{ id, message_id }` réellement affichés à Marc. Le dernier texte reçoit en plus le bouton « Tout envoyer (N) », qui porte `oui whatsapp lot <lot>`.
- Au toucher : le programme pose le marqueur `etat/whatsapp-oui/<id>` pour chaque texte du lot (le même que pour un toucher seul), passe chaque bouton Envoyer du lot à ✅ (avec les `message_id`), et envoie à Alfred `oui whatsapp lot <lot> (bouton « Tout envoyer », confirmé)`.
- Nouveau mode `node whatsapp.mjs envoyer-lot <lot>` : il appelle `envoyer(id)` pour chaque texte, avec les contrôles habituels, et continue même si l'un d'eux est refusé. Il écrit une seule ligne par refus, qu'Alfred transmet à Marc.

**Modifier**
- Le bouton Modifier (le même mécanisme `modifier:` que pour les mails) est ajouté sous un texte WhatsApp, sur une **deuxième ligne, seul**. La première ligne garde les deux choix demandés par Marc : Envoyer et J'ai envoyé.
- Quand Marc envoie ses consignes : le programme supprime `etat/whatsapp-a-envoyer/<id>.txt`, pour que l'ancien texte ne puisse plus partir (E4), puis transmet les consignes à Alfred comme une correction.

**Fichiers** : `telegram.mjs`, `whatsapp.mjs`, `fiches/whatsapp.md` (« Envoyer sur WhatsApp »), tests `telegram.test.ts` et `whatsapp.test.ts`.

## Histoire 2 : les consignes de Modifier deviennent des leçons

- `validation-telegram` : le texte de la demande envoyée à Alfred se termine par « Si la consigne vaut au-delà de ce mail, propose la leçon (voir « Apprendre de ses corrections »). »
- `telegram.mjs` : même phrase quand les consignes viennent d'un Modifier sur Telegram (mail ou WhatsApp).
- `fiches/organisation.md`, « Apprendre de ses corrections » : comment trier une consigne durable (« toujours », « jamais », un ton, une tournure) d'une consigne ponctuelle (une date, un chiffre de ce texte), avec deux exemples. La leçon passe par `proposer_action`, et Marc confirme d'un toucher (E5).
- Le tronc `CLAUDE.md` n'est pas touché.

**Fichiers** : `validation-telegram/index.ts`, `telegram.mjs`, `fiches/organisation.md`, un test sur le texte de la demande.

## Histoire 3 : les messages du groupe se mettent à jour partout

- **SQL** `supabase/sql/2026-12-xx-validation-message-id.sql` (relançable, avec une requête de contrôle, foldé dans `SETUP.sql`, ligne ⏳ dans le tableau d'état) :
  - une colonne `agent.actions.telegram_message_id bigint` ;
  - un déclencheur qui, quand `statut` passe de `a_valider` à autre chose et que la colonne est remplie, appelle `validation-telegram/maj` par `pg_net`, comme la route `/alertes`.
- `posterProposition` renvoie le `message_id` ; `proposer_action` l'enregistre. Si la colonne est absente, avec un repli 42703 / PGRST204, rien ne casse.
- Nouvelle route `validation-telegram/maj` : elle relit les actions changées (statut et `telegram_message_id`), puis `editMessageText` met ✅ Validé, ❌ Refusé ou ✏️ Modifié en tête, sans boutons. Si Telegram refuse (message de plus de 48 h), on ignore l'erreur.
- Tout envoyer n'édite plus les messages lui-même : le déclencheur s'en charge.

**Ordre de mise en ligne** : la PR d'abord (le code a un repli), puis le SQL sur le « oui » de Marc, puis le déploiement de `ttp-mcp` et `validation-telegram` sur son « oui ».
**Fichiers** : SQL, `SETUP.sql`, `supabase/sql/README.md`, `validationBot.ts`, `validationTelegram.ts`, `validation-telegram/index.ts`, `tools.ts`, tests.

## Histoire 4 : une seule carte par personne

- **Consignes** (`fiches/telegram.md`, nouvelle section « Une carte par personne », et un renvoi dans `fiches/points.md`) : au point, Alfred regroupe les demandes d'une même personne, reconnue par son nom dans l'app (créateur ou contact) ou par son adresse. Il dépose une carte `NN-carte.txt` : le nom en gras, puis une ligne par demande avec sa source. Juste après, il dépose les textes prêts de cette personne (`NN-whatsapp.txt`, mail proposé…).
- **Programme** (`telegram.mjs`) : les fichiers qui suivent une carte (même numéro de tête, `07-carte.txt` puis `07a-whatsapp.txt`…) sont envoyés **en réponse** à la carte. Ils restent groupés sous elle dans Telegram et gardent leurs propres boutons.
- Les mails passent par TTP Validation (un autre groupe) : la carte dit seulement « mail à confirmer dans TTP Validation ».

**Fichiers** : `telegram.mjs`, `fiches/telegram.md`, `fiches/points.md`, test sur l'ordre et les réponses.

## Histoire 5 : réponses d'attente et « Ne pas répondre »

- **Serveur** (`_shared/validationTelegram.ts`, `validation-telegram/index.ts`) : un bouton « Ne pas répondre » (`n:<id>`), seul sur la deuxième ligne sous un mail. Au clic de Marc : `valider_par_telegram` avec `p_valider = false` (comme Refuser, donc les mêmes contrôles en base), puis une demande à Alfred (`demandeNePasRepondre`), et le message passe à « 🚫 Pas de réponse », sans boutons ni bulle. Pas de SQL.
- **Alfred** (`telegram.mjs`) : le même bouton sous la carte `-mail.txt` de secours ; au toucher, le clavier devient « 🚫 Pas de réponse » et Alfred reçoit un seul message.
- **Consignes** (`fiches/mails.md`, « La boîte zéro » ; `fiches/telegram.md`) : la réponse d'attente dès le premier tour quand le fond n'est pas prêt, et ce qu'Alfred fait après « Ne pas répondre ». Le tronc ne change pas.

**Fichiers** : `validationTelegram.ts` et son test, `validation-telegram/index.ts`, `telegram.mjs` et son test, `fiches/mails.md`, `fiches/telegram.md`, `supabase/sql/README.md`.

## Vérification de la constitution

| Principe | Comment il est respecté |
|---|---|
| I. Rien sans le « oui » | Tout envoyer ne couvre que les textes affichés au-dessus de lui (le lot liste les messages réellement envoyés). Chaque envoi garde son marqueur et ses contrôles. |
| II. Un seul message | Aucun message de confirmation : seulement des ✅, et une seule ligne en cas de refus. La carte par personne réduit le nombre de messages. |
| III. La preuve | Pas touché, sauf que la carte cite la source de chaque demande. |
| IV. L'app à jour | Le message du groupe suit l'état de l'app (histoire 3). |
| V. Vie privée | Aucune donnée réelle dans le code ni les tests ; les fichiers de lot restent dans `etat/` sur l'iMac. |
| Tronc < 40 000 | Pas de changement dans `CLAUDE.md`, tout va dans les fiches. |

## Risques

- **Histoire 3** : le déclencheur appelle une fonction à chaque changement de statut. On limite l'appel aux actions qui ont un `telegram_message_id`, et la route est sans secret, comme `/alertes` : elle ne fait que relire la base.
- **Histoire 4** : Alfred doit reconnaître la même personne sur plusieurs canaux. En cas de doute, il ne regroupe pas.
