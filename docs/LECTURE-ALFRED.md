# Ce qu'Alfred ne lit pas, et pourquoi

Lot 6 de [`DONNEES-ET-ALFRED.md`](DONNEES-ET-ALFRED.md), point 19 (6 décembre 2026).

Chaque table lue par l'app et chaque clé du blob agence doit avoir au moins un **outil de lecture
du connecteur ouvert à Alfred** (outil sans `write: true`, rangé dans la liste `lire` de
`agents/alfred/alfred.sh`). Sinon, elle a sa ligne ici, avec la raison. Le test
`agents/alfred/tests/lecture.test.ts` (contrôle « build ») le vérifie, et refuse une ligne devenue
inutile (sauf celles du lot 5, à retirer à sa fusion).

Catégories :
- **argent** : réservé aux fondateurs, hors du travail d'Alfred ;
- **secret** : mot de passe, IBAN, accès, adresse d'appareil ; jamais lu par Claude ;
- **technique** : fonctionnement interne (quota, curseur, journal, réglage appliqué par le serveur) ;
- **interface** : préférence d'affichage d'un compte ;
- **lot 5** : comblé par le lot 5 en cours ; retirer la ligne une fois le lot 5 fusionné ;
- **à décider** : pas encore d'outil ; à ouvrir si Marc le veut (audit du 5 déc., section 3.1).

Format (lu par le test, une ligne par nom) : `` | `nom` | table ou clé | catégorie | raison | ``.

## Tables

| Nom | Genre | Catégorie | Raison |
|---|---|---|---|
| `messages` | table | lot 5 | Messagerie agence et créateur : ajoutée à dossier_createur par le lot 5, en cours. |
| `creator_mail_notes` | table | lot 5 | Notes « Écrire à mon manager » des créateurs : ajoutées à dossier_createur par le lot 5, en cours. |
| `creator_mail_threads` | table | à décider | Statut des fils de mails des créateurs (à traiter, fait) : pas encore d'outil. |
| `creator_mail_status_log` | table | technique | Journal des changements de statut des fils de mails des créateurs, pour l'historique de l'app. |
| `ig_profile_history` | table | à décider | Historique des chiffres Instagram des profils suivis par les radars : pas encore d'outil. |
| `tt_commercial` | table | à décider | Radar TikTok des posts commerciaux : pas encore d'outil. |
| `tt_brand_status` | table | à décider | Radar TikTok, statut des marques repérées : pas encore d'outil. |
| `yt_radar` | table | à décider | Radar YouTube : pas encore d'outil. |
| `ig_quota` | table | technique | Relevé du quota Meta, lu par les tâches de fond pour s'arrêter à temps. |
| `yt_quota` | table | technique | Relevé du quota YouTube du jour, lu par les tâches de fond. |
| `ig_sync_state` | table | technique | Curseur de la synchronisation Instagram. |
| `mail_reply_drafts` | table | technique | Réponses préparées par Claude pour « Rédiger avec Claude », relues par l'app ; Alfred a ses propres brouillons. |
| `module_rows` | table | technique | Le blob agence lui même : chaque clé est vérifiée à part, plus bas. |
| `nav_seen` | table | interface | Pages déjà vues, propres à chaque compte (pastilles du menu). |
| `push_subscriptions` | table | secret | Adresses de livraison des notifications de chaque appareil. |
| `today_marks` | table | interface | Cases « fait » et « demain » de la page Aujourd'hui, propres à chaque compte. |

## Clés du blob agence

| Nom | Genre | Catégorie | Raison |
|---|---|---|---|
| `collabApporteur` | clé | lot 5 | Apporteur d'une collab : ajouté à l'outil collabs par le lot 5, en cours. |
| `collabDealOrigin` | clé | lot 5 | Origine du deal d'une collab : ajoutée à l'outil collabs par le lot 5, en cours. |
| `collabConformite` | clé | lot 5 | Conformité d'une collab : ajoutée à l'outil collabs par le lot 5, en cours. |
| `creatorProfiles` | clé | lot 5 | Profil éditorial des créateurs : ajouté à dossier_createur par le lot 5, en cours. |
| `creatorMonthly` | clé | lot 5 | Suivi mensuel des créateurs : ajouté à dossier_createur par le lot 5, en cours. |
| `creatorJournal` | clé | lot 5 | Journal des créateurs : ajouté à dossier_createur par le lot 5, en cours. |
| `prospectPerte` | clé | lot 5 | Raison de la perte d'un prospect : ajoutée à l'outil pipeline par le lot 5, en cours. |
| `prospectRelais` | clé | lot 5 | Relais d'un prospect : ajouté à l'outil pipeline par le lot 5, en cours. |
| `invoiceReminders` | clé | lot 5 | Relances de factures déjà faites : ajoutées à l'outil factures par le lot 5, en cours. |
| `credVault` | clé | secret | Coffre des mots de passe, jamais lu par Claude (blockedSetting, _shared/mcpAdmin.ts). |
| `accessAccounts` | clé | secret | Comptes d'accès de l'équipe et des créateurs (page Accès, fondateurs). |
| `invoiceBankAccounts` | clé | secret | Coordonnées bancaires des factures, jamais lues par Claude (blockedSetting). |
| `widgetKey` | clé | secret | Empreinte de la clé du widget iPhone. |
| `invoiceIssuer` | clé | argent | Émetteur des factures (société, numéros légaux) : bloqué pour Claude, posé par la facture elle même. |
| `gianniCommission` | clé | argent | Commission de Gianni : réservée aux fondateurs, hors du travail d'Alfred. |
| `brandContractHistory` | clé | à décider | Contrats marque et UGC déjà faits : pas encore d'outil (audit 3.1, contrats). |
| `contractConfigs` | clé | à décider | Réglages des modèles de contrats : pas encore d'outil (audit 3.1, contrats). |
| `representationConfigs` | clé | à décider | Réglages des contrats de représentation : pas encore d'outil (audit 3.1, contrats). |
| `sourcingRejects` | clé | à décider | Profils écartés du sourcing : pas encore d'outil (audit 3.1, prospection). |
| `itemNotes` | clé | à décider | Anciennes notes des tâches et idées (remplacées par todos.progress) : pas encore d'outil (audit 3.1, notes). |
| `notes` | clé | à décider | Notes de l'agence : pas encore d'outil (audit 3.1, notes). |
| `brandSites` | clé | à décider | Sites des marques saisis dans Collabs : pas encore lus par un outil. |
| `dmLabels` | clé | à décider | Dossiers des DM Instagram : lus seulement par reglages_app, fermé à Alfred. |
| `dmThreadLabels` | clé | à décider | Dossier de chaque conversation Instagram : pas encore d'outil. |
| `ugcRoster` | clé | à décider | Roster UGC de la page UGC : pas encore d'outil. |
| `mediakitMailTemplates` | clé | à décider | Modèles des mails d'envoi de media kit : pas encore lus par modeles_mails. |
| `prospectMailTemplates` | clé | à décider | Modèles des mails de prospection de l'app : pas encore lus par modeles_mails. |
| `mailTemplates` | clé | technique | Ancienne liste de modèles, remplacée par customTemplates (lue par modeles_mails). |
| `mailSettings` | clé | technique | Réglages d'envoi des mails, appliqués par le serveur à chaque brouillon. |
| `mailSignatures` | clé | technique | Signatures de chaque compte, posées à l'envoi. |
| `agencySignature` | clé | technique | Signature de l'agence, posée par le serveur à l'envoi (_shared/sendAs.ts). |
| `mailIgnoredSenders` | clé | technique | Expéditeurs ignorés par la relève des mails (gmail-poll). |
| `rdvMarc` | clé | technique | Réglages de la page publique de rendez-vous (fonction rdv). |
| `notifTexts` | clé | technique | Textes des notifications, lus par daily-digest. |
| `feHistory` | clé | technique | Historique des recherches FullEnrich, pour ne pas payer deux fois la même. |
| `diagnosticHistory` | clé | technique | Historique de la page Diagnostic. |
| `backupStatus` | clé | technique | État de la dernière sauvegarde de l'app. |
| `statsSnapshots` | clé | technique | Photos des statistiques pour les courbes de la page Stats ; l'outil stats lit les chiffres du moment. |
| `collabAutoTasks` | clé | interface | Interrupteur des tâches automatiques des collabs. |
| `agencyPhoto` | clé | interface | Photo de l'agence affichée dans l'app. |
| `agentAvatars` | clé | interface | Figures choisies pour les agents dans l'app. |
| `favoritesOrder` | clé | interface | Ordre des favoris du menu. |
| `pinnedPages` | clé | interface | Pages épinglées du menu. |
| `hiddenPages` | clé | interface | Pages masquées du menu. |
| `folderFrameColors` | clé | interface | Couleurs des cadres des dossiers. |
| `folderTabTones` | clé | interface | Couleurs des onglets des dossiers. |
| `mailModelFavorites` | clé | interface | Modèles de mails mis en favori. |
