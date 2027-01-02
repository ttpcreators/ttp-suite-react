# TTP Suite : application de l'agence (espace agence + espace créateur)

Point d'entrée pour toute IA ou tout développeur qui reprend le projet. À lire en entier
avant de toucher au code. Les autres outils d'IA lisent [`AGENTS.md`](AGENTS.md), qui renvoie
ici.

**En production sur https://app.ttpcreators.pro.** Chaque PR fusionnée dans `main` met l'app à
jour en 1 à 2 minutes pour toute l'agence et tous les créateurs. Agir en conséquence. `main` est
protégée : on n'y pousse jamais directement (voir « Travailler à deux »).

## À lire selon le besoin

| Document | Pour |
|---|---|
| [`supabase/sql/README.md`](supabase/sql/README.md) | **État de la prod** : SQL et fonctions appliqués (✅) ou à faire (⏳). À lire en premier pour reprendre le fil. |
| [`docs/CARTE-DU-CODE.md`](docs/CARTE-DU-CODE.md) | Où vit chaque page, composant, module et Edge Function. |
| [`docs/RECETTES.md`](docs/RECETTES.md) | Les changements courants pas à pas (page, onglet créateur, colonne, fonction, outil Claude, PDF, mise en ligne, retour arrière). |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Flux de données, rôles, blob agence, frontière créateur ↔ agence. |
| [`docs/README.md`](docs/README.md) | Index de toute la documentation. |

## Le produit en bref

TTP Creators accompagne des créateurs de contenu et des sportifs : Marc et Gianni, talent
managers indépendants. Depuis le 1er janvier 2027 ils ne se présentent plus comme une agence,
dans aucun texte vu par une marque, un créateur ou un freelance (`_shared/talentManager.ts`).
« Agence » reste un mot interne : le rôle, le code, les contrats et les factures. Une seule app,
deux espaces, choisis à la connexion par `profiles.role` :

- **Espace agence** (`role = 'agency'`) : roster, scouting et sourcing, contacts et
  prospection, collabs en 11 étapes, briefs, contrats, facturation et reversements, planning
  (Google Agenda), mails (deux boîtes Gmail), media kits, gifting, statistiques, agents IA.
  Deux niveaux : fondateur (tout) et membre (sans Facturation, Relances, Reversements, Fins
  de contrat, Accès, Diagnostic, Agents : liste `FOUNDER_ONLY` dans `src/App.tsx`).
  Interface en français uniquement.
- **Espace créateur** (`role = 'creator'`, `src/views/CreatorSpace.tsx`) : ses missions et
  briefs, sa boîte mail, ses gains et factures, son media kit, ses statistiques, sa to-do.
  Chaque créateur ne voit que ses données (RLS). En français ou en anglais selon
  `creators.lang`.

- **Espace freelance** (`role = 'freelance'`, `src/views/FreelanceSpace.tsx`, 20/12) : un
  talent manager externe suit les créateurs qu'un fondateur lui confie (Paramètres ›
  Freelances). Aucun accès direct aux tables (politique restrictive `sans_freelance` sur
  chacune) : tout passe par les fonctions SQL `fl_*`, sans montant ; ses messages et mails
  sont des brouillons validés par un fondateur ; journal `freelance_journal`. Test local des
  droits : `scripts/rls-freelance/lancer.sh`.

Repo frère : le **site vitrine** `websitettpcreators` (ttpcreators.pro). Il héberge aussi les
media kits publics (`/mediakit/<slug>/`), lus depuis la vue Supabase `public_mediakit`. Les
deux repos partagent le **même projet Supabase**.

## Stack

React 19 + Vite + TypeScript strict, Tailwind v4 + briques shadcn/Radix
(`src/components/ui/`), motion. Graphiques : `carte-courbe.tsx`, sans bibliothèque. Supabase : Postgres + RLS, Auth, Storage, Edge
Functions Deno (`supabase/functions/`). Icônes : **toujours** `@/components/icons` (voir
Conventions). Vues = `src/views/`, coque = `src/App.tsx`, logique = `src/lib/`.

## Commandes

```bash
npm install
npm run dev
npm run build   # PORTE DE QUALITÉ : oxlint && vitest run && tsc -b && vite build
```

Tests : les fichiers « purs » tournent sans isolement (rapide). Un test qui remplace un module
ou un objet global (`vi.mock`, `vi.spyOn`, `globalThis`…) est isolé tout seul ; un test qui
compte sur un module neuf sans rien remplacer porte `// @isole` en tête (voir `vite.config.ts`).

**Toujours faire passer `npm run build` avant de commit.** Pas de commit d'un code qui ne
compile pas ou d'une tâche à moitié faite. La session en ligne de Gianni ne peut pas le lancer :
pour elle, le contrôle « build » de la PR fait foi (voir « Travailler à deux »).

## Déploiement

- **Production = branche `main`**, protégée : PR obligatoire et contrôle « build » vert (voir
  « Travailler à deux »). À chaque fusion, `.github/workflows/deploy.yml` lance
  `npm ci && npm run build`, puis `upload-pages-artifact` et `deploy-pages`. Domaine
  `app.ttpcreators.pro` (`public/CNAME`).
- **Edge Functions** : **jamais déployées par une fusion.** Toujours depuis `main` à jour. Une
  session ne déploie qu'après le « oui » de Marc ou de Gianni pour ce déploiement précis (voir
  « Règle prod »). Deux façons :
  - par GitHub : « Déploiement des fonctions » (`.github/workflows/deploy-fonctions.yml`), lancé
    exprès en nommant les fonctions (onglet Actions › Run workflow, ou par une session). Il part
    seulement de `main`, refuse un nom inconnu, prend 12 fonctions au plus, lit `verify_jwt` dans
    `supabase/config.toml` et a besoin du secret GitHub `SUPABASE_ACCESS_TOKEN`. Si le dépôt
    devient privé, seul le compte propriétaire peut le lancer (`docs/depot-prive.md`) ;
  - à la main, par Marc : `supabase functions deploy <noms> --project-ref zizvggziggswhrbuyhuo`
    (`ttp-mcp` : ajouter `--no-verify-jwt`).
- **SQL** : dans le SQL Editor de Supabase par Marc, ou par une session (connecteur Supabase)
  après le « oui » de Marc ou de Gianni pour ce SQL précis (voir « Règle prod »).
- Vérifier une mise en ligne : `https://app.ttpcreators.pro/version.json` affiche les 12
  premiers caractères du commit déployé.

## Supabase : projet `zizvggziggswhrbuyhuo`

- **Schéma = source de vérité : [`supabase/SETUP.sql`](supabase/SETUP.sql)** (tables,
  fonctions `is_agency()` / `my_creator()`, RLS, Storage, rôle agence). Relançable pour tout
  recréer.
- **Migrations** = `supabase/sql/*.sql`, une par changement (`AAAA-MM-JJ-sujet.sql`),
  relançables sans risque, avec une requête de contrôle à la fin.
- **État de reprise = [`supabase/sql/README.md`](supabase/sql/README.md)** : tableau ✅
  appliqué / ⏳ à faire.
- La clé **anon** (dans `src/lib/supabase.ts`) est **publique par design** ; les données sont
  protégées par la RLS. La clé `service_role` n'existe que dans les Edge Functions.
- `verify_jwt` de chaque fonction : `supabase/config.toml`. Une fonction appelée par un cron,
  un webhook ou un retour OAuth doit être en `verify_jwt = false` et s'authentifier dans son
  code (`CRON_SECRET`, signature, `state` signé).

## ⚠️ Règle prod : « la session prépare, la personne décide »

Une session Claude (de Marc ou de Gianni) prépare tout changement de base, de réglage ou de
fonction. Elle ne l'applique qu'avec un « oui » explicite, donné pour ce SQL ou ce déploiement
précis :

1. **Préparer** : le SQL (fichier daté dans `supabase/sql/` **et** foldé dans `SETUP.sql`) ou le
   code de la fonction, par une PR, avec une ligne `⏳` dans le tableau d'état
   (`supabase/sql/README.md`).
2. **Appliquer après le « oui »** de la personne pour qui elle travaille, Marc ou Gianni : le SQL
   par le connecteur Supabase, la fonction par « Déploiement des fonctions » (depuis `main`, donc
   après la fusion). Avant un déploiement, vérifier que la version en ligne ne vient pas d'une
   branche pas encore fusionnée (date du dernier déploiement, PR ouvertes qui touchent la
   fonction) : dans le doute, s'arrêter et le dire. Respecter l'ordre noté dans le tableau (SQL
   puis fusion, ou l'inverse).
3. **Une seule personne à la fois** touche la prod : si Marc et Gianni ont chacun un SQL ou un
   déploiement prêt, ils se préviennent et passent l'un après l'autre. Un SQL et un déploiement
   liés passent aussi l'un après l'autre, chacun avec son « oui ».
4. **Vérifier** : lancer la requête de contrôle, essayer avec les comptes de test `ZZZ-*`
   seulement (jamais une vraie donnée), puis passer la ligne en `✅`.

Restent à Marc : les secrets (`supabase secrets set`), les réglages Auth et ceux des tableaux de
bord (Supabase, Google, Meta…). Ni Alfred ni un agent du connecteur n'appliquent de SQL ni ne
déploient.

Ce cycle est la raison d'être du runbook : il rend la reprise possible d'une session à
l'autre. **Mettre le tableau à jour à CHAQUE changement.** Comme l'app part en ligne avant le
SQL et les fonctions, elle doit marcher dans les deux états (voir Pièges connus).

## Sécurité

Plusieurs audits adversariaux menés (identité et privilège, OWASP). Détail dans le runbook.

- Motif RLS de référence : **lecture large, écriture stricte**
  (`is_agency() or <col> = my_creator()`). **Jamais** de branche `creator is null` en
  écriture.
- Inscription publique **désactivée** : les comptes se créent via la fonction `create-access`
  (fondateurs), ou, pour un créateur du roster seulement, par l'outil `creer_espace_createur` du
  connecteur (Alfred compris, sans carte, demande de Marc du 26 décembre 2026) : adresse lue dans
  la fiche, jamais un compte existant changé, jamais un mot de passe rendu.
- `handle_new_user` ne fait **jamais** confiance au `creator_name` envoyé par le client.
- Le trigger `creators_guard` empêche un créateur d'écrire les colonnes sensibles de sa fiche et
  les tarifs de son media kit (`hideRates`, `rates`, `ratesNote`, `ratesNoteEn`). Le déclencheur
  `todos_a_creators_guard` (fonction `todos_creators_guard`) bride ses tâches : il ne choisit ni
  l'origine (`source`) ni la liste des créateurs, et le « fait par » (`done_by`) est toujours le
  nom du compte connecté.
- Un créateur ne lit jamais le blob agence : ce qu'il doit voir passe par une fonction qui
  filtre sur son nom (`creator-history`, `debrief-history`, `creator-report`, `creator-mail`).
- **Tâches et rendez-vous internes** (24/11) : une tâche de l'agence (`source = 'agency'`) est
  interne, sauf si elle est cochée « Visible par le créateur » (`visible_createur`). Visibles par
  défaut : les tâches écrites à la main pour un créateur et celles d'Alfred ou du connecteur
  (`creer_tache`). Internes : les rappels automatiques des collabs et les rendez-vous
  « Tâche : … » (`events.interne`, déclencheur `events_interne_auto`). Toute nouvelle lecture
  côté créateur applique la même règle : RLS en base, `visiblePourCreateur`
  (`src/lib/todoVisibility.ts`) dans l'app.
- **Nouvelle table** : son fichier daté écrit aussi ses droits (`grant` ou `revoke` pour
  `authenticated`, `grant all` pour `service_role`) et la règle `sans_freelance`. Modèle :
  `sql/2026-12-29-signatures.sql` ; `src/lib/setupSql.test.ts` le vérifie. Un projet Supabase
  neuf ne les donne plus d'office. Dans `SETUP.sql`, elle se place au-dessus du bloc
  « DROITS DE L'API », qui reste le dernier.
- **Freelances** (20/12) : toute NOUVELLE table doit recevoir la politique restrictive
  `sans_freelance` (dans `SETUP.sql`, le bloc de `sql/2026-12-20-acces-freelance.sql` la pose sur
  les tables créées avant lui) ; une donnée à montrer à un freelance passe par une fonction
  `fl_*` qui vérifie ses créateurs et ne rend aucune colonne d'argent. Une garde qui bride les
  créateurs (« pas agence ») laisse passer un freelance (`is_freelance()`), sinon ses fonctions
  `fl_*` écrivent comme un créateur. Le test `scripts/rls-freelance/lancer.sh` (base locale)
  vérifie tout cela, appels HTTP compris : à relancer après tout changement de droits.
- **Storage** : bucket `avatars` limité aux photos (pas de SVG) et à 25 Mo ; bucket `documents`
  limité à 25 Mo par fichier. Pages publiques plafonnées : `rdv` (table `rdv_journal` : 10
  réservations par heure, 2 par jour et par adresse) et `site-lead` (30 demandes par heure).
- **OAuth** : chaque `state` signé porte son usage (`via`, `_shared/state.ts`), et un retour
  refuse un jeton émis pour un autre usage. Les adresses de retour du connecteur sont fermées
  (`_shared/oauthRetour.ts`).
- **Réservé aux fondateurs** côté serveur : `create-access`, `google-disconnect`,
  `creator-box-mail`, le lien de connexion Instagram (`ig-connect`, action `lien`) et les outils
  `founder: true` du connecteur.
- **Agents du connecteur** : une connexion « agent autonome » (Alfred) fait valider ses envois et
  ses actions irréversibles dans la page Agents (voir « Mécanismes à connaître »).

## Secrets et données personnelles

**Le dépôt est PUBLIC.**

- Jamais de `.env`, de clé (`.p8`, `.p12`, `.pem`, `.key`), de mot de passe, de jeton ou de
  `CRON_SECRET` dans un fichier commité. `.gitignore` les exclut ; vérifier `git status` avant
  chaque commit.
- Tous les secrets serveur sont des secrets Supabase, posés par Marc avec
  `supabase secrets set`.
- Un SQL qui a besoin d'un secret contient un marqueur (`<CRON_SECRET>`, `COLLE_ICI`) que Marc
  remplace dans le SQL Editor. Un ancien `CRON_SECRET` a déjà fuité dans le dépôt et a dû être
  changé : voir `supabase/sql/2026-10-14-rotation-secret-crons.sql`.
- Aucune donnée personnelle dans le code, les docs, les tests ou les captures : pas
  d'adresse, de téléphone, d'IBAN ni de vrais chiffres de créateurs. Utiliser des noms fictifs.

## Conventions d'interface

- **Vocabulaire** : toujours « créateurs » (accords au masculin), jamais « créatrices », dans
  l'app comme dans les docs. Certains ids historiques (`creatrices`) et commentaires anciens
  restent : ne pas renommer un id.
- **Ponctuation** : pas de tiret long (—) ni de demi-tiret (–) dans les textes affichés
  qu'on écrit ou modifie. Utiliser « : », « , » ou une nouvelle phrase. Des « — » anciens
  existent encore (valeur vide, quelques messages) : les corriger quand on passe dessus.
  `pdfFileTitle` les retire des noms de fichiers ; les outils Claude les retirent du texte
  qu'ils déposent.
- **Langue** : interface en français. L'espace créateur est traduit en anglais par
  `src/lib/i18n.tsx` : le texte français est la clé (`t("Mes factures")`), les traductions
  vivent dans `src/lib/i18n/en-shared.ts`, `en-creatorSpace.ts`, `en-creatorPages.ts`, et
  `src/lib/i18n.test.ts` vérifie que chaque traduction garde les mêmes `{variables}`. Tout
  nouveau texte de l'espace créateur passe par `t()` et reçoit sa traduction.
- **Icônes** : toujours importées depuis `@/components/icons`, jamais depuis `lucide-react`.
  Un seul style partout, app et site (Marc, 29 déc. 2026) : au trait fin et arrondi, comme dans les
  apps d'Apple. Dans l'app iPhone, ce sont les vrais symboles d'Apple (SF Symbols), dessinés par iOS
  au lancement (`src/components/icons/symbolesApple.ts`) ; leur licence interdit de les mettre sur le
  site ou dans le dépôt. Ailleurs, le dessin libre le plus proche (Ionicons, Fluent, Phosphor, licence
  MIT) dans `src/components/icons/ttp-icons.tsx`, exporté par `index.ts` sous les noms de lucide. Le
  test `icons.test.ts` refuse une icône venue d'ailleurs, sans symbole Apple, ou un symbole qu'Apple
  réserve à ses produits. Ajouter une icône : voir l'en-tête de `ttp-icons.tsx`.
- **Couleurs** : jetons uniquement, définis dans `src/index.css` (seul endroit des couleurs,
  tailles, rayons). Accent : `--accent` (bleu par défaut, `--primary` et `--ring` le
  relisent). Thèmes par `data-theme` sur `<html>` : `clair`, `verre`, `noir` (`auto` choisit
  clair ou noir ; logique dans `src/lib/accent.ts`). Côté agence, chacun peut remplacer le bleu
  par sa couleur (Paramètres › Apparence, gardée sur l'appareil ; `src/lib/couleurPrincipale.ts`
  l'ajuste pour qu'elle reste lisible) : ne jamais écrire un bleu en dur. Un texte ou un lien de
  cette couleur prend `text-primary`, un fond `bg-primary` avec `text-primary-foreground`.
- **Sobriété** : gris par défaut, pas de pastel ni d'icônes multicolores. La couleur dit
  seulement une action ou un état, via les jetons `--st-*` et `src/lib/statusTone.ts` (un sens
  par couleur) :
  - `ok` (vert) : payé, signé, validé ;
  - `progress` (bleu) : en cours, envoyé ;
  - `info` ;
  - `wait` (orange) : en attente, à relancer ;
  - `late` (rouge) : **argent en retard uniquement** ;
  - `closed` (gris).

  La priorité haute d'une tâche est en rouge vif (`bg-priority`). La sélection est en bleu
  (accent).
  Les logos des réseaux (Instagram, TikTok, YouTube, Snapchat) sont toujours les vrais, en couleurs
  (Marc, 30 déc. 2026) : `platform-icon.tsx` et `canal-icons.tsx`, jamais un dessin gris.
- **Garder** les boutons bleus (webapp ; app iPhone : voir « blanche, aux textes noirs ») et la police Inter (`--font-app` dans `src/index.css`). Une
  maquette sert pour la mise en page, pas pour changer ces deux choix.
- **Rien qui « fait vide »** (Marc, 30 déc. 2026) : un statut est une petite pastille pleine au texte
  blanc (`TONE_PILL`) ; une section vide disparaît, une page vide montre `EmptyState` ; pas de cadre en
  pointillés ; le bas d'une fiche a de vrais boutons (classe `pied-fiche`), et ses actions sont des
  carrés avec icône (`ActionsFiche`), jamais des mots gris alignés.
- **La pastille des messages et son anneau de lumière** (Marc, 30 déc. 2026) : « quelque chose vient de
  se passer » ou « voilà où tu en es » (message, annuler, envoi, hors connexion, tirer pour actualiser).
  Blanche dans le thème clair, sombre dans Noir et Verre : son texte suit le thème, jamais `text-white`.
  Toujours `AnneauLueur` (`src/components/ui/anneau-lueur.tsx`) et `PASTILLE_MESSAGE` (`toast.tsx`),
  jamais une lueur ailleurs. Son halo est un dégradé, sans `filter` : iOS 26 coupe un flou au carré.
- **Verre liquide, jamais de noir sur du blanc** (Marc, 30 déc. 2026) : une carte mise en avant sur une
  page blanche est en verre liquide (`.verre-liquide`, posé sur la photo floue ; ses boutons et tuiles :
  `.vitre`), pas une carte noire. Sur téléphone, le verre clair et transparent (`.tuile-verre`,
  presque pas de teinte : c'est le bord qui le dessine) est réservé à ce qui compte : publications,
  objectif du mois, prochaine étape et tuiles des deux accueils, total en haut d'une page (`CarteTotal`),
  chiffres et carrés d'action d'une fiche (`ChiffresIphone`, `carreAction`), carte d'Alfred. Jamais les
  listes, les messages, les onglets, les filtres ni les formulaires. Les pastilles de statut prennent `--pill-ok`, `--pill-wait` et
  `--pill-late` : un vert, un orange et un rouge vifs, de même force, presque néon (Marc, 31 déc. 2026 : « ça fait un peu
  fade »), le bleu aussi, thème Verre compris (texte blanc dessus ; écrit sur la vitre, il s'éclaircit : `--accent-texte`).
- **Les placements sur iPhone** (Marc, 30 déc. 2026) : le premier bloc commence à la même hauteur sur
  chaque page ; une ligne de liste a un titre de 15 px sans gras (en gras, `font-titre`, dans
  Facturation, Documents et Contrats) et un détail de 13 px ; un avatar est un carré arrondi ; la
  recherche d'une page à sous-pages se met à côté de leur menu (`ACoteDesOnglets`, `folder-tabs.tsx`) ;
  un nombre déjà lisible dans la liste n'est pas répété en haut.
- **La retouche « Apple »** (Marc, 31 déc. 2026 : « avec du recul, je suis pas fan ») : sur téléphone, une page
  se lit de haut en bas : son titre, un seul bloc qui compte, puis la liste. Les titres de section partent du
  bord des cartes, demi-gras. Une recherche est une pastille blanche sans contour. Le verre n'a ni relief ni
  ombre intérieure. La jauge d'objectif est d'une seule couleur. Le contenu s'efface sous la barre du bas
  (`.bas-doux`). Le « ? » du titre s'en va après trois visites : toucher le titre ouvre l'aide
  (`src/lib/aideVue.ts`). Dans une fiche, « … » et les actions vont dans la barre du titre (`RetourFiche`). Paramètres est une liste, chaque réglage a sa page. Une fiche
  en feuille : cartes blanches sur fond gris (`feuille-groupee`), les petites cartes empilées n'en font qu'une
  (`pile-groupee`). Un écart se dit en mots (« 3 fois plus que d'habitude »), jamais « ×3,4 ». Les boutons
  secondaires d'une ligne passent sous le doigt (glisser, appui long). `.lignes` n'est dessiné que dans l'app :
  sur le site ouvert au téléphone, donner aussi les classes de la carte.
- **Une vraie app, pas un site** (Marc, 31 déc. 2026 : « on est à pas 40 % ») :
  - les pages glissent : ouvrir une page passe par `glisser("avant", …)`, revenir par `glisser("arriere", …)`
    (`src/lib/glisser.ts`). Toute fiche ouverte dans une page pose `RetourFiche` : il donne le « ‹ », le retour au doigt
    depuis le bord, et rend à la liste sa place exacte ;
  - l'en-tête s'efface quand on descend et revient dès qu'on remonte, partout (Marc, 31 déc. 2026) : `IosNavBar` s'en charge
    (`src/lib/enTete.ts`). Ce qui se colle juste dessous porte `sous-barre` pour le suivre ; le fond derrière l'heure reste ;
  - rien ne s'attend : chaque page de `App.tsx` a sa clé `lazyImport`, préparée d'avance par
    `src/lib/prechargePages.ts`. Côté agence, les pages des onglets du bas s'ouvrent même d'avance, cachées
    (`preparerOnglets`) : une page doit donc supporter d'être ouverte sans être vue (rien à marquer « lu » à
    l'ouverture sans regarder `usePageActive`). Un bloc qui arrive après les autres garde sa place (sa
    hauteur est réservée) ;
  - une ligne devient grise sous le doigt, une tuile se resserre, et tout s'éteint dès que la page défile
    (`data-appui`, `src/lib/appuiDoigt.ts` ; `active:` de Tailwind le suit sur téléphone) : ne rien ajouter page par page ;
  - le défilement passe avant tout (Marc, 31 déc. 2026 : « c'est comme si elle buguait ») : jamais d'écoute `touchmove`
    qui peut bloquer (`passive: false`) sur la page entière, elle retient chaque glissement ; un rechargement attend la
    fin du geste (`src/lib/defilement.ts`) ; ce qui suit le doigt ne bouge que par `transform` et `opacity`, sans repasser
    par React. Le conteneur qui défile porte `data-defile` : même courte, la page suit le doigt et rebondit ;
  - une fenêtre du bas se tire du doigt depuis n'importe où (`useFeuille`, `src/lib/feuille.ts`). Un geste se mesure depuis
    l'endroit où le doigt s'est posé, jamais depuis le premier mouvement reçu : quand le téléphone est occupé, iOS regroupe les
    mouvements et le geste serait perdu. Rien de lourd ne part sous le doigt : une actualisation automatique (`finDuGeste`) ou
    une page préparée d'avance attend la fin du geste. Jamais de style écrit sur `data-defile` : 9 ms à chaque fois ;
  - rien de lourd dans ce qui défile (Marc, 31 déc. 2026 : « que ce soit vraiment fluide »). Une liste qui peut dépasser
    40 lignes passe par `ListeLongue` (`src/components/ui/liste-longue.tsx`) : seules les lignes proches de l'écran sont
    dessinées. Pas de flou, de masque ni d'animation sans fin dans une liste. Pas de `:has()` posé sur la page entière
    (`RepereEcran`, `src/components/ui/repere-ecran.tsx`, le remplace), pas de variable CSS écrite sur le conteneur de la
    page, pas de composant déclaré à l'intérieur d'une page. À essayer avec un vrai volume
    (2 800 contacts, 1 500 tâches), dans le moteur de l'iPhone (simulateur) : Chrome n'a pas les mêmes lenteurs.
  - un élément qui a sa propre couche (`will-change`, rangée qui défile de côté) passe devant le reste de la page (`z-index: 5`,
    `index.css`) et une ligne à glisser est isolée (`isolate`) : sinon l'iPhone donne une couche à chaque ligne qui suit, et des
    blancs passent sous le doigt. Un appui long attend les mouvements du doigt avant d'ouvrir son menu (`src/lib/appuiLong.ts`).
- **De très grands titres fins** (Marc, 31 déc. 2026) : sur téléphone, le titre d'une page fait 56 px, sans gras, seul sur sa ligne
  sous les boutons ; celui d'une fenêtre, d'une carte d'actions ou d'une page dans une page, 44 px (`TitreFeuille`,
  `src/components/ui/titre-feuille.tsx`). Un long titre rétrécit tout seul grâce à `longueurTitre` (`page-header.tsx`) : le poser sur
  tout nouveau `page-title`.
- **L'app iPhone claire est blanche, aux textes noirs et aux bentos bordeaux** (Marc, 31 déc. 2026) : fond blanc, cartes blanches
  dessinées d'un trait fin (`--bord`), titres et sous-titres en noir. Le bordeaux `#53161D` (`--bleu`) est la matière mate et grainée
  des bentos de l'accueil, du total en haut d'une page et des chiffres d'une fiche (`.tuile-mate`, texte clair, « je veux garder comme ça ») ; ailleurs il
  teinte à peine le verre transparent (`--verre`), ou il est plein avec un texte blanc : tout bouton principal (« tu les passes en
  burgundy, écriture blanche, partout »), jour ou filtre choisi, case cochée, nombre à lire. C'est `bg-primary` avec
  `text-primary-foreground`, jamais un `bg-primary/10` pour un bouton. Refusés sur les autres pages : titres et textes bordeaux, cartes beiges, ronds et bouton « + » bordeaux. Noir, Verre et la webapp gardent leur bleu.
- **La page Menu et les favoris** (Marc, 31 déc. 2026) : « Menu » est la ligne la plus basse du « + », dans les deux espaces. Côté
  agence, « Mail » et « Collab » n'y sont que sur leur propre page, et l'assistant n'y est plus. La page ne
  répète pas les onglets du bas ; ses favoris sont ceux de l'ordinateur, dans le même ordre (« Modifier » : `favoris-feuille.tsx`).
  Glisser vers la gauche depuis un onglet du bas l'ouvre, vers la droite la referme (`src/lib/glisseMenu.ts`) ; une ligne à glisser,
  une rangée qui défile ou un champ garde son propre geste.
- **La loupe** (Marc, 31 déc. 2026) : en haut des onglets du bas et du Menu, dans les deux espaces, sauf là où la page a déjà son champ
  (Messages, Roster, Mail du créateur). Un résultat ouvre l'objet exact. Côté créateur, elle ne cherche que dans ce que son espace a
  déjà lu (`src/lib/rechercheCreateur.ts`).
- **Ce qui avance est en vert vif dans l'app iPhone** (Marc, 31 déc. 2026) : objectif du mois, étapes d'une collab, mails partis, part
  faite d'un anneau. Toujours `--progres` (et `--progres-vide`, `--progres-avant`), jamais `bg-primary`.
- **Le dessin d'une tuile est en relief dans sa matière** (`DessinRelief`, images de `src/assets/relief`) : jamais un filtre SVG calculé en direct.
- **Une page par sujet plutôt qu'un long formulaire** (Marc, 31 déc. 2026 : « beaucoup trop de texte ») : sur téléphone,
  une fiche montre une ligne par partie (`LigneReglage` dans `GROUPE_LIGNES`, `src/components/ui/ligne-reglage.tsx`), et
  chaque partie a sa page. Des chiffres à comparer : `GroupeChiffres` et `LigneChiffre`. Un réglage à choix : `LigneChoix`,
  jamais trois boutons empilés. Ce qui est fini se range (pastille « Fait »), jamais un texte barré.
- **Les initiales : une grande lettre fine sur un carré blanc bordé d'un trait** (Marc, 31 déc. 2026, choisi parmi quatre styles ; les
  carrés gris-rose étaient fades), dans l'app iPhone. Toujours `<Lettres>` (`src/components/ui/lettres.tsx`) dans un élément
  `initiales-vives` : la taille suit celle du carré. Même dessin pour le rond d'une icône dans la cloche (`.rond-trait`). La webapp
  garde ses initiales en couleur. Un vrai logo ou une photo passe toujours avant.
- **Des icônes au trait, sans carré de couleur** (Marc, 31 déc. 2026, sur les réglages de WhatsApp : « le côté couleur, ça
  fait IA ») : l'icône d'une ligne est un simple trait de la couleur du texte (`IconeLigne`, `IconeDocument`), dans des
  groupes arrondis séparés par un vide, sans titre quand la liste se comprend seule. La couleur reste aux statuts, aux
  vrais logos et aux initiales (`LogoMarque`, teinte de `src/lib/teintes.ts`, jamais choisie à la main).
- **Deux cartes ne se touchent jamais** (Marc, 31 déc. 2026) : 12 px au moins entre deux blocs, états vides compris.
- **Le thème Verre sur iPhone** est un verre dépoli posé sur une photo floue (`fond-soir.webp`, bloc
  `.app-iphone[data-theme="verre"]` de `index.css`) : tout texte y garde un contraste de 4,5.
- **Le rapport du mois sur fond clair** (Marc, 30 déc. 2026 : « sur fond gris ou blanc, pas une photo ») : le
  nom, le mois et la phrase se posent sur le fond gris de la page, l'argent dans `CarteTotal` avec la jauge en
  petits traits. Ne plus poser une nouvelle carte sur une photo floue.
- **Une phrase d'aide par page** (`src/lib/viewHints.ts`, `TAB_HINTS` côté créateur), en mots
  simples, derrière le « ? » à côté du titre (`PageFrame`), jamais affichée en permanence.
- **Règles d'écriture de l'interface** (Marc, 2026-10-22), à respecter partout :
  - un bouton : un verbe, deux mots maximum (« Écrire », « Copier le mail ») ; une même
    action porte le même nom partout ; seul le style (plein ou gris) dit si c'est urgent ;
  - un titre de ligne : 45 caractères maximum, ce qui dépasse va dans le détail ;
  - les métadonnées sous un titre : trois éléments maximum, séparés par « · » ;
  - les dates : « 21 oct. » pour une date (`fmtDay`, qui dit l'année seulement si elle lève un doute), « 23 j » ou « 4 mois » pour une durée
    (`fmtAgoDays`, `fmtAgoSince`), tous dans `src/lib/dates.ts` ; l'heure seulement là où elle
    est l'information (`fmtDayTime`) ; jamais de format maison dans une page (les documents
    PDF et factures gardent leur date longue ou `frDate`) ;
  - les états vides : un seul mot, « Aucun », ou un tiret « — » (`EMPTY`), seule exception à
    la règle du tiret ci-dessus ;
  - les explications : jamais affichées en permanence, toujours derrière un « ? »
    (`src/components/ui/help-tip.tsx`) ;
  - pas de doublon : une info ou un filtre n'apparaît qu'une fois par page ; les filtres
    d'une page = un bouton « Filtres » (`FilterPanel`), pas une carte. Sur téléphone, ce bouton est un rond
    dans la barre du titre et tout s'y range : statut, tri, affichage. Jamais une rangée de menus au-dessus
    d'une liste.
- **Gestes « à la Apple » sur téléphone** (Marc, 8 déc. 2026), agence et créateur :
  - une ligne de liste qu'on peut supprimer se glisse vers la gauche (`SwipeRow`,
    `src/components/mobile/swipe-row.tsx`) ;
  - une mise à la corbeille ne demande rien avant : le toast propose « Annuler »
    (`toastTrashed`, `src/lib/trashUndo.ts` ; côté créateur `undoable`, `creator-undo.tsx`).
    On ne confirme avant que ce qui est définitif ;
  - jamais `window.confirm` : `askConfirm` (`src/components/ui/action-menu.tsx`), feuille du bas
    sur téléphone, avec un bouton qui dit l'action exacte (« Supprimer la liste », pas « OK »).
- **Des textes courts, écrits par une personne** (Marc, 29 déc. 2026) : une idée par phrase, des mots
  que tout le monde comprend, rien de technique (ni « SQL », ni « quota », ni « push »). Si l'écran se
  comprend sans la phrase, elle s'enlève.
- **Des lignes à ouvrir plutôt qu'un mur de texte** (Marc, 30 déc. 2026) : dès qu'une page explique plusieurs
  choses, on lit les titres et le texte s'ouvre d'un toucher, un seul à la fois (`Accordeon`,
  `src/components/ui/accordeon.tsx`). Un seul long texte (note, description, bio) montre ses premières lignes
  puis « Voir plus » : `TexteRepliable` (`src/components/ui/texte-repliable.tsx`), jamais un texte coupé sans
  moyen de lire la suite.
- **L'anglais** (Marc, 29 déc. 2026) : tout ce que voit un créateur ou une marque existe en anglais,
  page de connexion, réservation d'une visio (`/rdv/?l=en`), pages de vente et pages de retour
  comprises. Avant la connexion, la langue vient du dernier espace ouvert, sinon de l'appareil
  (`langueAppareil`, `src/lib/i18n.tsx`). `i18n.test.ts` refuse un `t("…")` sans traduction.

## Conventions de code

- **Logique pure** dans `src/lib/<nom>.ts` (ni React ni Supabase), avec son test
  `src/lib/<nom>.test.ts` à côté. Accès base dans des fichiers séparés (`*Db.ts`, `use*.ts`).
  Un module pur ne doit pas importer `supabase.ts` (le client plante sous Node dans les tests).
- **Logique pure serveur** dans `supabase/functions/_shared/<nom>.ts` (ou `logic.ts` dans le
  dossier de la fonction), testée par un `.test.ts` qui l'importe **avec** l'extension `.ts`.
- **État d'interface mémorisé** (onglet, filtre) : `useStickyState` de
  `src/lib/useStickyState.ts` (ex. `useStickyState("briefs:vue", ["board", "list"], "list")`,
  rangé en localStorage sous `ttp:ui:briefs:vue`), valeurs permises listées.
- **Réglages partagés de l'agence** : le blob `module_rows` ligne `__app_state__`, via
  `src/lib/appState.ts`.
  - Lecture : `useAppState(select)`. Les clés à part (`feHistory`, `poolTracking`,
    `dmThreadLabels`, `diagnosticHistory`, `credVault`, idée 2 du 13/12) vivent chacune dans
    leur ligne et se lisent seulement avec `useAppStateKey(clé, select)` ou
    `getAppStateKey(clé, frais)` ; les écritures ne changent pas (voir `docs/ARCHITECTURE.md`).
  - Jamais d'écrasement entre deux postes (idée 4 du 13/12) : une page n'appelle plus
    `saveAppStateKey`, qui remplace la clé sans regarder.
  - Modifier à partir de la valeur actuelle (ajouter, cocher, retirer) :
    `updateAppStateKey(clé, mutate)` relit frais, écrit sous condition (fonction SQL
    `app_state_set_si`) et réapplique `mutate` si un autre poste a écrit entre-temps.
  - Ne toucher que ses entrées : `mergeAppStateKey` pour un objet (`app_state_merge` ;
    `mergeAppStateDiff` pour un objet recalculé), `listAppStateKey` pour une liste d'objets à
    `id` (`app_state_list`).
  - Remplacer un réglage d'un bloc (formulaire, interrupteur) : `saveAppStateKeyIf(clé,
    valeur, avant)`, `avant` étant la valeur brute affichée (ou `cachedAppStateValue`) ; si
    elle a changé, rien n'est écrit, l'app recharge et prévient en une ligne.
  - Toujours vérifier le résultat renvoyé.
  - Le blob est réservé à l'agence (RLS). L'argent (lignes des factures, banques,
    versements, commissions) vit dans la ligne `__finance_state__`, réservée aux
    fondateurs : lue et écrite automatiquement par les mêmes fonctions (voir
    `docs/ARCHITECTURE.md`). Côté serveur, lire le blob avec `_shared/appState.ts`.
- **Ne relire que ce qui a changé** (30 déc. 2026) : `src/lib/lectures.ts`, sous le client Supabase, ressert
  une liste dont la table n'a pas bougé (compteurs de la fonction SQL `compteurs_tables`) et n'envoie que huit
  lectures à la fois. Une page n'a rien à faire. Toute écriture fait tout oublier, une Edge Function aussi : en
  ajouter une qui ne fait que lire à `SERVEUR_LECTURE`, une fonction SQL à `FONCTIONS_LECTURE`.
  Une règle d'accès en lecture qui dépend d'une autre table (un créateur lit une tâche parce qu'une collab est à
  lui) s'ajoute à `DEPEND_DE`, sinon le changement ne se voit pas : `lecturesRegles.test.ts` compare avec `SETUP.sql`.
- **Les échanges entre l'app iPhone et la webapp** (Marc, 31 déc. 2026 : « je veux 0 bug ») : chaque appareil
  demande toutes les 10 secondes ce qui a changé (`src/lib/useLive.ts`), à chaque retour dans l'app, au retour du
  réseau et à chaque notification reçue (`ttp-nouveau`). Postgres publie ses compteurs une dizaine de secondes
  après une écriture : `sql/2026-12-31-echanges-rapides.sql` les fait publier tout de suite (10 secondes au plus
  au lieu de 20). Une nouvelle table reçoit ce déclencheur (`zz_compter_tout_de_suite`) en relançant ce fichier.
- **Événements Agenda** : toute modification depuis l'app repasse par `src/lib/db.ts` (qui
  pose `sync_source = 'agence'` pour la synchro Google, puis la relance quelques secondes
  après : `synchroAgendaApresEcriture` de `src/lib/googleCalendar.ts`). Une écriture faite
  ailleurs appelle aussi cette relance, sinon elle attend le passage horaire.
- **Mises en ligne sans écran d'erreur** :
  - chaque build écrit `version.json` (`vite.config.ts`) ;
  - `src/lib/appUpdate.ts` le surveille ;
  - toute page chargée à la demande passe par `lazy(lazyImport(() => import(...)))`, qui
    recharge l'app si une nouvelle version est en ligne ;
  - en cas d'échec de chargement, `recoverStaleApp` (`src/components/ErrorBoundary.tsx`) prend
    le relais.
- **Pas de refonte au passage** : ne pas renommer ni déplacer du code sans demande ; un `id`
  de page, d'onglet ou de clé de blob ne change jamais.

## Mécanismes à connaître

- **Connecteur Claude** (`supabase/functions/ttp-mcp`) : serveur MCP + OAuth 2.1 (PKCE).
  - Page d'accord : `/connecteur/` (`src/connecteur/main.tsx`).
  - Jetons hachés, révocables dans Paramètres › Assistants IA ; chaque appel est journalisé
    (`mcp_log`, avec la raison d'un échec dans `error`). Toutes les connexions de l'agence,
    leur case « agent » et leur valideur : Paramètres › Connexions Claude (fondateurs, fonctions
    SQL `connexions_claude` et `connexion_claude_regler`, jamais d'accès direct aux jetons).
  - Outils dans `tools.ts` (pour tous), `admin.ts` (fondateurs), `autonomie.ts` (prospection
    autonome), `envois.ts` (file d'envoi) et `prospection.ts` (séquences), réunis dans le tableau
    `TOOLS` de `tools.ts`. Un outil qui écrit porte `write: true`, ce qui fait demander l'accord
    de l'utilisateur à Claude avant chaque appel. Tout nouvel outil se classe aussi pour Alfred
    (voir **Alfred** ci-dessous).
  - Connexion marquée « agent autonome » (case de la page d'accord, `mcp_grants.agent`, pour
    Alfred) : ses envois et ses actions irréversibles exigent une validation faite dans la
    page Agents (`ttp-mcp/verrou.ts`, règles `_shared/verrouAgent.ts`), par le valideur de la
    connexion s'il y en a un (`mcp_grants.valideur`). Chaque proposition garde son compte et sa
    connexion (`agent.actions.cree_par`, `grant_id`), affichés dans la page Agents. Un nouvel
    outil qui envoie ou agit sans retour possible s'ajoute à `besoinValidation`. Depuis le
    26 décembre 2026, ce qui se corrige dans l'app est libre pour l'agent (cachet d'une collab non
    facturée, étapes 1 à 8, droits, note de mémoire sourcée, chiffre de media kit relevé par l'app :
    `libreSi`, `LIBRES_SELON_APPEL`) ; ce qui sort de l'agence, l'argent, une facture neuve, les
    accès, les réglages, les leçons et les suppressions gardent la validation. Actif pour Alfred,
    et obligatoire depuis le 1er décembre 2026 : sans son connecteur, `alfred.sh` ne démarre pas.
  - **Ce que Marc valide part tout seul** (1er janvier 2027) : la carte touchée sur Telegram, la page
    Agents, ou un ordre direct de Marc (écrit, ou dit dans SON vocal : `_shared/ordreMarc.ts`,
    `alfred-pont/ordre.ts`), et le serveur envoie le brouillon (`ttp-mcp/envoisValides.ts`, règles
    `_shared/envoisValides.ts`). La prospection garde la file d'envoi. Un mail, un texte transféré ou un
    fichier audio n'est jamais un ordre.
  - **Les textes d'un agent** sont refusés par le serveur s'ils font IA (`_shared/ticsIA.ts`), présentent
    TTP en agence (`_shared/talentManager.ts`) ou commencent comme les mails d'avant
    (`_shared/repetition.ts`). Les deux premières listes ont une copie dans `agents/alfred/texte.mjs`,
    pour WhatsApp : un test vérifie qu'elles restent égales.
  - Pour un membre, un mail n'est jamais envoyé : brouillon seulement. Les fondateurs ont
    en plus des outils qui envoient vraiment (`envoyer_mail`, `envoyer_brouillon`,
    `envoyer_dm` depuis le 2026-10-28, puis `envoyer_brouillons_valides` et `programmer_envoi` ;
    `ttp-mcp/admin.ts` et `envois.ts`). Les outils `founder: true` sont cachés aux membres.
  - **Prospection** : un lot de mails de prospection passe toujours par la file d'envoi
    (`programmer_envoi`, après le « oui » de Gianni pour cette liste de brouillons), jamais par
    `envoyer_brouillons_valides`. La tâche `envoi-file-minute` appelle `ttp-mcp/file-envoi`
    chaque minute : un mail par boîte au plus, en semaine aux heures de bureau, avec un écart et
    un plafond par jour. Juste avant chaque envoi : liste « ne plus contacter »
    (`ne_plus_contacter`), adresse en erreur ou rebond reçu (lu aussi dans `email_activity`, pour
    les adresses sans fiche contact), domaine sans serveur mail, premier mail déjà parti à la même
    société depuis 30 jours, media kit, et pour un brouillon programmé par un agent la validation
    toujours en place (chaque ligne garde sa connexion, `envoi_file.grant_id` : cochée « agent »
    après la programmation, une ligne sans validation ne part pas) ; la file s'arrête si les
    rebonds montent. Règles dans `_shared/fileEnvoi.ts`. Chaque destinataire sans fiche contact en
    reçoit une, étiquette « File d'envoi » (à la programmation et juste avant l'envoi,
    `_shared/ficheFile.ts`), pour que le suivi, les séquences, les réponses et les rebonds s'y appliquent. Un nouvel outil qui envoie de la
    prospection passe par ces contrôles.
  - **Anti-doublon d'équipe** : `creer_brouillon_mail` refuse un nouveau mail à une personne à
    qui un autre membre de l'équipe a écrit par son propre Claude depuis 15 jours, ou une réponse
    dans un fil où il a répondu depuis 2 jours (lu dans `mcp_log`, `_shared/equipeClaude.ts`) ;
    `forcer` seulement si Marc le demande.
  - **FullEnrich** (`trouver_emails_marque`, `trouver_email_personne`, page Contacts) consomme
    des crédits mensuels limités : annoncer le coût et attendre l'accord de l'utilisateur, jamais
    d'appel en boucle ni de tâche planifiée sans décision de Marc. Hunter est mis de côté depuis
    le 24/11 : ne pas créer de compte.
- **Un assistant par fondateur** (30 déc. 2026) : Alfred est celui de Marc. L'app n'écrit jamais
  « Alfred » en dur dans un texte qui parle de l'assistant de la personne connectée : `useAssistant()`
  (`src/lib/useAssistant.ts`, règles dans `assistant.ts`) donne son nom, rangé dans
  `agent.agents.reglages.assistants`. Le nom reste écrit quand Alfred a vraiment fait la chose.
- **Un second agent, Muse** (30 déc. 2026) : il se branche au connecteur par une clé (`POST
  /ttp-mcp/cle`, `_shared/cleAgent.ts`), créée par un fondateur dans Paramètres › Assistants IA. Mêmes
  droits et mêmes validations qu'Alfred, et l'anti-doublon s'applique entre eux. Voir
  [`docs/connecter-muse.md`](docs/connecter-muse.md).
- **Travailler sans réseau** (30 déc. 2026) : une écriture faite hors connexion est gardée sur l'appareil,
  puis envoyée au retour du réseau (`src/lib/attente.ts`, règles et tables permises ; `attenteDb.ts`). Si
  quelqu'un a changé la même chose entre-temps, l'app demande. Jamais gardés : l'argent, les signatures,
  les accès et tout envoi. Une nouvelle table n'y entre que si elle est ajoutée à `TABLES_ATTENTE`.
- **Cloche des créateurs** (30 déc. 2026) : `cloche-createur.tsx`, liste calculée par
  `src/lib/notifCreateur.ts` à partir de ce que l'espace a déjà lu, jamais une donnée de plus.
- **Alfred** (`agents/alfred/`, voir son `LISEZ-MOI.md`) : l'agent autonome de l'agence. Il
  tourne sur l'iMac avec l'abonnement Claude de Marc et agit dans l'app par le connecteur.
  - Il ne reçoit que le dossier `agents/alfred` de `main` : `mise-a-jour.sh` le télécharge
    chaque nuit à 4 h (et au démarrage de l'iMac). Une PR fusionnée qui touche ce dossier
    arrive donc chez lui la nuit suivante, sans passer par l'iMac. Un changement fait ailleurs
    (connecteur, app) ne lui arrive que par les outils et leurs descriptions.
  - Ses droits sont dans `alfred.sh` : chaque outil du connecteur est dans une seule des listes
    `lire`, `agir`, `sur_oui` ou `interdits` (plus `valides_app`, les actions validées dans
    l'app, à garder égale à `OUTILS_A_VALIDER` de `_shared/verrouAgent.ts`). Quand Marc n'a pas
    écrit, seuls `lire` et `agir` sont ouverts, plus une partie de `sur_oui` selon le passage
    (délégation, envoi validé dans la page Agents) : un outil absent des
    listes lui est refusé. Quand Marc écrit, tous les outils sont ouverts. Le test
    `agents/alfred/tests/outils.test.ts` (contrôle « build ») exige que chaque outil soit
    classé : voir `docs/RECETTES.md`, recette 5.
  - Ses consignes : un tronc, `agents/alfred/CLAUDE.md`, qui doit rester sous 37 000 caractères
    (test `agents/alfred/tests/consignes.test.ts`, contrôle « build »), et des fiches par sujet
    (`agents/alfred/fiches/`). Un nouveau savoir va dans la fiche du sujet, jamais dans le tronc,
    déjà presque plein. Il lit une section à la fois (`node fiche.mjs "<titre>"`), et `alfred.sh`
    lui colle d'office les règles de son passage (`PASSAGES` dans `agents/alfred/fiche.mjs`) :
    une règle qui doit servir à chaque passage s'ajoute là, jamais en double dans le tronc.
- **Les appels de Marc** (1er janv. 2027) : Duo Calls App, sur son Mac, enregistre ses appels ; Alfred les lit par
  `agents/alfred/duo.mjs` et dépose un compte rendu (`appels_resumes`, page « Appels ») ; le texte entier suit par `alfred-pont`
  (`appels_textes`). Un fichier de plus qui lit ces tables fait échouer `src/lib/appelsAcces.test.ts`. Lus par deux comptes
  seulement, Marc et Gianni (`appels_lecteurs`, `lit_appels()`) : `is_founder()` ne suffit pas. Leur contenu ne
  va jamais dans un journal, une sauvegarde ou la recherche. Un appel que Duo n'a pas enregistré, raconté par Marc, va
  au même endroit (`deposer_appel` sans `id`). Ce qui sert à l'équipe (une promesse, une absence, un anniversaire,
  un projet, une idée) est rangé à sa place dans l'app, en une phrase neutre, et `deposer_appel` refuse une information sans place.
- **« Rédiger avec Claude » / « Résumer avec Claude »** : aucune clé API, on passe par
  l'abonnement Claude et le connecteur.
  1. L'app ouvre claude.ai avec la demande écrite.
  2. Claude lit puis écrit avec un outil du connecteur.
  3. L'app relit toutes les 5 secondes et affiche le résultat.

  Mails : outil `preparer_reponse_mail`, table `mail_reply_drafts`, composant
  `src/components/mail-claude.tsx`. Briefs : outil `resumer_brief`, colonne `briefs.resume`,
  composant `src/components/brief-resume.tsx`.
- **Envois** (Marc, 31 déc. 2026) : un brief, un bilan, une facture ou un contrat part avec un lien vers `/recu/`. La
  marque choisit « Ouvrir et confirmer » ou « Ouvrir sans confirmer » : jamais de compteur d'ouverture caché. Tout envoi de
  document passe par `preparerEnvoi` (`src/lib/envoisDb.ts`), qui rend null si le lien n'est pas possible : le mail part
  sans. Voir [`docs/envois.md`](docs/envois.md).
- **Liens suivis** (Gianni et Marc, 1er janv. 2027) : un media kit ou une page de vente envoyé par mail porte le code du
  contact, ajouté au moment de l'envoi (`_shared/suiviLiens.ts`), jamais dans un brouillon. L'app dit qui a ouvert (fiche
  contact, Envois › Media kits, outil `ouvertures_liens`). Un envoi qui cite ces pages passe par `codeSuivi`. Jamais dire à
  un contact qu'on a vu son ouverture. Voir [`docs/suivi-liens.md`](docs/suivi-liens.md).
- **Circuit des contrats** (Marc, 30 déc. 2026) : « À signer », « À envoyer », « Envoyé »,
  « Signé », avec le bouton de l'étape sur chaque ligne. Règles dans `src/lib/contratCircuit.ts`,
  fenêtres dans `src/components/contracts/contract-circuit.tsx` (liste et générateurs).
  - Le numéro (`TTP-2026-014`) est réservé à l'enregistrement et jamais redonné (`contractRefs`) ;
    avant, l'aperçu montre celui qui vient.
  - Un contrat modifié garde sa place et son numéro, et se signe de nouveau. Signé par tous, on
    n'y touche plus : le modifier en fait un autre.
  - « Signer » est réservé aux fondateurs. La signature, la date et les initiales se posent seules
    dans les cadres « Pour … » (`placeSignature`, `placesParaphes` de `_shared/signature.ts`). Une
    date de signature laissée vide devient celle du jour où l'agence signe ; si le créateur signe
    d'abord, chacun date sa signature. Sa copie signée garde l'identifiant de l'original dans le nom
    du fichier (`sourceSignee`) : deux contrats de représentation portent le même nom.
  - Contrat de marque ou UGC : l'adresse, le mail et le pays de résidence fiscale de chacun
    (`src/lib/partiesContrat.ts`), repris de ce que l'app sait déjà. « Signer » prévient de ce qui
    manque, pour tous les contrats (`manquesDuContrat`).
- **Google Drive** (Marc, 29 et 30 déc. 2026) : une facture émise et un contrat signé partent tout de
  suite dans « TTP Suite · Fichiers › créateur › type » (`copierDansDrive`, `src/lib/driveDb.ts`), le
  reste chaque nuit (`copie-fichiers`). Un contrat pas signé n'y va pas : c'est une page de l'app,
  illisible dans Drive. Signé hors de l'app, son texte y va, « (non signé) » dans son nom. Un nouveau PDF
  rangé dans `documents` y va tout seul ; sans ligne dans la table, lui donner son nom, sa marque et sa
  date dans `fichesConnues` (`copie-fichiers/index.ts`).
- **Notifications push** : un seul module d'envoi `supabase/functions/_shared/push.ts`
  (VAPID). Format unique `_shared/pushPayload.ts`, miroir des liens profonds de
  `src/lib/deepLink.ts`. Réception et affichage dans `public/sw.js` ; abonnement côté app
  dans `src/lib/push.ts`. Sur iPhone, le push ne marche que dans l'app installée sur l'écran
  d'accueil.
- **Mail du soir** (Marc, 29 déc. 2026) : une notification à un créateur qui n'atteint aucun
  appareil est gardée, puis réunie avec les autres dans un seul mail à 18 h
  (`_shared/mailDuSoir*.ts`, envoyé par `gmail-poll`). Tout nouvel envoi `sendTo(sb, { creator })`
  y entre tout seul : donner son `genre`, ou `secours: false` si ce n'est pas une nouveauté (un
  rappel). Seul rappel du mail : un contenu à rendre demain, en tête et dans l'objet, calculé à
  18 h pour qui n'a aucun appareil. Jamais de montant ni de tâche interne dans ce mail.
- **Deux boîtes Gmail** (`supabase/functions/_shared/gmailBox.ts`) :
  - partnerships@ passe par la connexion Google OAuth de l'app ;
  - talent@ passe par un compte de service (délégation de domaine).

  Le contrat entre l'app et les fonctions `gmail-*` est dans
  [`docs/mails-contrat-v2.md`](docs/mails-contrat-v2.md). La boîte d'un créateur
  (`creator-mail`) est filtrée côté serveur.
- **Crons** : `pg_cron` appelle les fonctions avec `CRON_SECRET`, en heures UTC (les résumés
  sont doublés, par exemple `6,7`, pour tomber à 8 h à Paris toute l'année). Liste dans
  `docs/CARTE-DU-CODE.md`, section 6.
- **Fonctions en attente d'un accord** (Meta, TikTok, Google) : interrupteurs dans
  `src/lib/features.ts`, à passer à `true` après l'accord.

## Documents PDF (brief, bilan, facture, contrats, rapport)

Tous les PDF de l'app partagent UNE identité, celle des media kits du site (direction
« Éditorial », 2026-10-07).

- Briques : `src/lib/pdfDoc.ts`.
  - Style commun et `docHead` / `docMast` / `docFoot`.
  - `pdfShell` pour les documents simples (brief, bilan, rapport).
  - `contractDocHead` et `CONTRACT_CSS` pour les contrats (police `livre.ttf`, la même à
    l'impression et dans le fichier).
  - `pdfFileTitle` pour le nom de fichier.
- Polices Instrument Serif et Sans dans `public/fonts/`.
- Le rapport du mois (`src/lib/rapportPdf.ts`) suit la direction de la page de vente (bordeaux ou blanc,
  Bricolage Grotesque, coins droits : `docs/pages-de-vente.md`), pas « Éditorial » (Marc, 30 déc. 2026).
- Le brief remis au créateur (`src/lib/briefCreateurPdf.ts`) suit la même charte que le rapport (`charteCss`), et
  ce sont les images qui parlent (Marc, 31 déc. 2026 : des puces et des blocs vides font « 5 ans ») : sa photo, chaque
  contenu dessiné à sa vraie forme avec ses mentions, oui face à non, le script moment par moment (ce qui se dit en
  bordeaux), la suite. Jamais de budget. Celui de la marque (`briefMarquePdf`, même fichier) a le
  même dessin, avec le budget et sans les consignes internes.
- Le bilan de campagne (`src/lib/bilanPdf.ts`) suit aussi cette charte : un seul chiffre géant, le budget et les ventes en deux blocs
  à l'échelle, un bloc par contenu. Une valeur absente ne s'affiche jamais.
- Impression via `printHtml` (`src/lib/printPdf.ts`), qui attend polices et images. Dans l'app
  iPhone, le même document devient un vrai PDF (`ios/App/App/TTPPdf.swift`). À l'écran, un document
  s'affiche avec `FeuilleA4` (`src/components/ui/feuille-a4.tsx`), jamais dans un iframe nu.
- Vrai fichier PDF (pièce jointe, « Envoyer au client » de Facturation) : `htmlToPdfAttachment`
  (`src/lib/htmlPdf.ts`). Le même HTML est mis en page par le navigateur, puis jsPDF (chargé à
  la demande) écrit le fichier avec les polices `.ttf` de `public/fonts/` (à garder identiques
  aux `.woff2`). Non rendus : SVG en ligne, en-tête de tableau répété sur chaque page.
  « Enregistrer en PDF » reste le repli.
- Tout nouveau PDF réutilise ces briques : pas de nouvelle feuille de style.
- Le corps d'EMAIL du bilan (`debriefHTML`) reste à part (styles en ligne : les clients mail
  ignorent `<style>`).

## Git et GitHub

- `main` = production, protégée. Chaque chantier se fait sur une branche courte, partie de
  `origin/main` à jour, fusionnée dans `main` par une PR (squash) puis supprimée. Recette pas à
  pas : `docs/RECETTES.md`, section 7.
- Commits en français, une phrase « Zone : ce qui change » (ex. « Mails : filtre « Non lus »
  côté agence et côté créateur »). Ils se terminent par la ligne `Co-Authored-By` de
  l'assistant.
- Commit seulement en fin de tâche, build vert. Chacun pousse avec son propre compte : Marc avec
  le compte `ttpcreators` (alias SSH `github-ttp` du dépôt), Gianni avec le sien. Jamais
  `gh auth login` ni `gh auth switch` pour pousser ; le compte `ttpcreators` n'est jamais prêté
  (voir « Travailler à deux »).
- Tags :
  - `sauvegarde-AAAA-MM-JJ` (suffixe possible) avant un gros changement ;
  - `archive/…` pour garder une piste abandonnée.

  Retour arrière : `git revert` sur une branche, puis PR et contrôle vert comme tout
  changement ; jamais de `push --force` sur `main` (GitHub le refuse). Voir `docs/RECETTES.md`,
  section 8.
- Pull requests et tickets : modèles dans `.github/` (checklist build, SQL et fonctions à
  appliquer, tableau d'état, captures).

## Travailler à deux : Marc et Gianni

Depuis le 24 novembre 2026, Marc et Gianni (son associé) développent l'app tous les deux, chacun avec son propre compte GitHub et ses propres sessions Claude. Les règles :

- **`main` est protégée** : on ne pousse jamais dessus directement. Tout passe par une PR, et le contrôle « build » du workflow « Vérification des PR » (`.github/workflows/verif-pr.yml` : lint, tests, types, build) doit être vert avant la fusion. Le même workflow lance un second contrôle, « fonctions » (`deno check` de toutes les Edge Functions) : GitHub ne l'exige pas encore, mais on l'attend vert lui aussi quand la PR touche `supabase/functions`. Pas de force-push, pas de suppression de `main`. Chacun peut fusionner ses propres PR (`gh pr merge <n> --squash --delete-branch`), sans relecture obligatoire.
- **Une branche par modification**, au nom parlant. Les copies de travail locales vont dans `~/Code/TTP Suite/_ateliers/<nom>`, et on les efface après la fusion.
- **Avant de commencer** : `git fetch` et partir de `origin/main` à jour. Regarder les PR ouvertes (`gh pr list`) pour ne pas toucher aux mêmes fichiers que l'autre. Si c'est le cas, on se prévient.
- **SQL et déploiements Supabase** : la session prépare, la personne décide (voir « Règle prod ») : un « oui » de Marc ou de Gianni pour ce SQL ou ce déploiement précis, et une seule personne à la fois touche la prod (on se prévient). Chaque SQL est daté dans `supabase/sql/` et noté dans `supabase/sql/README.md` (⏳ puis ✅), pour que l'autre sache ce qui est en prod.
- **Les accès** : chacun pousse avec son propre compte GitHub, jamais avec `gh auth login` ni `gh auth switch`. Le compte `ttpcreators` (propriétaire du dépôt) n'est jamais partagé, et les clés restent dans les secrets Supabase.
- **En cas de doute** sur le contexte (ce qui est en ligne, ce qui reste à faire) : `supabase/sql/README.md` d'abord, puis les PR fusionnées récentes (`gh pr list --state merged`), et le journal des agents dans l'app.
- **Session Claude en ligne de Gianni** (décisions de Gianni du 24 novembre 2026, à la suite de l'audit du même jour) :
  - elle ne peut pas lancer `npm run build` (les paquets npm ne se téléchargent pas dans cette session) : pour ses PR, le contrôle « Vérification des PR » fait foi, et elle fusionne elle-même dès qu'il est vert ;
  - elle applique le SQL elle-même, par le connecteur Supabase de Gianni, après le « oui » de Gianni pour ce SQL précis. Le fichier daté est quand même déposé dans `supabase/sql/` et le tableau d'état mis à jour (⏳ puis ✅), comme pour tout SQL ;
  - elle déploie les Edge Functions elle-même par « Déploiement des fonctions » (voir Déploiement), après le « oui » de Gianni pour ce déploiement précis (décision de Gianni du 24 novembre 2026 au soir). Avant de lancer, elle vérifie que la fonction en ligne n'a pas été déployée depuis une branche pas encore fusionnée (date du dernier déploiement, PR ouvertes qui touchent la fonction) : dans le doute, elle s'arrête et le dit. Après, elle met le tableau d'état à jour ;
  - ses modifications venaient de l'audit du 24 novembre 2026 (points M1 à M30). L'audit lui-même n'est pas dans le dépôt : les points déjà faits sont cités dans les PR et dans le tableau d'état.

## Pièges connus

- **Colonne ou table pas encore créée en prod** : l'app est en ligne avant le SQL.
  - Toute lecture ou écriture d'une nouvelle colonne prévoit un repli : erreur `42703` /
    `PGRST204` ou message qui cite la colonne, puis on recommence sans elle. Modèles :
    `src/lib/todoCreatorsDb.ts`, `aliasesColumnMissing` dans `src/lib/mailAddresses.ts`,
    `src/views/Briefs.tsx` (colonne `resume`).
  - Fonction SQL absente : `isMissingFunction` (`src/lib/appState.ts`).
- **Blob agence** : ne jamais confondre « lecture échouée » et « ligne absente ». Sinon une
  seconde ligne `__app_state__` presque vide masque tout le blob. Toujours relire frais avant
  de fusionner.
- **Nouvelle version d'une Edge Function** : l'app peut parler à l'ancienne version encore
  déployée. Garder le contrat compatible et faire renvoyer un écho que l'app teste
  (`docs/mails-contrat-v2.md`). Ne rien ajouter à `gmail-trash`.
- **App iPhone installée** : elle garde son code jusqu'à la version suivante de l'App Store, bien
  après une fusion. Ne jamais retirer ni renommer une colonne, une fonction (SQL ou Edge) ou un champ
  qu'elle lit encore : ajouter à côté, et ne retirer l'ancien que lorsque plus personne ne s'en sert
  (`docs/app-iphone.md`).
- **`verify_jwt`** : une fonction de cron, de webhook ou de retour OAuth sans bloc
  `verify_jwt = false` dans `config.toml` est rejetée en 401 avant le code.
- **GitHub Pages et `.well-known/`** : `upload-pages-artifact` ignore les dossiers cachés.
  `include-hidden-files: true` dans `deploy.yml` est indispensable au connecteur Claude.
- **GitHub Pages est sensible à la casse** des noms de fichiers (macOS non) : pour un
  renommage de casse, `git mv -f`.
- **Pas de routeur** : la page active est gardée en localStorage (`ttp:view`), et les liens
  profonds sont des paramètres (`/?open=mails&thread=…`). Pas besoin de `404.html`.
- **Nom du PDF dans Chrome** : Chrome prend le titre de la page, pas celui de l'iframe.
  `printHtml` prête le `<title>` du document à la page le temps d'imprimer : ne pas retirer ce
  mécanisme.
- **PDF** : images et polices en adresse absolue (`appAssetUrl`), car l'iframe d'impression
  est en `about:srcdoc`.
- **Mails créateur** : `creator-mail` ne montre que les messages qui concernent le créateur
  (ses adresses ou son libellé), plus les réponses de l'agence à la marque dans ces fils.
  - Un transfert interne entre adresses de l'agence reste caché.
  - Un alias de créateur ne peut jamais être une boîte partagée de l'agence.
- **iPhone** :
  - un `window.open` lancé après un `await` est bloqué : ouvrir l'onglet dans le clic
    (`src/lib/openLater.ts`) ;
  - le push exige l'app installée ;
  - la barre d'état change au lancement suivant seulement ;
  - sous iOS 26, un élément avec `filter: blur` n'est pas coupé par les coins ronds de sa carte
    (`overflow: hidden`) : un carré dépasse. Flouter l'image d'avance (`reflet-gris.jpg`) ou couper
    l'élément lui-même (`clip-path`). Le simulateur, en iOS 27, ne montre pas ce défaut.
- **Service worker** : il ne met en cache que la même origine (jamais Supabase ni Google). La
  page d'accueil est demandée au réseau d'abord. Pour tout purger, changer le nom des caches
  (`ttp-shell-v2`, `ttp-assets-v2`).
- **Meta retire les @** des textes de posts : la détection des comptes cités se fait sans @
  (`_shared/mentions.ts`).
- **Quotas** :
  - Meta, par heure glissante et pour toute l'app (dernier relevé dans `ig_quota`) : chaque
    tâche s'arrête à son plafond, `PLAFONDS` de `_shared/quotaMeta.ts` (lecture des profils
    85 %, import de l'historique des DM 75 %, radar de fond 60 %), et 80 % pour le sourcing
    lancé à la main (`ig-sourcing`) ;
  - YouTube, 10 000 unités par jour (`yt_quota`).
- **Traductions** : changer un texte français fait perdre sa traduction anglaise (la clé ne
  correspond plus). `i18n.test.ts` le signale pour un `t("…")` écrit en dur, pas pour un texte
  choisi par une variable : mettre à jour la clé dans `src/lib/i18n/` en même temps.
- **Ids partagés avec le site** : les thèmes et l'adresse des media kits
  (`src/lib/mediakitThemes.ts`, `src/lib/mediakitSlug.ts`) doivent rester identiques au site
  vitrine.
- **Textes des notifications** (`src/lib/notifTexts.ts`) : modifier un texte ne demande aucun
  redéploiement. Ajouter ou retirer une clé demande de redéployer `daily-digest`.
- **Fichiers SQL anciens** :
  - `supabase/PUSH_SETUP.sql` contient un ancien cron, remplacé par
    `sql/06-crons-resume-matin-semaine.sql` ;
  - ne jamais relancer l'ancien « schéma maître » côté Supabase : utiliser `SETUP.sql` ;
  - un fichier daté oublié dans `SETUP.sql` fait échouer le contrôle « build »
    (`src/lib/setupSql.test.ts`) : relancer `SETUP.sql` déferait ce qui y manque.
- **1 000 lignes par requête** : la base n'en rend jamais plus, même avec un `.limit()` plus grand,
  et ne le dit pas. Le 2 janvier 2027, douze tâches ouvertes et deux tiers de la Base créateurs
  étaient invisibles à cause de ça. Une table qui grandit se lit par pages : `toutLire`
  (fonctions) ou `fetchAllRows` (app). `src/lib/lecturesEntieres.test.ts` refuse le contraire.
- **Une tâche cochée n'est pas toujours faite** : « [SUIVI CLAUDE] » dans son détail veut dire
  sortie de la to-do, à reprendre à sa date. `_shared/suiviClaude.ts` la reconnaît (`estSuivi`) ;
  ne jamais compter `done = true` tout seul.
- **Argument mal nommé d'un outil du connecteur** : il est dit en fin de réponse (« ⚠️ Pas lu »).
  Un autre nom courant s'ajoute dans `_shared/argsAlias.ts`, jamais un nom qui peut vouloir dire
  autre chose.
- **DNS** : ne jamais toucher aux enregistrements mail (MX, SPF, DMARC) du domaine.
