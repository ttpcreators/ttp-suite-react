# Version téléphone : suivi des lots

État des lieux du 22 décembre 2026, en 375 × 812 : 39 pages agence et 20 pages créateur, aucun
débordement horizontal. Dix défauts relevés, corrigés par lots (une PR par lot, l'ordinateur ne
change pas).

| Lot | Contenu | État |
|---|---|---|
| 1. Socle | Titre du haut qui passait sous les icônes, cloche cachée par son nombre, interrupteurs décalés, ronds de couleur étirés | En ligne (PR 609) |
| 2. Messages | Mails : barre « Répondre… » effacée quand la réponse est à l'écran, collabs liées repliées, « À : » avec son adresse, fond uni en sombre. DM : une conversation ouverte prend tout l'écran, actions dans « ⋯ », filtres en menu, « Classer » au doigt. Fenêtres : « Annuler » et « Ajouter » restent visibles au-dessus du clavier | PR ouverte |
| 3. Pages | Planning (nom du rendez-vous coupé en vue Jour), Briefs (marque coupée), Base créateurs (filtres étalés), To-do des freelances (champ trop étroit). Boutons visibles au survol seulement : photo dans Vivier, capture dans le calculateur | À faire |
| 4. Pages en attente | Fiche créateur (raccourcis coupés), Facturation (première facture trop bas), espace créateur | Après les PR 513, 534 et 607 |

Règles à garder :

- `IosNavBar` : le titre est centré s'il a la place, sinon il glisse vers la gauche puis se coupe.
- Zones de toucher de 44 px : posées par `src/index.css`. Un interrupteur (`role="switch"`) et un
  bouton en `size-N` gardent leur dessin ; seule leur zone invisible grandit. Un bouton qui reçoit cette
  zone doit être positionné (`relative`), sinon elle s'échappe et recouvre toute la page : c'était le
  bug du Planning (« Jour », « Semaine » et « Mois » ouvraient « Liste »), du 29 au 31/12/2026.
  `src/lib/zonesToucher.test.ts` le vérifie.
- Clavier : `src/lib/iosUi.ts` pose `kb-sheet`, `--kb-top` et `--kb-h` ; une nouvelle fenêtre passe par
  `Overlay` ou `Popover` et n'a rien à faire de plus.
- Conversation ou fil ouvert : `<RepereEcran nom="mail-ouvert" />` masque le titre et les onglets de la page.
- Avant chaque lot : `node ~/.claude/skills/responsive-strategy/scripts/check-responsive-strategy.mjs src`,
  à lire avec recul (les champs à 16 px et les marges d'encoche sont déjà réglés ailleurs).

## Menu du téléphone (22/12/2026)

- Lot 2 (PR 614) et animation d'ouverture (PR 617) en ligne.
- Page Menu refaite : favoris en tuiles, sous-pages repliées, nombres en bleu sans rond (`src/components/mobile/more-screen.tsx`).

## Lot 3 (22/12/2026)

- Planning : titre sur deux lignes, personne sur la ligne de l'heure. Briefs : créatrice sous la marque.
- Base créateurs : recherche + bouton « Filtres » (feuille), au lieu de 13 filtres étalés.
- Freelance : champ « Nouvelle tâche » sur toute la largeur, titres sur deux lignes.
- Debrief : bouton de retrait d'une capture visible sans survol. Scouting : rien à faire, la pastille photo est déjà visible.
- En ligne le 22/12/2026 (PR 622).

## Lot 4 : espace créateur (22/12/2026)

- Toutes les pages photographiées à 390 px, écrans intérieurs compris (collab, tâche, ajout, bilans).
- Mes informations : lignes simples qu'on touche pour copier, au lieu de cartes dans une carte ; boutons plus grands.
- Paramètres : notifications sur deux lignes nettes. Feuille de route : le mois sur sa propre ligne.
- Mes stats et Collabs : onglets sur toute la largeur, plus collés aux cartes. Rapport du mois : « Décembre 2026 » au lieu de « 2026-12 ».
- Planning : « + » en haut comme partout. Idées : trois chiffres au lieu de quatre dont un répété. Documents : nom sur deux lignes. Mails : onglets alignés.
- En ligne le 22/12/2026 (PR 623).

## Lot 5 : Gains et fiche créateur (22/12/2026)

- Fait sans attendre les PR 513 et 534 : elles ne touchent que quelques lignes de ces pages, laissées intactes ici.
- Gains : la liste des paiements n'apparaît plus deux fois, noms de marques sur deux lignes.
- Fiche créateur : boutons sur deux rangées (plus de noms coupés), chiffres alignés, champs vides résumés en « À compléter ».
- Fiche, onglet Mails : les sept rangements dans un menu déroulant, aide fermée d'office.
- À revoir après la PR 534 : ses nouveaux blocs « Facturation » et « Mes factures ».
- En ligne le 22/12/2026 (PR 624).

## Lot 6 : app iPhone (29/12/2026)

- Dans l'app seulement (classe `app-iphone`) : barre flottante, vibrations, cartes à plat, champs gris, retour rond, fichiers ouverts dans l'app. Détail dans `docs/app-iphone.md`.
- Partout : en-tête des mails créateur sur deux lignes (recherche et « Statut », puis quatre onglets).
- Style « claire façon Apple » de l'app iPhone : cartes blanches sur fond gris, listes d'une seule carte (`lignes`), chiffres clés (`tuiles`), chiffre du mois et ses barres sur les deux accueils. Le site ne change pas.
