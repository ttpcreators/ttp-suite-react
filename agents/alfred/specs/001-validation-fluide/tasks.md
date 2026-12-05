# Tâches : une validation encore plus fluide

**Entrée** : `spec.md`, `plan.md`. Une PR par histoire, dans l'ordre. `[P]` = peut se faire en parallèle de la tâche d'avant (fichier différent). Chaque PR : tests verts (`npx vitest run`), `deno check` si une fonction change, puis fusion, SQL et déploiement seulement sur le « oui » de Marc.

## Avant tout

- [x] T000 Fusionner la PR 388 (Modifier dans TTP Validation), puis déployer `ttp-mcp` et `validation-telegram` (Tout envoyer et Modifier), sur le « oui » de Marc. Les histoires 2 et 3 s'appuient dessus. Fait le 5 décembre 2026.

## Histoire 1 : Modifier et Tout envoyer pour WhatsApp (P1), PR « Alfred : Tout envoyer et Modifier pour WhatsApp »

- [x] T101 Test : un dépôt de 3 textes WhatsApp envoyables. Le dernier porte « Tout envoyer (3) » avec `oui whatsapp lot <lot>`, et le lot liste les 3 ids avec leur `message_id` (`telegram.test.ts`).
- [x] T102 Test : un seul texte envoyable, ou le pont arrêté : pas de bouton Tout envoyer.
- [x] T103 `telegram.mjs` : écrire `etat/whatsapp-lots/<lot>.json` dans `envoyerFichiers` et ajouter le bouton au dernier texte (T101, T102 au vert).
- [x] T104 Test, puis code : au toucher de Tout envoyer, un marqueur `whatsapp-oui/<id>` par texte, chaque bouton Envoyer passe à ✅, un seul message à Alfred, et aucune bulle.
- [x] T105 [P] Test, puis code `whatsapp.mjs envoyer-lot <lot>` : chaque texte passe par `envoyer(id)`, un refus n'arrête pas les autres, une ligne par refus (`whatsapp.test.ts`).
- [x] T106 Test, puis code : le bouton Modifier, seul sur une deuxième ligne, sous un texte WhatsApp. Les consignes de Marc suppriment `whatsapp-a-envoyer/<id>.txt` avant d'être transmises à Alfred.
- [x] T107 [P] `fiches/whatsapp.md`, « Envoyer sur WhatsApp » : le lot (`envoyer-lot`, une ligne par refus, rien d'autre) et Modifier (refaire le texte, nouveau `-whatsapp.txt`).
- [x] T108 Vérifier : `npx vitest run agents/alfred` au vert, commit, PR.

## Histoire 2 : les consignes de Modifier deviennent des leçons (P2), PR « Alfred : les consignes de Modifier deviennent des leçons »

- [x] T201 Test : le texte de la demande créée après Modifier dans TTP Validation se termine par la phrase sur la leçon (`validationTelegram.test.ts`, en sortant le texte dans une fonction pure `texteDemandeModifier`).
- [x] T202 `validation-telegram/index.ts` : utiliser `texteDemandeModifier`.
- [x] T203 [P] `telegram.mjs` : la même phrase quand des consignes de Modifier (mail ou WhatsApp) partent vers Alfred, avec son test.
- [x] T204 [P] `fiches/organisation.md`, « Apprendre de ses corrections » : consigne durable ou ponctuelle, deux exemples, leçon par `proposer_action`.
- [x] T205 Vérifier : tests, `deno check`, commit, PR. À déployer : `validation-telegram`.

## Histoire 3 : les messages du groupe se mettent à jour partout (P3), PR « TTP Validation : le message suit l'état de la proposition »

- [ ] T301 SQL `supabase/sql/2026-12-xx-validation-message-id.sql` : la colonne `agent.actions.telegram_message_id`, et le déclencheur `pg_net` vers `validation-telegram/maj` quand `statut` quitte `a_valider` (seulement si la colonne est remplie). Relançable, avec une requête de contrôle. Foldé dans `SETUP.sql`, ligne ⏳ dans `supabase/sql/README.md`.
- [ ] T302 Test : `messageApres` pour les trois états (✅ Validé, ❌ Refusé, ✏️ Modifié), sans boutons.
- [ ] T303 `validationBot.ts` : `posterProposition` renvoie le `message_id`. `tools.ts` : `proposer_action` l'enregistre, avec un repli si la colonne est absente.
- [ ] T304 `validation-telegram/index.ts` : la route `/maj` (relire les actions changées, éditer chaque message, ignorer le refus de Telegram) ; Tout envoyer n'édite plus les messages lui-même.
- [ ] T305 Vérifier : tests, `deno check`, commit, PR. Ensuite, sur les « oui » de Marc, dans l'ordre : fusion, SQL, déploiement de `ttp-mcp` et `validation-telegram`, puis un essai avec une proposition de test, et la ligne passe en ✅.

## Histoire 4 : une seule carte par personne (P4), PR « Alfred : une carte par personne »

- [ ] T401 Test : `07-carte.txt` puis `07a-whatsapp.txt` et `07b-copier.txt`. Les fichiers `07a` et `07b` partent en réponse au message de la carte, avec leurs propres boutons (`telegram.test.ts`).
- [ ] T402 `telegram.mjs` : envoyer les fichiers qui suivent une carte en réponse à elle (garder le `message_id` de la carte pendant le dépôt).
- [ ] T403 [P] `fiches/telegram.md` : nouvelle section « Une carte par personne » (quand regrouper, le format, en cas de doute on ne regroupe pas, les mails restent dans TTP Validation). Un renvoi dans `fiches/points.md`, et la section ajoutée à la liste des fiches du tronc si la place le permet (moins de 40 000 caractères), sinon seulement dans la fiche.
- [ ] T404 Vérifier : tests, commit, PR.

## Histoire 5 : réponses d'attente et « Ne pas répondre » (P1, ajoutée le 5 décembre 2026), PR « Mails : Ne pas répondre et réponses d'attente d'Alfred »

- [x] T501 Test : le bouton « Ne pas répondre » (`n:<id>`) seul sur la deuxième ligne sous un mail, le clic de Marc lu par `lireClic`, le message « 🚫 Pas de réponse », la demande pour Alfred (`validationTelegram.test.ts`).
- [x] T502 `validationTelegram.ts` et `validation-telegram/index.ts` : écarter la proposition, créer la demande, éditer le message sans bulle.
- [x] T503 [P] Test, puis code `telegram.mjs` : le même bouton sous la carte `-mail.txt`, et un seul message à Alfred au toucher.
- [x] T504 [P] `fiches/mails.md` (« La boîte zéro » : réponse d'attente dès le premier tour, règle 7 « Ne pas répondre ») et `fiches/telegram.md`.
- [x] T505 Vérifier : tests, `deno check`, `npm run build`, commit, PR. À déployer après la fusion : `validation-telegram`.

## Après chaque PR fusionnée

- [ ] Cocher les tâches ici, et noter dans `supabase/sql/README.md` ce qui est en ligne (SQL ✅, fonctions déployées).
- [ ] Dire à Marc d'écrire /maj à Alfred s'il veut la nouveauté tout de suite.
