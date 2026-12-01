# Connexion Instagram des créateurs : parcours, échecs et réglages Meta

Pour qui : Marc (réglages Meta) et toute session qui reprend « Connecter mon Instagram ».
Complète [`meta-app-review.md`](meta-app-review.md) (historique, textes anglais de l'examen) :
ici, le parcours tel qu'il est dans le code, chaque cause d'échec relevée, et la checklist du
tableau de bord Meta.

Légende : **[code]** = vérifié dans le code de ce dépôt ; **[journal]** = relevé dans
`ig_connexions` ou les journaux des fonctions ; **[Meta, doc]** = écrit dans la documentation
publique de Meta ; **[hypothèse]** = déduit, pas encore vérifié.

## 1. Le parcours

1. **Départ** [code]
   - depuis l'espace créateur ou la fiche (agence) : `ig-connect` (`action: "start"`) renvoie
     l'adresse de la page de Meta avec un `state` signé (créatrice, départ, adresse de retour) ;
   - depuis un **lien** envoyé par l'agence (WhatsApp, Alfred) : `ig-callback?lien=…`. Le lien
     est signé, vaut **7 jours** (`LIEN_IG_TTL_MS`, `_shared/igConnexion.ts`) et ne sert qu'à
     cette créatrice. Il est vérifié au départ, puis `ig-callback` envoie vers Meta avec un
     `state` neuf.
2. **Page de Meta** [code] : Facebook Login for Business (`www.facebook.com/dialog/oauth`,
   `config_id` = secret `IG_CONFIG_ID`, `prompt=login`). La créatrice choisit « Instagram » (ou
   « Facebook »), se connecte, coche son compte et accepte.
3. **Retour** [code] : `ig-callback?code=…&state=…`. Le `state` vaut **30 minutes** (tous les
   départs, `DUREE_STATE_IG_MS`, `_shared/igRetour.ts`). Échange du code
   (`graph.facebook.com/oauth/access_token`), puis compte lu par
   `/me/assigned_instagram_accounts`. Plusieurs comptes partagés : celui dont le @ est celui de
   la fiche, sinon le premier (`choisirCompte`).
4. **Enregistrement** [code] : jeton dans `ig_accounts` (jamais lisible depuis l'app),
   `creators.ig.link` pour l'affichage, ligne `ok` dans `ig_connexions`, push aux fondateurs,
   tâche d'aide cochée toute seule, puis `ig-sync` lit ses chiffres tout de suite.
5. **Page de fin** [code] : `app.ttpcreators.pro/instagram-relie/` pour un départ par lien ou
   depuis l'espace créateur (bouton « Revenir à mon espace »), retour dans l'app pour un
   départ depuis la fiche (agence). La page marche sans session : la créatrice peut finir sur
   un autre navigateur ou un autre appareil que celui du départ.

Chaque essai, réussi ou non, est une ligne de `ig_connexions` (étape, raison, message brut de
Meta). Le créateur ne voit **jamais** le texte de Meta : seulement les phrases de
`MESSAGES_RAISON`. L'agence voit la raison, **ce qu'elle doit faire** (`actionAgence`) et le
message de Meta : push aux fondateurs, carte Instagram de la fiche, tâche « Aider … à
connecter Instagram » après 2 échecs en 24 h.

## 2. Les échecs relevés (15 essais du 25/11 au 30/11/2026, 2 réussis) et ce qui a changé

| Ce que dit le journal | Cause | Ce que voit le créateur | Ce que l'agence doit faire |
|---|---|---|---|
| `access_denied · user_denied · Permissions error` (étape autorisation, 5 fois) [journal] | Refus, OU écran d'erreur de Meta fermé : un compte sans rôle sur l'app ne peut pas accorder des autorisations en accès standard [Meta, doc]. Meta renvoie la même erreur dans les deux cas [hypothèse]. | « Instagram n'a pas donné l'accès » : réessayer en acceptant tout ; si Meta affiche une erreur, l'agence l'ajoute comme testeur. | Ajouter son @ comme testeur (§ 3.2) tant que l'examen n'est pas validé ; sinon renvoyer le lien. |
| `(#100) Requires instagram_basic permission to manage the object` (étape profil, 30/11) [journal] | Le code est bon mais `instagram_basic` n'a pas été accordé : option « Facebook » choisie, compte pas coché, ou compte sans rôle sur l'app. | Nouvelle raison **`sans_compte`** : choisir « Instagram », cocher son compte, compte professionnel ; sinon pas encore autorisé par Meta. | Vérifier avec lui, puis l'ajouter comme testeur s'il n'a pas de rôle. |
| `This authorization code has been used` (30/11, 300 ms avant l'échec ci-dessus, même code) [journal] | `ig-callback` appelé **deux fois** avec le même code. Causes probables : préchargement par le navigateur (intégré à Instagram, WhatsApp ou Facebook, ou Safari) ou double redirection de la page de Meta [hypothèse]. | **Corrigé** : le second appel ne note rien et attend le résultat du premier (10 s au plus, `issueDoublon`), puis mène à la même page de fin. Plus de faux « La connexion a expiré ». | Rien : plus de faux push « connexion ratée ». |
| `state_expired (plus de 10 minutes…)` via un lien (27/11) [journal] | Fonction de l'époque à 10 min. Se connecter à Meta (code SMS, mot de passe oublié) prend plus. | **Corrigé** : 30 min pour tous les départs. Si c'est encore trop : « Réessayer » repart du lien en un toucher (tant que le lien a moins de 7 jours). | Rien, ou renvoyer le lien. |
| `Error validating verification code / redirect_uri` (25/11, 5 fois) [journal] | Ancienne connexion Instagram, abandonnée le 25/11 (#248). | — | Rien (voir `meta-app-review.md`). |
| `state absent ou signature invalide` (25/11 et 27/11) [journal] | Adresse de retour ouverte sans `state` valable (onglet rouvert, lien abîmé) [hypothèse]. | « La connexion a expiré » + « Ouvrir mon espace TTP ». | Rien (pas de créatrice connue). |
| Lien de plus de 7 jours [code] | Lien trop vieux. | « Ce lien n'est plus valable » + « Ouvrir mon espace TTP ». | **Nouveau** : la ligne est notée à son nom (signature bonne), push « envoie-lui un nouveau lien ». |

**Les deux comptes reliés n'ont pas encore de statistiques privées** [journal] : `ig-sync`
met `creators.ig.insightsWhy = "insights"` pour les deux. Cohérent avec
`instagram_manage_insights` absent de la configuration au 27/11 (`meta-app-review.md`). Désormais
`ig-sync` garde le message de Meta (`creators.ig.insightsErr`, affiché seulement sur la fiche
côté agence) et la carte dit quoi vérifier, au lieu de « arrivent au prochain passage ».

Autres points relus [code] :
- **Jeton EAA sans date** : si la configuration dit « Jamais », Meta ne donne pas
  `expires_in` et `expires_at` reste vide ; avec une durée, la fiche et l'espace annoncent la
  fin (bandeau « Reconnecte ton Instagram » à 7 jours) car `ig-sync` ne prolonge pas ces jetons.
  Un jeton retiré par le créateur donne `insightsWhy = "jeton"` (« à reconnecter »).
- **Déconnexion puis reconnexion** : `ig-connect` efface jeton, lien et chiffres privés
  (`insightsErr` compris) ; la reconnexion réécrit la même ligne (`ig_accounts`, clé
  `creator_id`).
- **Autre appareil** : tout voyage dans le `state` signé, sans cookie ; la page de fin marche
  sans session.

## 3. Checklist Meta (Marc, tableau de bord développeur)

developers.facebook.com › Mes apps › « TTP Suite Scouting ». Ces réglages ne se voient pas
depuis le code : chaque ligne dit ce qu'elle change.

### 3.1 Mode de l'app (barre du haut : « Mode de l'app : En ligne / Développement »)

- Doit rester **En ligne** (Live, depuis le 15/10/2026, `meta-app-review.md`). En
  Développement, seuls les comptes qui ont un rôle sur l'app peuvent se connecter, et les DM
  de l'agence (webhooks) cessent d'arriver [Meta, doc].
- En ligne ne suffit pas : une autorisation en **accès standard** ne peut être accordée que par
  un compte qui a un rôle sur l'app, même en ligne [Meta, doc : « Permissions with Standard
  Access can only be requested from app users who have a role on the requesting app »].

### 3.2 Rôles et testeurs (menu « Rôles dans l'application » › « Rôles »)

- **Ajouter des personnes** › **Testeur Instagram** : saisir le @ du créateur. Le créateur
  accepte dans Instagram › Paramètres et activité › **Sites web et apps** › **Invitations de
  testeur** (ou instagram.com/accounts/manage_access). Sans acceptation, rien ne change.
- **Ajouter des personnes** › **Testeur** (rôle Facebook) : pour un créateur qui choisit
  « Facebook » sur la page de Meta, ou si le testeur Instagram ne suffit pas. Il accepte sur
  developers.facebook.com/requests avec son compte Facebook.
- [hypothèse] Avec la connexion unifiée (Facebook Login for Business), on ne sait pas encore
  quel rôle Meta regarde quand le créateur choisit « Instagram » : le premier essai avec un
  testeur Instagram qui a accepté le dira (ligne `ok` dans `ig_connexions`). Le noter ici.
- Tant que l'examen n'est pas validé, **chaque** créateur qui se connecte doit avoir un rôle.

### 3.3 Configuration Facebook Login for Business (menu « Facebook Login for Business » › « Configurations »)

- La configuration dont l'ID est le secret Supabase `IG_CONFIG_ID` (sa valeur ne s'écrit
  nulle part ; commande pour la reposer dans `meta-app-review.md`).
- **Type de jeton** : jeton d'accès utilisateur système. **Expiration** : « Jamais »
  conseillé (sinon les créateurs devront se reconnecter à l'échéance ; le code le gère).
- **Actifs** : comptes Instagram. **Autorisations** : `instagram_basic` **et**
  `instagram_manage_insights`. Sans la seconde, la connexion réussit mais les statistiques
  privées sont refusées (`insightsWhy = "insights"`, cas des deux comptes actuels).
- Une autorisation ajoutée demande un nouvel accord : les comptes déjà reliés doivent se
  reconnecter (lien de la fiche › « Copier le lien de connexion »).
- **Adresse de retour** : « Paramètres de Facebook Login for Business » › URI de redirection
  OAuth valides = exactement `https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ig-callback`,
  la même que le secret `IG_REDIRECT_URI` [code : la même valeur sert au départ et à l'échange].

### 3.4 Accès avancé (menu « Examen de l'app » › « Autorisations et fonctionnalités »)

- `instagram_basic` et `instagram_manage_insights` : passer de « Accès standard » à « Accès
  avancé » (« Demander l'accès avancé »). Une app Entreprise a l'accès standard d'office ;
  l'accès avancé demande la vérification de l'entreprise (faite) et l'examen [Meta, doc].
- Une fois l'accès avancé obtenu, n'importe quel compte professionnel peut se connecter :
  plus besoin de testeurs. Repasser en standard couperait l'accès aux comptes sans rôle.

### 3.5 Examen de l'app (App Review) : ce qu'il faut fournir

- Pour chaque autorisation : la case de l'usage autorisé, un texte « comment votre app
  l'utilise » (anglais, prêt dans `meta-app-review.md` § 3) et **une vidéo d'écran**.
- **Vidéo** [Meta, doc] : déconnecté au départ ; montrer le parcours complet (bouton « Connecter
  mon Instagram », page de Meta, choix du compte, accord de chaque autorisation), puis où
  chaque donnée sert (fiche, media kit, chiffres 28 j, audience). Interface en anglais si
  possible, sinon sous-titres qui expliquent chaque bouton. Au moins 1080 px de haut, 1440 px
  de large au plus, sans son, curseur agrandi. Une autorisation absente de la vidéo = refus.
  Scénario : `meta-app-review.md` § 4.
- **Instructions de test** : un compte de test `ZZZ-*` et les étapes (`meta-app-review.md` § 5).
- Avant l'envoi : bouton visible (`FEATURES.connect.instagram`), rappels de désautorisation et
  de suppression des données en place (`meta-app-review.md`, partie 2, étape 2).

## 4. Après chaque réglage : vérifier

1. Fiche d'un créateur de test › carte Instagram › « Copier le lien de connexion ».
2. Ouvrir le lien sur un téléphone, aller au bout.
3. `ig_connexions` : une ligne `ok` (ou la raison et le message de Meta) ; une seule ligne par
   essai, même si le navigateur a appelé le retour deux fois.
4. Le lendemain (ou « Actualiser ») : couverture et vues sur la carte. Sinon, le message de
   Meta y est affiché (`insightsErr`).
