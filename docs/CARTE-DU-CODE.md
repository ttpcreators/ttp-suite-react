# Carte du code

Où vit chaque chose dans TTP Suite. Établie à partir de l'arborescence réelle (21 octobre
2026, complétée le 27 novembre 2026) : chaque ligne a été vérifiée dans l'en-tête ou le code
du fichier. Quand un fichier est ajouté, déplacé ou retiré, mettre cette carte à jour dans le
même commit.

Règles de travail : [`../CLAUDE.md`](../CLAUDE.md). Recettes pas à pas :
[`RECETTES.md`](RECETTES.md). État de la base et des fonctions :
[`../supabase/sql/README.md`](../supabase/sql/README.md).

## Sommaire

1. [Points d'entrée](#1-points-dentrée)
2. [Pages (`src/views/`)](#2-pages-srcviews)
3. [Menu agence et onglets créateur](#3-menu-agence-et-onglets-créateur)
4. [Composants (`src/components/`)](#4-composants-srccomponents)
5. [Logique (`src/lib/`) par domaine](#5-logique-srclib-par-domaine)
6. [Edge Functions (`supabase/functions/`)](#6-edge-functions-supabasefunctions)
7. [Base de données (`supabase/`)](#7-base-de-données-supabase)
8. [Fichiers publics (`public/`)](#8-fichiers-publics-public)
9. [Tests](#9-tests)

---

## 1. Points d'entrée

| Fichier | Rôle |
|---|---|
| `index.html` | Page de l'app (PWA : manifest, écrans de lancement iOS, couleur de barre d'état lue dans `ttp:theme`). Charge `src/main.tsx`. |
| `src/main.tsx` | Démarrage : `initAccent()`, `initIosUi()`, remontée des erreurs, liens profonds, surveillance des mises en ligne (`startUpdateWatch`), service worker `/sw.js` (production seulement), rendu de `<App/>` dans l'`ErrorBoundary`. |
| `src/App.tsx` | Session Supabase (sinon `Login`), lecture du profil (`profiles.role`, `creator_name`, `agency_role`). Créateur : `CreatorSpace`. Agence : coque complète (menu, onglets façon navigateur, volet partagé, affichage iPhone, palette ⌘K). Table `VIEWS` = id de page → composant chargé à la demande. Liste `FOUNDER_ONLY` = pages réservées aux fondateurs. |
| `connecteur/index.html` + `src/connecteur/main.tsx` | Deuxième page du build (`/connecteur/`) : page « Autoriser Claude » du connecteur (OAuth, appelle `ttp-mcp`). |
| `agents/alfred/` | Alfred, le talent manager : programme lancé par launchd sur l'iMac, installé dans `~/Code/TTPAlfred` par `installer.sh`. Plusieurs passages par jour selon `alfred.sh` (points, prospection, revues), écoute Telegram continue, mise à jour chaque nuit à 4 h et au démarrage (`mise-a-jour.sh` : seulement le dossier `agents/alfred` de `main`). Lit et écrit dans TTP Suite par le connecteur, avec les droits des listes de `alfred.sh` (test `tests/outils.test.ts`) ; prépare brouillons Gmail et devis, livre sur Telegram (`telegram.mjs`) ; pont avec l'app par la fonction `alfred-pont`. Voir `agents/alfred/LISEZ-MOI.md`. Copilote d'appel : `appel.mjs` et `appel/` (`/appel`). |
| `vite.config.ts` | `base: "./"`, deux entrées (app + connecteur), alias `@` = `src`, découpage `react` / `motion`, écrit `dist/version.json` à chaque build (numéro de mise en ligne), tests sans `.claude/**`. |
| `capacitor.config.json`, `ios/` | App iPhone (mise en page `app-iphone`, barre native, aperçu des fichiers, mode démonstration `src/lib/demo/` : voir `docs/app-iphone.md`) : projet Xcode qui embarque `dist/` (`npm run ios`). Différences avec le navigateur : `src/lib/appNative.ts`. Widgets : `ios/App/TTPWidgets/`, `src/lib/widgetsApp.ts`. Notifications Apple : `src/lib/notifNative.ts`, `src/lib/pushNatif.ts`, `_shared/apns.ts`. Voir `app-iphone.md`. |
| `src/index.css` | Seul endroit des jetons de design (couleurs, statuts `--st-*`, thèmes `data-theme`, rayons, police). |
| `public/sw.js` | Service worker : notifications push, pastille de l'icône, cache (`ttp-shell-v2` réseau d'abord, `ttp-assets-v2` cache d'abord). |
| `.github/workflows/deploy.yml` | À chaque fusion dans `main` : `npm ci`, `npm run build`, publication GitHub Pages (avec `include-hidden-files` pour `.well-known/`). |
| `.github/workflows/verif-pr.yml` | « Vérification des PR », à chaque PR vers `main` : contrôle « build » (`npm ci`, `npm run build` : lint, tests, types, build ; exigé pour fusionner) et contrôle « fonctions » (`deno check` de toutes les Edge Functions ; pas encore exigé). |
| `.github/workflows/deploy-fonctions.yml` | « Déploiement des fonctions » : déploie les Edge Functions nommées, à la demande (onglet Actions, ou une session après le « oui »), seulement depuis `main`, 12 au plus, `--no-verify-jwt` d'après `supabase/config.toml` ; secret GitHub `SUPABASE_ACCESS_TOKEN`. Dépôt privé : seul le compte propriétaire (`docs/depot-prive.md`). |
| `.github/pull_request_template.md` | Modèle de PR : vérifications, SQL et fonctions à appliquer après le « oui », tableau d'état, captures. |

## 2. Pages (`src/views/`)

Il n'y a pas de routeur : `App.tsx` garde l'id de la page active (`ViewId`, défini dans
`src/lib/nav.tsx`) et rend `VIEWS[id]`. Les pages de premier niveau sont chargées à la
demande via `lazy(lazyImport(...))`. « F » = réservée aux fondateurs (`FOUNDER_ONLY`).

### Pages du menu agence

Pages en onglets « dossier » (classeur, `FolderTabs`, id de page = `orderKey`, liste et
couleurs par défaut dans `FOLDER_PAGES` de `src/lib/folderTabs.ts`) : fiche créateur,
Roster, Scouting, Media kit, Sourcing, Contrats, Planning, Accès, Paramètres. Leurs onglets
suivent les sous-pages de la sidebar dans les deux sens. Couleurs d'intercalaire réglables
pour toute l'équipe dans Paramètres → Apparence → « Couleurs des classeurs » (blob
`folderTabTones`, `src/lib/useFolderTones.ts`).

| Fichier | Id de nav (sous-pages) | Page |
|---|---|---|
| `Aujourdhui.tsx` | `aujourdhui` | Accueil : une phrase, « Qui attend une réponse » (`components/qui-attend.tsx`, logique `lib/quiAttend.ts`), « Envois du jour » pour les fondateurs (`components/envois-du-jour.tsx`, `lib/envoisDuJour.ts`), les marques à relancer, puis les actions du jour triées par urgence (argent en retard, agenda, tâches, mails, demain), puis « À anticiper ». |
| `Todo.tsx` | `todo` | Tâches de l'équipe : priorités, plusieurs créateurs par tâche, ajout rapide, routines hebdo, mode « À trier » (tâches en retard une par une : Fait, Reporter, Classer, et les relances sans réponse à classer d'un coup). |
| `Aujourdhui.tsx` | `aujourdhui` | Accueil : une phrase, les marques à relancer, puis les actions du jour triées par urgence (argent en retard, agenda, tâches, mails, demain), puis « À anticiper ». |
| `Todo.tsx` | `todo` | Tâches de l'équipe : priorités, plusieurs créateurs par tâche, ajout rapide, routines hebdo, mode « À trier » (tâches en retard une par une : Fait, Reporter, Classer, et les relances sans réponse à classer d'un coup). Une tâche « Contacter Nova pour Léa » cochée propose le message pour Léa (`components/prevenir-createur.tsx`, `lib/prevenirCreateur.ts`). |
| `Mails.tsx` | `mails` | Client mail des deux boîtes (partnerships@ et talent@) : lecture, réponse, transfert, collab liée, « Rédiger avec Claude ». |
| `Collabs.tsx` | `collabs` | Collaborations en 11 étapes, de la signature au bilan. |
| `Planning.tsx` | `planning` (`agenda`, `instagram`) | Agenda relié à Google Agenda et posts Instagram programmés (`IgPlanner`). |
| `RosterTabs.tsx` | `roster` | Conteneur du roster : onglets Liste (`Roster.tsx`), Accompagnement (`RosterTracking` de `CreatorTracking.tsx`), Évolution (`EngagementSuivi.tsx`) et Engagement (`Engagement.tsx`), calés sur la sous-page de la sidebar. |
| `Vivier.tsx` | `vivier` (`createurs`, `sportifs`) | Scouting : créateurs et sportifs repérés avant recrutement. |
| `Engagement.tsx` | `engagement` | Calculateur de taux d'engagement par plateforme. |
| `EngagementSuivi.tsx` | `suivi` | Évolution des abonnés et de l'engagement (exporte aussi `SuiviPanel`, réutilisé côté créateur). |
| `Mediakit.tsx` | `mediakit` (`creatrices`, `agence`, `files`) | Media kits : éditeur en ligne par créateur (`MediakitEditor.tsx`), deck agence (`MediakitAgence.tsx`), fichiers. L'id de sous-page `creatrices` est historique et ne change pas. |
| `Pricing.tsx` (+ `PricingTarif.tsx`, `PricingGrille.tsx`) | `pricing` | Tarifs : onglet Grille (prix Instagram de chaque créateur du roster et du scouting, formats et packs : `prixGrille.ts`, données `prixGrilleDb.ts`), influence selon la méthode TARIF (`pricingTTP.ts`, barème `pricingRates.ttp`), UGC au forfait. Bouton « Fiche PDF » d'un créateur du roster : sa fiche de prix à envoyer à une marque (`fiche-tarifs-dialog.tsx`, `ficheTarifs.ts`), lignes à cocher, nom du fichier au choix, téléchargée ou jointe à un mail ; le prix plancher n'y entre jamais. |
| `Contacts.tsx` | `contacts` | Carnet de marques et d'agences, journal des échanges (« touches »), historique Gmail. |
| `Sourcing.tsx` | `sourcing` | Trouver des créateurs (Instagram, YouTube), radars à marques, agences concurrentes. |
| `Whatsapp.tsx` | `whatsapp` | « À contacter » : séquences du jour (relances J+5 et J+12), qui relancer aujourd'hui, statut calculé depuis le journal. |
| `Prospection.tsx` | `prospection` | Pipeline des marques démarchées (onglet Négociations de Collabs) : marques immobiles, tri par ancienneté, clientes qui dorment. |
| `PagesVente.tsx` | `pagesvente` | Pages de vente : une page privée par marque (éditeur avec aperçu, mise en ligne, lien, ouvertures et choix) et le dossier de vente de chaque créateur. Voir `pages-de-vente.md`. |
| `Messages.tsx` | `messages` | DM Instagram du compte de l'agence (lus par `ig-inbox`). |
| `Briefs.tsx` | `briefs` | Briefs et scripts, PDF, résumé pour le créateur (« Résumer avec Claude »). |
| `Contrats.tsx` | `contrats` (`marque`, `repr`, `ugc`) | Page d'arrivée des contrats et générateurs Marque × Créateur et UGC ; rend `RepresentationContract.tsx` pour `repr`. |
| `Echeances.tsx` | `echeances` (F) | Fins de contrat, alertes à 30 et 60 jours. |
| `Exclusivites.tsx` | `exclusivites` | Exclusivités : qui est engagé avec quelle marque, jusqu'à quand, contre quels concurrents ; lecture d'un contrat PDF (`pdfText.ts`). Un créateur bloqué n'est jamais suggéré en premier, et une alerte s'affiche au-dessus d'une réponse à une marque concurrente. Une ligne lue toute seule dans un contrat reçu par mail reste « à vérifier » (signalée partout, jamais sûre) jusqu'à ce qu'on la confirme ou l'écarte. |
| `Gifting.tsx` | `gifting` | Produits offerts et contenus attendus. |
| `Debrief.tsx` | `debrief` | Bilans de campagne pour les marques (PDF, mail) ; calculateur dans `DebriefCalculator.tsx`. |
| `Idees.tsx` | `ideas` | Idées de contenus et de collabs. |
| `Facturation.tsx` | `facturation` (F) | Factures et devis : éditeur, statuts, PDF ; « Envoyer au client » ouvre le rédacteur de mails de l'app avec le PDF déjà joint (un devis passe « Envoyé » une fois le mail parti). |
| `Relances.tsx` | `relances` (F) | Factures en retard et mail de relance. |
| `Reversements.tsx` | `reversements` (F) | Ce que l'agence doit reverser à chaque créateur. |
| `Compta.tsx` | `compta` (F) | Deux onglets : « En ce moment » et « L'année » (`components/compta-annee.tsx` : 12 mois, seuils, TVA à vérifier, à compléter, livre des recettes, dossier Excel). Compte pro (solde théorique, à mettre de côté, disponible), « À déclarer » (périodes URSSAF et TVA en clair, date limite, « C'est déclaré »), ce que l'agence prend par collab, réglages URSSAF et TVA. |
| `Stats.tsx` | `stats` | Chiffres de l'agence sur une période. |
| `Objectifs.tsx` | `objectifs` | Objectifs du mois et réussite mois par mois (`charts/ObjectivesTrend.tsx`). |
| `Agent.tsx` | `agent` (F) | Agents IA : consignes, routines, file « À valider », mémoire. |
| `Activite.tsx` | `activite` | Journal de l'équipe (qui a fait quoi). |
| `Documents.tsx` | `documents` | Fichiers de l'agence et des créateurs. |
| `Templates.tsx` | `templates` | Modèles de mails et de messages (rangée par défaut). |
| `Checklist.tsx` | `checklist` | Checklists par collaboration (rangée par défaut). |
| `Acces.tsx` | `acces` (F) (`comptes`, `emails`) | Comptes de l'équipe et des créateurs ; `emails` rend `CredentialVault.tsx`. |
| `Parametres.tsx` | `parametres` | Réglages de l'agence et de l'app (notifications, pages affichées, signatures, connecteur Claude…). Entrée « Connexions Claude » pour les fondateurs seulement : toutes les connexions de l'agence, case « agent autonome », valideur, « Couper l'accès » (`src/lib/connexionsClaudeDb.ts`). |
| `Diagnostique.tsx` | `diagnostique` (F) | Santé de l'app : audits, disponibilité, incidents, bugs remontés. |
| `Corbeille.tsx` | `corbeille` (hors menu) | Éléments supprimés, à restaurer ou effacer (30 jours). Ouverte depuis le menu, l'écran « Plus » ou la recherche. |

### Pages sans id de nav

| Fichier | Rendu par | Page |
|---|---|---|
| `CreatorDetail.tsx` | `App.tsx` (surcouche `openDetail`) | Fiche d'un créateur côté agence. |
| `CreatorSpace.tsx` | `App.tsx` | Espace créateur complet (et aperçu « portail » par l'agence). La plupart des onglets sont écrits dans ce fichier. |
| `FreelanceSpace.tsx` | `App.tsx` | Espace freelance (talent manager externe, 20/12) : ses créateurs, leurs collabs, briefs, planning, idées, tâches, contenus et ses brouillons. Données par les fonctions SQL `fl_*` (`src/lib/freelanceDb.ts`, logique `src/lib/freelance.ts`). Réglages : `src/components/freelances-reglages.tsx`. |
| `CreatorGuide.tsx` | `CreatorSpace.tsx` | Onglet `guide` : mode d'emploi pour le créateur. |
| `CreatorMails.tsx` | `CreatorSpace`, `Mails`, `CreatorDetail` | Boîte mail du créateur (lecture, avis, remarques) et sa vue agence. |
| `CreatorTracking.tsx` | `RosterTabs`, `CreatorDetail`, `CreatorSpace` | Suivi créateur : fiche éditoriale, suivi mensuel, journal, alertes, feuille de route. |
| `Roster.tsx` | `RosterTabs.tsx` | Liste du roster. |
| `MediakitEditor.tsx`, `MediakitAgence.tsx` | `Mediakit.tsx` | Éditeurs de media kit (créateur, agence). |
| `RepresentationContract.tsx` | `Contrats.tsx` | Générateur du contrat de représentation. |
| `CredentialVault.tsx` | `Acces.tsx` | Coffre d'identifiants des boîtes gérées pour les créateurs (blob agence `credVault`). |
| `DebriefCalculator.tsx` | `Debrief.tsx` | Calculateur et captures d'un bilan. |
| `charts/CreatorStatsCard.tsx` | `CreatorSpace.tsx` | Graphique de l'espace créateur (chargé à la demande). |
| `charts/ObjectivesTrend.tsx` | `Objectifs.tsx` | Barres « Réussite mois par mois ». |
| `Ugc.tsx` | rien | Roster UGC. Débranché à la demande de Marc (2026-10-20, voir `RosterTabs.tsx`) mais gardé dans le code : ne pas supprimer. |

## 3. Menu agence et onglets créateur

| Quoi | Où |
|---|---|
| Liste des pages, familles du menu, libellés, icônes, sous-pages | `src/lib/nav.tsx` (`ViewId`, `NAV`). Les `id` ne changent jamais. |
| Page devenue onglet d'une autre (Relances dans Facturation, Objectifs dans Stats…) | `src/lib/pageMerges.ts` (`PAGE_MERGES` : son id ouvre la page hôte sur le bon onglet) et `components/ui/merged-page.tsx` (page hôte à onglets) |
| Page id → composant | `src/App.tsx` (`VIEWS`, imports `lazy(lazyImport(...))`) |
| Pages réservées aux fondateurs | `src/App.tsx` (`FOUNDER_ONLY`) + contexte `src/lib/restrictedViews.ts` |
| Phrase sous le titre de chaque page | `src/lib/viewHints.ts` |
| Synonymes pour la recherche et ⌘K | `src/lib/pageAliases.ts` |
| Pages rangées (masquées pour toute l'agence) | `src/lib/hiddenPages.ts` (blob `hiddenPages`) |
| Couleurs des onglets « dossier » (pour toute l'agence) | `src/lib/folderTabs.ts` (`FOLDER_PAGES`, `resolveTabTones`), `src/lib/useFolderTones.ts` (blob `folderTabTones`) |
| Favoris et leur ordre | `withFavorites`, `orderByIds` dans `nav.tsx` (blob `pinnedPages`, `favoritesOrder`) |
| Sous-page active | `src/lib/navSub.ts` (`useNavSub`, `useSetNavSub`) |
| Pastilles du menu | `src/lib/useNavBadges.ts`, `src/lib/navSeen.ts` |
| Onglets iPhone (barre du bas) | `tabIds` dans `src/App.tsx` (Accueil, favoris, puis To-do, Mails, Collabs…) ; affichage `src/components/mobile/`. Les pages déjà vues restent ouvertes et cachées (au plus 5 : les onglets du bas et la dernière page ouverte depuis « Plus ») : choix dans `src/lib/keptPages.ts`, enveloppe `src/components/mobile/kept-page.tsx` (`phoneKept` dans `App.tsx`) ; sous-onglet et position de défilement retrouvés par page |
| Pages qui posent leur propre titre | `NO_PAGE_HEADER` dans `src/App.tsx` |
| Pastille rouge « argent » dans le menu | `LATE_BADGE` dans `src/components/Sidebar.tsx` |
| Onglets créateur (liste, alias, favoris) | `src/lib/creatorTabs.ts` (`CsTab`, `CS_ALL_TABS`, `CS_MAIN_TABS`) |
| Menu créateur, aides, rendu des onglets | `src/views/CreatorSpace.tsx` (`CREATOR_GROUPS`, `TAB_HINTS`, blocs `tab === "…"`) |
| Traduction de l'espace créateur | `src/lib/i18n.tsx` (textes anglais téléchargés seulement pour un espace en anglais : `loadLang`, `useLangReady`) + `src/lib/i18n/en-shared.ts`, `en-creatorSpace.ts`, `en-creatorPages.ts` |

## 4. Composants (`src/components/`)

### Premier niveau

| Fichier | Rôle |
|---|---|
| `Sidebar.tsx` | Menu agence (familles, favoris, pastilles). |
| `CommandPalette.tsx` | Palette ⌘K (logique dans `src/lib/commandPalette.ts`). |
| `GlobalSearch.tsx` | Recherche globale (barre, menu, plein écran). |
| `Login.tsx` | Écran de connexion. |
| `ErrorBoundary.tsx` | Barrière d'erreur ; `isChunkError` et `recoverStaleApp` (récupération après une mise en ligne). |
| `BugsPanel.tsx` | Bugs remontés (dans Diagnostic), bouton « Tester l'alerte » (erreur « [test] » par tout le circuit : journal, notification, Telegram). |
| `AgentEditor.tsx`, `agent-avatar.tsx` | Fiche d'un agent IA, photo commune des agents (la peluche). |
| `accueil-blocs.tsx` | Accueil de la refonte : chiffres clés, Collabs par étape, Agenda du jour (cartes blanches). |
| `ui/alfred-mark.tsx` | Alfred : la peluche des agents, en taille d'icône (onglets, menus). |
| `ui/titre-champ.tsx` | `TitreChamp` : le titre d'un champ avec son icône, choisie d'après le mot (`iconeChamp.ts`). Tout nouveau champ passe par lui (ou par `form.tsx`, qui le fait déjà). |
| `MonthlyReport.tsx` | Rapport mensuel d'un créateur (écran et PDF). |
| `WeeklyRoutines.tsx` | Routines « Chaque semaine » de la To-do. |
| `brief-resume.tsx` | « L'essentiel du brief » et bouton « Résumer avec Claude ». |
| `invoice-editor.tsx` | Briques de l'éditeur de facture. |
| `facture-relance.tsx` | Fenêtre unique de relance d'une facture (`FactureRelanceHost`, posé dans `App.tsx`), ouverte depuis Aujourd'hui, Facturation › Relances et la palette ⌘K : envoi depuis la boîte de l'agence avec le délai « Annuler l'envoi », destinataire de la facture sinon de Contacts, relance comptée seulement une fois partie (ou après « Confirmer l'envoi » si elle passe par l'app mail, bouton « Ouvrir ailleurs »), rappel avant l'échéance jamais compté (règles `src/lib/factureRelance.ts`). |
| `signature-pad.tsx` | Signature dessinée. |
| `meet-invite.tsx` | Rendez-vous Google Meet depuis un mail. |
| `page-vente-editeur.tsx`, `page-vente-champs.tsx` | Éditeur d'une page de vente (enregistrement automatique, mise en ligne, suivi) et ses champs, dont l'aperçu de la vraie page. |
| `mail-*.tsx` | Briques mail : `mail-shell` (mise en page), `mail-reader` (lecture), `mail-tools` (réponse, transfert, réglages), `mail-composer` (prospection, modèles), `mail-attach` (pièces jointes ; le crayon donne un titre à un fichier joint, `nomPiece.ts`), `mail-avatar`, `mail-box-chip` (boîte), `mail-collab` (collab liée), `mail-claude` (« Rédiger avec Claude »). |
| `InstagramCard.tsx`, `TikTokCard.tsx`, `YouTubeCard.tsx`, `BrandInstagram.tsx` | Chiffres réseaux d'un créateur ou d'une marque. |
| `accueil-iphone.tsx` | Accueils de l'app iPhone (agence et créateur) : le chiffre du mois et ses six barres, un titre de section, une ligne à cocher, une carte de rendez-vous (`src/lib/serieMois.ts` pour la série des mois) |
| `fiche-createur-iphone.tsx` | App iPhone : la fiche d'un créateur côté agence, en listes comme une fiche Contacts ; les formulaires s'ouvrent dans une feuille. |
| `roster-iphone.tsx`, `equipe-accueil.tsx` | App iPhone : le Roster rangé par ce qui demande une action, et le bloc « Équipe » de l'accueil (règles dans `src/lib/equipe.ts`). |
| `documents-recus.tsx`, `signer-document.tsx` | Un document glissé, partagé ou choisi : le signer (signature, paraphe, date, texte) ou le ranger dans Documents (`src/lib/docASigner.ts`, `rangerDocument.ts`, `signatureDb.ts`). Agence et créateur. |
| `parler-alfred.tsx` | « Demander à Alfred » : ouvre sa discussion Telegram (`src/lib/alfredTelegram.ts`). |
| `carte-reseau.tsx` | Pièces communes des trois cartes réseau de la fiche créateur (`InstagramCard`, `TikTokCard`, `YouTubeCard`) : la carte, le titre avec le logo, les tuiles de chiffres alignées, la note, le pied « compte connecté » et la vignette d'une vidéo. |
| `IgStatsExportButton.tsx` | Bouton « Exporter les stats » de la carte « Instagram du jour » (fiche créateur, agence, fondateurs et membres) : PDF de preuve des statistiques Instagram privées pour une marque (`htmlPdf.ts`, repli `printHtml`), partage du fichier sur iPhone. Absent sans statistiques privées. |
| `ig-feed-stats.tsx` | « Mes stats » : feed Instagram (12 derniers posts), ce qui marche, chiffres 28 j, audience. Onglet créateur `evolution` et fiche créateur agence. |
| `HashtagSearch.tsx`, `RivalWatch.tsx`, `TikTokRadar.tsx`, `YouTubeRadar.tsx`, `RadarFrame.tsx`, `SourcingGuide.tsx`, `OutreachComposer.tsx`, `MetaQuotaBadge.tsx` | Outils du Sourcing et du Scouting. |
| `src/views/BaseCreateurs.tsx` (menu « Base créateurs », id `base`) | La base façon Kolsquare : tous les profils lus (`ig_profiles`) filtrables (niche, ville, taille, engagement, activité, partenariats, sans agence), niche et ville devinées dans la bio ou corrigées (`creator_base_meta`), courbe d'abonnés (`ig_profile_history`), retrait RGPD, et listes pour les marques (`creator_lists`) avec lien public `ttpcreators.pro/selection/?l=` (fonction SQL `liste_publique`, qui ne rend que la liste de cette adresse ; adresse = titre + 20 caractères au hasard). |
| `src/views/Araignee.tsx` (menu « Araignée », id `araignee`) | La salle des araignées : lance les 4 scrapings l'un après l'autre (radars Instagram, TikTok, YouTube, veille des agences), montre l'araignée au travail, ce que chaque robot a vraiment ramené, les marques repérées pendant le passage et le journal `ig_sync_state`. |
| `InstaPromenade.tsx` | Promenade Instagram de la page Araignée : départ « comme un créateur » (`ig-sourcing` mode `similar`), « qui bosse avec une marque » (`brand`) ou une liste de @ (`list`), option « Continuer la toile » (`similar` sur les 3 meilleurs gardés). Tri selon les critères de l'agence (abonnés, engagement, activité, déjà au roster ou en scouting, déjà en agence, marque), ajout au Scouting (`creator_pool`). |
| `SpiderScan.tsx` (+ `src/lib/spiderEngine.ts`) | L'araignée qui s'affiche pendant une recherche (radars Instagram, TikTok et YouTube via `RadarFrame`, hashtag, analyse d'un créateur). Visuel seulement, aucun chiffre inventé : le moteur des pattes est partagé avec les vidéos TTP. |
| `IgPlanner.tsx` | Planning → Posts Instagram. |
| `CreatorToday.tsx` | Page « Aujourd'hui » de l'espace créateur : actions rangées par moment, panneau détail (logique `src/lib/creatorToday.ts`). « Demain » et « C'est fait » suivent le compte (`useTodayMarks.ts`) ; sur un contenu à rendre, « C'est fait » demande comment il est parti (lien ou mail) et le dépose pour l'agence (`contenuEnvoye.ts`) ; stats et facture ouvrent l'envoi ; le reste se masque pour la journée (`ctDoneMode`). |
| `todo-tri.tsx` | Mode « À trier » de la To-do agence : la tâche en retard la plus ancienne, trois actions en un clic et leurs raccourcis (F, R, C, flèches, Échap), la proposition « Classer les N » relances sans réponse (logique `src/lib/todoTri.ts`). |
| `CreatorTodos.tsx`, `todo-parts.tsx` | « À faire » de l'espace créateur, sur le modèle de la To-do agence (logique `src/lib/creatorTodos.ts`) ; briques communes des deux pages « À faire » (rond à cocher, ligne d'info). |
| `creator-accueil.tsx` | Accueil de l'espace créateur : phrase du haut, « Ta prochaine étape » en bordeaux, listes « Ensuite », « Tes collabs » et « Tes gains » (règles `creatorAccueil.ts`, voir [`PARCOURS.md`](PARCOURS.md), lot 2). |
| `creator-demarrage.tsx` | Arrivée d'un créateur : la liste « Pour bien démarrer » et les fenêtres « Tes informations », « Installe l'app » et « Active les notifications » (ouverte d'office à la première arrivée, puis tous les 3 jours) (règles `creatorDemarrage.ts`, voir [`PARCOURS.md`](PARCOURS.md), lot 3). |
| `creator-missions.tsx` | Missions de l'espace créateur : une carte par collab ou brief, frise en 5 étapes et un bouton selon l'étape (`creatorMissions.ts`). |
| `rappels-matin.tsx` | Espace créateur, Plus › Réglages : interrupteurs « Rappels du matin » (colonne `creators.rappels_matin`) et « Mail du soir » (`creators.mail_du_soir`), chacun caché tant que sa colonne manque ; logique `src/lib/rappelsMatin.ts`, accès `rappelsMatinDb.ts`. |
| `qui-est-ce.tsx` | « Qui est-ce ? » en haut de la fiche marque et du détail d'un contact : activité, taille, création (rempli par Alfred, outil `noter_qui_est_ce`), et collabs déjà faites avec TTP. Vide : « Demander à Alfred ». |
| `fil-dossier.tsx` | Le fil d'un dossier, sur une collab et en bas de la fiche marque : mails, WhatsApp, appels, tâches, contenus reçus, étapes et ce qu'Alfred a fait, le plus récent en haut (règles `src/lib/filDossier.ts`). « Noter un appel » l'ajoute au journal du contact. |
| `creator-networks.tsx`, `creator-skeleton.tsx`, `creator-undo.tsx` | Espace créateur : chiffres clés d'un réseau (relevés `ig-sync`, `tt-sync`, `yt-sync`) ; squelettes gris du premier chargement ; action immédiate avec un bandeau « Annuler » de 5 secondes au lieu d'une confirmation. |
| `ig-connexion-banner.tsx` | Espace créateur : bandeau Instagram (échec de connexion lu dans l'adresse ou dans `ig_connexions`, jeton qui expire) avec reconnexion en un clic (règles `_shared/igConnexion.ts`). Même fichier : `IgIncitationCarte`, carte « Connecte ton Instagram » en haut de l'Accueil pour un créateur jamais connecté (« Plus tard » = 7 jours, règles `igIncitation.ts`, suit `FEATURES.connect.instagram`, `true` depuis décembre 2026 ; aide « Relier ta page Facebook » `AIDE_PAGE_FB`, aussi dans « Envoyer mes stats »). |
| `notif-incitation.tsx` | Espace créateur : carte compacte en haut de l'Accueil tant que les notifications ne sont pas actives sur l'appareil. iPhone dans Safari : « Installe l'app » avec les 2 gestes (Partager, puis « Sur l'écran d'accueil ») ; app installée, Android ou ordinateur : « Active les notifications » (`usePush().enable`). refusées sur l'appareil : « Notifications bloquées », avec « Autoriser » dans l'app iPhone ; « Plus tard » = 3 jours ; passe avant la carte Instagram (règles `src/lib/notifIncitation.ts`). Une fois actives, elles se gèrent dans Menu › Réglages (`push-card`). |
| `createurs-prevenus.tsx` | Agence : qui reçoit les notifications sur son téléphone. Carte « Créateurs prévenus » (Paramètres › Activité et alertes) et ligne « Notifications » de la fiche créateur (règles `appareilsCreateurs.ts`, lecture `appareilsCreateursDb.ts`). |
| `createur-iphone.tsx`, `cochon-tirelire.tsx` | Espace créateur dans l'app iPhone seulement : Accueil, Collabs et Gains (cartes, tuiles, listes ; calculs `creatorIphone.ts`). La tirelire de « Tu vas toucher » reçoit une pièce à l'ouverture (`public/gains/`). |
| `ig-relance.tsx` | Roster : pastille « Instagram non connecté » et, pour un fondateur, « Copier la relance » (message WhatsApp avec le lien de 7 jours de `ig-connect`, texte `messageRelanceIg`). |
| `a-valider-file.tsx` | File « À valider » de la page Agents : une carte par proposition, Valider, Modifier, Écarter, raccourcis clavier (ce que « Valider » déclenche : `src/lib/aValider.ts`). |
| `tableau-gianni.tsx` | Tableau de Gianni sur la page Objectifs, mois en cours (lot 5 des 20 idées du 13/12) : marques contactées, taux de réponse, passées à Marc, signé grâce à lui, et sa commission au taux `gianniCommission` (fondateurs seulement ; « taux à renseigner » sans taux, jamais inventé). Rendu par `monday-board.tsx`, qui lit le carnet une seule fois. |
| `alfred-app.tsx` | Alfred dans l'app : état, « Demander à Alfred » (aussi sur les fiches créateur et marque, `AlfredSurFiche`), réglages et historique (pont `alfred-pont`, tables `agent.agents`, `agent.demandes`, `agent.evenements`). |
| `alfred-page.tsx` | Onglet « Alfred » de la page Agents : fait aujourd'hui, en attente, écarté et pourquoi (`src/lib/pageAlfred.ts`), et « Ses règles », un interrupteur par passage automatique (`_shared/alfredRegles.ts`, lu par `alfred.sh`). |
| `monday-board.tsx` | Tableau de bord du lundi en haut de la page Objectifs : Gianni (acquisition) et Marc (closing), semaine et mois (calcul `_shared/tableauLundi.ts`, le même que l'outil `tableau_lundi`). |
| `point-lundi.tsx` | Point du lundi commun de Marc et Gianni, en tête de la page Objectifs (lot 4 des 20 idées du 13/12) : la note d'Alfred (journal des agents, « Point du lundi »), « À se dire » (`_shared/pointLundi.ts`, comme l'outil `tableau_lundi`) et le fil des sujets. |
| `comment-thread.tsx` | Fil de commentaires (`FilCommentaires`) des fiches marque du Pipeline, des collabs et du point du lundi (lot 4 des 20 idées du 13/12) : clé `commentaires` du blob, écrite par fusion ; « @Marc » ou « @Gianni » crée une tâche à son nom (règles `_shared/commentaires.ts`). |
| `brand-tile.tsx`, `cachet-field.tsx` | Tuile « marque + photo du créateur » des listes de Collabs (Gifting, Négociations) ; champ « Cachet » d'une collab (nature au choix, puis montant HT et devise si la nature en demande un ; format `_shared/cachet.ts`). |
| `collab-creator.tsx`, `collab-links.tsx`, `collab-take.tsx`, `collab-contenus.tsx` | Fiche collab : « Contenus reçus » (dépôts du créateur, transmis ou pas à la marque, `lib/contenusRecus.ts`) ; ce que le créateur a fait dans son espace (brief lu, concept à valider, posts et stats à 7 jours) ; « la collab au centre » (champ Collab, lien d'un objet vers sa collab, tout ce qui la concerne, `collabLinks.ts`) ; « Ce que je prends » pour les fondateurs (qui encaisse, commission, URSSAF, net, `compta.ts`). |
| `exclu-alert.tsx` | Au-dessus d'une réponse à une marque : les créateurs bloqués par une exclusivité avec un concurrent, puis ceux à vérifier (exclusivité pas confirmée, ou sans concurrents). |
| `creator-lookup.tsx`, `ig-dm-start.tsx` | Scouting : les collabs d'un créateur post par post et le résumé par marque (`ig-sourcing` mode `collabs`) ; « Écrire à @marque » (ouvre la conversation existante, sinon copie le message pour Instagram). |
| `find-contacts.tsx` | « Trouver des contacts » de la page Contacts : recherche par postes chez une marque, e-mail pro sur demande (FullEnrich, `src/lib/fullenrich.ts`). |
| `tel-field.tsx` | Ligne « Téléphone » des fiches marque (Contacts) et créateur : toucher le numéro propose Appeler, Ouvrir WhatsApp et Copier (feuille d'actions sur iPhone, menu sur ordinateur ; liens `src/lib/contactLinks.ts`). |
| `kit-rates-dialog.tsx`, `mediakit-roster.tsx`, `publish-site-button.tsx` | Media kit : grille de tarifs remplie depuis la page Tarifs (`mediakitRates.ts`) ; liste du roster avec l'état de chaque kit et la date des derniers chiffres réels ; bouton « Publier maintenant » (fonction `mediakit-publish`). |
| `mail-address-input.tsx`, `mail-models.tsx`, `mail-reactions.tsx`, `mail-sender.tsx` | Mails : champ À / Cc / Cci qui propose les adresses des créateurs et des contacts (`mailRecipients.ts`) ; modèles dans la réponse et le nouveau mail ; réactions emoji sous un message (`mailReactions.ts`) ; menu « De : » (boîte ou alias « Envoyer en tant que », `useSendAs.ts`). `mail-signature.tsx` : la signature qui partira, montrée sous le texte (ou « Sans signature »), dans toutes les fenêtres d'écriture. |

### Sous-dossiers

| Dossier | Contenu |
|---|---|
| `icons/` | `index.ts` : seule source d'icônes, app et site (réexporte `lucide-react` et remplace tout ce qui a un corps par la version pleine) ; `ttp-icons.tsx` : les icônes pleines (dessins Phosphor, MIT) ; `icons.test.ts` : liste des signes qui restent au trait. |
| `contracts/` | `contracts-home.tsx` (page d'arrivée Contrats), `contract-ui.tsx` (réglages, document), `contract-relance.tsx` (relancer une signature). |
| `mobile/` | Affichage iPhone : `ios-shell` (barre d'onglets, barre de titre, groupes), `ios-sheet` (feuilles, cachées avec leur page quand elle passe en arrière-plan), `more-screen` (écran « Plus »), `swipe-row`, `pull-to-refresh`, `offline-banner` (« Hors connexion » et mention « À jour à … » de la copie de l'appareil), `kept-page` (page d'un onglet du bas gardée ouverte et cachée : rafraîchissements, vidéos, animations et « + » de la barre de titre en pause tant qu'elle est cachée). |
| `ui/` | Briques d'interface (voir ci-dessous). |

### `src/components/ui/` par famille

| Famille | Fichiers |
|---|---|
| Mise en page et navigation | `page-header` (`PageFrame`, `PageHeaderRow`), `dashboard-sidebar` (primitives de menu, agence et créateur), `dash`, `welcome-modal`, `scaled-preview`, `phone-bar` (affichage téléphone de l'agence : actions en « ⋯ », pastilles, filtres compacts) |
| Onglets et filtres | `animated-tabs` (`Tabs`), `motion-tabs`, `morphing-tabs`, `folder-tabs` (onglets « dossier » de la page Agents, avec code couleur, pour fiche créateur, Roster, Scouting, Media kit, Sourcing, Contrats, Planning, Accès, Paramètres ; onglets simples avec pastille sur téléphone), `filter-bar`, `filter-panel`, `period-filter`, `date-range-picker`, `pill-search` |
| Formulaires | `form` (`AddButton`, `InlineForm`, champs), `select`, `checkbox`, `popover`, `status-select`, `creator-multi-picker`, `recipient-picker`, `image-field`, `avatar-upload`, `signature-picker`, `mediakit-theme-picker`, `subtask-checklist`, `creator-picker` (choix d'un créateur avec photos, créateurs bloqués par une exclusivité), `creator-mention` (créateur proposé sous « @ ») |
| Retours et statuts | `toast`, `alert`, `notifications`, `notification-panel`, `undo-send`, `loader`, `status-pill`, `be-ui-animated-badge`, `help-tip`, `tooltips`, `kbd`, `progress`, `deal-badge` (Gifting ou Rémunéré), `new-dot` (repère « nouveau ») |
| Données et graphiques | `carte-courbe` (courbe SVG maison : chiffre, périodes, doigt), `carte-rangs` (classements et parts), `stat-card`, `stats-bento`, `event-calendar`, `file-card-collections`, `progress-ring` (anneau de la journée, pages « Aujourd'hui ») |
| Avatars et icônes | `agency-avatar`, `creator-avatar`, `platform-icon`, `icon-tile` |
| Divers | `action-menu` (`ActionMenu`, `ConfirmDialog`), `expandable-action-bar`, `google-connect` (carte Google Agenda), `push-card` (notifications côté créateur, Menu › Réglages) |

## 5. Logique (`src/lib/`) par domaine

Règle : la logique pure (sans React ni Supabase) vit dans `src/lib/<nom>.ts`, avec son test
`src/lib/<nom>.test.ts` à côté. Les accès base sont dans des fichiers séparés (`*Db.ts`,
`use*.ts`).

| Domaine | Fichiers |
|---|---|
| Socle données | `supabase.ts` (client, clé anon), `db.ts` (insert / update / delete), `appState.ts` (blob agence `__app_state__`), `useLive.ts` (resynchronisation), `viewCache.ts`, `trash.ts` (corbeille), `useCreators.ts`, `money.ts`, `utils.ts`, `dates.ts`, `dateRange.ts`, `timeSeries.ts`, `safeUrl.ts` (protections des adresses et fichiers venus de l'extérieur), `nameMatch.ts` (retrouver les lignes d'un créateur dont le nom est écrit à la main, sans majuscules ni accents) |
| Nouvelles et rendez-vous | `nouvelles.ts`, `nouvellesDb.ts` (« Où en es-tu ? », le mot d'un créateur à l'agence : table `messages`, fil `nouvelles:<nom>`), `programmer.ts` (rendez-vous préparé avec son contexte), `phraseRdv.ts` (« mardi 14 h appel » compris), `agenda.ts`, `agendaDb.ts` (calendrier de l'iPhone), `raccourcis.ts` (menu de l'icône), `appuiLong.ts` |
| Navigation et interface | `nav.tsx`, `navSub.ts`, `navAction.ts`, `navSeen.ts`, `useNavBadges.ts`, `hiddenPages.ts`, `restrictedViews.ts`, `pageAliases.ts`, `viewHints.ts`, `tabs.ts`, `openIntent.ts`, `deepLink.ts`, `commandPalette.ts`, `search.ts`, `searchKinds.ts`, `useGlobalSearch.ts`, `settingsSearch.ts`, `folderTabs.ts`, `useFolderTones.ts`, `useVisitedTabs.ts`, `useStickyState.ts`, `pageMerges.ts`, `useEdgeFade.ts` (fondu au bord d'une rangée qui défile), `iosUi.ts`, `touch.ts`, `ease.ts`, `hooks/` (gestes), `collabTabs.ts` (Collabs à trois onglets ; les anciennes pages Gifting et Pipeline s'y ouvrent au bon onglet), `notifTabs.ts` (onglets du panneau de notifications), `haptics.ts` (petit « tic » du téléphone sur les actions qui comptent), `useEdgeSwipeBack.ts` (retour par glissement depuis le bord gauche), gestes de `hooks/` : `use-dismiss.ts`, `use-hover-gesture.ts`, `use-tap-gesture.ts`, `inputKeyboard.ts` (le bon clavier du téléphone selon le champ : téléphone, e-mail, SIREN, pourcentage, @, lien ; prop `keyboard` de `TextField`) |
| Socle données | `supabase.ts` (client, clé anon ; session gardée relue et oubliée, requêtes de données coupées en mode lecture hors connexion), `sessionHorsLigne.ts` (session expirée sans réseau : l'agence s'ouvre en lecture sur la copie de l'appareil, jamais avec un code de double authentification en attente ; seule Supabase Auth reste joignable jusqu'au retour de la session), `db.ts` (insert / update / delete), `appState.ts` (blob agence `__app_state__`), `useLive.ts` (resynchronisation ; `usePageActive` : faux dans une page gardée ouverte mais cachée, pour y mettre en pause sondages et animations), `viewCache.ts` (cache des pages ; pour l'agence, copie des écrans du matin gardée sur l'appareil) + `viewCopy.ts` (ses règles : liste blanche, compte, expiration à 7 jours, rôle retenu, mention « À jour à … ») + `viewCopyStore.ts` (rangement : IndexedDB, sinon localStorage plafonné ; effacement) + `useCopyAge.ts` (date de la copie qu'affiche une page), `trash.ts` (corbeille), `useCreators.ts`, `money.ts`, `utils.ts`, `dates.ts`, `dateRange.ts`, `timeSeries.ts`, `safeUrl.ts` (protections des adresses et fichiers venus de l'extérieur), `nameMatch.ts` (retrouver les lignes d'un créateur dont le nom est écrit à la main, sans majuscules ni accents) |
| Navigation et interface | `nav.tsx`, `navSub.ts`, `navAction.ts`, `navSeen.ts`, `useNavBadges.ts`, `hiddenPages.ts`, `restrictedViews.ts`, `pageAliases.ts`, `viewHints.ts`, `tabs.ts`, `openIntent.ts`, `deepLink.ts` (liens d'ouverture ; `creatorDeepLink` : fiche d'un créateur par son identifiant, `collabDeepLink`), `shareLink.ts` (« Partager le lien » : menu de partage sur téléphone, copie sur ordinateur), `commandPalette.ts`, `search.ts`, `searchKinds.ts`, `useGlobalSearch.ts`, `settingsSearch.ts`, `folderTabs.ts`, `useFolderTones.ts`, `useVisitedTabs.ts`, `useStickyState.ts`, `pageMerges.ts`, `useEdgeFade.ts` (fondu au bord d'une rangée qui défile), `iosUi.ts`, `touch.ts`, `ease.ts`, `hooks/` (gestes), `collabTabs.ts` (Collabs à trois onglets ; les anciennes pages Gifting et Pipeline s'y ouvrent au bon onglet), `notifTabs.ts` (onglets du panneau de notifications), `haptics.ts` (petit « tic » du téléphone sur les actions qui comptent), `keptPages.ts` (pages gardées ouvertes sur iPhone d'un onglet du bas à l'autre, et sous-onglet à y rouvrir), `useEdgeSwipeBack.ts` (retour par glissement depuis le bord gauche, côté créateur et côté agence : fiche créateur, page ouverte depuis « Plus », mail ouvert ; la zone la plus profonde gagne) + `edgeSwipe.ts` (ses règles), gestes de `hooks/` : `use-dismiss.ts`, `use-hover-gesture.ts`, `use-tap-gesture.ts` |
| Apparence | `accent.ts` (thèmes Clair par défaut, Verre, Noir, Auto ; le Verre, un thème sombre en verre fumé posé sur une photo, est décrit en bas de `index.css` ; sa photo d'origine est dans `src/assets/verre/`, dessinée par `scripts/fond-verre.html` ; l'agence peut la remplacer pour toute l'équipe dans Paramètres → Apparence : `fondVerre.ts` fait les calculs (recadrage, flou, photo assombrie pour que le texte reste lisible), `fondVerreEquipe.ts` l'enregistre dans la clé `verreFond` du blob et dans le dossier `verre/` du bucket `avatars`, puis la pose sur la page), `theme.ts` (contexte React), `statusTone.ts` (un sens par couleur) |
| Mise à jour et santé | `appUpdate.ts` (`version.json`, `lazyImport`), `errorReport.ts` (journal des bugs : écran, JS, action, refus de la base ; `sendTestError` du bouton « Tester l'alerte ») + `bugSignal.ts` (ses règles : quels refus de la base sont des bugs, rôle en liste fermée, message « [test] »), `diagnostics.ts`, `features.ts` (fonctions en attente d'accord Meta, TikTok, Google) |
| Aujourd'hui et anticipation | `marquesDuJour.ts` + `useMarquesDuJour.ts` (marques à relancer, « Du contact au paiement », phrase du haut ; composant `components/chemin-paiement.tsx`, voir [`PARCOURS.md`](PARCOURS.md)), `aujourdhui.ts`, `anticipation.ts`, `todayMarks.ts` + `todayMarksDb.ts` + `useTodayMarks.ts` (« C'est fait » et « Demain » gardés par compte sur tous ses appareils, agence et créateur : table `today_marks`, copie sur l'appareil en repli et tant que le SQL n'est pas lancé), `relance.ts`, `useRelanceInvoices.ts`, `factureRelance.ts` (relance envoyée depuis l'app : destinataire, quand elle est comptée, fenêtre unique et compteur à jour sur les pages ouvertes), `controle.ts` + `controleDb.ts` (section « À corriger » : contrôle qualité des données, composant `components/controle-section.tsx`), `todayExplain.ts` (explication de chaque ligne dans le panneau de droite), `planningEcheances.ts` (fins de contrat et d'exclusivité, anniversaires posés sur le Planning en lecture seule) |
| To-do | `todoCreators.ts` + `todoCreatorsDb.ts` (plusieurs créateurs), `todoQuickAdd.ts`, `todoProgress.ts`, `todoStatus.ts`, `todoTri.ts` (mode « À trier » : tâches en retard, report à 7 jours, repère « classée sans suite » dans `done_by`, relances sans réponse, vue affichée pendant le tri sans toucher au mode mémorisé, lien qui ferme le tri, brouillons de la fiche vidés au changement de tâche), `routines.ts`, `todoVisibility.ts` (ce que le créateur voit des tâches et du planning de l'agence : `visiblePourCreateur`, tâches et rendez-vous internes), `activityEvents.ts` + `useActivityEvents.ts` (repères « nouveau » entre l'agence et les créateurs, table `activity_events`) |
| Mails | `mailSend.ts` (envoi, « Annuler l'envoi », brouillons), `mailSignature.ts`, `useMailSignatures.ts`, `useMailSettings.ts`, `mailTemplates.ts`, `mailThreadContext.ts` (contexte donné à Claude), `mailCollab.ts`, `mailAvatar.ts`, `useMailUnread.ts`, `useAttachments.ts`, `mailAddresses.ts`, `mailReply.ts` (à qui part une réponse dans un fil), `mailOptimistic.ts` (lu, archivé, supprimé affichés tout de suite, puis confirmés par Gmail), `mailDrafts.ts` (dossier « Brouillons »), `prefillDraft.ts` (brouillon gardé d'un mail pré-rempli qui suit la facture ou le devis corrigé, ou le signale à relire), `mailIgnored.ts` (expéditeurs « Pas à traiter », règle `_shared/mailIgnore.ts`), `mailModels.ts` (modèles fournis et ceux de l'agence), `mailReactions.ts` et `mailThreadReactions.ts` (réactions emoji), `mailReadSync.ts` (lu dans l'app = lu dans Gmail), `mailRecipients.ts` (adresses proposées après « @ »), `mailDayGroup.ts` (groupes Aujourd'hui, Hier, Cette semaine), `sentBy.ts` + `sentByDb.ts` (« Envoyé par »), `useSendAs.ts` (menu « De : »), `googlePhotos.ts` (photos Google des expéditeurs, fonction `mail-photos`), `creatorBoxMail.ts` (boîtes des créateurs dans la page Mails, fonction `creator-box-mail`) |
| Espace créateur | `creatorTabs.ts`, `creatorMissions.ts`, `creatorNextStep.ts`, `creatorGains.ts`, `creatorMail.ts`, `creatorMailCounts.ts`, `creatorTracking.ts`, `monthlyReport.ts`, `creatorOwed.ts` (« Ce qu'on te doit », collab par collab), `creatorToday.ts` (page « Aujourd'hui » du créateur), `creatorTodos.ts` (« À faire » du créateur), `briefPdf.ts` (PDF complet d'un brief, par le lien exact du document) |
| Mails | `mailSend.ts` (envoi, « Annuler l'envoi », brouillons), `mailSignature.ts`, `useMailSignatures.ts`, `useMailSettings.ts`, `mailTemplates.ts`, `mailThreadContext.ts` (contexte donné à Claude), `mailCollab.ts`, `mailAvatar.ts`, `useMailUnread.ts`, `useAttachments.ts`, `mailAddresses.ts`, `mailReply.ts` (à qui part une réponse dans un fil), `mailOptimistic.ts` (lu, archivé, supprimé affichés tout de suite, puis confirmés par Gmail), `mailDrafts.ts` (dossier « Brouillons »), `mailIgnored.ts` (expéditeurs « Pas à traiter », règle `_shared/mailIgnore.ts`), `mailModels.ts` (modèles fournis et ceux de l'agence), `mailReactions.ts` et `mailThreadReactions.ts` (réactions emoji), `mailReadSync.ts` (lu dans l'app = lu dans Gmail), `mailRecipients.ts` (adresses proposées après « @ »), `mailDayGroup.ts` (groupes Aujourd'hui, Hier, Cette semaine), `sentBy.ts` + `sentByDb.ts` (« Envoyé par »), `useSendAs.ts` (menu « De : »), `googlePhotos.ts` (photos Google des expéditeurs, fonction `mail-photos`), `creatorBoxMail.ts` (boîtes des créateurs dans la page Mails, fonction `creator-box-mail`) |
| Espace créateur | `creatorTabs.ts`, `creatorMissions.ts`, `creatorNextStep.ts`, `rappelsMatin.ts` + `rappelsMatinDb.ts` (interrupteurs « Rappels du matin » et « Mail du soir »), `nouvellesVues.ts` (il a ouvert son espace : pas de mail du soir), `creatorGains.ts`, `creatorMail.ts`, `creatorMailCounts.ts`, `creatorTracking.ts`, `monthlyReport.ts`, `creatorOwed.ts` (« Ce qu'on te doit », collab par collab), `creatorToday.ts` (page « Aujourd'hui » du créateur), `creatorTodos.ts` (« À faire » du créateur), `briefPdf.ts` (PDF complet d'un brief, par le lien exact du document) |
| Mails | `mailSend.ts` (envoi, « Annuler l'envoi », brouillons), `mailSignature.ts`, `useMailSignatures.ts`, `useMailSettings.ts`, `mailTemplates.ts`, `mailThreadContext.ts` (contexte donné à Claude), `mailCollab.ts`, `mailAvatar.ts`, `useMailUnread.ts`, `useAttachments.ts`, `mailAddresses.ts`, `mailReply.ts` (à qui part une réponse dans un fil), `mailOptimistic.ts` (lu, archivé, supprimé affichés tout de suite, puis confirmés par Gmail), `mailDrafts.ts` (dossier « Brouillons »), `mailIgnored.ts` (expéditeurs « Pas à traiter », règle `_shared/mailIgnore.ts`), `mailModels.ts` (modèles fournis et ceux de l'agence), `mailReactions.ts` et `mailThreadReactions.ts` (réactions emoji), `mailReadSync.ts` (lu dans l'app = lu dans Gmail), `mailRecipients.ts` (adresses proposées après « @ »), `mailDayGroup.ts` (groupes Aujourd'hui, Hier, Cette semaine), `sentBy.ts` + `sentByDb.ts` (« Envoyé par »), `useSendAs.ts` (menu « De : »), `googlePhotos.ts` (photos Google des expéditeurs, fonction `mail-photos`), `creatorBoxMail.ts` (boîtes des créateurs dans la page Mails, fonction `creator-box-mail`) |
| Espace créateur | `creatorTabs.ts`, `creatorMissions.ts`, `creatorNextStep.ts` (dont `invoiceDepositDue` : facture vraiment attendue, pour « Ta prochaine étape » et le bouton « Déposer ma facture » d'une mission), `creatorGains.ts` (dont `derniereFacture` : bloc « Dernière facture » de l'Accueil, marque seule et part nette ; `encaissePourToi` : vignette « Encaissé pour toi » de Mes informations, part nette des factures payées), `creatorMail.ts`, `creatorMailCounts.ts`, `creatorTracking.ts`, `monthlyReport.ts`, `creatorOwed.ts` (« Ce qu'on te doit », collab par collab, avec le jour où la marque a payé ; bloc « Ton paiement » de la fiche d'une collab : `owedForCollab`, `owedPhrase`), `depotFichier.ts` (envoi d'un fichier dans le bucket `documents` : limite de 25 Mo `DOCUMENTS_MAX_OCTETS`, motif d'un refus du stockage, trop gros, type, refus ou réseau, et le message juste), `envoiResumable.ts` (« Envoyer mon contenu » au-delà de 6 Mo : envoi par morceaux de 6 Mo vers Supabase Storage, protocole TUS, qui reprend où il s'est arrêté après une coupure, nouveaux essais puis pause, logique pure testée) + `envoiResumableXhr.ts` (ses demandes dans le navigateur, et l'envoi signé en une fois des petits fichiers, avec une garde contre une connexion muette), `envoiInterrompu.ts` (« Envoi interrompu : <fichier> » après la fermeture de l'app : adresse TUS, chemin et identité du fichier gardés sur l'appareil, sans jeton ni contenu ; le même fichier choisi à nouveau reprend où il s'était arrêté, effacé après réussite, annulation, déconnexion ou 24 h), `agendaFocus.ts` (un rendez-vous touché dans l'Accueil ou Aujourd'hui ouvre le Planning sur son mois ou sa semaine, fiche ouverte : prop `focusId` de `event-calendar`), `partage.ts` (bouton « Partager » du media kit : menu de partage du téléphone, sinon copie du lien ; `partagerFichier` : partage d'un fichier, le PDF des stats Instagram), `creatorToday.ts` (page « Aujourd'hui » du créateur), `creatorTodos.ts` (« À faire » du créateur), `briefPdf.ts` (PDF complet d'un brief, par le lien exact du document) |
| Traduction | `i18n.tsx`, `i18n/en.ts`, `i18n/en-shared.ts`, `i18n/en-creatorSpace.ts`, `i18n/en-creatorPages.ts` |
| Compta, l'année | `comptaAnnee.ts` (mois, trimestres, seuils, livre des recettes, TVA à vérifier, points à compléter), `comptaDossier.ts` (contenu du classeur Excel du comptable), `comptaDossierFichier.ts` (le fichier, chargé au clic) ; suivi des lots dans `docs/compta-lots.md` |
| Facturation et argent | `invoice.ts` (calcul unique HT, TVA, commission, reversement, au centime ; `invoiceTotals` pour une facture enregistrée), `reversements.ts` (dû, versé, reste par créateur, même calcul que les gains du créateur), `commission.ts` (`rateFor` : taux de la fiche sans tenir compte des majuscules), `compta.ts` + `comptaRates.ts` (micro-entreprise : CA, URSSAF, TVA, compte pro, mode d'encaissement par collab, déclarations à faire et « C'est déclaré » ; sources dans `docs/compta-micro.md`), `comptaDb.ts` (lectures de la page Compta, « C'est déclaré » rangé dans `comptaSettings`), `useComptaDeclarations.ts` (déclarations URSSAF à faire, mêmes chiffres que Compta, pour la ligne de l'Accueil), `useFounder.ts` (montants visibles des fondateurs seulement), `pricing.ts` (ancien moteur : UGC, calcul du media kit), `pricingTTP.ts` + `_shared/tarif.ts` (méthode TARIF, aussi lue par l'outil Claude `methode_tarif`), `facturationResume.ts` (chiffres « à encaisser » du haut de Facturation), `quotes.ts` (devis, blob `quotes`), `invoicePrefill.ts` (« Créer le devis » ou « Créer la facture » ouvre Facturation déjà remplie), `pricingForm.ts` et `pricingTTPDb.ts` (page Tarifs : textes, lignes et barème de la méthode TARIF), `creatorAudience.ts` (audience d'un créateur par plateforme, pour Tarifs et la grille du media kit), `prixGrille.ts` + `prixGrilleDb.ts` (onglet Grille de Tarifs : barème par tranches d'abonnés, engagement lissé, packs) |
| Facturation et argent | `invoice.ts` (calcul unique HT, TVA, commission, reversement, au centime ; `invoiceTotals` pour une facture enregistrée), `reversements.ts` (dû, versé, reste par créateur, même calcul que les gains du créateur), `commission.ts` (`rateFor` : taux de la fiche sans tenir compte des majuscules), `compta.ts` + `comptaRates.ts` (micro-entreprise : CA, URSSAF, TVA, compte pro, mode d'encaissement par collab ; sources dans `docs/compta-micro.md`), `useFounder.ts` (montants visibles des fondateurs seulement), `pricing.ts` (ancien moteur : UGC, calcul du media kit), `pricingTTP.ts` + `_shared/tarif.ts` (méthode TARIF, aussi lue par l'outil Claude `methode_tarif`), `facturationResume.ts` (chiffres « à encaisser » du haut de Facturation), `quotes.ts` (devis, blob `quotes`), `invoicePrefill.ts` (« Créer le devis » ou « Créer la facture » ouvre Facturation déjà remplie), `pricingForm.ts` et `pricingTTPDb.ts` (page Tarifs : textes, lignes et barème de la méthode TARIF), `creatorAudience.ts` (audience d'un créateur par plateforme, pour Tarifs et la grille du media kit), `docMail.ts` + `docMailDb.ts` (« Envoyer au client » : destinataire, adresse de la marque dans les fiches Contacts de l'agence, objet et texte du mail, devis passé « Envoyé » une fois le mail parti, aussi après « Réessayer ») |
| Mails | `mailSend.ts` (envoi, « Annuler l'envoi », brouillons), `mailSignature.ts`, `useMailSignatures.ts`, `useMailSettings.ts`, `mailTemplates.ts`, `mailThreadContext.ts` (contexte donné à Claude), `mailCollab.ts`, `mailAvatar.ts`, `useMailUnread.ts`, `useAttachments.ts`, `mailAddresses.ts`, `mailReply.ts` (à qui part une réponse dans un fil), `mailOptimistic.ts` (lu, archivé, supprimé affichés tout de suite, puis confirmés par Gmail), `mailDrafts.ts` (dossier « Brouillons »), `mailIgnored.ts` (expéditeurs « Pas à traiter », règle `_shared/mailIgnore.ts`), `mailModels.ts` (modèles fournis et ceux de l'agence), `mailReactions.ts` et `mailThreadReactions.ts` (réactions emoji), `mailReadSync.ts` (lu dans l'app = lu dans Gmail), `mailRecipients.ts` (adresses proposées après « @ »), `mailDayGroup.ts` (groupes Aujourd'hui, Hier, Cette semaine), `sentBy.ts` + `sentByDb.ts` (« Envoyé par »), `useSendAs.ts` (menu « De : »), `googlePhotos.ts` (photos Google des expéditeurs, fonction `mail-photos`), `creatorBoxMail.ts` (boîtes des créateurs dans la page Mails, fonction `creator-box-mail`) |
| Espace créateur | `creatorTabs.ts`, `creatorMissions.ts`, `creatorNextStep.ts`, `creatorGains.ts`, `creatorMail.ts`, `creatorMailCounts.ts`, `creatorTracking.ts`, `monthlyReport.ts`, `creatorOwed.ts` (« Ce qu'on te doit », collab par collab), `creatorToday.ts` (page « Aujourd'hui » du créateur), `contenuEnvoye.ts` + `contenuEnvoyeDb.ts` (« C'est fait » sur un contenu envoyé hors de l'app : petit fichier déposé dans son dossier, qui arrive dans « Les créateurs attendent » ; le lien s'ouvre directement côté agence ; un contenu déposé, par là ou par « Envoyer mon contenu », ne revient plus en « à rendre » le lendemain, 30 jours au plus : `contenuDejaEnvoye`, lu par `creatorNextStep.ts` et `creatorToday.ts`), `creatorTodos.ts` (« À faire » du créateur), `briefPdf.ts` (PDF complet d'un brief, par le lien exact du document) |
| Traduction | `i18n.tsx`, `i18n/en.ts`, `i18n/en-shared.ts`, `i18n/en-creatorSpace.ts`, `i18n/en-creatorPages.ts` |
| Facturation et argent | `invoice.ts` (calcul unique HT, TVA, commission, reversement, au centime ; `invoiceTotals` pour une facture enregistrée), `factureStatut.ts` + `factureStatutDb.ts` (changement de statut d'une facture et ses suites, partagé par le badge de Facturation et « Payée » d'Aujourd'hui : « ton versement arrive » au créateur, collab à « Paiement marque reçu »), `reversements.ts` (dû, versé, reste par créateur, même calcul que les gains du créateur), `commission.ts` (`rateFor` : taux de la fiche sans tenir compte des majuscules), `compta.ts` + `comptaRates.ts` (micro-entreprise : CA, URSSAF, TVA, compte pro, mode d'encaissement par collab ; sources dans `docs/compta-micro.md`), `useFounder.ts` (montants visibles des fondateurs seulement), `pricing.ts` (ancien moteur : UGC, calcul du media kit), `pricingTTP.ts` + `_shared/tarif.ts` (méthode TARIF, aussi lue par l'outil Claude `methode_tarif`), `facturationResume.ts` (chiffres « à encaisser » du haut de Facturation), `quotes.ts` (devis, blob `quotes`), `invoicePrefill.ts` (« Créer le devis » ou « Créer la facture » ouvre Facturation déjà remplie), `pricingForm.ts` et `pricingTTPDb.ts` (page Tarifs : textes, lignes et barème de la méthode TARIF), `creatorAudience.ts` (audience d'un créateur par plateforme, pour Tarifs et la grille du media kit) |
| Contrats | `contractRegistry.ts` + `contractRegistryDb.ts`, `contractDuration.ts`, `brandContract.ts` (moteur Marque × Créateur et UGC), `representationContract.ts`, `contractRender.ts` (contrat rendu pour Alfred, copié dans `agents/alfred/contrats.mjs` par `npm run alfred:contrats`), `documentTtp.ts` (les beaux PDF d'Alfred : idées, plans d'action, propositions, bilans ; même copie), `agencySignature.ts`, `useExclusivites.ts` (exclusivités lues par la page Exclusivités, le choix d'un créateur et les Mails), `exclusiviteDoc.ts` (nom du contrat dans Documents), `pdfText.ts` (texte d'un PDF lu dans le navigateur, « Lire un contrat »), `creatorExclu.ts` (créateur en exclusivité avec l'agence : colonne `creators.exclu` et blob `creatorExclusive`), `alfredDocs.ts` + `rapportCollab.ts` (documents fabriqués par Alfred avec les moteurs de l'app : contrats et rapport de fin de collab, embarqués dans `agents/alfred/contrats.mjs`) |
| Textes affichés | `typographie.ts` (espaces insécables : « € », « % », dates, posés sur toute l'app) |
| PDF | `pdfDoc.ts` (identité commune des documents), `printPdf.ts` (`printHtml`), `htmlPdf.ts` (`htmlToPdfAttachment` : vrai fichier PDF d'un document, au rendu de l'impression, pour le joindre à un mail ; jsPDF chargé à la demande), `igStatsExport.ts` (document « Statistiques Instagram » : chiffres clés 28 j, audience des abonnés en barres, meilleurs posts récents, mention Meta ; rien d'inventé, « — » si absent), `pdfLayout.ts` (sa partie pure : polices, pages A4, sauts de page), `ficheTarifs.ts` (fiche tarifs d'un créateur pour une marque : formats, packs, conditions, sans le plancher ; tout en Instrument Sans, une page), `fichierNavigateur.ts` (télécharger un fichier fabriqué, écran tactile), `nomPiece.ts` (titre d'une pièce jointe, l'extension reste) |
| Briefs, collabs, bilans | `briefResume.ts`, `collabs.ts` (11 étapes), `collabAuto.ts` + `collabAutoDb.ts` (étapes qui avancent toutes seules : facture payée → étape 9, versement qui solde la facture → étape 10, collab créée ou gagnée → prospect « Signé » ; règles et écritures dans `_shared/collabAuto.ts` et `_shared/collabAutoDb.ts`), `campaignRecap.ts`, `engagement.ts`, `objectivesTrend.ts`, `platform.ts`, `briefStatus.ts` (statut et ordre de la liste des briefs), `briefConcept.ts` + `briefConceptDb.ts` (« J'ai lu » et concept proposé par le créateur), `collabPosts.ts` + `collabPostsDb.ts` (lien du post et stats à 7 jours déclarés par le créateur, table `collab_posts`), `collabLinks.ts` + `collabLinksDb.ts` (la collab au centre : objets reliés par `collab_id`, suggestions, tâche de chaque étape), `checklistCollab.ts` (checklist reliée à sa collab, cochée par l'étape), `dealKind.ts` (Gifting ou rémunéré) |
| Suivi des créateurs (agence) | `suiviCreateur.ts` (le bloc « Où on en est » de la fiche et les alertes d'un créateur, sans IA) + `useSuiviCreateur.ts` (ses lectures : collabs, étapes et, pour les fondateurs, reversements), `memoireCreateur.ts` (« À savoir » : ranger, attribuer et écrire une note de `agent.memoire_createurs`), `creatorJournalDb.ts` (enregistrer le journal d'un créateur, puis faire relire sa fiche) ; écran `components/suivi-createur.tsx`. Les règles d'alerte et du prochain point restent dans `creatorTracking.ts` (`computeAlerts`, `pointEnAttente`), le rappel du jour dans `aujourdhui.ts` (`pointItems`). Suivi des lots : [`feuille-de-route-decembre.md`](feuille-de-route-decembre.md). |
| Contacts et prospection | `touches.ts` + `touchesDb.ts`, `contactRelance.ts`, `sequencesDuJour.ts` (« Séquences du jour » de la page À contacter : relances J+5 et J+12 dues ou en retard, relance déjà partie « Envoyé » d'après le journal de la fiche, même règle que la relève, « Fait » après un passage de la relève, demande à Claude pour le brouillon ; règles `_shared/sequence.ts`) + `sequenceDb.ts` (« Fait » : l'étape avance, datée de l'heure du mail noté et pas du clic, écrite seulement si la séquence n'a pas changé depuis sa lecture), `prospectMouvement.ts` (Négociations : dernier mouvement d'une marque, échange noté ou fiche modifiée, badge « Immobile depuis X j », tri « les plus anciennes d'abord », « Clientes qui dorment » = règle d'Alfred `_shared/marquesDormantes.ts`), `brandRecord.ts` + `brandRecordDb.ts` (fiche marque : collabs, chiffre d'affaires pour les fondateurs, gifts, historique mail), `contactCard.ts` (« Copier la fiche »), `prospectProposal.ts` + `prospectsDb.ts` (Tarifs → prospect → collab), `fullenrich.ts` (FullEnrich côté app, par la fonction `fullenrich` : la clé reste sur le serveur), `tableauGianni.ts` (tableau de Gianni : taux de commission noté et lu sans jamais le deviner, commission du mois, marques passées à Marc ; lot 5 des 20 idées du 13/12) |
| Pages de vente | `pagesVenteDb.ts` (lecture, écriture avec `version`, prix de la grille, images et vidéos) ; règles dans `_shared/pageVente.ts` |
| Contacts et prospection | `touches.ts` + `touchesDb.ts`, `contactRelance.ts`, `brandRecord.ts` + `brandRecordDb.ts` (fiche marque : collabs, chiffre d'affaires pour les fondateurs, gifts, historique mail), `contactCard.ts` (« Copier la fiche »), `prospectProposal.ts` + `prospectsDb.ts` (Tarifs → prospect → collab), `fullenrich.ts` (FullEnrich côté app, par la fonction `fullenrich` : la clé reste sur le serveur), `contactLinks.ts` (coordonnées actives d'une fiche : lien `tel:`, WhatsApp au format international, profil Instagram ou TikTok) |
| Scouting et sourcing | `scouting.ts`, `niche.ts`, `sourcingScore.ts`, `igRivals.ts`, `ttRadar.ts`, `scoutToRoster.ts` (un profil du Scouting qui signe passe au roster, sans doublon), `spiderEngine.ts` (moteur des pattes de l'araignée, partagé avec les vidéos TTP), `radarLoad.ts` (lecture du radar Instagram en deux temps, erreurs « absente », « lent », « autre ») |
| Réseaux sociaux | `instagram.ts`, `igIncitation.ts` (carte « Connecte ton Instagram », état et message de relance du Roster), `igFeed.ts`, `igPlanner.ts`, `tiktok.ts`, `youtube.ts`, `rosterAudience.ts` (chiffres du jour TikTok et YouTube, colonnes `creators.tt` et `creators.yt`) |
| Media kits | `mediakitSlug.ts` (même calcul que le site), `mediakitThemes.ts` (mêmes ids que le site), `mediakitBiosEn.ts`, `mediakitRates.ts` + `mediakitRatesDb.ts` (prix de la page Tarifs → grille « Tarifs indicatifs » du kit), `mediakitRoster.ts` (état du kit de chaque créateur), `mediakitOuvertures.ts` (compteur anonyme des ouvertures : total de 7 jours dans la liste, ligne « ouverts hier » de la cloche), `mediakitControleDb.ts` (bouton « Mettre à jour » : chiffres réels mis dans le kit) |
| Équipe, agents, notifications | `team.ts`, `useMyName.ts`, `push.ts`, `appBadge.ts`, `useNotifications.ts` (cloche, agence seulement), `bellRefresh.ts` (rythme de la cloche : une lecture par minute au plus, tout de suite au retour dans l'app et après une action qui la concerne, `signalBell`), `notifLocal.ts`, `notifTexts.ts`, `aValider.ts` + `aValiderDb.ts` (file « À valider » de la page Agents : ce que « Valider » déclenche), `connexionsClaudeDb.ts` (connexions Claude de l'agence, fondateurs : liste et réglages par fonctions SQL), `alfredApp.ts` (Alfred dans l'app, miroir de `_shared/alfredPont.ts`), `widgetScript.ts` (lanceur du widget iPhone pour Scriptable, fonction `widget`) |
| Équipe, agents, notifications | `team.ts`, `useMyName.ts`, `push.ts`, `rdvNotif.ts` + `rdvNotifDb.ts` (un rendez-vous déplacé ou annulé prévient le créateur), `notifIncitation.ts` (carte « Installe l'app » / « Active les notifications » de l'Accueil créateur : étape selon l'appareil, « Plus tard » 3 jours), `appBadge.ts`, `useNotifications.ts`, `notifLocal.ts`, `notifTexts.ts`, `aValider.ts` + `aValiderDb.ts` (file « À valider » de la page Agents : ce que « Valider » déclenche), `connexionsClaudeDb.ts` (connexions Claude de l'agence, fondateurs : liste et réglages par fonctions SQL), `alfredApp.ts` (Alfred dans l'app, miroir de `_shared/alfredPont.ts`), `widgetScript.ts` (lanceur du widget iPhone pour Scriptable, fonction `widget`) |
| Agenda et divers | `googleCalendar.ts` (connexion Google, bouton « Synchroniser », relance de la synchro après un enregistrement de rendez-vous), `synchroPlanifiee.ts` (relance groupée 2 s après la dernière écriture, nouvel essai si un passage tourne déjà), `gifting.ts`, `openLater.ts` (ouvrir un onglet après un `await` sur iPhone), `eventKind.ts` (type d'un évènement deviné d'après son titre, copie dans `_shared/eventKind.ts`), `ficheComplete.ts` (fiche créateur « complète à X % ») |

## 6. Edge Functions (`supabase/functions/`)

Jamais déployées par une fusion : « Déploiement des fonctions » (`.github/workflows/deploy-fonctions.yml`,
depuis `main`) ou Marc à la main (`supabase functions deploy <nom> --project-ref zizvggziggswhrbuyhuo`),
après le « oui » de Marc ou de Gianni pour ce déploiement (voir `../CLAUDE.md`, « Règle prod »).
Colonne « JWT » = réglage `verify_jwt` de `supabase/config.toml` ; « Contrôle » = ce que le
code vérifie en plus. Les crons sont des tâches `pg_cron` (heures UTC) qui appellent la
fonction avec `Authorization: Bearer <CRON_SECRET>`.

### Mails (Gmail)

| Fonction | Rôle | Appelée par | JWT | Contrôle | Cron |
|---|---|---|---|---|---|
| `gmail-history` | Fils avec un contact, boîte de réception par pages, coup d'œil sur les non lus | `Mails.tsx`, `Contacts.tsx`, `useMailUnread.ts` | oui | rôle agence | |
| `gmail-thread` | Fil complet, pièce jointe, lu / non lu / archivé | `Mails.tsx` | oui | rôle agence | |
| `gmail-send` | Envoi depuis la vraie boîte (partnerships@ ou talent@) | `mailSend.ts`, `Contacts.tsx`, `Debrief.tsx` | oui | rôle agence | |
| `gmail-trash` | Fil à la corbeille Gmail ou retour (jamais de suppression définitive) | `Mails.tsx` | oui | rôle agence | |
| `gmail-poll` | Nouveaux mails reçus → `email_activity` + push + tâches tirées des demandes (`tasks.ts`) ; de 18 h à 22 h à Paris, le mail du soir aux créateurs sans notifications (`soir.ts`), même si la relève échoue | pg_cron | non | CRON_SECRET ou agence | `*/5 * * * *` |
| `gmail-reconcile` | Mails envoyés → `contacts.last_contacted` et touches (`cc: true` si le contact n'était qu'en copie) ; à chaque passage, les séquences de prospection avancent d'après le journal des fiches (`avancerParJournal` de `_shared/sequence.ts`, même règle que l'app, une seule avance) | pg_cron | non | CRON_SECRET ou agence | `12 * * * *` |
| `creator-mail` | Boîte mail de l'espace créateur, filtrée côté serveur (logique pure dans `logic.ts`) | `creatorMail.ts` | oui | créateur = ses fils ; agence peut viser un créateur | |
| `mail-photos` | Photos de profil Google des expéditeurs (API People, deux boîtes ; logique `_shared/peoplePhotos.ts`) | `src/lib/googlePhotos.ts` | oui (absente de `config.toml`, défaut) | rôle agence | |
| `meet-invite` | Rendez-vous Google Agenda avec lien Meet et invitations | `components/meet-invite.tsx` | oui (absente de `config.toml`, défaut) | rôle agence | |
| `send-email` | Envoi via Resend | `Contacts.tsx`, `Mediakit.tsx`, `Vivier.tsx`, `Debrief.tsx` | oui | rôle agence | |

### Google Agenda

| Fonction | Rôle | Appelée par | JWT | Contrôle | Cron |
|---|---|---|---|---|---|
| `google-connect-url` | URL d'autorisation Google (state signé) | `googleCalendar.ts` | oui | rôle agence, origine autorisée | |
| `google-oauth-callback` | Retour de Google, jetons, premier cycle | navigateur (Google) | non | state signé | |
| `creator-box-callback` | Boîte Gmail d'un créateur reliée à TTP Suite : lien signé de 7 jours, puis retour de Google, jeton dans `creator_mail_boxes` (logique `_shared/creatorBox.ts`) | navigateur (créateur, Google) | non | state signé | |
| `creator-box-mail` | Page Mails › Boîtes créateurs : lire, rechercher et répondre dans la boîte reliée d'un créateur (sa signature Gmail) ; fondateurs seulement (écran `src/components/creator-box-mails.tsx`, logique `src/lib/creatorBoxMail.ts`) | app (fondateurs) | oui | JWT + fondateur | |
| `google-status` | Statut de connexion (sans jeton) | `googleCalendar.ts` | oui | rôle agence | |
| `google-disconnect` | Déconnexion propre | `googleCalendar.ts` | oui | fondateur (depuis le 27/11) | |
| `google-sync` | Synchro dans les deux sens `events` ↔ Agenda | pg_cron, `googleCalendar.ts`, appels internes | non | CRON_SECRET ou agence | `17 * * * *` |
| `google-watch-renew` | Renouvelle l'abonnement aux changements | pg_cron | non | CRON_SECRET | `0 1 * * *` |
| `google-webhook` | Reçoit les changements de Google | Google | non | jeton du canal | |

### Instagram, TikTok, YouTube

| Fonction | Rôle | Appelée par | JWT | Contrôle | Cron |
|---|---|---|---|---|---|
| `ig-avatar` | Profils Instagram du Scouting | `Vivier.tsx` | oui | rôle agence | |
| `ig-hashtag` | Posts par hashtag | `HashtagSearch.tsx` | oui | rôle agence | |
| `ig-sync` | Chiffres Instagram du roster (+ feed des 12 derniers posts, images copiées dans `avatars/feed/`), des collabs, des marques ; conformité des posts (tâches internes + journal `conformiteIncidents`) | pg_cron, `instagram.ts`, `ig-callback` | non | CRON_SECRET ou agence | `20 5 * * *` et `30 14 * * *` |
| `ig-connect` / `ig-callback` | Un créateur connecte son Instagram : connexion unifiée de Meta (Facebook Login for Business) quand `IG_CONFIG_ID` et `META_APP_SECRET` sont posés, sinon l'ancienne connexion Instagram (`_shared/instagram-login.ts`) ; lien de connexion de 7 jours (`ig-connect` action `lien`) ; chaque tentative notée dans `ig_connexions` par `ig-callback` (règles `_shared/igConnexion.ts` : raisons, messages, `actionAgence` ; `_shared/igRetour.ts` : `state` de 30 min, retour reçu deux fois `issueDoublon`, tâche d'aide) ; page de fin `public/instagram-relie/` (lien et espace créateur) ; checklist Meta `docs/INSTAGRAM-CONNEXION.md` | `instagram.ts` (espace créateur, fiche créateur) / navigateur | oui / non | créateur ou agence, lien : fondateurs / state signé ou lien signé | |
| `ig-deauth` | Meta prévient qu'un créateur a retiré l'app : créatrice retrouvée par l'identifiant Facebook noté à la connexion (sinon `ig_user_id`, `_shared/igSuppressionDb.ts`), jeton supprimé, `creators.ig.link` à null, ligne « annulation » dans `ig_connexions` | Meta (Facebook Login for Business › Paramètres, « URL de rappel pour les annulations d'autorisation ») | non | signature du `signed_request` (`META_APP_SECRET`, `IG_APP_SECRET` en secours) | |
| `ig-data-deletion` | Demande de suppression des données Instagram d'un créateur (retrouvé comme dans `ig-deauth`, ou par la ligne « annulation ») : jeton, lien, statistiques privées (fiche, feed, posts de collabs, mesures auto) ; répond `{ url, confirmation_code }` (page `app.ttpcreators.pro/instagram-donnees/`) ; ligne « suppression » dans `ig_connexions` | Meta (Facebook Login for Business › Paramètres, « URL de la demande de suppression des données ») | non | signature du `signed_request` (`META_APP_SECRET`, `IG_APP_SECRET` en secours) | |
| `ig-sourcing` | Sourcing, radar à marques, concurrents | pg_cron, `Sourcing.tsx`, `RivalWatch.tsx` | non | CRON_SECRET ou agence | `40 */2 * * *` |
| `ig-inbox` | DM du compte de l'agence ; action `backfill` : import de tout l'historique, par tranches (`_shared/igHistoriqueDb.ts`) | pg_cron, `Messages.tsx`, `ig-webhook` | non | CRON_SECRET ou agence | `25 */5 * * *` ; `*/3 * * * *` pour l'import (`ig-historique-import`, sans effet depuis la fin de l'import le 25/11) |
| `ig-send` | Envoie un DM depuis la page DM Instagram (dans les 24 h du dernier message de la personne ; logique `_shared/igSend.ts`) | `Messages.tsx` | oui (absente de `config.toml`, défaut) | rôle agence | |
| `ig-webhook` | Réception des DM en direct (Meta) | Meta | non | signature `X-Hub-Signature-256` | |
| `ig-publish` | Publie les posts programmés | pg_cron, `IgPlanner.tsx` | non | CRON_SECRET ou agence | `* * * * *` |
| `tt-connect` / `tt-callback` | Un créateur connecte son TikTok | `tiktok.ts` / navigateur | oui / non | créateur ou agence / state signé | |
| `tt-sync` | Chiffres TikTok des créateurs connectés | pg_cron, `tiktok.ts`, `tt-callback` | non | CRON_SECRET ou agence | `0 6 * * *` et `45 14 * * *` |
| `tt-radar` | Radar à collabs TikTok | pg_cron, `TikTokRadar.tsx` | non | CRON_SECRET ou agence | `0 7 * * *` |
| `yt-connect` / `yt-callback` | Un créateur connecte sa chaîne (retour via `public/yt-callback/`) | `youtube.ts` / navigateur | oui / non | créateur ou agence / state signé | |
| `yt-sync` | Chiffres YouTube des créateurs connectés | pg_cron, `youtube.ts`, `yt-callback` | non | CRON_SECRET ou agence | `15 6 * * *` et `50 14 * * *` |
| `yt-radar` | Radar à collabs YouTube | pg_cron, `YouTubeRadar.tsx` | non | CRON_SECRET ou agence | `30 7 * * *` |
| `yt-sourcing` | Sourcing YouTube | `Sourcing.tsx` | oui | rôle agence | |

### Espace créateur, équipe, système

| Fonction | Rôle | Appelée par | JWT | Contrôle | Cron |
|---|---|---|---|---|---|
| `creator-history` | Mesures d'engagement d'un créateur (pont vers le blob agence) | `CreatorSpace.tsx` | oui | créateur = les siennes | |
| `debrief-history` | Bilans d'un créateur (pont vers le blob agence) | `CreatorSpace.tsx` | oui | créateur = les siens | |
| `creator-report` | Données du rapport mensuel | `MonthlyReport.tsx` | oui | créateur = lui ; agence = le créateur demandé | |
| `create-access` | Crée un compte ou remet un mot de passe | `Acces.tsx` | oui | fondateur | |
| `team-notify` | Push « qui fait quoi » aux autres comptes agence | `team.ts` | oui | rôle agence | |
| `daily-digest` | Résumés push (matin, semaine, après-midi, rappel des stats) et notifications d'activité ; au passage de 8 h, tâche interne « Relancer … » pour chaque mission figée (`_shared/relanceFigeesDb.ts`) et rappel du matin de chaque créateur (`_shared/rappelsCreateursDb.ts` ; `{"kind":"rappels"}` : aperçu, `essai` : un compte ZZZ) | pg_cron, `push.ts`, `diagnostics.ts` | non | CRON_SECRET ou JWT | `0 6,7 * * *`, `0 6,7 * * 1`, `0 12,13 * * *`, `0 7,8 * * *` |
| `carte-vendredi` | « Ce que l'agence a fait pour toi » : la carte de la semaine d'un créateur (filtrée ici, règles `_shared/carteVendredi.ts`) et le push du vendredi 17 h | `carte-vendredi.tsx`, pg_cron | non | CRON_SECRET ou JWT (créateur = la sienne ; agence = le créateur demandé) | `0 15,16 * * 5` |
| `report-error` | Journal des crashs + push agence (anti-spam) ; l'alerte Telegram part du déclencheur `alerte_bug` sur `error_log` | `errorReport.ts` | non | aucun (crash possible hors connexion) | |
| `monthly-backup` | Sauvegarde mensuelle envoyée par mail aux fondateurs : CSV, réglages (sans le coffre), PDF des media kits, archive dans le bucket privé `backups` (logique `_shared/backup.ts`, `backupStatus.ts`, `drive.ts`) | pg_cron, `Parametres.tsx` | non | CRON_SECRET ou fondateur | `0 6 1 * *` |
| `sauvegarde-semaine` | Sauvegarde lisible du lundi : un fichier Excel (créateurs, collabs, factures) rangé dans Google Drive, « TTP Suite · Sauvegardes › Chaque semaine » ; « Télécharger » le renvoie directement (logique `_shared/sauvegardeLisible.ts`, `xlsx.ts`, `drive.ts`) | pg_cron, `Parametres.tsx` | non | CRON_SECRET ou fondateur | `30 5 * * 1` |
| `copie-fichiers` | Copie de chaque nuit dans Google Drive, « TTP Suite · Fichiers › créateur › type » : fichiers de l'app et PDF ou Word des mails reçus et envoyés, sans les vidéos ; un passage avance d'un morceau (`passage.ts`), le suivant reprend (logique `_shared/copieFichiers.ts`, registre `fichiers_copies`) | pg_cron, `Parametres.tsx` | non | CRON_SECRET ou JWT fondateur | `*/10 1-4 * * *` |
| `controle-matin` | Contrôle du matin : l'app, Alfred, Telegram, Instagram et les deux boîtes Gmail répondent-ils ? Message dans le groupe Telegram seulement en cas de panne (logique `_shared/controleMatin.ts`) | pg_cron, `ControleMatinPanel.tsx` (Diagnostic) | non | CRON_SECRET ou fondateur | `0 6,7 * * *` |
| `mediakit-publish` | « Publier maintenant » des media kits : relance le déploiement du site (`GITHUB_SITE_TOKEN`) | `publish-site-button.tsx` | non | rôle agence | |
| `fullenrich` | FullEnrich pour la page Contacts : personnes d'une marque, e-mail pro (et téléphone sur demande) ; la clé reste sur le serveur (appels `_shared/fullenrichApi.ts`) | `src/lib/fullenrich.ts` | oui (absente de `config.toml`, défaut) | rôle agence | |
| `rdv` | Page publique « Réserver une visio » (`app.ttpcreators.pro/rdv/`) : créneaux libres de Marc, rendez-vous Meet, contact et tâche, push, Telegram et mail (logique `_shared/rdv.ts`) | `public/rdv/rdv.js` | non | public : piège à robots, plafonds (`rdv_journal`) | |
| `proposition` | Page de vente privée d'une marque (`app.ttpcreators.pro/proposition/`) : rend la version en ligne, garde un choix ou une question, compte une ouverture avec l'accord du visiteur, prévient Marc et Alfred. |
| `lien` | Ouvre un lien court envoyé par l'agence (`/document/`, `/relier/`) : adresse signée du fichier refaite à chaque ouverture, ou départ d'une connexion Gmail ou Instagram. Même réponse si le lien est inconnu ou fini. |
| `site-lead` | Formulaire « Recevoir le roster » du site : contact « Lead site », tâche de tri pour Gianni, push générique (logique `_shared/siteLead.ts`) | site ttpcreators.pro | non | public : CORS du site, piège à robots, 30 demandes par heure | |
| `alfred-raccourci` | « Dis Siri, Alfred » : la phrase dictée sur l'iPhone de Marc devient une demande à Alfred (auteur « Marc (Siri) ») (logique `_shared/raccourci.ts`) | raccourci iPhone de Marc | non | code secret `ALFRED_RACCOURCI_SECRET` en en-tête, 30 demandes par heure | |
| `widget` | Données du widget iPhone, en lecture seule : tâches, planning de 7 jours, mails non lus ; `?script=1` sert le dessin (logique `_shared/widget.ts`, `widgetRenderer.ts`) | Scriptable (`src/lib/widgetScript.ts`) | non | clé du widget (empreinte en base) | |
| `alfred-pont` | Pont entre l'iMac d'Alfred et l'app : pouls, nouvelles de l'app, demandes « Demander à Alfred », réglages et règles, file WhatsApp synchronisée avec Telegram (idée 9), skills privées, pièces jointes et photos (logique `_shared/alfredPont.ts`) | iMac (`agents/alfred/telegram.mjs`) | non | secret `ALFRED_PONT_SECRET` | |
| `validation-telegram` | Webhook du bot « TTP Validation » : ✅ Confirmer / ❌ Refuser des propositions de l'agent de Marc dans le groupe Telegram, et `/id` (logique `_shared/validationTelegram.ts`, envoi `_shared/validationBot.ts`, SQL `agent.valider_par_telegram`) | Telegram (setWebhook) | non | en-tête `VALIDATION_WEBHOOK_SECRET`, clic de `TELEGRAM_CHAT_ID` seulement | |
| `agent-watchdog` | Alerte « Alfred ne répond plus » : pas de point du matin dans `agent.journal`, ou iMac muet depuis 15 minutes entre 7 h et 23 h → push aux fondateurs (logique `_shared/watchdog.ts`) | pg_cron | non | CRON_SECRET | `*/5 * * * *` |
| `dispos-du-mois` | Liste « Dispos de <mois> » pour les agences (Base créateurs › Listes, lien public), logique `_shared/disposDuMois.ts` et `disposDuMoisDb.ts` | pg_cron | non | CRON_SECRET | `45 6 1 * *` |
| `ttp-mcp` | Connecteur Claude : serveur MCP (`index.ts`), OAuth (`oauth.ts`), outils (`tools.ts`, accès fondateurs `admin.ts`, prospection autonome `autonomie.ts`, file d'envoi `envois.ts`, séquences `prospection.ts`, doublons de contacts `doublons.ts`, favoris des contacts `favoris.ts`, espace et alias d'un nouveau créateur `espace.ts`, une réponse intéressée devient un deal `deal.ts`, après une visio `visio.ts`, pipeline et prix à jour `ventes.ts`, media kit rempli d'après les captures `captures.ts`, recherche et lecture d'un fichier copié dans Drive `fichiers.ts`, signer un document `signature.ts`, lecture de la grille d'un créateur `grille.ts`), Gmail (`gmail.ts`), garde des media kits (`kitGarde.ts`), verrou des agents autonomes (`verrou.ts`, règles `_shared/verrouAgent.ts`) ; route `file-envoi` : la file des mails de prospection (`_shared/fileEnvoi.ts`) | Claude, ChatGPT, Alfred, `connecteur/`, `Parametres.tsx` ; pg_cron pour `file-envoi` | non | jetons propres hachés, rôle agence, outils fondateurs filtrés, adresses de retour `_shared/oauthRetour.ts`, connexion « agent » : envois et actions irréversibles validés dans la page Agents ; `file-envoi` : CRON_SECRET | `* * * * *` (`envoi-file-minute` → `ttp-mcp/file-envoi`) |

Les crons doublés (`6,7`, `12,13`, `7,8`) servent à tomber à la bonne heure de Paris été comme
hiver : la fonction ne garde que le bon passage. Hors fonction : `ttp-app-state-backup`
(sauvegarde quotidienne du blob, SQL seul) et `events-purge-tombstones` (évènements supprimés
déjà synchronisés, SQL seul).

### Tâches planifiées (`pg_cron`)

Relevé en base le 27 novembre 2026 (`select jobname, schedule from cron.job`). Heures UTC. Les
commandes en base contiennent le secret des crons : ne jamais les recopier dans un fichier
(marqueur `<CRON_SECRET>`).

| Tâche | Horaire | Appelle |
|---|---|---|
| `gmail-poll-5min` | `*/5 * * * *` | `gmail-poll` |
| `gmail-reconcile-1h` | `12 * * * *` | `gmail-reconcile` |
| `google-sync-hourly` | `17 * * * *` | `google-sync` |
| `google-watch-renew` | `0 1 * * *` | `google-watch-renew` |
| `ttp-daily-digest`, `ttp-weekly-digest`, `ttp-afternoon-digest`, `ttp-stats-reminder` | `0 6,7 * * *`, `0 6,7 * * 1`, `0 12,13 * * *`, `0 7,8 * * *` | `daily-digest` |
| `carte-vendredi` | `0 15,16 * * 5` | `carte-vendredi` |
| `ig-sync-quotidien`, `ig-sync-soir` | `20 5 * * *`, `30 14 * * *` | `ig-sync` |
| `tt-sync-quotidien`, `tt-sync-soir` | `0 6 * * *`, `45 14 * * *` | `tt-sync` |
| `yt-sync-quotidien`, `yt-sync-soir` | `15 6 * * *`, `50 14 * * *` | `yt-sync` |
| `ig-sourcing-2h` | `40 */2 * * *` | `ig-sourcing` (radar, plafond de quota 60 %) |
| `tt-radar-quotidien` | `0 7 * * *` | `tt-radar` |
| `yt-radar-quotidien` | `30 7 * * *` | `yt-radar` |
| `ig-inbox-horaire` | `25 */5 * * *` (toutes les 5 h, malgré son nom) | `ig-inbox` |
| `ig-historique-import` | `*/3 * * * *` | `ig-inbox` (`backfill`), seulement tant que l'import n'est pas fini : sans effet depuis le 25/11 ; arrêt proposé dans le tableau d'état(SQL 6/6 de la vague 1 : mis en pause) |
| `purge-historique-cron` | `30 3 * * *` | SQL seul (pas de fonction) : efface l'historique de pg_cron de plus de 7 jours (SQL 6/6 de la vague 1) |
| `ig-publish-minute` | `* * * * *` | `ig-publish` |
| `envoi-file-minute` | `* * * * *` | `ttp-mcp/file-envoi` (file d'envoi de la prospection) |
| `agent-watchdog` | `*/5 * * * *` | `agent-watchdog` |
| `monthly-backup` | `0 6 1 * *` | `monthly-backup` |
| `sauvegarde-semaine` | `30 5 * * 1` | `sauvegarde-semaine` |
| `copie-fichiers` | `*/10 1-4 * * *` | `copie-fichiers` (s'arrête aussitôt si tout est déjà copié) |
| `controle-matin` | `0 6,7 * * *` | `controle-matin` (travaille au passage de 8 h à Paris) |
| `dispos-du-mois` | `45 6 1 * *` | `dispos-du-mois` |
| `ttp-app-state-backup` | `0 2 * * *` | SQL : `backup_app_state()` |
| `events-purge-tombstones` | `0 2 * * *` | SQL : ménage des évènements supprimés |

### Code partagé (`supabase/functions/_shared/`)

| Fichier | Fournit | Utilisé par |
|---|---|---|
| `google.ts` | Client service, CORS, jetons Google, synchro Agenda, `CRON_SECRET`, comparaison à temps constant | presque toutes les fonctions |
| `synchroAgenda.ts` | La synchro Google Agenda sans réseau ni base (testée avec une base et un Google simulés) : quoi envoyer, quoi marquer synchronisé (`sync_source` à `'google'`, sous condition que `updated_at` n'ait pas bougé depuis la lecture), que faire d'une réponse de Google (412 : rendez-vous relu, le plus récent gagne ; 404 ou 410 sur une modification : id effacé, recréé une fois au passage suivant), le passage lui-même (`envoyerVersGoogle`, `appliquerLecture`, avec la base et Google en paramètres), ligne de journal par passage | `google.ts` (`runSyncCycle`, qui fournit la vraie base et le vrai Google), `google-webhook`, `google-sync`, `google-watch-renew`, `google-oauth-callback` |
| `texteSur.ts` | Textes que Postgres accepte toujours : `texteSur` retire le caractère nul et les moitiés d'emoji seules, `couper` coupe à une longueur sans casser d'emoji, `str` lit un texte reçu par un outil du connecteur (une seule définition) | fonctions qui écrivent des textes venus de l'extérieur (radars, DM, mails, journal des bugs, pont d'Alfred, rendez-vous, leads, `ttp-mcp`), app (réponse en DM, PDF de contrat, import CSV, Scouting, ids de la cloche) |
| `ecritureLot.ts` | Écriture par paquets : un paquet refusé pour ses données est réécrit ligne par ligne, seule la mauvaise ligne est perdue (et comptée) ; si les 10 premières lignes réessayées sont toutes refusées, le reste du paquet est compté refusé sans autre requête | `ig-sourcing`, `yt-sourcing`, `yt-radar`, `tt-radar`, `ig-inbox`, `igHistoriqueDb.ts`, app (import CSV des contacts) |
| `gmailBox.ts` | Les deux boîtes : partnerships@ (OAuth de l'app) et talent@ (compte de service) | fonctions `gmail-*`, `creator-mail`, `ttp-mcp` |
| `gfetch.ts` | Appels Gmail avec délai et nouvelles tentatives | mêmes fonctions |
| `push.ts` | Envoi Web Push (VAPID), cibles, purge des abonnements morts ; ce qui n'atteint aucun appareil d'un créateur est gardé pour son mail du soir (option `secours: false` : ne pas le garder) | `daily-digest`, `gmail-poll`, `report-error`, `team-notify` |
| `pushPayload.ts` | Format unique des notifications, miroir de `src/lib/deepLink.ts` ; `creatorFicheUrl` (fiche d'un créateur par son identifiant), `creatorPushUrl` (page de l'objet, sinon fiche du créateur) | `push.ts`, `mailNotif.ts`, `daily-digest`, `ig-callback` |
| `lienApp.ts` | Lignes « Ouvrir dans l'app : … » des messages d'Alfred (bouton Telegram) : page, objet, fiche d'un créateur | `ttp-mcp` (`fiche_createur`, `maj_chiffres_mediakit`, tâches, collabs) |
| `mailNotif.ts` | Une notification par fil, résumé au-delà de 3 | `gmail-poll` |
| `activityText.ts` | Phrase lisible du journal de l'équipe (aussi importé par l'app) | `team-notify`, `useNotifications.ts`, `Activite.tsx` |
| `state.ts` | `state` OAuth signé (anti-CSRF, 10 min par défaut), qui porte son usage (`via`) : un retour refuse un jeton émis pour un autre usage | fonctions `*-connect`, `*-callback`, `google-*` |
| `igRetour.ts` | Retour d'Instagram : 30 min pour un départ par lien (10 min depuis l'app), tâche interne « Aider … à connecter Instagram » après 2 essais ratés en 24 h | `ig-callback` |
| `backupTables.ts` | Sauvegarde mensuelle : chaque table sauvegardée (lue page par page dans l'ordre de sa clé primaire, `lireTable`) ou exclue exprès (raison dans le LISEZMOI), contrôle des tables en base ; le test fait échouer le build si une table créée dans `supabase/` n'est pas classée | `monthly-backup` |
| `instagram.ts`, `instagram-login.ts` | API de Meta (lecture des comptes pro, quota) ; connexion d'un créateur : connexion unifiée de Meta si `IG_CONFIG_ID` et `META_APP_SECRET` sont posés (`unifiee`, jeton « EAA… » appelé sur graph.facebook.com ; jeton utilisateur depuis le 01/12 : `echangeUtilisateur`, `/me/accounts`, jeton de la Page ; identifiant Facebook `fbUserId` pour les rappels), sinon l'ancienne connexion Instagram | fonctions `ig-*` et radars |
| `tiktok.ts` | TikTok Login Kit | `tt-*` |
| `youtube.ts`, `youtube-login.ts` | YouTube Data API (quota) et connexion d'un créateur | `yt-*` |
| `mentions.ts` | Comptes cités dans un post (Meta retire les @) | `ig-sync`, `ig-sourcing` |
| `conformite.ts` | Conformité des posts : mention « Collaboration commerciale » manquante, marque concurrente pendant une exclusivité, ou pendant une exclusivité encore « à vérifier » (pas comptée au tableau du lundi) | `ig-sync`, `tableauLundi.ts` |
| `igFeed.ts` | Feed Instagram d'un créateur (posts, chiffres, chemins d'images) | `ig-sync`, `ig-connect`, `igSuppression.ts` |
| `metaSignedRequest.ts` | Vérifie le `signed_request` de Meta (HMAC-SHA256, base64url, `signature.payload`), lit `user_id` ; `lireSignedRequestCles` essaie plusieurs clés (`META_APP_SECRET` puis `IG_APP_SECRET`) | `ig-deauth`, `ig-data-deletion` |
| `igSuppression.ts` | Ce qu'on efface à l'annulation et à la suppression des données Instagram, code de confirmation, page de statut ; note « (fb_user_id <id>) » de la connexion réussie et `creatricesDuFbUser` (dernière connexion réussie de chaque créatrice) | `ig-deauth`, `ig-data-deletion`, `ig-callback` |
| `igSuppressionDb.ts` | Retrouve la ou les créatrices d'un rappel de Meta : identifiant Facebook, puis `ig_accounts.ig_user_id`, puis ligne « annulation » | `ig-deauth`, `ig-data-deletion` |
| `controle.ts` | Contrôle qualité des données : brouillons échus, collab publiée sans facture, étapes en retard sur l'argent, créateur hors roster, prospect resté ouvert, cachet illisible, brief cassé, tâche cochée pas « Fait », fiche incomplète, étiquettes de contacts ; corrections sûres, problèmes masqués (blob `controleIgnores`) ; `facturesDeCollab` (les factures d'une collab) sert aussi au point argent | app (`src/lib/controle.ts`, section « À corriger » d'Aujourd'hui), `ttp-mcp` (`controle_donnees`, Alfred au point de 9 h), `argentSuivi.ts` |
| `controleCreateurs.ts` | Règles « ce que voit chaque créateur » du contrôle : nom écrit qui ne correspond à aucun compte, tâche visible qui en dit trop, pastille « nouveau » sur un élément fermé, mission figée depuis plus de 14 jours | `controle.ts`, `relanceFigees.ts` |
| `relanceFigees.ts`, `relanceFigeesDb.ts` | Tâche interne « Relancer <Marque> pour <Créateur> : étape <n> depuis <j> jours » pour chaque mission figée : une seule ouverte par collab (étiquette `RELANCE` + `collab_id`), 7 jours d'attente après une coche, cochée toute seule quand la collab avance | `daily-digest` |
| `tempsForts.ts` | Les temps forts de l'année, seule liste : dates fixes, calculées ou relevées (`DATES_RELEVEES`, à compléter chaque année), fenêtre de proposition de 56 à 42 jours avant | `strategie.ts` (outil `strategie`), `src/lib/anticipation.ts` |
| `livraisons.ts`, `livraisonsDb.ts` | Contenu attendu aujourd'hui et pas déposé : tâche interne « Contenu attendu » (étiquette `LIVRAISON`, une par brief et par échéance, cochée toute seule) et ligne du résumé de 8 h ; contenus à rendre des créateurs sans notifications | `daily-digest`, `ttp-mcp` (`messages_createurs_du_jour`) |
| `rappelsCreateurs.ts`, `rappelsCreateursDb.ts` | Rappel du matin de chaque créateur abonné aux notifications, au plus un, le plus urgent : contenu à rendre (trois jours avant, la veille, le jour même, tant que rien n'est déposé), stats à 7 jours d'un post, brief pas lu 2 puis 5 jours après sa transmission, stats du mois du 1er au 3 ; jamais de tâche ni de rendez-vous, jamais de montant. Règles de l'espace créateur recopiées (test `src/lib/rappelsCreateursSync.test.ts`), journal `rappels_createurs` (un par créateur et par jour), réglages `notifPrefs.pushRappelsCreateurs` et `creators.rappels_matin` ; aperçu et essai sur un compte ZZZ | `daily-digest` |
| `mailDuSoir.ts`, `mailDuSoirDb.ts`, `nouvellesGardees.ts` | Mail du soir aux créateurs qu'aucune notification n'atteint : nouvelles gardées à chaque envoi raté (`nouvelles_createurs`), puis un seul mail par jour à 18 h (`mails_du_soir`), dans sa langue, une ligne par objet, jamais de montant ni d'objet de mail. Juste avant d'écrire, chaque objet est relu : supprimé, redevenu interne ou passé à un autre, il disparaît. Rien si le créateur l'a coupé, est inactif, a ouvert son espace ou si son adresse a été refusée depuis 30 jours. Règles pures et testées | `push.ts`, `gmail-poll/soir.ts`, `ttp-mcp` (`prevenir_createur`) |
| `montant.ts` | Un texte cite-t-il une somme (« 500 € », « 1 200 euros », « $500 ») ? | `mailDuSoir.ts`, `ttp-mcp` (`prevenir_createur`) |
| `notifAnglais.ts` | En anglais, les textes que les pages de l'agence écrivent en français dans une notification au créateur | `daily-digest` |
| `exclusivites.ts` | Exclusivités des créateurs : deux niveaux (« bloque », « à vérifier ») par marque, catégorie lue dans le nom de la marque (mot entier pour un terme court), créateur retrouvé par son prénom (`memeCreateur`), lecture d'un contrat (règles fixes, négation seulement collée au mot), lignes d'un même fil de mails fusionnées (jamais celle d'un autre créateur, registre relu avant d'écrire) | app (`useExclusivites.ts`, page Exclusivités, choix d'un créateur, Mails), `ttp-mcp`, `gmail-poll`, `conformite.ts`, `disposDuMois.ts` |
| `disposDuMois.ts`, `disposDuMoisDb.ts` | Dispos du mois pour les agences : créateurs actifs, chiffres par réseau, prix agence indicatif (méthode TARIF), catégories prises en exclusivité sans la marque ; enregistrement dans `creator_lists.dispos` | app (`BaseCreateurs.tsx`, bouton « Générer les dispos du mois »), `ttp-mcp` (outil `dispos_du_mois`), `dispos-du-mois` |
| `collabAuto.ts`, `collabAutoDb.ts` | Étapes automatiques (logique pure, puis écritures idempotentes qui ne bloquent jamais) : facture payée → collab à l'étape 9, versement qui solde sa facture (ou collab désignée) → étape 10, collab créée ou gagnée → prospect ouvert de la marque « Signé » | app (`Facturation.tsx`, `Reversements.tsx`, `Collabs.tsx` via `src/lib/collabAutoDb.ts`), `ttp-mcp` (`preparer_facture`, `modifier_element`, `creer_element`, `noter_reversement`) |
| `mailTasks.ts` | Demandes d'un mail reçu → tâches (règles fixes FR/EN, échéances, sans IA) | `gmail-poll` (`gmail-poll/tasks.ts`) |
| `signals.ts` | Partenariat payé, emails, « déjà en agence » | `ig-inbox`, `ig-sourcing`, `yt-*` |
| `brandmatch.ts` | Une publication cite-t-elle la marque ? | `tt-sync`, `yt-sync` |
| `autoStats.ts` | Stats du mois relevées toutes seules | `ig-sync`, `tt-sync` |
| `inbox.ts` | Touches de prospection tirées des DM | `ig-inbox` |
| `meetEvent.ts` | Rendez-vous Meet (logique pure, testée) | `meet-invite` |
| `igHistorique.ts`, `igHistoriqueDb.ts` | Import de tout l'historique des DM Instagram, par tranches reprenables (curseur Meta dans `ig_sync_state.inbox_historique`, pause à 75 % du quota, `_shared/quotaMeta.ts`, conversations de plus de 3 ans laissées de côté) | `ig-inbox` (`action: "backfill"`), `ttp-mcp` (`importer_historique_instagram`) |
| `agenceDetection.ts` | Un créateur est-il en agence : « oui », « non » ou « a_verifier » + nom (agences connues, email ou @ d'agence, « représentée par ») | `profilInstagram.ts` |
| `profilInstagram.ts`, `profilInstagramDb.ts` | Profil lu par Business Discovery (email de la bio, engagement, dernier post, agence, et avec `avec_posts` les 25 derniers posts marqués COLLAB) et mise à jour de la Base créateurs (`ig_profiles`) ; scan par lots | `ttp-mcp` (`lire_profil_instagram`, `lire_profils_instagram`, `scanner_base_createurs`) |
| `radarPool.ts` | Quels comptes du Scouting le radar relit : jamais les écartés, les nouveaux d'abord, les autres au plus tous les 7 jours | `ig-sourcing` |
| `hunter.ts` | Hunter : e-mails pro d'une marque (domain-search, email-finder, vérification). Mis de côté le 24/11 (FullEnrich seulement, ne pas créer de compte) : sans clé `HUNTER_API_KEY`, rien n'est appelé | `ttp-mcp` (`trouver_emails_marque`, `trouver_email_personne` : en sommeil sans clé ; `domaineDe` sert aussi aux outils FullEnrich) |
| `fullenrich.ts`, `fullenrichApi.ts` | FullEnrich : règles pures (classement des personnes par poste), puis appels réseau partagés. Crédits mensuels limités : coût annoncé à chaque appel | `fullenrich`, `ttp-mcp` (`trouver_emails_marque`, `trouver_email_personne`) |
| `mediakitControle.ts` | Chiffres d'un media kit comparés aux chiffres réels (relevés automatiques, mesures du calculateur) : « ok », « à corriger » (abonnés à plus de 25 %, engagement ou vues à plus de 50 %), « à vérifier » (pas de chiffre réel de moins de 62 jours) ; reconnaissance du créateur proposé dans un mail (logique pure, testée) | app (`kit-check.tsx` sur la page Media kit et la fiche roster, `mediakitControleDb.ts` pour « Mettre à jour »), `ttp-mcp` (`kitGarde.ts` : refus des mails de prospection avec un kit faux, section « Media kit » de `fiche_createur`) |
| `mediakitBio.ts` | Nombres d'abonnés écrits dans les bios française et anglaise d'un media kit (« 238 000 », « 238K », « 1,2 million », en toutes lettres) comparés aux abonnés du kit, par réseau et au total : périmé au delà de 2 % d'écart (« plus de » : s'il est devenu faux ou à plus de 25 %), remplacement proposé dans le même style ; bio anglaise manquante (logique pure, testée) | app (`kit-check.tsx` : page Media kit, liste du roster des kits et fiche roster) |
| `appState.ts` | Lecture du blob agence côté serveur : ligne commune et ligne argent (`__finance_state__`, fondateurs), la seconde l'emportant | `ttp-mcp`, `daily-digest`, `creator-report`, `ig-sync`, `ig-data-deletion`, `monthly-backup`, `rdv`, `widget`, `disposDuMoisDb.ts` |
| `mcpAdmin.ts` | Accès complet des fondateurs dans le connecteur : tables lisibles et modifiables, colonnes interdites, suppression vers la Corbeille, calculs des factures ; un texte envoyé dans une colonne JSON est relu en objet | `ttp-mcp` (`admin.ts`, `tools.ts`), `creator-box-mail` |
| `mcpJournal.ts` | La ligne écrite dans `mcp_log` à chaque appel d'outil, avec la raison d'un échec (`error`) | `ttp-mcp` (`callTool`) |
| `espaceCreateur.ts` | Arrivée d'un créateur : adresse de connexion lue dans sa fiche, alias tiré de son nom ou de son @, marche à suivre « Mot de passe oublié ? » (aucun mot de passe rendu) | `ttp-mcp/espace.ts` (`creer_espace_createur`, `espaces_createurs`) |
| `infosCreateur.ts` | La fiche d'un créateur remplie avec ce que l'agence a déjà : formats (téléphone, SIREN avec sa clé, date, adresse), lecture d'un texte écrit par le créateur, preuve au registre officiel (nom, mois de naissance ou code postal comparés chez nous), tri entre sûr, à vérifier et contradictoire. Pur et testé | `ttp-mcp/fiche.ts` (`infos_createur`, `completer_fiche`) |
| `aliasGoogle.ts` | Crée un alias dans Google Workspace sur talent@ (Admin SDK) et l'ajoute à « Envoyer en tant que » (Gmail), au nom de `GOOGLE_ADMIN_EMAIL` ; droits à autoriser une fois : [`ALIAS-GOOGLE.md`](ALIAS-GOOGLE.md) | `ttp-mcp/espace.ts` |
| `dealOuvert.ts` | Une réponse intéressée devient un deal : la ligne de pipeline et le devis du même deal (jamais de doublon, jamais en arrière), l'avis sur le prix, la question à la marque, les réponses restées sans suite. Pur et testé | `ttp-mcp/deal.ts` (`ouvrir_deal`, `reponses_a_transformer`) |
| `quiEcrit.ts` | La personne derrière un mail : la ligne « Qui écrit » en tête d'un fil lu, ce que l'app sait d'elle, ce qu'il reste à chercher (jamais son adresse dans une recherche, LinkedIn jamais ouvert). Pur et testé | `ttp-mcp/quiEcrit.ts` (`qui_ecrit`), `tools.ts` (`lire_mail`, `profil_contact`) |
| `carteAction.ts` | La carte d'une action à confirmer, en français, tirée de l'appel écrit par le serveur (l'appel exact reste replié dessous). Pur et testé | `validationTelegram.ts` |
| `annonceTache.ts` | Une tâche née d'un message : détails rangés (pourquoi, à faire, source, repère) et annonce prête pour Marc. Pur et testé | `ttp-mcp` (`creer_tache`) |
| `signature.ts` | Poser une signature, un paraphe, une date ou un texte sur un PDF : tracé en points, place proposée d'après le texte, PDF signé. Partagé par l'app et `ttp-mcp`. |
| `capturesStats.ts` | Les captures de stats d'un créateur remplissent son media kit : captures déposées pas encore lues, chiffres et audience contrôlés (autre compte, période, totaux), engagement calculé, cases du kit. Pur et testé | `ttp-mcp/captures.ts` (`captures_stats`, `remplir_mediakit`), `alfred-pont` (action `capture`) |
| `pageVenteLangue.ts` | Pages de vente : textes de départ en français et en anglais. Pur et testé | `pageVente.ts`, éditeur de l'app |
| `pageVente.ts` | Pages de vente : forme du contenu, ce qui sort vers la marque, ce qui bloque la mise en ligne, montants, modifications champ par champ. Pur et testé | `proposition`, `ttp-mcp/pagesVente.ts`, `alfred-pont`, app |
| `lienCourt.ts` + `lienCourtDb.ts` | Les liens que l'agence envoie, à notre nom et courts (`…/document/?contrat-halto-3fa9c1d27b60`) : écriture, lecture du code, titre montré. Table `liens_courts` ; dans l'app : `src/lib/lienPartage.ts` | `lien`, `ig-connect`, `ttp-mcp`, `alfred-pont`, app |
| `apresVisio.ts` | Une visio finie a une suite : celles dont le résultat n'est pas noté, celles à redemander à 19 h (trois soirs de semaine au plus), celles notées « deal » sans deal ouvert. Pur et testé | `ttp-mcp/visio.ts` (`visios_sans_suite`, `noter_visio`), `alfred-pont` (action `rdv`), puis `agents/alfred/alarmes.mjs` |
| `ventesAJour.ts` | Le pipeline et le carnet de négociation à jour tout seuls : négo gagnée au prix du cachet, négo en cours à « Négociation », ligne « Contact » muette depuis 45 jours classée « Pas de réponse ». Pur et testé | `ttp-mcp/ventes.ts` (`ranger_ventes`, et à chaque collab créée ou deal perdu par le connecteur) |
| `verrouAgent.ts` | Verrou des agents autonomes : ce qu'un appel d'agent doit faire valider dans la page Agents (`besoinValidation`, `OUTILS_A_VALIDER`), ce qui est libre selon l'appel (`libreSi`, `LIBRES_SELON_APPEL`, `memoireSure`), valideur imposé par la connexion, validation et connexion relues juste avant un envoi de la file (`validationTient`, `raisonConnexionFile`) | `ttp-mcp` (`verrou.ts`, `tools.ts`, `envois.ts`) |
| `doublonsContacts.ts` | Fiches contact en double : doublons sûrs (même adresse, même LinkedIn) et probables (même société ou même marque et nom proche), fiche à garder, plan de fusion (trous complétés, échanges réunis, séquence en cours), marques écrites de plusieurs façons (logique pure, testée) | `ttp-mcp` (`doublons.ts` : `doublons_contacts`, `fusionner_contacts`) |
| `connexionsClaude.ts` | Connexions du connecteur vues par les fondateurs (lecture de `connexions_claude()`, tri, titre) et origine d'une proposition d'agent (« Claude de Gianni », « l'agent autonome de Marc ») | `ttp-mcp` (`tools.ts` : `a_valider`), app (Paramètres › Connexions Claude, page Agents) |
| `envoisAValider.ts` | Les envois d'un agent qui attendent leur valideur (lot 5 des 20 idées du 13/12) : qui valide une connexion « agent autonome », mes envois (carte « Tes envois à valider » et « Tout valider » de la page Agents), une notification par jour et par valideur (sauf le compte du groupe Telegram de validation) | app (`Agent.tsx`), `daily-digest` |
| `oauthRetour.ts` | Adresses de retour autorisées du connecteur (Claude, ChatGPT, agents en local) et destination montrée sur la page d'accord | `ttp-mcp` (`oauth.ts`), `src/connecteur/main.tsx` |
| `cciGarde.ts` | Un créateur (fiche, adresse pro, alias) n'est jamais en copie d'un mail qui concerne un autre créateur : refus à la préparation et à l'envoi (logique pure, testée) | `ttp-mcp` (`kitGarde.ts`) |
| `cciCreateur.ts` | Le créateur concerné par un mail mis en copie cachée tout seul, sauf l'argent, la négociation et les refus (logique pure, testée) | `ttp-mcp` (`creer_brouillon_mail`) |
| `cciLecture.ts` | Montrer la copie cachée d'un brouillon telle que Gmail la garde (adresse comparée au roster, « aucun » et sa raison), la garder à une mise à jour, et dire quand une carte à valider est périmée (logique pure, testée) | `ttp-mcp` (`lire_brouillon`, `creer_brouillon_mail`, `proposer_action`, `cartesMail.ts`), `validation-telegram` |
| `mailCreateur.ts` | Un mail écrit à un créateur ne cite ni autre créateur, ni commission, ni montant (sauf le sien, `montant_ok`) (logique pure, testée) | `ttp-mcp` (`creer_brouillon_mail`) |
| `faitSeul.ts` | Ce qu'une connexion (Alfred) a changé seule dans l'app depuis minuit, lu dans `mcp_log`, pour le bilan du soir (logique pure, testée) | `ttp-mcp` (`fait_seul`) |
| `dossierCreateur.ts` | Le dossier d'un créateur en un appel (mémoire, REFUS et PRÉFÉRENCE, collabs, briefs, tâches, dates, mails, suivi éditorial, messages, notes « Écrire à mon manager », collabs au nom écrit autrement), mise en forme pure, testée | `ttp-mcp` (`dossier_createur`) |
| `lectureAlfred.ts` | Lot 5 des données : clés du blob lues par les outils de lecture (apporteur, origine et conformité d'une collab, qui suit un prospect, sa perte, son relais à Marc et la fin du deal, relances d'une facture, suivi éditorial), pagination (`pageDe`), noms de créateur écrits autrement (`nomsApproches`), testé | `ttp-mcp` (`collabs`, `pipeline`, `factures`, `planning`, `fiche_createur`, `dossier_createur`) |
| `dealsEquipe.ts` | Gianni amène, Marc close (lot 3 des 20 idées du 13/12) : qui suit chaque marque (`prospectSuivi`, Marc par défaut, Gianni pour celles qu'il a passées), fiche de passage à Marc en 4 champs obligatoires (`prospectRelais`), fin du deal signé ou perdu (`prospectIssue`) ; la cloche le dit à celui qui suit la marque, et dit à Marc les marques qu'on vient de lui passer, 7 jours (logique pure, testée) | app (`Prospection.tsx`, `useNotifications.ts`), `ttp-mcp` (`pipeline`, via `lectureAlfred.ts`) |
| `commentaires.ts` | Le fil de commentaires et les mentions @Marc et @Gianni (lot 4 des 20 idées du 13/12) : clé `commentaires` du blob, une entrée par commentaire, cible `prospect:`, `collab:` ou `lundi:` ; la tâche d'une mention et la cloche de celui qu'on cite, 7 jours | app (`comment-thread.tsx`, `useNotifications.ts`), `pointLundi.ts` |
| `pointLundi.ts` | Le point du lundi commun (lot 4 des 20 idées du 13/12) : le lundi du point, « À se dire » (marques passées à Marc pas encore signées ni perdues, deals signés et perdus de la semaine avec la raison, sujets du fil) | app (`point-lundi.tsx`), `ttp-mcp` (`tableau_lundi`) |
| `controleMail.ts` | Les erreurs bêtes d'un mail : prénom salué, marque du destinataire, jour d'une date (logique pure, testée) | `ttp-mcp` (`creer_brouillon_mail`) |
| `tonPro.ts` | Le ton de l'agence : refuse surnoms, familiarités et lettres étirées (copie dans `agents/alfred/texte.mjs`, testée à l'identique) | `ttp-mcp` (`creer_brouillon_mail`, `prevenir_createur`) |
| `argentSuivi.ts` | Le point argent de l'agence, calculé une seule fois : à facturer (collab publiée sans facture, jours depuis l'historique des étapes, montant du cachet ou de la commission), à envoyer, en retard, à encaisser, à reverser, à déclarer, total qui dort, nouveau depuis le dernier jour de semaine, trésorerie du lundi ; et le message « L'argent » qu'Alfred recopie tel quel (logique pure, testée ; reprend `controle.ts`, `factureRetard.ts`, `reversements.ts`, `compta.ts`) | `ttp-mcp` (`argent_a_suivre`) |
| `messagesCreateursJour.ts` | Les messages WhatsApp aux créateurs du jour : contenus à rendre (créateurs sans notifications), rappels J-2 et J, captures à 48 h et 7 j, argent payé ou viré depuis le dernier passage, collabs publiées sans bilan, dates à l'heure de Paris (logique pure, testée) | `ttp-mcp` (`messages_createurs_du_jour`) |
| `negociation.ts` | Carnet de négociation (chiffres par secteur, prix obtenu sur prix demandé) et profils pro des interlocuteurs (logique pure, testée) | `ttp-mcp` (`noter_negociation`, `negociations`, `profil_contact`, `dossier`) |
| `margeDeal.ts` | La marge réelle d'un deal : commission (règle de la Facturation), frais, temps, marge nette, date d'encaissement, avance au créateur (logique pure, testée) | `ttp-mcp` (`marge_deal`) |
| `prixConseil.ts` | Le prix conseillé : fourchette, médiane et trois derniers deals signés pour un créateur et un format (cachets des collabs, prix obtenus des négociations) (logique pure, testée) | `ttp-mcp` (`prix_conseille`) |
| `prixGrille.ts` | La grille de prix Instagram d'un créateur (méthode validée par Gianni le 11/12/2026) : barème par tranches d'abonnés, engagement lissé et vues (±15 %), garde-fou des deals signés, formats, packs, remise de volume, options, plancher. Pur et testé (`src/lib/prixGrille.test.ts`) ; expliqué pour Alfred dans `agents/alfred/fiches/prix.md` | app (`src/lib/prixGrille.ts` le réexporte : Tarifs › Grille, media kits), `ttp-mcp` (outil `grille_prix`) |
| `paiementMarque.ts` | Comment une marque paie : délai moyen entre la facture et le paiement, factures de plus de 30 jours encore dues, total facturé (logique pure, testée) | `ttp-mcp` (`dossier`, fondateurs) |
| `fiabilite-alfred.tsx` (src/components) | Carte « Fiabilité d'Alfred » de la page Agents : refus du serveur, erreurs qui reviennent, permis à points (lit `mcp_log` et `agent.actions`, calculs de `qualiteAgent.ts` et `permis.ts`) | page Agents |
| `bilanAlfred.ts` | Ce qu'Alfred a fait gagner dans la semaine : temps estimé par action réussie, argent encaissé après une de ses relances (logique pure, testée) | `ttp-mcp` (`bilan_alfred`) |
| `suiviMarque.ts` | Le verrou anti-doublon de contacts : une marque déjà suivie (séquence en cours, échange depuis moins de 30 jours) ne reçoit pas une fiche de plus d'un agent (logique pure, testée) | `ttp-mcp` (`ajouter_contact`) |
| `permis.ts` | Le permis à points d'Alfred : ses propositions par famille sur 30 jours, validées ou écartées, et les familles qui atteignent le permis (logique pure, testée) | `ttp-mcp` (`permis_alfred`) |
| `sauvegardeAgent.ts` | La mémoire d'Alfred hors de l'iMac : fichiers permis, chemins du stockage privé `backups` (alfred/dernier, alfred/historique/<jour>), copies de plus de 30 jours (logique pure, testée) | `ttp-mcp` (`sauver_memoire`, `lire_sauvegarde`, dans `ttp-mcp/memoire.ts`) |
| `qualiteAgent.ts` | Le compteur d'erreurs d'Alfred : refus du serveur par famille, propositions écartées, actions annulées, semaine contre semaine (logique pure, testée) | `ttp-mcp` (`qualite_alfred`) |
| `tauxReponse.ts` | Le taux de réponse des premiers mails de prospection, par angle d'accroche (logique pure, testée) | `ttp-mcp` (`taux_reponse`, `angle` de `creer_brouillon_mail`) |
| `croissance.ts` | Cas clients tirés des bilans, marques citées par nos créateurs dans leurs posts, prévision pondérée du mois (logique pure, testée) | `ttp-mcp` (`cas_clients`, `marques_autour`, `prevision_mois`) |
| `equipeClaude.ts` | Ce que les autres membres de l'équipe ont fait par leur propre Claude (lu dans `mcp_log`), et l'anti-doublon d'équipe des brouillons (15 jours pour un nouveau mail, 2 jours dans un fil) | `ttp-mcp` (`tools.ts`) |
| `alfredOutils.ts` | Logique des outils `objectifs`, `modeles_mails` et `ajouter_modele` | `ttp-mcp` |
| `alfredPont.ts` | Logique du pont entre l'iMac d'Alfred et l'app | `alfred-pont`, `agent-watchdog` |
| `alfredSuivi.ts` | Droits d'utilisation vendus aux marques (registre `usageRights`) et posts des créateurs qui cartonnent | `ttp-mcp` (`droits_usage`, `posts_createur`), `controle.ts` |
| `watchdog.ts` | Alfred a-t-il travaillé ce matin ? | `agent-watchdog` |
| `controleMatin.ts` | Contrôle du matin : pannes, message d'une ligne, pouls d'Alfred, lecture de la clé `controleMatin` | `controle-matin`, `ControleMatinPanel.tsx` |
| `sauvegardeLisible.ts` | Les trois onglets du fichier Excel de la semaine et la ligne d'état de Paramètres | `sauvegarde-semaine`, `Parametres.tsx` |
| `copieFichiers.ts` | Copie des fichiers dans Drive : quoi copier, nom et dossier de chaque fichier, à quel créateur est un mail, ligne d'état de Paramètres. Pur et testé | `copie-fichiers`, `ttp-mcp/fichiers.ts`, `Parametres.tsx` |
| `texteFichier.ts` | Le texte d'un PDF, d'un Word ou d'une page web, pour le lire depuis le connecteur | `ttp-mcp/fichiers.ts` |
| `xlsx.ts` | Classeur Excel écrit sans bibliothèque (textes en ligne, euros, dates, ligne de titres figée) | `sauvegarde-semaine` |
| `idCourt.ts` | Retrouver un élément par le début de son id (boutons Telegram d'Alfred) | `ttp-mcp` |
| `texteDestinataire.ts` | Ce qui part chez un destinataire ne contient que le message (pas de note pour Marc, pas de « [prénom] »), mêmes règles que `agents/alfred/texte.mjs` | `ttp-mcp` |
| `todoDoublon.ts`, `planningDoublon.ts` | Pas de tâche en double (`creer_tache`) ; doublon ou chevauchement avant d'ajouter un rendez-vous (`creer_evenement`, `creer_meet`) | `ttp-mcp` |
| `taskEvent.ts` | Le rendez-vous « Tâche : … » d'une tâche, retiré de l'agenda quand la tâche est faite | app (`src/lib/todoStatus.ts`), `ttp-mcp` (`cocher_tache`) |
| `strategie.ts` | La stratégie commerciale de l'agence : les chiffres utiles à l'app et le remplissage du texte, rangé dans la table `agent.strategie` (dépôt public : aucun nom ni dossier ici), lue par l'outil `strategie` et rappelée par `methode_tarif` et `preparer_devis` | `ttp-mcp`, `tableauLundi.ts`, app (`monday-board.tsx`) |
| `igDraft.ts` | Brouillon de post Instagram de l'agence déposé par Claude dans Planning › Posts Instagram (toujours en brouillon) | `ttp-mcp` (`brouillon_post_instagram`) |
| `mediakitChiffres.ts` | Mise à jour des seuls chiffres d'une plateforme dans un media kit | `ttp-mcp` (`maj_chiffres_mediakit`), `mediakitControle.ts` |
| `mediakitMarques.ts` | Marques des collabs publiées ajoutées une fois au media kit (`brandsAuto` : une marque retirée ne revient pas) | `ig-sync` |
| `contractDraft.ts`, `contractLecture.ts`, `representation.ts` | Brouillons de contrat préparés par Claude (blob `contractDrafts`, ouverts dans la page Contrats) ; texte complet d'un contrat de représentation tel que l'app l'imprime ; moteur du contrat de représentation | `ttp-mcp` (`preparer_contrat`, `lire_contrat`), app (Contrats, `src/lib/representationContract.ts`, `contractRender.ts`) |
| `versement.ts` | Noter un versement fait à un créateur (blob `creatorPayouts`, même format que l'app) | `ttp-mcp` (`noter_reversement`) |
| `devisRelances.ts` | Relances des devis envoyés (J+2, J+5, J+10) | `ttp-mcp` (`devis_a_relancer`) |
| `birthdays.ts` | Anniversaires des créateurs (veille et jour J) | app (`useNotifications.ts`), `ttp-mcp` (`notifications`) |
| `audience.ts` | Abonnés d'un créateur, tous réseaux (même règle que le Roster) | `ttp-mcp` |
| `baseCreateurs.ts`, `niche.ts` | Tri et texte de la Base créateurs ; catégories du Scouting et niche devinée dans la bio | app (Base créateurs, Scouting, Sourcing), `ttp-mcp` (`base_createurs`) |
| `recrutement.ts`, `recrutementSuivi.ts` | Un compte de la Base est-il un bon créateur à recruter (option `pour_recruter`) ; suivi du recrutement d'une fiche du Scouting (premier contact, relances J+5 et J+12, dans `poolTracking`) | `ttp-mcp` (`base_createurs`, `createurs_a_contacter`, `noter_contact_createur`) |
| `contactAjout.ts`, `contactTags.ts` | Ajout de contacts sans doublon (e-mail, LinkedIn ou @), par lots ; liste fermée des catégories d'un contact | `ttp-mcp` (`ajouter_contact`, `ajouter_contacts`), app (Contacts) |
| `dejaEchange.ts` | Avant un brouillon : les derniers échanges avec ce destinataire, dans toutes les boîtes | `ttp-mcp` (`creer_brouillon_mail`) |
| `piecesJointes.ts` | Joindre des fichiers à un brouillon Gmail | `ttp-mcp`, `alfred-pont` |
| `fileEnvoi.ts` | File d'envoi des mails de prospection : heures de bureau, écart entre deux mails, plafond par jour et par boîte, règle des 30 jours par société, coupe-circuit par paliers sur les rebonds du jour (`etatPalier` : contrôle au 30e mail puis tous les 10, pause pour la journée au-delà de 5 %, sans alerte), rebonds des adresses sans fiche lus dans le journal des mails (`rebondsDuJournal`, `journalDesAdresses`, qui bloquent l'adresse tant qu'elle n'a pas donné signe de vie, mail reçu d'elle ou fiche revérifiée : `rebondsQuiComptent`), réponses malgré la liste « ne plus contacter » ou un rebond (`reponseMalgreListe`, `rebondBloqueReponse`) | `ttp-mcp` (`envois.ts` : `programmer_envoi`, `file_envoi`, `annuler_envoi`, `ne_plus_contacter`, route `file-envoi`) |
| `mxCheck.ts` | Le domaine d'une adresse peut-il recevoir des mails ? (DNS public) | `ttp-mcp` (`prospection.ts`) |
| `sequence.ts` | Séquence de prospection d'une fiche contact (J0, J+5, J+12, tout par mail) ; mail vu après coup qui fait avancer l'étape une seule fois (`mailCompte`, `apresMailVu`, écart de 2 jours mesuré depuis le mail de la relance précédente, pris au journal) ; mails envoyés notés au journal de la fiche (`mailsDuJournal`, `avancerParJournal`), règle commune de la relève et de l'app | `ttp-mcp`, `gmail-poll` (`sequences.ts`), `gmail-reconcile`, `rdv`, app (Contacts, À contacter via `src/lib/sequencesDuJour.ts`) |
| `marquesDormantes.ts` | Les marques qui dorment : une vraie collab (publiée au moins) et plus rien depuis 4 mois, hors collab en cours, négociation ouverte ou échange noté depuis moins de 30 jours | `ttp-mcp` (`marques_dormantes`), app (Négociations, onglet « Clientes qui dorment », via `src/lib/prospectMouvement.ts`) |
| `reponseProspect.ts` | Classe la réponse d'un prospect (intéressé, plus tard, refus, à lire) et la tâche à créer | `gmail-poll` (`sequences.ts`) |
| `marquesChaudes.ts` | Mise en forme des « marques chaudes » du radar (fonction SQL `radar_marques_chaudes`) | `ttp-mcp` (`sourcing`) |
| `dmSansReponse.ts` | Conversations Instagram restées sans réponse, avec ce qu'on sait déjà du compte | `ttp-mcp` (`dm_sans_reponse`) |
| `siteMarque.ts` | Lire le site d'une marque pour trouver son adresse de contact (gratuit) | `ttp-mcp` (`lire_site_marque`), `ig-sourcing` |
| `siteLead.ts` | Demande de roster venue du site : contact « Lead site » et tâche de tri pour Gianni | `site-lead`, `rdv` |
| `rdv.ts` | Page publique de rendez-vous : créneaux libres de Marc (heure de Paris), messages Telegram et mail, invitation Google au texte fixe (`INVITATION_RDV`), tâche de la réservation (`tacheRdv` : fiche existante jamais modifiée, tâche « Visio : » ouverte jamais réécrite) | `rdv`, `fileEnvoi.ts`, `ttp-mcp` (`envois.ts`), app (Paramètres) |
| `auteurEnvoi.ts` | « Envoyé par » : qui de l'équipe a envoyé un mail (`email_activity.envoye_par`) | `gmail-send`, `ttp-mcp` |
| `mailFil.ts` | Lire un long fil sans perdre la fin (citations retirées, messages récents d'abord) | `ttp-mcp` (`gmail.ts`) |
| `mailIgnore.ts` | Expéditeurs « Pas à traiter » (blob `mailIgnoredSenders`) | `gmail-poll`, `widget`, app (`mailIgnored.ts`, Mails) |
| `mailKind.ts` | Fil qui n'attend pas de réponse (absence, notification, newsletter, transfert) ; `EN_TETE_APP`, l'en-tête des mails écrits par l'app | `gmail-history`, `creator-mail`, `gmail-reconcile`, `gmail-poll/soir.ts` |
| `mailLu.ts` | Un mail ouvert dans Gmail ou Spark devient « lu » dans l'app | `gmail-poll` |
| `mailRecu.ts` | Un mail reçu : adresse réelle de l'expéditeur (jamais une adresse du nom affiché), vrai avis de non-remise (adresse de robot et format des avis, ou avis de Google signé), expéditeur authentifié (Authentication-Results de Google : DMARC, sinon SPF ou DKIM alignés), verdict noté au journal (`email_activity.source` : `inbox-rebond`, `inbox-verifie`, `inbox-douteux`) | `gmail-poll`, `sequence.ts`, `fileEnvoi.ts` |
| `ancreRebond.ts` | Un avis de non-remise ne compte que s'il suit un envoi réel de l'agence à l'adresse citée (journal des mails envoyés ou file d'envoi, 7 jours) ; sinon il est noté douteux | `gmail-poll`, `ttp-mcp` (`envois.ts`) |
| `ilikeExact.ts` | Retrouver une fiche par une valeur venue de l'extérieur : motif ilike échappé, « * » refusé (joker de PostgREST que rien n'échappe), lignes gardées à l'égalité près avant une écriture par id | `gmail-poll`, `rdv`, `ttp-mcp` (`envois.ts`, `prospection.ts`) |
| `mailModels.ts` | Modèles de mails fournis par l'app, copie de `src/lib/mailModels.ts` (test `mailModelsSync.test.ts`) | `ttp-mcp` (`reglages_app`) |
| `gmailDrafts.ts` | Brouillons Gmail du dossier « Brouillons » (ceux de Claude repérés) | `gmail-history`, `gmail-thread` |
| `emailReaction.ts` | Réactions emoji au format Gmail | `gmail-send`, `gmail-thread`, `creator-mail` |
| `sendAs.ts` | Adresses « Envoyer en tant que » d'une boîte Gmail (alias déjà réglés seulement) | `gmail-send`, `ttp-mcp`, app (`useSendAs.ts`, composeur) |
| `creatorReply.ts` | Réponse d'un créateur à une marque depuis son espace (boîte talent@, alias en copie) | `creator-mail` |
| `creatorBox.ts` | Boîtes Gmail des créateurs reliées à TTP Suite (lien signé, jetons dans `creator_mail_boxes`) | `creator-box-callback`, `creator-box-mail`, `ttp-mcp` |
| `peoplePhotos.ts` | Photos de profil Google des correspondants (API People) | `mail-photos` |
| `igConnexion.ts` | Connexion Instagram des créateurs : raison d'un échec, messages, état de la connexion, lien de 7 jours signé, lecture de `debug_token` (`resumeJeton`, `typeJeton`, `idUtilisateurDebug`), comptes des Pages (`comptesDesPages`) | `ig-callback`, `ig-connect`, `instagram-login.ts`, `ttp-mcp`, app (`src/lib/instagram.ts`) |
| `quotaMeta.ts` | Plafonds par tâche sur le quota Meta partagé (`PLAFONDS` : profils 85 %, import 75 %, radar 60 %) et attente si le dernier relevé est trop haut | `instagram.ts`, `igHistoriqueDb.ts`, `profilInstagramDb.ts` |
| `contactFavoris.ts` | Favoris des contacts : types (Talent manager, Chef de projet…), type proposé d'après le poste et la catégorie, regroupement par contact (« Marc et Gianni »), liste rangée par type (logique pure, testée) | `src/views/Contacts.tsx`, `src/lib/contactFavorisDb.ts`, `ttp-mcp/favoris.ts`, `contacts` |
| `quiEstCe.ts` | « Qui est-ce ? » d'une marque : clé `cleMarque`, part du registre (`partRegistre` : tranche d'effectif, catégorie, création, ville), lecture du blob `quiEstCe`, `dejaAvecTtp` | `ttp-mcp/tools.ts` (`noter_qui_est_ce`), `src/components/qui-est-ce.tsx` |
| `igMedia.ts` | Photos, vidéos, vocaux et partages des DM, recopiés dans le bucket privé `ig-media` | `ig-inbox` |
| `igSend.ts` | Envoi d'un DM depuis l'app (1 000 caractères au plus) | `ig-send`, `ttp-mcp` (`envoyer_dm`) |
| `creatorCollabs.ts` | Les collabs d'un créateur, post par post (mode `collabs`) | `ig-sourcing` |
| `collabPosts.ts` | Un post du créateur cite-t-il la marque de la collab ? (Meta retire les @) | `ig-sync`, `conformite.ts` |
| `engagementRate.ts` | Le calcul unique du taux d'engagement (sur les abonnés ou sur les vues) | `ig-sync`, `yt-sourcing`, `instagram.ts`, `tiktok.ts`, `youtube-login.ts`, `creatorCollabs.ts`, app (`igFeed.ts`) |
| `reversements.ts` | Le calcul unique des reversements (la page Reversements l'importe), et les fins de contrat | app (Reversements), `ttp-mcp`, `daily-digest`, `creator-report`, `compta.ts`, `tableauLundi.ts` |
| `compta.ts` | Règles de la page Compta côté serveur, copie de `src/lib/compta.ts` et `comptaRates.ts` (dont les déclarations URSSAF à faire et la règle des anciennes périodes) | `ttp-mcp` (`compta`) |
| `tarif.ts` | Méthode TARIF (barème `pricingRates.ttp`, plancher par créateur) ; `docs/methode-tarif.md` en est tiré (test) | app (`pricingTTP.ts`), `ttp-mcp` (`methode_tarif`), `disposDuMois.ts` |
| `cachet.ts` | Une seule façon d'écrire le cachet d'une collab | app (`cachet-field.tsx`, Collabs, Tarifs, Prospection), `ttp-mcp` |
| `backup.ts`, `backupStatus.ts`, `drive.ts` | Sauvegarde mensuelle : CSV, mail avec pièce jointe, PDF des kits ; état du dernier passage (blob `backupStatus`) ; Google Drive limité aux fichiers créés par l'app | `monthly-backup` (et `backup.ts` : `rdv`, `creatorReply.ts`), app (Paramètres) |
| `eventKind.ts` | Type d'un évènement deviné d'après son titre, copie de `src/lib/eventKind.ts` | `google.ts`, `ttp-mcp` |
| `widget.ts`, `widgetRenderer.ts` | Widget iPhone : règles (tâches, planning, clé) et dessin servi par `widget` | `widget`, app (`widgetScript.ts`, Paramètres) |

## 7. Base de données (`supabase/`)

| Fichier | Rôle |
|---|---|
| `SETUP.sql` | Schéma complet et sécurité : source de vérité, relançable. |
| `sql/*.sql` | Une migration par changement (fichiers récents nommés `AAAA-MM-JJ-sujet.sql`), appliquée dans le SQL Editor par Marc, ou par une session après le « oui » de Marc ou de Gianni (`../CLAUDE.md`, « Règle prod »). |
| `sql/README.md` | Tableau d'état : ce qui est appliqué en prod (✅) et ce qui reste à faire (⏳). À lire en premier. |
| `config.toml` | `verify_jwt` de chaque fonction. |
| `PUSH_SETUP.sql` | Ancienne mise en place des notifications : sa table est dans `SETUP.sql`, son cron est remplacé par `sql/06-…`. Ne pas relancer le cron. |
| `migrations/20260702_google_calendar.sql` | Ancienne migration Google Agenda (historique). |

## 8. Fichiers publics (`public/`)

| Chemin | Rôle |
|---|---|
| `CNAME` | Domaine `app.ttpcreators.pro`. |
| `.well-known/` | Découverte OAuth du connecteur Claude (dossier caché : voir `deploy.yml`). |
| `sw.js` | Service worker. |
| `manifest.webmanifest`, icônes, `splash/` | PWA et écrans de lancement iOS. |
| `fonts/` | Polices Instrument Serif et Sans des PDF : `.woff2` pour l'impression, `.ttf` (même dessin, licence `OFL.txt`) embarquées par `htmlPdf.ts` dans le fichier PDF joint. |
| `agents/` | `peluche.webp`, l'image de tous les agents IA et d'Alfred (`agent-avatar.tsx`) ; les sept anciennes figurines ne servent plus. |
| `yt-callback/index.html` | Page relais du retour Google pour YouTube. |
| `rdv/` | Page publique « Réserver une visio » (`rdv.js` appelle la fonction `rdv`). |
| `proposition/` | Page de vente privée d'une marque (`page.js` appelle la fonction `proposition` ; `?apercu=1` : aperçu dans l'éditeur). |
| `document/` | Les fichiers envoyés : `/document/?<nom>-<code>` (lien court : contrat affiché, photo ou vidéo à regarder, PDF à ouvrir). Aussi `/document/#<lien signé>`, ouvert depuis l'app. Scripts du fichier bloqués. |
| `relier/` | Un créateur relie son Gmail ou son Instagram : les étapes, puis le bouton (`/relier/?gmail-lea-<code>`). |
| `boite-reliee/` | Page de fin de la liaison d'une boîte Gmail de créateur (`creator-box-callback`). |
| `instagram-relie/` | Page de fin de la connexion Instagram par lien (`ig-callback`). |
| `instagram-donnees/` | Page de statut d'une suppression des données Instagram (code de confirmation, `ig-data-deletion`). |
| `tiktok*.txt` | Fichier de vérification du domaine pour TikTok. |

## 9. Tests

- Vitest, lancé par `npm test` et par `npm run build`.
- Côté app : `src/lib/*.test.ts`, un fichier par module de logique pure.
- Côté serveur : la logique pure des fonctions est testée depuis `src/lib/` en important le
  fichier avec son extension `.ts` (ex. `pushPayload.test.ts` importe
  `../../supabase/functions/_shared/pushPayload.ts` ; `creatorMail.test.ts` importe
  `creator-mail/logic.ts`), ou à côté du fichier (`_shared/meetEvent.test.ts`).
- `src/lib/i18n.test.ts` vérifie que chaque traduction garde les mêmes variables `{…}`.
- Alfred : `agents/alfred/tests/*.test.ts`, lancés aussi par `npm run build` (jamais installés sur l'iMac).
  `fiche.test.ts` : la lecture par section et les règles collées à chaque passage, aucune section
  oubliée. `consignes.test.ts` : tronc sous 37 000 caractères, index des fiches, renvois « voir « … » »,
  pas de tiret long. `outils.test.ts` : chaque outil du connecteur est classé dans une seule
  liste de `alfred.sh`, et aucune liste ne vise un outil disparu.
- Edge Functions : le contrôle « fonctions » de chaque PR (`verif-pr.yml`) lance `deno check` sur
  toutes les fonctions (pas encore exigé pour fusionner).
- `tsc` ne vérifie que `src/` : un fichier serveur importé par un test de `src/` est donc
  aussi typé.
