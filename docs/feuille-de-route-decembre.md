# Feuille de route de décembre 2026 (« le reste goooo »)

Liste validée par Marc le 1er décembre 2026 : les idées 1 à 93 (les « nouvelles sources de
revenus », 94 à 100, sont écartées). Partage du travail :

- **App web** (`src/`, SQL qui va avec) : session « Instagram créateurs », un lot = une PR.
- **Alfred et agents de Gianni** (`supabase/functions/ttp-mcp`, consignes, `agents/`) : session
  « Alfred Agent ». Points Alfred déjà faits le 1er décembre : PR 341 à 354.

| Lot | Contenu | État |
|---|---|---|
| 1. Devis qui rapportent plus | Options en plus chiffrées au barème (#2, #9, #10), alerte sous le plancher du créateur ou les 500 € HT (#6), acompte 30 / 50 % sur le devis et facture d'acompte, conseillé aux nouvelles marques (#29), « À relancer aujourd'hui » J+2 / J+5 / J+10 avec mails de relance prêts (#30). Déjà là avant : tarif TARIF avec droits, exclusivité, urgence, retouches (page Tarifs). | ✅ ce lot |
| 2. Encaisser plus vite | Page Compta : trésorerie à 90 jours par tranche de 30 jours (#47), alerte quand une marque dépasse 30 % du chiffre sur 12 mois (#48), marques qui paient en retard avec le conseil d'acompte (#50). Déjà là avant : relances d'impayés (page Relances, Aujourd'hui), reversements par créateur. Pas fait : envoi automatique des relances aux clients (#43, un mail part toujours après un clic). | ✅ lot 2 |
| 3. Zéro conflit | Check-list loi influence dans chaque collab dépliée, avec le contrat écrit signalé au-delà de 1 000 € HT (#90, #36), bandeau « Sponsos trop rapprochés » dans Planning (#40). Déjà là avant : créateurs en exclusivité avec un concurrent signalés et rangés en fin de liste à la création d'une collab (#41). | ✅ lot 3 |
| 4. Gianni | « Apporté par » sur chaque collab (Gianni, Marc, Alfred, demande entrante, créateur) ; en tête de la page Objectifs : signé du mois face à la cible de la stratégie, réparti par apporteur, panier moyen, deals sous 500 € (#81, #88), commission de Gianni au taux que Marc note (#79). Reste : passage de relais et score de chaleur des leads (#20, #21), tableau des séquences de Gianni (#19, côté Alfred). | ✅ lot 4 (en partie) |
| 5. Pilotage | Page Objectifs (fondateurs) : prévision du mois (encaissé, factures en attente à 70 %, pipeline pondéré, même calcul qu'Alfred) face à la cible (#86, #83), qui rapporte sur 12 mois : commission par créateur, HT par marque (#84, #85), deals perdus par raison notée en un clic (#31). Reste : temps passé par tâche (#87). | ✅ lot 5 |
| 6. Créateurs | Part de posts sponsorisés dans Mes stats (#56), « Recommander un créateur » dans le Menu (tâche pour l'agence, #62). Après le SQL `2026-12-01-objectifs-createur.sql` : objectif de revenus avec jauge dans Gains (#51), avis du trimestre sur l'Accueil, lu par les fondateurs dans Objectifs (#61). Reste : documents à renouveler (#57), « pourquoi cette vidéo a marché » (#55). | ✅ lot 6 (SQL appliqué le 1er décembre) |
| 7. Livraison des collabs | Sur chaque collab : prochaine étape, qui doit agir (agence, créateur, marque) et alerte rouge au-delà du délai normal ; bandeau des collabs en retard par qui doit agir (#33, #39). Déjà là : 11 étapes datées, « bloquée depuis X j ». Plus tard (page publique pour la marque à construire) : validation du script par lien (#34), dépôt de la vidéo avec filigrane (#35). Côté Alfred : stats du post publié et bilan automatique (#37, #38). | ✅ lot 7 (en partie) |
| 8. Scouting et prospection | Scouting : potentiel 0-100 de chaque talent et alertes (abonnés achetés possibles, groupes d'engagement, croissance brutale) (#63, #66). Négociations : « Passer à Marc pour closer », badge « À closer » (#20). Objectifs (fondateurs) : niches qui rapportent le plus par créateur, où recruter (#65). Côté Alfred : radar des marques (#13 à #15). Reste : mini media kit par marque (#18), score de chaleur des leads (#21). | ✅ lot 8 (en partie) |
| Plus tard (service extérieur à choisir avec Marc) | Paiement en ligne (#44), signature électronique (#28), rapprochement bancaire (#49), Factur-X (#45, PR 314), messagerie intégrée (#59) | 🔒 à décider |

## 20 idées du 13 décembre

Validées par Marc le 13 décembre 2026 (« go fais tout »). Une session les fait lot par lot, une
PR par lot ; ce tableau dit où en est chaque idée pour qu'une autre session reprenne de là.
Légende : ✅ en ligne · 🟡 fait, en attente du « oui » de Marc (fusion, déploiement ou SQL) ·
⏳ à faire · ⏸️ mis de côté avec l'accord de Marc.

| # | Idée | Lot | État |
|---|---|---|---|
| 1 | Chargement par page : les pages l'étaient déjà ; en plus, textes anglais, écran de connexion et retour Instagram chargés seulement quand il le faut (démarrage 1 336 → 1 224 Ko, 389 → 352 Ko compressés) | 2 | ✅ |
| 2 | Le gros bloc de l'agence découpé : historique de « Trouver des contacts », suivi du Scouting, dossiers des Messages, historique du Diagnostic et coffre des e-mails créateurs (réservé aux fondateurs) vont chacun dans leur propre ligne, lue seulement par leur page | 7 | 🟡 en ligne le 13/12 (PR 490, 3 fonctions, SQL) ; nettoyage du bloc le 20/12 au plus tôt, sur un nouveau « oui » de Marc |
| 3 | Affichage immédiat : la copie sur l'appareil (Accueil, To-do, Planning, Collabs, Mails) s'étend aux Créateurs (sans leur chiffre d'affaires), au Pipeline et aux Briefs | 2 | ✅ |
| 4 | Plus d'écrasement entre Marc et Gianni : listes et réglages écrits par élément ou sous condition ; si l'autre a écrit entre-temps, l'app réapplique la modification, ou recharge et prévient | 7 | ✅ |
| 5 | Alerte quand une page plante : journal `error_log` et alerte Telegram avec le rôle existaient (1er déc.) ; ajouté : le nom de la page (liste fermée) | 1 | ✅ |
| 6 | Contrôle chaque matin (app, Alfred, Telegram, Instagram, Gmail), message seulement en cas de panne : fonction `controle-matin`, carte de Diagnostic | 1 | ✅ |
| 7 | Sauvegarde lisible chaque semaine : fichier Excel (créateurs, collabs, factures) dans Google Drive, fonction `sauvegarde-semaine`, « Télécharger » dans Paramètres | 1 | ✅ |
| 8 | Page « Alfred » (onglet de la page Agents) : fait aujourd'hui, en attente de validation, écarté depuis 7 jours et pourquoi | 6 | ✅ |
| 9 | Une seule file de validation : un texte WhatsApp relié à sa proposition suit la file de l'app (« J'ai envoyé », pont et Modifier la mettent à jour ; traité dans l'app, il perd ses boutons sur Telegram) | 6 | ✅ |
| 10 | « Demander à Alfred » sur chaque fiche créateur (Accompagnement) et chaque fiche marque (Pipeline) | 6 | ✅ |
| 11 | Règles d'Alfred visibles et réglables : « Ses règles », un interrupteur par passage automatique, lu par `alfred.sh` | 6 | ✅ |
| 12 | Fiche de passage Gianni → Marc : « Passer à Marc pour closer » demande le budget annoncé, le contact décideur, le besoin de la marque et la prochaine étape, tous obligatoires ; la cloche de Marc dit « À closer » | 3 | ✅ |
| 13 | Retour à Gianni quand son deal est signé ou perdu : la raison est demandée pour une marque qu'il suit, et sa cloche dit « Deal signé » ou « Deal perdu » avec la raison | 3 | ✅ |
| 14 | Qui a la main sur chaque marque : « Gianni » ou « Marc » et la date du dernier échange noté, sur chaque carte et dans la liste | 3 | ✅ |
| 15 | Fil de commentaires sur chaque fiche marque (Pipeline) et chaque collab, et dans le point du lundi ; chacun peut retirer le sien | 4 | ✅ |
| 16 | Mentions @Marc et @Gianni : une tâche « Gianni : répondre à Marc (Marque) » dans la To-do, l'alerte sur son téléphone, et sa cloche 7 jours | 4 | ✅ |
| 17 | Point du lundi commun en tête d'Objectifs : la note d'Alfred, « À se dire » (marques à closer, deals signés et perdus de la semaine) et les sujets de chacun | 4 | ✅ |
| 18 | Envois de Gianni en attente : carte « Tes envois à valider » (groupés par jour, « Tout valider », « Voir » puis « Modifier ») dans la page Agents, et une seule notification par jour à 8 h à celui qui valide | 5 | ✅ |
| 19 | Modèles validés une fois pour toutes (règle à confirmer par Marc, désactivé par défaut) | 5 | ⏳ règle proposée à Marc le 13/12, rien ne part sans clic avant son accord |
| 20 | Tableau de Gianni sur Objectifs : marques contactées, taux de réponse, passées à Marc, signé grâce à lui, commission au taux `gianniCommission` (« taux à renseigner » sinon) | 5 | ✅ |

Suivi des lots :

- **Lot 1** (idées 5, 6, 7) : PR 477, en ligne depuis le 13 décembre. `controle-matin` et
  `sauvegarde-semaine` déployés sur le « oui » de Marc, puis le SQL
  `supabase/sql/2026-12-13-controle-matin-sauvegarde-semaine.sql` appliqué (contrôle
  `true · 1 · false · 2`). Le contrôle passe chaque jour à 8 h à Paris (essai hors 8 h : il répond
  « pas 8 h » et n'envoie rien) ; la première sauvegarde arrive dans Google Drive le lundi
  14 décembre. À essayer par Marc, connecté : Diagnostic › « Vérifier », Paramètres ›
  « Télécharger » et Diagnostic › Bugs › « Tester l'alerte » (le circuit des bugs n'a jamais été
  essayé de bout en bout).
- **Lot 2** (idées 1, 3) : PR 478, en ligne. Rien à déployer, pas de SQL. Le temps d'ouverture sur
  téléphone se mesure dans l'app en ligne, compte connecté, avant et après la fusion. Le plus
  gros reste le bloc de données de l'agence, téléchargé en entier à chaque ouverture (deux clés
  en font l'essentiel) : c'est le lot 7 qui l'allégera.
- **Lot 3** (idées 12, 13, 14) : PR 481, en ligne. Pas de SQL, rien à déployer pour l'app. Gianni amène,
  Marc close : fiche de passage en 4 champs obligatoires, raison demandée quand une marque de
  Gianni est perdue, fin du deal dans la cloche de celui qui suit la marque (7 jours) et
  « À closer » dans celle de Marc, « Gianni » ou « Marc » et la date du dernier échange sur
  chaque marque (Marc par défaut). Alfred lit qui suit, le relais et la fin du deal (outil
  `pipeline`) depuis le déploiement de `ttp-mcp` du 13 décembre. Pas encore : une notification sur le
  téléphone pour un deal perdu (un SQL à valider : la base noterait ce changement d'étape), ni la
  fin d'un deal changée par Alfred.
- **Lot 4** (idées 15, 16, 17) : PR 483, en ligne. Pas de SQL. Un fil de commentaires
  sur chaque marque du Pipeline, chaque collab et le point du lundi, écrit par fusion (Marc et
  Gianni ne s'écrasent pas). « @Gianni » ou « @Marc » crée une tâche à son nom, qui sonne sur son
  téléphone, et une ligne dans sa cloche. Le point du lundi, en tête d'Objectifs : la note
  d'Alfred (journal, « Point du lundi »), « À se dire » calculé par l'app, et le fil des sujets.
  `ttp-mcp` redéployé le 13/12 (oui de Marc) : Alfred lit « À se dire » dans `tableau_lundi`.
- **Lot 5** (idées 18, 19, 20) : PR 484, en ligne, sans l'idée 19. Pas de SQL. Page
  Agents : la carte « Tes envois à valider » montre à celui qui valide les envois de son agent
  (le Claude de Gianni pour Gianni), groupés par jour, avec « Tout valider » et « Voir » pour en
  modifier un ; le résumé du matin lui envoie une seule notification par jour (réglage « Envois
  de ton agent à valider »). Page Objectifs : le tableau de Gianni, avec sa commission au taux
  noté, visible des fondateurs, « taux à renseigner » sans taux. Idée 19 : la règle exacte
  (quels messages, quels canaux) attend l'accord de Marc ; rien ne part sans clic d'ici là.
  `daily-digest` redéployé le 13/12 (oui de Marc) : première notification le 14/12 vers 8 h,
  s'il y a des envois en attente.
- **Lot 6** (idées 8, 9, 10, 11) : PR 486 (page, règles, « Demander à Alfred ») en ligne, et
  PR 487 (file WhatsApp). Pas de SQL. Page Agents, onglet « Alfred » en premier : ce qu'il a fait
  aujourd'hui, ce qui attend, ce qui a été écarté depuis 7 jours avec la raison qu'il donne
  (`ecarter_proposition`), et « Ses règles » : un interrupteur par passage automatique
  (`agent.agents.reglages.regles`, lu par `alfred.sh` ; un passage demandé, une réponse à Marc et
  l'urgent partent toujours). « Demander à Alfred » sur la fiche créateur et la fiche marque, pour
  les fondateurs. Un texte WhatsApp qu'Alfred nomme `NN-p<ref>-whatsapp.txt` suit la file de
  l'app dans les deux sens. `alfred-pont` redéployé le 13/12 (oui de Marc) ; les fichiers
  d'Alfred (`alfred.sh`, `telegram.mjs`, fiches) arrivent sur l'iMac par `/maj` ou à 4 h. À
  essayer : couper un passage dans « Ses règles », puis `etat/reglages.json` de l'iMac a
  `"regles"`. Pas encore : la raison d'un écart fait sur Telegram (Modifier) dans « Écarté et pourquoi »
  (l'app dit « Écartée par Marc ou Gianni »).
- **Lot 7** (idées 2 et 4) : PR 489 (idée 4) et PR 490 (idée 2), en ligne le 13/12.
  - Idée 4 : les 32 écritures « clé entière » de l'app ne remplacent plus une liste ou un
    réglage à l'aveugle (`updateAppStateKey`, `saveAppStateKeyIf`, écritures par entrée).
    La fonction SQL `app_state_set_si` est en place (`2026-12-13-ecriture-conditionnelle.sql`).
  - Idée 2 : cinq clés sortent du bloc commun, chacune dans sa ligne
    (`__app_state__:<clé>`). La ligne fait foi dès qu'elle existe ; avant, l'app et le
    serveur lisent le bloc.
  - Ordre de mise en prod, chaque étape sur le « oui » de Marc :
    1. le SQL de l'idée 4 ;
    2. le déploiement de `ttp-mcp`, `ig-sourcing` et `monthly-backup` ;
    3. les sauvegardes, puis `2026-12-13-blob-decoupe.sql` (copie, rien n'est effacé, retour
       arrière écrit) ;
    4. une semaine après, `2026-12-20-blob-decoupe-nettoyage.sql`.
  - Étapes 1 à 3 faites le 13/12 : contrôles bons, copie identique au bloc, Alfred lit la
    nouvelle ligne du Scouting. Étape 4 faite le 22/12 (voir `docs/vitesse.md`).
  - `engagementHistory` et `trashBin` restent dans le bloc pour l'instant.

## Suivi des créateurs (idées du 23 décembre)

Le but : savoir en 30 secondes où on en est avec un créateur, et n'en oublier aucun. Quatre lots
proposés à Marc le 23/12, par ordre d'utilité ; il en a ajouté un cinquième le même jour.

- **Lot 1, « Où on en est » et « À savoir » sur la fiche** : en ligne le 23 décembre 2026
  (PR 635). Pas de SQL, pas de fonction à déployer, aucun droit changé.
  - Fiche créateur, en haut de l'onglet Accompagnement : le bloc « Où on en est ». Calculé par
    l'app, sans IA (`lib/suiviCreateur.ts`) : collabs en cours avec l'étape et qui doit agir, ce
    que l'agence lui doit, dernier échange, prochain point, tâches ouvertes, fin de contrat à
    moins de 60 jours. Une ligne qui n'a rien à dire ne s'affiche pas.
  - « À savoir » : la mémoire du créateur (`agent.memoire_createurs`, celle qu'Alfred lit avant
    de lui écrire), refus d'abord, avec de quoi ajouter et retirer une note
    (`components/suivi-createur.tsx`). Fondateurs seulement, comme la page Agents : c'est la
    règle de la base (`is_founder()`). L'ouvrir à un autre rôle demande un SQL et le « oui » de
    Marc.
- **Lot 2, ne plus oublier personne** : en ligne le 23 décembre 2026 (PR 635 aussi).
  - Le « prochain point » du journal se rappelle tout seul : une ligne « Point avec … » dans
    Aujourd'hui le jour dit, puis en retard pendant 30 jours (`pointItems`) ; sa date reste en
    rouge dans Roster › Accompagnement. Noter l'échange au journal, ou décaler la date, l'enlève.
    « Plus tard » ne vaut que pour ce point : sa date est dans l'identifiant de la ligne.
  - Trois alertes de plus, qui comptent dans la trajectoire (`computeAlerts`) : « Aucun échange
    noté depuis N j » (plus de 30 jours, et aucun point à venir), « Aucune collab depuis N mois »
    (3 mois ou plus), « Reversement en attente depuis N j » (plus de 30 jours après le paiement
    de la marque ; fondateurs seulement, comme les montants). Les seuils sont une proposition de
    Claude ; Marc les a vus avant de fusionner et ne les a pas changés : `SILENCE_JOURS`,
    `SANS_COLLAB_MOIS` et `DU_JOURS` dans `lib/creatorTracking.ts`.
  - La « dernière collab » se date par l'arrivée sur son étape (`collab_steps`), comme la page
    Collabs, pas par `updated_at` : la base le remet à maintenant à chaque écriture, et les
    relevés Instagram, TikTok et YouTube réécrivent les collabs deux fois par jour.
  - Un créateur sorti du roster (statut « inactif ») ne reçoit ni « aucun échange noté » ni
    « aucune collab », et plus de rouge sur son dernier échange ni sur un point resté en attente
    (`nomsInactifs`) ; son contrat et l'argent dû restent dits.
  - L'alerte « Renouvellement dans N j » compte maintenant jusqu'au dernier jour du contrat,
    comme la page Échéances et la ligne « Contrat » du bloc (un jour de moins qu'avant).
  - Pas encore : le compteur du widget et le `point_du_jour` d'Alfred ne comptent pas les points
    à faire.
- **Relecture avant la fusion** (23/12, 4 relecteurs puis 4 contradicteurs) : 6 défauts confirmés
  et corrigés dans la PR (date de la dernière collab, créateurs inactifs, « Où on en est » relu
  dès que le journal est enregistré, long lien qui sortait de la carte, relecture qui effaçait
  une note juste ajoutée ou rendait une note supprimée, « Plus tard » qui cachait le point
  suivant). Les règles ont été corrigées tests d'abord. Les deux retouches d'écran (long lien,
  « À savoir ») n'ont pas de test dans le dépôt, qui ne teste pas les composants : elles ont été
  rejouées dans Chrome, sur le vrai composant et une fausse base. Une contre-vérification des
  corrections (3 agents) a ensuite trouvé un défaut que la correction de « À savoir » créait :
  une note ajoutée avant la fin de la toute première lecture s'affichait seule, sans les
  anciennes, jusqu'au passage suivant. Depuis, chaque ajout ou suppression finit par une
  relecture, et la liste ne s'affiche qu'une fois lue en entier. Laissé de côté, à voir plus tard :
  - une facture payée avant le 1er nov. 2026 dont l'échéance est encore à l'ancien format
    jj/mm/aaaa n'est pas datée par « Reversement en attente ». Compter ces factures en base
    d'abord ; s'il y en a, la correction va dans `reversementRows` (règle partagée avec la page
    Reversements et Alfred), pas dans la fiche ;
  - `collab_steps` est lu en une fois, comme sur Aujourd'hui : au-delà de 1 000 lignes, la date
    de la dernière collab retombe sur `updated_at` (alerte muette, jamais fausse) ;
  - après un contrat modifié sur la fiche, la ligne « Contrat » du bloc suit au passage suivant
    (20 s au plus) ;
  - « À savoir » : au clavier, le focus retombe sur la page après un ajout ou une suppression,
    comme sur la carte Journal ;
  - des écarts d'un jour : « la dernière collab » et le jour où la marque a payé sont lus au
    jour UTC (entre minuit et 1 h ou 2 h, heure de Paris, c'est la veille : un jour d'écart
    avec la page Collabs), et « depuis N mois » compte un jour de plus pour une date de fin de
    mois (31 août : l'alerte sort le 1er déc.) ;
  - un créateur passé « inactif » depuis sa fiche garde ses deux alertes jusqu'au passage
    suivant (20 s au plus) ;
  - cas extrême : si une même lecture de l'état de l'agence reste bloquée pendant qu'on
    enregistre le contrat puis le journal, et qu'un autre poste a écrit entre-temps, la carte
    Contrat réaffiche l'ancien contrat jusqu'au passage suivant. Rien n'est perdu en base ;
    « tirer pour rafraîchir » a le même mécanisme.
- **Lot 3, un fil unique des échanges sur la fiche** : à faire. Les marques ont le leur (mails,
  WhatsApp, appels, tâches, ce qu'Alfred a fait) ; pour un créateur, le journal s'écrit à la
  main. Le même fil se remplirait tout seul.
- **Lot 4, le suivi mensuel pré-rempli** : à faire. Les chiffres viendraient des comptes
  connectés ; il resterait à écrire les faits marquants et les décisions, et les actions décidées
  deviendraient de vraies tâches.
- **Lot 5, le suivi de l'argent de l'agence avec Alfred** (idée de Marc, 23/12). La première
  piste, des avancées demandées à Alfred depuis l'espace créateur, a été annulée par Marc le
  même jour : « je veux juste un bon suivi paiement, compta, reversement etc, suivi d'argent
  pour Alfred, et que je sois constamment à jour et pas hors sujet ou que j'oublie ». C'est pour
  l'agence, pas pour l'espace créateur.
  - **Lot 5.1, le point argent d'Alfred** : en ligne le 23 décembre 2026 (PR 638, puis
    `ttp-mcp` déployé le soir même, sur le oui de Marc). Pas de SQL, aucun droit changé, aucun
    écran changé. Vérifié sur les vraies données juste après le déploiement : mêmes collabs et
    mêmes jours que « À corriger », mêmes chiffres que les pages Facturation, Reversements et
    Compta (détail dans `supabase/sql/README.md`). Alfred reçoit ses consignes la nuit suivante
    à 4 h : premier message « L'argent » attendu le jeudi 24 décembre au matin.
    - Avant : Alfred annonçait « 0 j sans facture » chaque matin (l'âge se lisait dans
      `collabs.updated_at`, réécrit deux fois par jour par les relevés des réseaux), sans
      montant ni total sûrs, et refaisait le calcul lui-même.
    - Maintenant l'app calcule tout, une seule fois (`_shared/argentSuivi.ts`, outil
      `argent_a_suivre`), avec les règles de ses pages : à facturer (collab à « Publication »
      ou « Stats à 7 jours » sans facture, jours comptés depuis l'historique des étapes,
      montant du cachet ou de la commission), à envoyer (brouillons), en retard (TTC, jours,
      relances déjà faites), à encaisser, à reverser (page Reversements), à déclarer (page
      Compta), le total qui dort et ce qui est nouveau depuis le dernier jour de semaine. Le
      lundi, la trésorerie de la page Compta.
    - Alfred recopie ce message tel quel dans un message Telegram à part, « L'argent », chaque
      matin du lundi au vendredi, rangé dans le même fil ; « À toi » garde une ligne, le total.
      Le bouton Argent de Telegram rend le même message. Rien ne part chez une marque ou un
      créateur : ses relances restent des brouillons qui attendent le oui.
    - Limites connues : une collab passée à « Facture envoyée » ou plus loin sans facture dans
      l'app sort du suivi (comme dans « À corriger ») ; l'app ne sait pas si une facture en
      brouillon est vraiment partie (chantier « Factures propres », en pause) ; un devis sans
      réponse sort toujours des rappels après 12 jours ; « nouveau » compte en jours entiers
      (une collab publiée avant 9 h peut être dite deux matins de suite).
  - **Suites possibles**, à valider par Marc : le même bloc dans la page Aujourd'hui, les
    devis sans réponse après 12 jours, la trace d'envoi d'une facture.
