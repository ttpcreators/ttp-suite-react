# Validation Meta (App Review) : DM Instagram et Instagram des créateurs

Deux demandes à Meta, sur la même app :

1. **DM du compte de l'agence** (`instagram_manage_messages`) : envoyée le 2026-10-15,
   **accès avancé validé le 2026-10-28**. Voir la partie 1.
2. **Instagram des créateurs** (« Connecter mon Instagram ») : Facebook Login for Business
   depuis le 2026-11-25 (#248), avec un **jeton utilisateur** depuis le 2026-12-01 (premier
   compte relié, statistiques reçues). **Accès avancé demandé le 2026-12-01 (examen en cours, environ 20 jours).**
   Voir la partie 2 et « Envoi de l'examen, décembre 2026 ».

App Meta : « TTP Suite Scouting », ID `1085983370893343`, type Entreprise, portefeuille
« TTP Creators » (ex « The Insider's Private Society », ID `1226405722196594`), entreprise vérifiée,
**mode Live depuis le 2026-10-15**.

## Où on en est (2026-12-21)

| Sujet | État |
|---|---|
| DM de l'agence (`instagram_manage_messages`) | ✅ Accès avancé validé le 28/10. Depuis, l'équipe répond aussi aux DM depuis l'app (`ig-send`). |
| Connexion des créateurs | ✅ Marche depuis le 01/12 avec un **jeton utilisateur** (configuration Facebook Login for Business « Token d'accès utilisateur », éléments Pages et Comptes Instagram). Premier compte relié, ses statistiques arrivent. Pourquoi ce changement : [`INSTAGRAM-CONNEXION.md`](INSTAGRAM-CONNEXION.md) § 0. |
| Autorisations de la configuration | ✅ `instagram_basic`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement` : **accès avancé accordé** (examen renvoyé le 20/12, approuvé, constaté le 21/12). App en Live : n'importe quel compte Instagram pro peut se connecter, plus besoin de testeurs. Les deux comptes reliés le 26/11 (ancien jeton, statistiques refusées « (#10) ») doivent se reconnecter avec un lien neuf. |
| Rappels `ig-deauth` et `ig-data-deletion` | ✅ Fusionnés (#340), déployés et collés dans Facebook Login for Business › Paramètres le 01/12. Identifiant Facebook bien noté à la connexion. Essai du retrait de l'app pas encore fait (il couperait la connexion du compte de test). |
| Bouton « Connecter mon Instagram » | Retiré le 30/12 (Marc) : les stats viennent des captures. Visible de #340 à cette date. `FEATURES.connect.instagram` à `true` le remet. |
| Vidéo, textes anglais, envoi de l'examen | ✅ Envoyés le 01/12 : vidéo d'1 min 15 sous-titrée en anglais (parcours créateur complet avec l'écran des autorisations, vue agence et export PDF, déconnexion), textes du § 3, notes du § 5 avec le compte de démonstration (fiche « ZZZ Test Instagram », espace en anglais). Meta a décidé (approuvé, 20/12) : **changer maintenant le mot de passe du compte de démonstration**. |

---

# Partie 1. DM Instagram de l'agence (octobre 2026, validé)

Pourquoi : sans « accès avancé » à `instagram_manage_messages`, Meta refuse de lister les
conversations du compte @ttpcreators (erreur code -2 « Timeout », sous-code 2534084 : trop de
conversations avec des comptes sans rôle sur l'app). Constaté le 2026-10-14.
L'accès avancé demande : **1) la vérification de l'entreprise**, **2) la validation de l'app**.

## Étapes, dans l'ordre

| # | Étape | Qui | État |
|---|-------|-----|------|
| 1 | Vérification de l'entreprise (Business Manager → Centre de sécurité → « Démarrer la vérification ») : documents officiels au nom de l'entreprise. Avant : renommer le portefeuille « The Insider's Private Society » en « TTP Creators » et corriger « Informations sur l'entreprise » (raison sociale actuelle « TIPS CONCIERGE », son ancien compte Instagram en guise de site, pas de téléphone) avec les données de l'avis SIRENE / extrait RNE de l'EI de Marc ; code de confirmation par email sur partnerships@ttpcreators.pro | Marc + assistant | ✅ **Vérifiée** (Meta, première vérification le 14 oct. 2026 ; « Vérification pour BOURAOUI MARC MAHER : Vérifiée », vu le 15 oct.) |
| 2 | Pages publiques `ttpcreators.pro/confidentialite/` et `/conditions/` (site vitrine) | assistant | ✅ en ligne (2026-10-14) |
| 3 | Fiche de l'app (Paramètres de l'app → Général) : voir « Champs » ci-dessous | assistant + Marc | ✅ (2026-10-14) : domaines, confidentialité, conditions, suppression des données, catégorie « Entreprises et Pages », e-mail de contact partnerships@ttpcreators.pro ✅ enregistrés ; app rattachée au portefeuille « TTP Creators » ✅ ; ✅ icône (logo TTP) |
| 4 | Réception en direct : déployer `ig-webhook` + secrets + Webhooks Meta (voir plus bas) | Marc + assistant | ✅ (2026-10-14) : `ig-webhook` + `ig-inbox` déployées, secrets `META_APP_SECRET` et `IG_WEBHOOK_VERIFY` posés, produit Webhooks ajouté, objet Instagram → URL de rappel vérifiée, champ **messages** abonné (v26.0), envoi test Meta = succès (donc signature et clé secrète OK). ⚠️ Meta : en mode Développement, seuls les envois test du tableau de bord arrivent ; pour recevoir de vrais DM (même des comptes ayant un rôle) et filmer la démo, l'app doit passer en mode **Live** |
| 5 | Vidéo de démonstration (scénario ci-dessous) | Marc + assistant | ✅ (2026-10-15) : 58 s, fichier « Enregistrement de l'écran 2026-10-15 à 01.42.10.mov » sur le Bureau de Marc ; relue image par image, minutage repris dans « Notes for the reviewer » |
| 6 | Contrôle app → Autorisations et fonctionnalités → `instagram_manage_messages` → « Demander un accès Avancé » (+ les autorisations liées que Meta propose) | Marc + assistant | ✅ **Envoyée le 2026-10-15** (soumission `1087087250782955`) ; ✅ **accès avancé validé le 2026-10-28**. Réponses données : voir « Formulaire envoyé » ci-dessous |

## Formulaire envoyé (2026-10-15) : relevé

**Note du 2026-11-27.** Cette partie est le relevé de l'envoi d'octobre, gardé tel quel.
Ce qui n'est plus vrai depuis :

- « Facebook Login intégré ? » = Non, et « There is no Facebook Login in TTP Suite » (Notes for
  the reviewer) : depuis le 25/11, la connexion Instagram des créateurs passe par Facebook Login
  for Business (partie 2).
- « replies are written by our team in the Instagram app », « TTP Suite never sends messages » et
  l'étape 8 du scénario : depuis le 28/10, l'équipe répond aussi depuis l'app (`ig-send`, dans les
  24 h permises par Meta), et les fondateurs ont l'outil `envoyer_dm` du connecteur Claude.
- L'étape 6 n'est plus « Examen en cours » : elle a été validée le 28/10.

Pour une nouvelle demande, reprendre ces textes en corrigeant ces points.

- **Usage autorisé** : `instagram_manage_messages` = texte anglais ci-dessous + vidéo + case « usage
  autorisé » cochée. Meta exige `instagram_basic` dans le même envoi (ajouté depuis Autorisations et
  fonctionnalités ; questions « intégration pour plusieurs clients professionnels ? » = Non,
  « au nom d'un client individuel ? » = Non).
- **Traitement des données** : sous-traitant = « Supabase, Inc. (database hosting and servers) »,
  catégorie hébergement / stockage, pays Royaume-Uni (base `eu-west-2`, Londres), États-Unis,
  Allemagne, Suisse (fonctions) ; responsable = « BOURAOUI MARC MAHER (entreprise individuelle),
  trading as TTP Creators », France ; données données à une autorité publique = Non ; politiques
  cochées : examen de légalité, minimisation, documentation des demandes.
- **Instructions pour l'examen** : plateforme « Site web » ajoutée à l'app (Paramètres → Général,
  URL `https://app.ttpcreators.pro/`) ; texte « Notes for the reviewer » ci-dessous ; pas
  d'identifiants (outil interne) ; « Facebook Login intégré ? » = Non (accès par l'utilisateur
  système « scoutingapi » du portefeuille) ; vidéo jointe aussi en document d'aide.

## Champs de la fiche de l'app (étape 3)

- Domaines de l'app : `ttpcreators.pro`, `app.ttpcreators.pro`
- URL de la Politique de confidentialité : `https://ttpcreators.pro/confidentialite/`
- URL des conditions de service : `https://ttpcreators.pro/conditions/`
- Suppression des données → « URL d'instructions » : `https://ttpcreators.pro/confidentialite/#suppression`
- Catégorie : « Entreprise et pages » (Business and Pages)
- Icône : `websitettpcreators/public/assets/favicon-512.png`
- Adresse e-mail de contact : `partnerships@ttpcreators.pro`

## Réception en direct (étape 4)

Sert à la démo (Meta envoie les messages des comptes qui ont un rôle sur l'app, même avant la
validation) puis, après validation, à recevoir les DM en temps réel.

1. `supabase functions deploy ig-webhook ig-inbox --project-ref zizvggziggswhrbuyhuo`
2. Secrets (Terminal, rien ne s'affiche) :
   - clé secrète de l'app Meta (Paramètres de l'app → Général → Clé secrète → Afficher) :
     `read -s S && supabase secrets set META_APP_SECRET="$S" --project-ref zizvggziggswhrbuyhuo && unset S`
   - jeton de vérification (généré, copié dans le presse-papier pour l'étape 3) :
     `T=$(openssl rand -hex 16) && supabase secrets set IG_WEBHOOK_VERIFY="$T" --project-ref zizvggziggswhrbuyhuo && printf %s "$T" | pbcopy && unset T`
3. Meta → app → Instagram → « Configuration de l'API avec la connexion Facebook » → Webhooks
   (ou Produits → Webhooks → objet « Instagram ») : URL de rappel
   `https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ig-webhook`, jeton de vérification =
   presse-papier, puis s'abonner au champ **messages**.
4. La Page s'abonne toute seule à l'app au prochain « Actualiser » de la page DM Instagram
   (`subscribed_apps`, état dans `ig_sync_state` clé `webhook`).

## Scénario de la vidéo (étape 5)

Compte de démonstration : un compte Instagram relié au compte Facebook d'une personne qui a un
rôle sur l'app (Marc, ou Gianni ajouté comme testeur de l'app).

✅ Essai réel réussi le 2026-10-15 : DM « Test 4 » envoyé depuis un compte de test (relié au Facebook
de Marc) → reçu par `ig-webhook` → affiché dans DM Instagram. Prérequis corrigé : la Page installe
l'app avec le champ « name » (`ig_sync_state.webhook = {subscribed: true, fields: "name"}`) ; le champ
« messages » demandait l'autorisation Messenger `pages_messaging`.

1. Se connecter à `https://app.ttpcreators.pro` (compte agence).
2. Menu Relations → **DM Instagram** (montrer la page vide ou existante).
3. Depuis le compte de démonstration, envoyer à @ttpcreators : « Hello TTP, we'd love to work
   with your creators. Contact: demo-brand@example.com ».
4. Revenir sur la page DM Instagram → la conversation apparaît (ou « Actualiser »).
5. Chercher « creators » dans la barre de recherche → la conversation ressort.
6. Ouvrir la conversation → l'email est repéré → « Créer la fiche contact ».
7. Ouvrir **Contacts** → la fiche a l'email et, dans son suivi, la touche « Instagram ».
8. Répondre depuis l'app Instagram (bouton « Répondre sur Instagram ») : l'app n'envoie rien
   elle-même (vrai en octobre, plus depuis le 28/10 : voir la note plus haut).

L'interface est en français : ajouter des sous-titres anglais courts, ou décrire chaque étape
dans le champ « notes » de la demande.

## Textes envoyés (anglais)

**instagram_manage_messages : How will your app use this permission?**

> TTP Creators is a talent management agency. TTP Suite (app.ttpcreators.pro) is our internal
> web app, used only by our own team. We use instagram_manage_messages to read the direct
> messages of our own Instagram professional account (@ttpcreators), linked to our Facebook Page
> "TTP Creators". Brands and creators contact our agency by DM. TTP Suite lists these
> conversations so our team can search them, link each conversation to the matching business
> contact in our CRM (including the business email address a brand gives us in the
> conversation) and log each exchange in our prospecting follow-up. Messages are displayed to
> our agency team only. The app does not send automated messages: replies are written by our
> team in the Instagram app. We never sell or share this data. Messages are deleted at the
> latest 3 years after the last exchange, or on request (ttpcreators.pro/confidentialite).

**pages_manage_metadata : How will your app use this permission?**

> We use pages_manage_metadata only to install our app on our own Facebook Page "TTP Creators"
> (subscribed_apps), which is required to receive the Instagram "messages" webhook of our linked
> Instagram professional account @ttpcreators, so that new direct messages appear in TTP Suite
> in real time. We do not modify any other Page settings.

**instagram_basic : How will your app use this permission?**

> We use instagram_basic to read the profile of our own Instagram professional account
> (@ttpcreators: username, profile picture, follower count) and the username of the people who
> message it, to display conversations in TTP Suite.

**Notes for the reviewer**

> TTP Suite (https://app.ttpcreators.pro) is an internal business tool of our agency, not a
> public app: there is no public sign-up, accounts are created by us for our team members only,
> and the workspace holds confidential data about the creators we represent, so we cannot open
> an account to outside parties. The screencast shows the complete flow, end to end, with a
> real message sent to our account @ttpcreators by a test account.
> There is no Facebook Login in TTP Suite: the app only accesses our own Facebook Page and
> Instagram account, through a system user of our business portfolio "TTP Creators".
> The interface is in French. Walkthrough of the screencast:
> 0:00 Our agency workspace, page "DM Instagram" (menu "Au quotidien"): conversations of
> @ttpcreators (French labels: "conversations", "avec fiche" = with a contact card,
> "emails trouvés" = emails found).
> 0:12 Our team clicks "Actualiser" (Refresh).
> 0:24 The new direct message "Hello TTP, we'd love to work with your creators. Contact:
> demo-brand@example.com" appears in the list (received via the Instagram messages webhook).
> 0:28 The conversation is opened: messages are displayed and the email address is detected.
> 0:32 "Créer la fiche contact" (Create contact card): the sender becomes a business contact in
> our CRM ("Fiche contact créée" = contact card created; the exchanges are logged on it).
> 0:40 "Répondre sur Instagram" (Reply on Instagram) opens the conversation in Instagram: our team
> writes the reply manually there. TTP Suite never sends messages.
> 0:48 Back in TTP Suite, "Pipeline" adds the contact to our prospecting follow-up
> ("Ajoutée au Pipeline" = added to the pipeline).

---

# Partie 2. « Connecter mon Instagram » (créateurs) : connexion unifiée

> Causes d'échec relevées et checklist des réglages Meta à jour (01/12/2026) :
> [`INSTAGRAM-CONNEXION.md`](INSTAGRAM-CONNEXION.md).

Ce que ça donne : couverture, vues, interactions 28 j, audience (âge, genre, villes, pays), vues
et couverture moyennes des derniers reels, stats des posts de collab ; reporté dans la fiche, le
media kit et le calculateur de prix. Code : `ig-connect`, `ig-callback`, `ig-sync`, et les règles
de connexion dans `supabase/functions/_shared/instagram-login.ts`.

## Comment ça marche depuis le 25/11 (#248)

> **Mis à jour le 01/12/2026.** Le parcours ci-dessous (« choisir Instagram »,
> `/me/assigned_instagram_accounts`, jeton « utilisateur système ») est l'ancien. Depuis le
> 01/12 : jeton utilisateur, connexion avec Facebook, choix de la page Facebook reliée à
> l'Instagram pro, `/me/accounts`. Détail : [`INSTAGRAM-CONNEXION.md`](INSTAGRAM-CONNEXION.md) § 0.

- **Produit Meta** : Facebook Login for Business, sur l'app « TTP Suite Scouting »
  (`1085983370893343`). Plus d'app Instagram ni d'autorisations `instagram_business_*` :
  l'ancienne connexion Instagram (app Instagram `1794104085073381`) est abandonnée (voir le
  diagnostic plus bas). Ne plus la régler dans Meta.
- **Configuration** : une configuration Facebook Login for Business. Son ID est dans le secret
  Supabase `IG_CONFIG_ID`. Sa valeur ne s'écrit nulle part : ni dans Git, ni dans une doc, ni
  dans un message. Pour la reposer (Terminal, rien ne s'affiche) :
  `read -s S && supabase secrets set IG_CONFIG_ID="$S" --project-ref zizvggziggswhrbuyhuo && unset S`
- **Autorisations** de la configuration : `instagram_basic` et `instagram_manage_insights` (la
  seconde reste à ajouter). `public_profile` vient avec Facebook Login : son accès avancé est
  déjà demandé.
- **Parcours** : le créateur clique « Connecter mon Instagram » dans son espace, ou ouvre le lien
  WhatsApp préparé par l'agence. La page de Meta propose « Instagram » ou « Facebook » : il
  choisit **Instagram**, se connecte, partage son compte professionnel avec l'app et accepte.
  `ig-callback` échange le code sur `graph.facebook.com` avec l'ID et la clé de l'app Meta
  (`META_APP_ID`, `META_APP_SECRET`), lit le compte partagé (`/me/assigned_instagram_accounts`)
  et range le jeton dans `ig_accounts`.
- **Jeton** : un jeton Meta « EAA… ». Sa durée vient de la configuration (« Jamais » conseillé) :
  `ig-sync` ne le prolonge pas.
- **Secours** : sans `IG_CONFIG_ID` ou sans `META_APP_SECRET`, le code repasse à l'ancienne
  connexion (secrets `IG_APP_ID` et `IG_APP_SECRET`). Elle n'a jamais marché sur cette app.
- **Avant l'accord de Meta** : seuls les comptes qui ont un rôle sur l'app (ou sont testeurs
  Instagram) peuvent se connecter. Chaque essai est noté dans `ig_connexions` (visible sur la
  fiche du créateur, côté agence) et un push part aux fondateurs.

## Ce qu'il reste à faire, dans l'ordre

> **Remplacé le 01/12/2026** par « Envoi de l'examen, décembre 2026 », § 0. Étapes 1 à 3
> faites ou prêtes : `instagram_manage_insights` est dans la configuration, les rappels sont
> adaptés dans la branche `meta-examen-createurs`, le bouton y est ouvert. Gardé comme relevé.

1. **Ajouter `instagram_manage_insights` à la configuration** (Marc) : Meta › Mes apps ›
   « TTP Suite Scouting » › Facebook Login for Business › Configurations › la configuration de
   TTP › autorisations › Enregistrer. Si Meta ne permet pas de la modifier : en créer une
   nouvelle avec les mêmes réglages et cette autorisation, puis reposer `IG_CONFIG_ID` (commande
   plus haut). Ensuite, reconnecter un compte de test et vérifier que ses statistiques arrivent
   (carte « Instagram du jour » de sa fiche). Une autorisation ajoutée demande un nouvel accord :
   les deux comptes déjà reliés devront sans doute se reconnecter (lien WhatsApp).
2. **Adapter les rappels `ig-deauth` et `ig-data-deletion`** (une PR, puis « Déploiement des
   fonctions » après un oui). Aujourd'hui, ils vérifient la signature avec la clé de l'app
   Instagram (`IG_APP_SECRET`) et cherchent le compte par `ig_accounts.ig_user_id`. Avec la
   connexion unifiée, c'est l'app Meta qui appellera : signature avec `META_APP_SECRET`, et un
   identifiant donné par l'app Meta, pas l'id du compte Instagram. La version actuelle est en
   ligne depuis le 25/11 (tableau d'état) : redéployer la version adaptée, puis mettre la ligne
   du tableau à jour. Ensuite, essayer les deux adresses, puis les coller dans Facebook Login
   for Business (§ 1 de l'envoi). Avant cet essai, ne pas écrire dans l'examen que ces rappels
   marchent.
3. **Montrer le bouton** : passer `FEATURES.connect.instagram` à `true` (`src/lib/features.ts`)
   dans une PR, avant de filmer.
4. **Vidéo** (§ 4 de l'envoi) et **textes anglais** (§ 3), puis **envoi** (§ 6).

## Diagnostic du 25 novembre 2026 : ancienne voie, abandonnée (#248)

**Ancienne voie abandonnée.** Ce diagnostic porte sur l'ancienne connexion Instagram (« Business
Login », app Instagram `1794104085073381`). Elle n'a jamais marché sur cette app. Meta : « You
can only add one setup per app », et l'app a déjà la configuration « connexion Facebook »
(webhooks et DM). #248 est passé à la connexion unifiée : deux comptes reliés le 26/11. Les
étapes ci-dessous ne sont plus à faire. Elles restent ici comme relevé.

**Constat.** Aucun créateur n'avait réussi à se connecter (`ig_accounts` vide). Le 25/11,
6 essais (deux créateurs, dont l'un quatre fois, et Marc depuis une fiche ; Chrome Mac, Safari
Mac, Safari iPhone) : Instagram renvoie bien un `code`, mais l'échange
`api.instagram.com/oauth/access_token` répond chaque fois « Error validating verification code.
Please make sure your redirect_uri is identical to the one you used in the OAuth dialog request ».

**Vérifié sans rien changer.**
- `IG_APP_ID` = `1794104085073381` (empreinte du secret) ; `IG_REDIRECT_URI` =
  `https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ig-callback`, la même valeur au départ
  et à l'échange (code identique en ligne et dans `main`).
- Réponses de Meta à des essais sans effet : faux `client_id` → « Invalid platform app » ;
  code inventé → « Invalid authorization code » ; code déjà essayé → « This authorization code
  has been used ». Donc ni l'ID de l'app, ni un code abîmé (`#_`), ni un code utilisé deux
  fois : le code est reconnu, c'est la vérification adresse de retour / app qui échoue. Et un
  code raté est perdu (il faut recommencer depuis le début).
- La page d'accord d'Instagram NE vérifie PAS l'adresse de retour avant la connexion (une
  adresse au hasard passe aussi) : « la page s'ouvre » ne prouve pas que l'adresse est
  enregistrée. La doc de Meta prévient que le tableau de bord peut ajouter un « / » final.
- `…/ig-callback` et `…/ig-callback/` arrivent tous les deux à la fonction.

**Causes envisagées, de la plus probable à la moins probable.**
1. L'adresse enregistrée dans « Paramètres de connexion professionnelle » n'est pas
   EXACTEMENT celle du secret (« / » final ajouté, adresse absente, ou enregistrée seulement
   dans « Facebook Login »).
2. `IG_APP_SECRET` n'est pas la clé secrète actuelle de l'app **Instagram** (clé
   réinitialisée depuis le 14/10, ou clé de l'app Facebook). Impossible à tester sans un
   vrai code : Meta vérifie le code avant la clé.
3. Comptes sans rôle sur l'app pendant que les deux autorisations sont en accès standard :
   n'explique pas l'échec de Marc, mais aurait bloqué tous les créateurs tant que l'App
   Review n'était pas passée.

**Ce qui était prévu dans Meta (plus à faire).**
1. developers.facebook.com › Mes apps › l'app de TTP › menu **Instagram** › **Configuration
   de l'API avec connexion Instagram**.
2. Étape « 3. Configurer la connexion professionnelle Instagram » › **Paramètres de connexion
   professionnelle** › **URI de redirection OAuth** : une ligne exactement
   `https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ig-callback` → Enregistrer. Rouvrir
   la page : si Meta a remis un « / » à la fin, garder sa version et poser la même dans le
   secret `IG_REDIRECT_URI`. L'« URL d'intégration » affichée à cette étape devait contenir la
   même adresse.
3. Même page, **ID de l'app Instagram** = `1794104085073381` ; **Clé secrète de l'app
   Instagram** › Afficher › la reposer dans le secret `IG_APP_SECRET` (pas la clé de
   Paramètres › De base, qui est celle de l'app Facebook).
4. **Rôles dans l'application** › Rôles › Ajouter des personnes › **Testeur Instagram** : le @
   de chaque créateur qui essaie avant la validation. Il accepte dans Instagram › Paramètres ›
   Sites web et apps › Invitations de testeur (ou instagram.com/accounts/manage_access).
5. **Mode de l'app** : En ligne (déjà le cas depuis le 15/10), ne pas repasser en développement.
6. **Examen de l'app** › Autorisations et fonctionnalités : `instagram_business_basic` et
   `instagram_business_manage_insights` › **Demander l'accès avancé**.
7. Essai avec un compte testeur : la fiche du créateur (vue agence) montre le résultat et le
   message brut de Meta (table `ig_connexions`), et un push arrive aux fondateurs.

---

# Envoi de l'examen, décembre 2026 (connexion des créateurs, jeton utilisateur)

Demande : **accès avancé** pour les quatre autorisations de la configuration Facebook Login for
Business de l'app « TTP Suite Scouting » : `instagram_basic`, `instagram_manage_insights`,
`pages_show_list`, `pages_read_engagement`. But : que tous les créateurs puissent se connecter
sans rôle sur l'app. `public_profile` vient avec la connexion Facebook (déjà demandé). Plus
d'`instagram_business_*` ni d'app Instagram. Tout ce qu'il faut coller est ci-dessous, dans
l'ordre où Meta le demande.

Le parcours réel, tel que le code le fait (`ig-connect`, `ig-callback`,
`_shared/instagram-login.ts`) :

1. le créateur touche « Connecter mon Instagram » (espace créateur) ou ouvre le lien préparé
   par l'agence ;
2. page de Meta : il **se connecte avec Facebook** ;
3. il **choisit la page Facebook reliée à son Instagram pro** (et ce compte Instagram) ;
4. il **accepte tout** (écran des autorisations) ;
5. retour : page « Instagram connecté ✓ » (`app.ttpcreators.pro/instagram-relie/`), bouton
   « Revenir à mon espace » ; `ig-sync` lit ses chiffres tout de suite.

Côté serveur : code → jeton utilisateur → jeton longue durée → `/me/accounts` (ses Pages et le
compte Instagram pro relié à chacune) → on garde le jeton de la Page reliée au compte choisi, qui
sert à lire le compte Instagram (médias, statistiques, audience). Rien n'est lu ni écrit sur la
Page elle-même.

## 0. Ce qui est prêt, et ce qui reste à faire avant d'envoyer

**Prêt** (branche `meta-examen-createurs`, pas encore fusionnée au 01/12) :

- connexion qui marche en accès standard (premier compte relié le 01/12, statistiques reçues) ;
- rappels `ig-deauth` et `ig-data-deletion` adaptés à l'app Meta : signature avec
  `META_APP_SECRET`, `IG_APP_SECRET` en secours ; créatrice retrouvée par l'identifiant Facebook
  noté à la connexion réussie (« (fb_user_id <id>) » dans la ligne `ok` de `ig_connexions`), sinon
  par `ig_accounts.ig_user_id` (ancienne connexion), sinon (suppression après annulation) par la
  ligne « annulation ». Sans SQL. Testés (`metaSignedRequest.test.ts`, `igSuppression.test.ts`) ;
- bouton « Connecter mon Instagram » ouvert (`FEATURES.connect.instagram = true`) ;
- textes de l'espace créateur, de la page de fin et de la raison `sans_compte` alignés sur le
  parcours réel (Facebook, choix de la page), avec l'aide « Relier ta page Facebook » ;
- déconnexion (« Déconnecter ») : jeton, lien et chiffres privés effacés (`ig-connect`).

**À faire, dans l'ordre :**

1. **Fusionner** la PR, puis **déployer** `ig-callback`, `ig-deauth`, `ig-data-deletion` (et
   `ttp-mcp`, textes seulement) après un oui (« Déploiement des fonctions »). Vérifier que le
   secret `META_APP_SECRET` est posé (il l'est : la connexion s'en sert).
2. **Reconnecter le compte de test une fois** : le compte relié le 01/12 l'a été avant ce code,
   sa ligne `ok` n'a pas d'identifiant Facebook ; un rappel ne le retrouverait que par l'ancien
   chemin (qui ne marche pas avec l'app Meta). Après reconnexion : la ligne `ok` de
   `ig_connexions` finit par « (fb_user_id …) ».
3. **Coller les deux adresses de rappel** (§ 1), puis **les essayer** avec le compte de test :
   Facebook › Paramètres et confidentialité › Paramètres › **Intégrations professionnelles** ›
   retirer l'app de TTP. Attendu : une ligne « annulation » dans `ig_connexions` qui dit
   « retrouvée par fb_user_id », et la fiche du créateur de test n'est plus « Instagram connecté ».
   Si Meta propose aussi d'envoyer une demande de suppression : ligne « suppression » avec un code
   `IG-…`. Vérifier aussi `https://app.ttpcreators.pro/instagram-donnees/?code=IG-ABCDEFGHJK`
   (« Tes données Instagram ont été supprimées » et le code). Puis reconnecter le compte de test.
4. **Compte de démonstration** (§ 5) et **comptes de test Meta** : un compte Facebook de test
   (ni celui de Marc, ni celui d'un créateur) qui a un rôle sur l'app, une page Facebook de test
   reliée à un compte Instagram **professionnel** de test.
5. **Vérifier le tableau d'examen** : Examen de l'app › Autorisations et fonctionnalités. Meta
   demande en général au moins un appel réussi récent avec chaque autorisation avant d'ouvrir
   l'accès avancé : les connexions et `ig-sync` du compte de test en font chaque jour.
6. **Filmer** (§ 4), puis **remplir et envoyer** (§ 6).

## 1. Les adresses de rappel (Facebook Login for Business › Paramètres)

Où : Meta › Mes apps › « TTP Suite Scouting » › **Facebook Login for Business** ›
**Paramètres**. (Plus dans « Paramètres de connexion professionnelle » de l'API Instagram :
ancienne voie.) Si Meta n'y propose pas la suppression des données : Paramètres de l'app ›
Général (§ 2).

| Champ Meta | Adresse à coller |
|---|---|
| URL de rappel pour les annulations d'autorisation (Deauthorize callback URL) | `https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ig-deauth` |
| URL de la demande de suppression des données (Data deletion request URL) | `https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ig-data-deletion` |

Ne rien changer aux « URI de redirection OAuth valides » : l'adresse de `ig-callback` y est déjà
(la connexion marche). Enregistrer. **Après le déploiement seulement** (§ 0, étape 1) : avant,
la version en ligne vérifie la signature avec l'ancienne clé et répond 400 à l'app Meta.

Ce que font ces adresses : Meta les appelle en POST avec un `signed_request`. Signature
vérifiée avec `META_APP_SECRET` (puis `IG_APP_SECRET` en secours) ; fausse → 400, rien n'est fait.
Le `user_id` reçu est l'identifiant Facebook de la personne pour l'app.
- `ig-deauth` : le créateur a retiré l'app → jeton supprimé, « Instagram connecté » retiré de
  sa fiche, ligne « annulation » dans `ig_connexions` (une par créateur retrouvé).
- `ig-data-deletion` : demande d'effacement → jeton, lien et statistiques privées effacés
  (couverture, vues, interactions, audience, chiffres privés des posts et des posts de collabs,
  mesures d'engagement automatiques) ; la fiche et les chiffres publics restent. Répond à Meta
  `{ "url": "https://app.ttpcreators.pro/instagram-donnees/?code=IG-…", "confirmation_code": "IG-…" }`
  et note la demande (avec le code) dans `ig_connexions`.

## 2. Fiche de l'app (Paramètres de l'app › Général) : déjà en place, à vérifier

- Politique de confidentialité : `https://ttpcreators.pro/confidentialite/`
- Conditions de service : `https://ttpcreators.pro/conditions/`
- Suppression des données, « URL d'instructions » : `https://ttpcreators.pro/confidentialite/#suppression`
  (si Meta propose plutôt « URL de rappel de suppression des données », mettre l'adresse
  `ig-data-deletion` du § 1).
- Domaines : `ttpcreators.pro`, `app.ttpcreators.pro` ; e-mail : `partnerships@ttpcreators.pro`.

## 3. « How will your app use this permission? » (à coller en anglais)

Les quatre textes commencent par le même paragraphe (le recopier à chaque fois : chaque
autorisation est lue séparément).

**instagram_manage_insights**

> TTP Creators is a talent management agency based in France. TTP Suite
> (https://app.ttpcreators.pro) is the web app we give to the content creators we represent:
> each creator has a private space, created by our agency (there is no public sign-up). In that
> space, the creator clicks "Connect my Instagram", logs in with Facebook, selects the Facebook
> Page linked to their own Instagram professional account and accepts the requested
> permissions. We use instagram_manage_insights to read the insights of that Instagram account
> and of its own media: reach, views, total interactions and accounts engaged over the last 28
> days, reach, views, saves and shares per post, and the aggregated follower demographics (age,
> gender, top cities and countries, shown as percentages only, with no data about individual
> followers). These figures are shown to the creator in their space ("My stats") and to our
> agency team on the creator record, where the team can export them as a PDF for the brands the
> creator works with. They replace the screenshots creators used to send us by hand every
> month. We never sell this data. When the creator disconnects, the access token and the
> private insights are deleted.

Traduction pour Marc : le créateur relie son propre compte pro depuis son espace : il se
connecte avec Facebook, choisit la page Facebook reliée à son Instagram pro et accepte. Nous
lisons les statistiques de ce compte et de ses publications (couverture, vues, interactions et
comptes engagés sur 28 jours ; couverture, vues, enregistrements et partages par post) et la
répartition de son audience (âge, genre, villes et pays, en pourcentages, rien sur un abonné en
particulier). Il les voit dans « Mes stats », l'agence sur sa fiche, d'où elle peut les exporter
en PDF pour les marques. Elles remplacent les captures d'écran. Rien n'est vendu. S'il se
déconnecte, le jeton et les statistiques privées sont effacés.

**instagram_basic**

> TTP Creators is a talent management agency based in France. TTP Suite
> (https://app.ttpcreators.pro) is the web app we give to the content creators we represent:
> each creator has a private space, created by our agency. In that space, the creator clicks
> "Connect my Instagram", logs in with Facebook, selects the Facebook Page linked to their own
> Instagram professional account and accepts the requested permissions. We use instagram_basic
> to identify that Instagram professional account (account ID and username) and to list its own
> recent media (media ID, type, publication date, image or thumbnail URL), so that the creator's
> statistics and posts are attached to the right creator record in our app. This is read-only:
> the app never publishes, comments, sends messages or changes anything on the creator's
> account. The data is visible only to the creator and to our agency team. The creator can
> disconnect at any time from their space; the access token is then deleted.

Traduction pour Marc : nous utilisons instagram_basic pour reconnaître le compte Instagram pro
(id et @) et lister ses publications récentes (id, type, date, image ou miniature), afin de
rattacher ses statistiques et ses posts à la bonne fiche. Lecture seule : rien n'est publié,
commenté ni envoyé depuis son compte. Seuls le créateur et l'agence voient ces données. Il peut
se déconnecter à tout moment ; son jeton est alors supprimé.

**pages_show_list**

> TTP Creators is a talent management agency based in France. TTP Suite
> (https://app.ttpcreators.pro) is the web app we give to the content creators we represent.
> To connect their Instagram professional account, the creator logs in with Facebook and selects
> the Facebook Page linked to that Instagram account. With the Instagram Graph API, an Instagram
> professional account is reached through the Facebook Page it is linked to. We use
> pages_show_list only once, right after the creator logs in, to list the Pages the creator
> selected and find the Instagram professional account linked to each of them
> (instagram_business_account). If several are found, we keep the one whose username matches
> the creator record. We do not store the list of Pages, and we do not display, publish or
> manage anything on the Pages. This is read-only.

Traduction pour Marc : un compte Instagram pro se lit, dans l'API de Meta, à travers la page
Facebook à laquelle il est relié. Nous utilisons pages_show_list une seule fois, juste après la
connexion, pour lister les pages que le créateur a choisies et trouver le compte Instagram pro
relié à chacune. S'il y en a plusieurs, on garde celui dont le @ est celui de sa fiche. La liste
des pages n'est pas gardée, et rien n'est affiché, publié ni géré sur les pages. Lecture seule.

**pages_read_engagement**

> TTP Creators is a talent management agency based in France. TTP Suite
> (https://app.ttpcreators.pro) is the web app we give to the content creators we represent.
> When the creator connects their Instagram professional account, they select the Facebook Page
> linked to it. We use pages_read_engagement only to read, on that Page, the linked Instagram
> professional account (instagram_business_account field) and the Page access token. That token
> is stored on our server (never visible in the app) and is used only to read the Instagram
> account's own media and insights described in instagram_basic and instagram_manage_insights.
> We do not read the Page's posts, comments, followers or any other Page content, and we never
> publish or change anything on the Page. This is read-only. The token is deleted when the
> creator disconnects or removes our app.

Traduction pour Marc : nous utilisons pages_read_engagement seulement pour lire, sur la page
choisie, le compte Instagram pro qui y est relié et le jeton de la page. Ce jeton est gardé sur
notre serveur (jamais visible dans l'app) et sert uniquement à lire les publications et les
statistiques du compte Instagram (voir les deux autres textes). Nous ne lisons ni les posts, ni
les commentaires, ni les abonnés de la page, et rien n'est publié ni modifié. Lecture seule. Le
jeton est supprimé quand le créateur se déconnecte ou retire l'app.

**public_profile** (déjà demandé ; texte de secours si Meta le redemande)

> Facebook Login for Business includes public_profile by default. Our app does not store or
> display any Facebook profile data: the login is only used so that the creator can connect
> their own Instagram professional account through the Facebook Page linked to it. We only keep
> the app-scoped user ID returned by Meta, to process deauthorization and data deletion
> callbacks for that user.

Traduction pour Marc : nous ne gardons ni n'affichons aucune donnée du profil Facebook ; seul
l'identifiant Facebook propre à l'app est noté, pour traiter les rappels d'annulation et de
suppression.

Phrase à ajouter à la fin de chaque texte, **seulement après l'essai des rappels (§ 0, étape 3)** :

> Deauthorize and data deletion callbacks are implemented: if the creator removes our app or
> asks Meta to delete their data, the access token and the private insights are deleted.

Pour chaque autorisation : cocher la case de l'usage autorisé, joindre la vidéo (§ 4), et aux
questions « intégration pour plusieurs clients professionnels ? » / « au nom d'un client
individuel ? » répondre comme en octobre (Non / Non), sauf si Meta les pose autrement pour
Facebook Login for Business (alors : les comptes connectés sont ceux des créateurs, qui les
relient eux-mêmes).

## 4. Vidéo d'écran (environ 2 minutes)

Préparer :
- espace du compte de démonstration en **anglais** (Profil › Langue de l'espace › English) ;
- compte Instagram de test **déconnecté** au départ, Facebook déconnecté dans ce navigateur ;
- navigateur sans autre onglet ni favori visible, curseur agrandi ; au moins 1080 px de haut ;
- aucun vrai créateur à l'écran : la fiche agence montrée est celle du créateur de démonstration ;
- la page de fin « Instagram connecté ✓ » et la vue agence sont en **français** : les
  sous-titres anglais ci-dessous les expliquent.

| Temps | À l'écran | Sous-titre (anglais) |
|---|---|---|
| 0:00 | `https://app.ttpcreators.pro`, connexion avec le compte de démonstration | "A creator represented by our agency logs in to their private TTP Suite space (demo account)." |
| 0:08 | Accueil : carte « Connect your Instagram » (ou « Send my stats »), clic sur **Connect my Instagram** | "The creator chooses to connect their Instagram professional account." |
| 0:15 | Page de Meta : **connexion avec Facebook** (compte Facebook de test) | "Meta's Facebook Login for Business page: the creator logs in with Facebook." |
| 0:25 | Choix de la **page Facebook** reliée au compte Instagram pro de test, puis du compte Instagram | "The creator selects the Facebook Page linked to their Instagram professional account (pages_show_list)." |
| 0:38 | **Écran des autorisations** : les quatre autorisations listées, tout accepter | "The creator grants instagram_basic, instagram_manage_insights, pages_show_list and pages_read_engagement." |
| 0:50 | Retour : page « Instagram connecté ✓ » (français), clic sur « Revenir à mon espace » ; message « Instagram connected ✓ » | "Back in TTP Suite: the Instagram account is connected." |
| 1:00 | **My stats** › Socials : posts récents avec vues, couverture, enregistrements, partages ; chiffres 28 jours et audience (actualiser la page si la première synchro n'est pas finie) | "The creator sees their own insights (instagram_basic, instagram_manage_insights)." |
| 1:15 | Se déconnecter, se connecter avec le compte agence › Roster › fiche du créateur de démonstration › carte « Instagram du jour » : connecté (@ du compte de test), couverture et vues 28 jours, audience | "Agency view (in French): our team sees the connection status and the insights on the creator record." |
| 1:30 | Même carte › **Exporter les stats** : le PDF se télécharge, l'ouvrir | "The agency exports these statistics as a PDF for the brands the creator works with." |
| 1:40 | Retour dans l'espace créateur › Profile › Connected accounts › **Disconnect** : « Instagram disconnected » | "The creator can disconnect at any time: the access token and private insights are deleted." |
| 1:50 | Fin | |

Si l'audience est vide (compte de test avec trop peu d'abonnés : Meta ne la donne qu'à partir
de 100 abonnés), le dire dans les notes plutôt que de couper.

## 5. Identifiants de test (« instructions pour l'examen »)

Meta demande de pouvoir se connecter à l'app. Ce que Marc crée lui-même (aucun mot de passe
n'est écrit ici ni dans Git) :

1. **Une fiche créateur fictive** dans le Roster, au nom d'un compte de test (`ZZZ-Demo`, aucune
   vraie personne, aucune vraie marque), statut actif.
2. **Un compte créateur** relié à cette fiche : page **Accès** › nouveau compte, rôle
   « créateur », avec une adresse de l'agence réservée à ça (un alias de
   `partnerships@ttpcreators.pro`). Le mot de passe est montré une seule fois par l'app : le
   copier directement dans le formulaire de Meta. Le changer après la décision de Meta.
3. Passer l'espace de ce compte en anglais (§ 4).
4. Dans le formulaire : URL `https://app.ttpcreators.pro`, l'adresse et le mot de passe de ce
   compte, et les notes ci-dessous. Ce compte ne voit que la fiche fictive.
5. Pour l'étape Facebook, les examinateurs utilisent en général leur propre compte. Si Meta
   demande un compte : le compte Facebook de test du § 0 (étape 4), **sans validation en deux
   étapes** (sinon ils ne pourront pas se connecter), avec sa page reliée au compte Instagram pro
   de test. Jamais le compte de Marc ni celui d'un créateur.
6. « Facebook Login intégré ? » : **Oui** (Facebook Login for Business, pour la connexion des
   créateurs).

**Notes for the reviewer** (à adapter avec les temps réels de la vidéo) :

> TTP Suite (https://app.ttpcreators.pro) is the private web app of TTP Creators, a talent
> management agency. Creators we represent get a personal space created by our agency (there is
> no public sign-up). Test login (creator space, demo data only): see the credentials above.
> Steps: 1) Log in. The space can be switched to English in Profile > Space language.
> 2) Click "Connect my Instagram" (home card, or "Send my stats", or Profile > Connected
> socials). 3) On Meta's Facebook Login for Business page, log in with Facebook, select the
> Facebook Page linked to an Instagram professional (Creator or Business) account, keep that
> Instagram account selected and accept the requested permissions. 4) You are redirected to a
> confirmation page ("Instagram connecté ✓", in French) with a button back to the space.
> Insights appear in "My stats" > "Socials" after the first sync (a few seconds; refresh the
> page). 5) "Disconnect" (Profile > Connected accounts) deletes the access token and the private
> insights. The agency view shown in the screencast (in French, agency staff only) displays the
> connection status, reach and views over 28 days, the aggregated audience, and the "Exporter
> les stats" (export statistics) PDF. The app is read-only on the creator's Instagram account
> and Facebook Page: it never publishes, comments or sends anything there.

Traduction pour Marc : présentation de l'app, identifiants, puis les étapes : se connecter,
« Connect my Instagram », connexion Facebook, choix de la page reliée à l'Instagram pro,
accepter ; retour sur une page de confirmation en français ; statistiques dans « My stats »
après la première synchro ; « Disconnect » efface le jeton et les statistiques privées ; la vue
agence (en français) et l'export PDF ; lecture seule sur Instagram et sur la page.

À ajouter seulement après l'essai des rappels (§ 0, étape 3) :

> Deauthorize callback: https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ig-deauth.
> Data deletion callback: https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ig-data-deletion
> (returns a status URL and confirmation code).

## 6. Les menus Meta, dans l'ordre

1. developers.facebook.com › **Mes apps** › « TTP Suite Scouting ».
2. **Facebook Login for Business** › **Configurations** › la configuration de TTP (son ID est
   dans le secret `IG_CONFIG_ID`) : vérifier « Token d'accès utilisateur », éléments Pages et
   Comptes Instagram, les quatre autorisations. Ne rien changer.
3. **Facebook Login for Business** › **Paramètres** : les deux adresses du § 1 (après le
   déploiement) › Enregistrer.
4. **Paramètres de l'app › Général** : vérifier le § 2.
5. **Rôles dans l'application** › **Rôles** : le compte Facebook de test a le rôle Testeur
   (invitation acceptée).
6. **Examen de l'app** › **Autorisations et fonctionnalités** : pour `instagram_basic`,
   `instagram_manage_insights`, `pages_show_list` et `pages_read_engagement` ›
   **Demander l'accès avancé** (les quatre dans la même demande).
7. **Examen de l'app** › **Demandes** (la demande en cours) : pour chaque autorisation, le texte
   du § 3 et la vidéo du § 4 ; « Traitement des données » : mêmes réponses qu'en octobre (voir
   « Formulaire envoyé » plus haut) ; « Instructions pour l'examen » : § 5 › **Envoyer**.
8. Après l'accord : plus besoin de rôle sur l'app pour se connecter. Mettre à jour le tableau
   « Où on en est » et `INSTAGRAM-CONNEXION.md` § 3.2.
