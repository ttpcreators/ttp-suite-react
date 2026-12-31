# App iPhone (dossier `ios/`)

La même app que le site, emballée avec [Capacitor](https://capacitorjs.com/docs/ios) 9. Première
étape (28 décembre 2026) : elle tourne dans le simulateur. Pas encore de TestFlight ni d'App Store.
Le site et l'app installée depuis Safari ou Android ne changent pas.

## Comment ça marche

- Les fichiers du build (`dist/`) sont **copiés dans l'app** et servis depuis
  `capacitor://localhost`. L'app s'ouvre donc sans réseau, mais **une fusion dans `main` ne la met
  pas à jour** : il faut reconstruire et renvoyer une version. Elle peut donc avoir du retard sur le
  site : la base et les fonctions doivent rester compatibles avec l'ancienne version.
- Ce qui diffère du navigateur est réuni dans `src/lib/appNative.ts`. Sur le web, `estAppNative()`
  est faux et rien ne change.
- Pas de service worker dans l'app (iOS ne le permet pas à cette adresse) : aucun conflit de cache.
  `version.json` est embarqué lui aussi, donc `appUpdate.ts` ne recharge jamais l'app pour rien.
- **Pastille « Mettre à jour »** (Marc, 30 décembre 2026), en haut de l'accueil, dans l'app seulement :
  l'app lit en ligne `public/app-iphone.json` (le numéro de la dernière version sortie dans l'App
  Store) et le compare au sien (`src/lib/miseAJour.ts`, `useMiseAJour.ts`,
  `src/components/pastille-maj.tsx`). Le bouton ouvre l'App Store, le « i » dit comment faire. Rien
  pendant une démonstration ni dans une version d'essai. Le lien de l'app n'est écrit nulle part :
  il est privé, et `TTPNatif.ouvrirAppStore` retrouve son numéro dans le reçu remis par Apple.
- **Liens Instagram** (Marc, 30 décembre 2026) : ils ouvrent l'app Instagram, pas Safari
  (`src/lib/lienInstagram.ts`, puis `TTPNatif.ouvrirLien`). Le lien normal est essayé avec l'app
  seule, puis l'adresse `instagram://` (utile quand la personne a un jour choisi Safari : iOS s'en
  souvient) ; Safari ne sert que si Instagram n'est pas installé. Meta ne documente pas
  `instagram://media` : à revérifier sur un vrai iPhone à chaque grosse version d'Instagram.
- Liens externes, mail, téléphone, WhatsApp : confiés à iOS. Accords Google, Instagram, TikTok,
  YouTube : fenêtre Safari par-dessus l'app, qui se recharge quand on la ferme.

## Lancer dans le simulateur

Il faut Xcode 27 et Node 24 ou plus.

```bash
npm install
npm run ios          # types, build, copie dans ios/
npx cap open ios     # puis Run dans Xcode
```

`npm run ios` est à relancer après chaque changement du code web.

Le simulateur s'éteint toutes les 2 minutes ? Sur le Mac de Marc, un petit programme
(`auto-quit-simulator`) le ferme quand Xcode n'est pas ouvert : ouvrir Xcode le temps du test.

## Installer sur un iPhone (version de test)

Décision de Marc du 29 décembre 2026 : l'app se teste avec son compte développeur individuel, sous
l'identifiant `pro.ttpcreators.suite.test`. L'identifiant définitif reste libre pour un compte au nom
de TTP. Le numéro d'équipe Apple ne va jamais dans le dépôt : il se passe à la commande.

```bash
npm run ios
cd ios/App
xcodebuild -project App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath build/iphone -allowProvisioningUpdates \
  DEVELOPMENT_TEAM=<équipe> TTP_ID=pro.ttpcreators.suite.test TTP_DROITS=-test build
xcrun devicectl device install app --device "<nom de l'iPhone>" \
  build/iphone/Build/Products/Release-iphoneos/App.app
```

`TTP_DROITS=-test` choisit les fichiers `*-test.entitlements`. Un nouveau groupe (App Group) n'est
pas enregistré par `xcodebuild` : la première fois, construire une fois depuis l'app Xcode.

## À changer avant l'App Store

- **Identifiant provisoire** : `pro.ttpcreators.suite`, dans `capacitor.config.json` (`appId`) et
  `ios/App/App.xcodeproj/project.pbxproj` (réglage `TTP_ID`, deux fois ; les widgets suivent), plus
  le groupe des deux fichiers `.entitlements`. Presque impossible à changer après la première
  publication.
- L'icône (1024 px) est recomposée depuis `agents/alfred/charte/ttp-logo-white.png`.
- L'icône a trois versions (Marc, 30 décembre 2026 : « fond bordeaux avec le T en blanc », comme la photo
  de profil de TTP) : normale, sombre et teintée. La sombre est la même image : sans elle, iOS met son
  propre fond quand les icônes du téléphone sont en mode sombre. La teintée est en gris, comme Apple le
  demande.

## Réglage serveur nécessaire

Les fonctions Supabase n'acceptent que les adresses listées dans le secret `APP_ALLOWED_ORIGINS`.
`capacitor://localhost` y est (vérifié le 29 décembre 2026) : ne pas l'enlever en changeant la liste.
Sans lui, tout ce qui passe par une fonction (mails, Google Agenda…) échoue dans l'app.

## Ce qui ne marche pas encore dans l'app

- Recevoir une vraie notification : il faut le compte Apple (voir « Notifications et widgets »).
- Ouvrir l'app depuis un lien `https://app.ttpcreators.pro/…` (mail, WhatsApp) : il s'ouvre dans
  Safari. Il faut les liens universels, donc le compte développeur.
- « Mot de passe oublié » : le lien du mail ouvre le site, on y change le mot de passe, puis on
  revient dans l'app.

## Notifications et widgets (design validé par Marc le 28 décembre 2026)

Codés et essayés dans le simulateur le 29 décembre 2026. Règles :

- jamais de montant dans une notification ; appui long : « Répondre », « Marquer lu », « Archiver »
  (mail), « Voir », « Valider » (contenu), « C'est fait », « Demain » (tâche) ;
- agence : mail, contenu envoyé, tâche donnée, accord attendu par Alfred, résumé du matin ;
- créateur : contenu validé, nouveau brief, rappel de publication, versement envoyé, évènement ;
- les mêmes widgets pour l'agence et pour les créateurs, chacun rempli avec ses chiffres (tableau
  ci-dessous) ;
- écran verrouillé : « Prochain » (sous l'heure, ou en une ligne au-dessus), « Ma journée » et deux
  ronds, voir plus bas ;
- montants masqués quand l'iPhone est verrouillé ; tâches à cocher dans le widget.

| Widget | Tailles | Agence | Créateur |
|---|---|---|---|
| Prochain | petit | le prochain rendez-vous et le temps qui reste | pareil, ou le prochain contenu à rendre ou à publier |
| Argent | petit, moyen | fondateurs : le signé du mois face à la cible, ce qui reste à encaisser ; membre : les collabs | gagné ce mois, ou à venir et le jour prévu |
| Ma journée | moyen, grand | rendez-vous et tâches à cocher ; en grand, la semaine au-dessus | pareil, avec ses contenus |
| Ma semaine | moyen | sept jours, un trait par chose prévue | pareil |
| À traiter | petit, moyen | accords, contenus à valider, mails, tâches | à publier, à rendre, tâches |
| Collabs | moyen | une colonne par grande étape | ses collabs et leurs cinq étapes |
| Mails envoyés | petit | ceux de l'agence, sur 30 jours | ceux envoyés pour lui |
| Raccourcis | moyen | tâche, rendez-vous, mail, contacts | nouvelles, rendez-vous, gains, media kit |

**Dessin des widgets** (refait le 30 décembre 2026, à l'image de l'accueil de l'app) : des petits
traits pour tout ce qui se compte, un anneau de lumière sur fond sombre, la tirelire de la page Gains,
la couleur principale choisie dans l'app. Un trait de la semaine porte la couleur de son type dans le
Planning. Rouge : l'argent en retard, et les rendez-vous « deadline », comme dans l'app. Un widget sans
rien à dire montre ce qui vient après, jamais une case vide. Un titre se lit en entier (jusqu'à trois
lignes) : le widget montre une chose de moins plutôt qu'un nom coupé.

- Réglage « Fond » (appui long sur le widget › Modifier le widget) : « D'origine » (du verre pour
  « Prochain » et « À traiter », clair ou sombre pour les autres), « Clair ou sombre » qui suit l'iPhone,
  « Noir », « Verre » (une photo de verre dépoli). Jamais une carte noire à côté de cartes blanches sans
  l'avoir choisi.
- Ne jamais renommer `Reglage` ni un `kind` : iOS garde ces noms avec chaque widget posé, et un widget dont
  le réglage a disparu reste figé sur sa dernière image (vu au simulateur le 30/12/2026).
- Écran d'accueil « Teinté » ou « Transparent » : iOS impose une seule couleur, le dessin reste lisible
  (`Encre.uni`).
- L'agence y voit ses tâches et les libres, jamais celles confiées à quelqu'un d'autre ni la liste
  d'un créateur.
- L'app écrit deux semaines d'avance : la semaine reste juste sept jours sans ouvrir l'app.
- Le temps qui reste est préparé d'avance, minute par minute dans la dernière heure (`Instant.moments`).
  Au-delà de ce qui est préparé, le widget dit l'heure du rendez-vous (`compte` faux), puis iOS
  redemande la suite.
- Le rond d'une tâche se remplit dès le toucher (`Coche`) : un seul symbole qui change de nom. Avec deux
  dessins, il restait pâle en « Transparent ». Les compteurs des autres widgets suivent.
- Vrai verre d'Apple (le fond d'écran se voit à travers) : seulement si l'écran d'accueil de l'iPhone
  est en « Transparent » (appui long › Modifier › Personnaliser). iOS ne laisse aucune app le forcer.

**Écran verrouillé** (refait le 29 décembre 2026) : une icône d'Apple au trait, ce qui compte en gras,
le reste en doux. Jamais de montant. `Etat.suivant` choisit quoi dire : le prochain rendez-vous
de la semaine, sinon le prochain contenu à rendre ou à publier (il passe devant s'il tombe un jour
avant), sinon la tâche la plus urgente. Dans l'heure qui précède un rendez-vous, une barre avance
toute seule jusqu'à son début. Un titre long prend deux lignes au lieu d'être coupé. Toucher un
rendez-vous ouvre sa fiche dans le planning, même app fermée (`event:open` côté agence,
`planningFocus` côté créateur).

- « Ma journée » (30 décembre 2026) : le même ordre que sur l'écran d'accueil, trois choses si leurs
  titres sont courts, sinon deux, sinon une seule, avec le compte de ce qui attend en gris.
- Rond « Tâches » : ce qui reste à faire, pour tout le monde. Rond « Compteur » : les mails non lus
  (agence), ou les jours avant le prochain contenu (créateur), dont les traits s'allument la dernière
  semaine.
- Pour les mettre : appui long sur l'écran verrouillé › Personnaliser, puis toucher la zone des widgets.

### Où est le code

- `ios/App/TTPWidgets/` : l'extension des widgets (iOS 17 ou plus ; l'app reste en iOS 16).
  `Style.swift` : les couleurs (`Encre`), les fonds et les traits (`Traits`, `Tour`, `Jauge`).
  `Vues.swift` : chaque widget. `Verrou.swift` : l'écran verrouillé. `TTPWidgets.swift` : la liste des
  widgets, leur réglage et l'heure de mise à jour. `Images.xcassets` : le verre, la tirelire et sa
  pièce. Icônes : les symboles d'iOS, jamais un symbole réservé par Apple (`icons.test.ts`).
  `ios/App/Partage/Magasin.swift` : ce que l'app et les widgets se partagent (App Group
  `group.pro.ttpcreators.suite`).
- `src/lib/widgetsApp.ts` : ce qui s'affiche, calculé dans l'app (testé). L'app l'écrit quand ses
  données changent (`src/components/widgets-iphone.tsx`), le widget le dessine (`Etat.swift`, mêmes
  noms de champs). Tout est effacé à la déconnexion.
- `ios/App/App/TTPNatif.swift` et `src/lib/natif.ts` : le pont (widgets, notifications, pastille).
  `src/lib/notifNative.ts` : page ouverte au toucher et boutons de l'appui long.
- `supabase/functions/_shared/apns.ts` et `apnsPayload.ts` : l'envoi par Apple, branché dans
  `push.ts`. Le Web Push du site ne change pas.

### Notifications d'office côté créateur (29 décembre 2026)

- À l'ouverture de l'app, `usePush().assurer()` inscrit l'iPhone sans rien demander : iOS accepte des
  notifications « sans bruit » (rangées dans le centre de notifications, `.provisional`). La fenêtre
  « Active les notifications » demande ensuite le vrai accord, dès la première arrivée puis tous les
  3 jours (`src/lib/notifIncitation.ts`). Refusées : « Autoriser » ouvre les Réglages de l'iPhone.
- Déconnexion : `seDeconnecter` retire d'abord l'adresse de cet iPhone, qui ne peut être qu'au nom
  d'un seul compte, puis ferme la session de cet appareil seulement (30 décembre 2026). Avant, se
  déconnecter du site déconnectait aussi l'app. La version 1.0 garde l'ancien comportement : s'y
  déconnecter ferme encore le site.
- L'agence voit qui est prévenu : Paramètres › Activité et alertes › « Créateurs prévenus », et la
  fiche du créateur.

### L'ancienne icône (30 décembre 2026)

Qui avait ajouté le site à l'écran d'accueil de son iPhone a maintenant deux icônes identiques, et
chacune reçoit les notifications de son côté. Règles dans `src/lib/ancienneIcone.ts`, gestes dans
`src/lib/push.ts` (`accorderAvecApp`), écran dans `src/components/ancienne-icone.tsx`.

- Quand le compte a aussi l'app, l'ancienne icône montre « Supprimer l'icône » en haut de l'accueil
  et dit comment faire. iOS écrit « Supprimer le signet » pour elle, « Supprimer l'app » pour la vraie.
- Sur cet iPhone, le site ne propose plus d'activer ses notifications ni d'installer l'icône.
- L'app note dans `push_subscriptions.ua` que ses notifications s'affichent vraiment
  (`uaAppIphone`) : l'ancienne icône se tait alors toute seule. **La version 1.0 ne l'écrit pas** :
  avec elle, il faut toucher « Couper les notifications ici » ou supprimer l'icône.
- L'app supprimée ou déconnectée, l'ancienne icône reprend à sa prochaine ouverture.

### À savoir

- Un raccourci touché dans un widget passe par la même porte que l'appui long sur l'icône
  (`src/lib/raccourcis.ts`) : il ouvre un écran, il ne fait jamais l'action d'une notification.
- Un widget montre ce que l'app a lu à sa dernière ouverture. Une tâche cochée dans un widget est
  enregistrée à la prochaine ouverture de l'app.
- « Valider » un contenu ouvre la fiche de la collab : jamais d'étape avancée depuis l'écran
  verrouillé.
- Essayer une notification dans le simulateur : `xcrun simctl push booted pro.ttpcreators.suite
  charge.json`, avec la charge que rend `chargeApns`.

### À faire quand le compte Apple existe

1. Dans le compte de TTP : identifiant définitif, App Group, notifications, et une clé d'envoi
   (`.p8`, jamais dans le dépôt).
2. Secrets Supabase, par Marc : `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY`, `APNS_TOPIC`.
   Une seule commande, qui n'affiche jamais la clé : `bash scripts/cle-notifs-iphone.sh`.
3. Redéployer les fonctions qui envoient des notifications (celles qui importent `_shared/push.ts`).
4. Construire l'app avec `VITE_NOTIFS_IPHONE=1` : sans lui, le bouton « Activer » reste caché.
5. `aps-environment` passe à `production` pour TestFlight et l'App Store (Xcode le fait à l'export).

## Mise en page de l'iPhone (29 décembre 2026)

Demande de Marc : que l'app soit pensée pour l'iPhone, « une vraie application Apple », sans refonte.
Le site ne change pas : tout tient à la classe `app-iphone`, posée sur `<html>` au lancement
(`src/lib/appNative.ts`), et à la variante Tailwind `iphone:` (`src/index.css`).

- **Barre du bas** : `ios/App/App/TTPBarre.swift` (capsule de verre, rond « + » avec un vrai menu
  d'iOS, icônes SF Symbols : table `SYMBOLES`), pilotée par `src/lib/barreNative.ts`. La barre web reste dessous, invisible : elle sert de
  source et de secours. Sur un téléphone, la to-do de l'agence est sortie de la barre (Menu ›
  Favoris pour la remettre).
- **Vibrations** : `src/lib/haptics.ts` et `TTPVibration`, au toucher d'un bouton, d'un onglet, d'un
  interrupteur.
- **Cartes et champs** : cartes blanches à plat sur le gris, champs gris sans trait, onglets
  segmentés (`data-piste`, `data-pouce`). Une nouvelle page suit ces règles sans rien ajouter.
- **Style « claire façon Apple »** (choisi par Marc sur trois maquettes, 29 décembre 2026 ; il
  remplace le bento et sa tuile bordeaux, refusés) : fond blanc depuis le 31 décembre 2026, cartes blanches
  de 24 px (`--tuile`) dessinées d'un trait fin (`--bord`), textes noirs, bordeaux seulement dans le verre, 10 px entre deux cartes (`--joint`), titres posés sur le fond.
  En sombre : fond noir, cartes `#1c1c1e`. Règles dans `src/index.css`, blocs `.app-iphone` :
  - une liste : classe `lignes` (ou `divide-y`) sur son conteneur, une seule carte et un filet
    entre deux lignes. Le filet part du texte : `iphone:[--retrait:52px]` quand la ligne commence
    par une icône. Rien ne change dans une fenêtre ni dans une carte qui a déjà sa marge (`p-4`…) ;
  - un titre de section : `h2` ou `h3` en tête de sa `section`, 18 px, son nombre en gris juste à
    côté (`tabular-nums`) ; parmi les lignes d'une liste, `data-titre` ;
  - des chiffres clés : classe `tuiles` sur la grille, une carte par chiffre (`tuiles quatre` pour
    quatre petites cases dans une seule carte) ;
  - les deux accueils : `CarteObjectif`, `BlocAccueil`, `LigneACocher`, `CarteRdv`
    (`src/components/accueil-iphone.tsx`) ;
  - l'objectif du mois : une jauge de quarante petits traits qui s'allument (Marc, 30 décembre 2026 ;
    `src/components/jauge-objectif.tsx`, règles dans `src/lib/jauge.ts`). Elle n'est pleine qu'une
    fois l'objectif atteint, et suit la couleur principale ;
  - sous « Aujourd'hui » et sous le nombre de collabs, une phrase : l'essentiel en noir, la suite en
    gris (`phraseCourte`, `phraseCollabs`) ;
  - boutons, filtres, onglets et recherche : en gélule, comme la barre du bas ;
  - textes : 28 le titre de la page, 30 le montant du mois, 20 la phrase du haut, 18 une section, 15
    une ligne, 13 un détail, 12 au plus petit (jetons `--t-*` de `src/index.css`, réduits le 30
    décembre 2026 : Marc trouvait les textes trop grands). Un champ de saisie reste à 16, sinon
    l'iPhone zoome ; deux graisses seulement (400 et 500), sauf les titres des
    pages Facturation, Documents et Contrats, en gras (`font-titre`, Marc, 30 décembre 2026).
- **Haut de l'écran** : sur un onglet du bas de l'agence, un seul bouton, le logo (`BoutonLogo`). Il
  ouvre le Menu, où sont la recherche et les notifications ; leur nombre est posé dessus.
- **Retour d'une fiche** : `RetourFiche` (`src/components/mobile/retour-fiche.tsx`) met le bouton
  retour et les actions de la fiche dans la barre du haut ; sur le site, il rend le bouton d'origine.
- **Piloter l'équipe** : le bloc « Équipe » de l'accueil (Marc, Gianni, Alfred, freelances :
  `src/components/equipe-accueil.tsx`, `src/lib/equipe.ts`) dit qui a quoi en cours et en retard. Le
  Roster range les créateurs en « À suivre », « Rien à signaler » et « Inactifs »
  (`src/components/roster-iphone.tsx`).
- **Fiche d'un créateur** : `src/components/fiche-createur-iphone.tsx`, faite comme une fiche Contacts. Un
  long formulaire s'ouvre dans une feuille, jamais au milieu de la page.
- **Graphiques** : une carte, un chiffre, une courbe qu'on lit au doigt (`src/components/carte-courbe.tsx`)
  ou un classement (`carte-rangs.tsx`), sans bibliothèque.
- **Clavier** : pas de barre ▲▼✓ (`CapacitorView.swift`) ; toucher la page ou la glisser vers le bas
  le ferme (`fermerClavierAuToucher`).
- **iPad** : l'app iPhone s'y ouvre dans une fenêtre dont les trois boutons se posent en haut à gauche,
  sur les titres. `CapacitorView.swift` agrandit d'autant le bord du haut, que le site suit déjà
  (`safe-area-inset-top`). Pas de film d'ouverture non plus : la fenêtre, étroite, couperait le logo.
  Apple relit souvent sur iPad : à essayer avant chaque envoi.
- **PDF** : iOS n'imprime pas depuis une page. `printHtml` passe donc le document à
  `ios/App/App/TTPPdf.swift`, qui le met en pages A4 (paraphes et numéros des contrats compris) et
  l'ouvre dans l'aperçu : partager, enregistrer, imprimer. Polices et logo viennent de l'app, pas
  d'internet. À l'écran, un document se montre en entier, réduit : `components/ui/feuille-a4.tsx`.
- **Textes** : « € », « % », « ? », « » », une date ou une durée ne se coupent jamais à la ligne
  (`src/lib/typographie.ts`, posé une fois dans `main.tsx`, textes de la base compris). Un titre ou
  un nom court ne finit pas par « … » : le détail passe sur sa ligne ou disparaît sur téléphone.
- **Fichiers** : PDF, images et documents s'ouvrent dans l'app (`TTPApercu.swift`, aperçu d'iOS, avec
  le partage), par `src/lib/fichierSur.ts`.

## Signer et ranger un document (29 décembre 2026)

- **D'où vient le document** : « Partager » › TTP Suite depuis Mail, Fichiers ou WhatsApp
  (`CFBundleDocumentTypes`, `TTPNatif.recevoir`), une pièce jointe (« ⋯ »), la page Documents, ou
  « + » › Signer un document. Sur ordinateur, on le glisse sur la fenêtre. Tout arrive au même endroit :
  `src/components/documents-recus.tsx` propose « Signer » ou « Enregistrer ».
- **Signer** : `src/components/signer-document.tsx`. La signature et le paraphe se tracent une fois
  (`src/lib/signatureDb.ts`, table `signatures`, chacun la sienne) ; l'app propose la bonne place, on la
  déplace au doigt. Le PDF signé est un nouveau fichier. Un document déjà signé par DocuSign ou Yousign
  prévient avant : le modifier annule sa signature.
- **Alfred** : outil `signer_document` (`supabase/functions/ttp-mcp/signature.ts`), mêmes règles
  (`_shared/signature.ts`). Il signe après une carte validée, avec la signature de qui a validé.

## Gestes et aides (29 décembre 2026)

- **Donner des nouvelles** (créateur) : « Où en es-tu ? » sur l'accueil, la page d'une mission, le « + »
  et le menu de l'icône. Un état, un mot, envoyé. L'agence les lit sur Aujourd'hui et dans la fiche du
  créateur (`src/components/nouvelles.tsx`, `src/lib/nouvelles.ts`, `nouvellesDb.ts`). Rangées dans la
  table `messages`, fil `nouvelles:<nom>` : Alfred les lit déjà par `dossier_createur`.
- **Planifier avec le contexte** : depuis un contact, une collab, un mail ou une tâche, le rendez-vous
  s'ouvre déjà rempli (`src/lib/programmer.ts` ; la date écrite dans un mail est lue par
  `src/lib/phraseRdv.ts`). La même lecture sert quand on tape une phrase dans « Nouvel événement ».
- **Calendrier de l'iPhone** : `TTPAgenda.swift` ouvre la fiche d'Apple déjà remplie, et la personne
  confirme (`src/lib/agenda.ts`, `agendaDb.ts`).
- **Menu de l'icône** (appui long sur l'icône) : `src/lib/raccourcis.ts`, selon l'espace, retiré à la
  déconnexion.
- **Appui long sur une ligne** : les mêmes actions que le menu « ⋯ » ou le glissement
  (`src/lib/appuiLong.ts`, `src/components/mobile/swipe-row.tsx`).
- **Glisser une ligne**, comme dans Mail : un peu vers la gauche montre les actions, jusqu'au bout lance
  la dernière ; vers la droite, l'action de tous les jours (fait, lu). Seuils : `src/lib/balayage.ts`.
  Supprimer ne demande rien avant : le message propose « Annuler ».
- **Toucher l'heure** remonte la page tout en haut (`remonterAuToucherDuHaut`).
- **Confirmer** : `askConfirm` et les menus « ⋯ » montent dans une carte à part, posée au-dessus de la
  barre (`src/components/ui/carte-action.tsx`, modèle donné par Marc). Elle se ferme en la baissant.
- **Demander à Alfred** (« + », fiche d'un créateur) : ouvre sa discussion Telegram
  (`src/components/parler-alfred.tsx`, `src/lib/alfredTelegram.ts`). La première fois, l'app demande le
  nom de son bot, gardé avec les réglages d'Alfred (`agent.agents.reglages.telegram`) : jamais dans le
  dépôt, qui est public. « Rester dans l'app » garde la page Agents. Le choix vaut par compte.

## Mode démonstration

« Voir la démo » sur l'écran de connexion, dans l'app iPhone seulement : espace agence ou espace
créateur, avec des personnes, des marques et des montants inventés (`src/lib/demo/` ; pages de
l'agence : `agence.ts`). Rien ne part sur
Internet et rien n'est enregistré. Il sert à la vérification d'Apple (aucun compte à créer) et aux
captures de l'App Store. Une nouvelle page qui lit une table s'y ajoute dans `donnees.ts`.

## Pour TestFlight

1. Compte : celui de Marc pour un lien privé (sa décision du 29 décembre 2026). Pour l'App Store,
   un compte au nom de TTP afficherait TTP comme vendeur.
2. Identifiant définitif, signature dans Xcode, `capacitor://localhost` dans `APP_ALLOWED_ORIGINS`.
3. Notifications Apple et au moins un widget : Apple refuse souvent un site simplement emballé
   (règle 4.2).
4. Fiche de confidentialité. La vérification d'Apple passe par le mode démonstration : aucun compte.
5. Construire : `VITE_NOTIFS_IPHONE=1 npm run ios`, puis `xcodebuild … archive` et `-exportArchive`
   (méthode `app-store-connect`), avec le même identifiant de test et l'équipe sur la ligne de
   commande. Chaque envoi demande un `CURRENT_PROJECT_VERSION` plus grand que le précédent.
6. `Partage/PrivacyInfo.xcprivacy` (réglages partagés avec les widgets) et
   `ITSAppUsesNonExemptEncryption` (HTTPS seulement) : demandés par Apple à l'envoi.
7. La clé d'envoi des notifications ne vaut que pour la production (TestFlight, App Store) : une
   version installée en câble ne reçoit rien.

## Animation d'ouverture (choisie par Marc le 28 décembre 2026)

Dans l'app iPhone seulement ; le site garde ses portes. Un point devient l'ovale du logo, les deux T
se forment, le bordeaux remplit l'écran, « trust the process. » s'écrit (2,4 s), puis l'app apparaît.
La signature est dans la police d'Apple, en Light, lettres serrées de 5,3 % (modèle donné par Marc le
29 décembre 2026) : le Mac la fournit au moment du rendu, sa licence interdit de la ranger ici.

- C'est un film joué par iOS (`ios/App/App/TTPOuverture.swift`, `ouverture.mp4`), dans sa propre fenêtre : il reste fluide pendant que la page se charge
  dessous. Il s'efface quand la page dit être prête (`src/lib/premierEcran.ts`), 6 s au plus.
- Le film est rendu par `scripts/ouverture-iphone/rendu.mjs` depuis le dessin (`trace.ts`,
  `dessin.ts`), en H.264 niveau 5.1 : au-dessus, la puce vidéo de certains iPhone ne le lit pas. Il
  s'ouvre dès le lancement (`preparer`, appelé par `AppDelegate`). Le dessin vient de la vidéo (projet `ttp-videos`, `video-agent/remotion/src/brand/OuvertureApp.tsx`).
  Il part toujours du blanc, même iPhone en mode sombre (Marc, 29 décembre 2026) : son premier fond est
  la couleur `Lancement` des Assets (`#FFFFFF`).
- Un widget, une notification ou un raccourci qui ouvre l'app la passe.
- Une fois par vrai lancement. Un appui la passe. « Réduire les animations » la supprime.
