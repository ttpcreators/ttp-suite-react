# Données propres et flux app ↔ Alfred : audit du 5 décembre 2026

Demande de Marc : « que l'app soit bien propre en termes de données et qu'elle fasse bien
remonter les infos à Alfred et vice versa, je veux un système hyper complet ».

Ce document donne les constats et un plan priorisé. **Rien n'est encore codé** : chaque lot
part en PR après l'accord de Marc, et aucun SQL ni déploiement sans son « oui » pour ce SQL ou
ce déploiement précis (règle prod de `CLAUDE.md`).

Sources :
- le code : `agents/alfred/`, `supabase/functions/ttp-mcp/`, `supabase/functions/alfred-pont/`,
  `supabase/sql/`, `src/` ;
- l'outil `controle_donnees` du connecteur, lancé en lecture seule le 5 déc. : 48 problèmes,
  dont 8 à décider par Marc.

Aucun nom de créateur ni de marque ici : seulement des comptes et des renvois au code.

---

## 1. État des données (contrôle du 5 déc.)

| Constat | Nombre | Gravité | Cause probable |
|---|---|---|---|
| Tâches de l'agence visibles par un créateur qui contiennent une adresse mail, un montant, un taux ou un autre créateur | 20 ouvertes + 7 faites | haute | Le connecteur crée ces tâches en interne d'office (`creer_tache`, `tools.ts:2137`), mais **seulement à la création**. Trois chemins y échappent : les tâches écrites dans l'app, celles modifiées après coup (`modifier_element`) et les plus anciennes, d'avant la règle du 24/11. |
| Collabs dont l'étape n'a pas bougé depuis 15 à 50 jours | 10 | moyenne | L'info arrive par mail, WhatsApp ou DM, mais personne n'avance l'étape. Alfred ne peut pas le faire seul : `avancer_collab` doit être validé (voir 3.3). |
| Factures en brouillon dont l'échéance est passée | 4 | haute | À trancher par Marc : émettre ou annuler. |
| Collab au « créateur » provisoire (« À choisir… ») : c'est la collab « Dormeval × À » | 1 | moyenne | Voir 2.1. |
| Cachet en texte libre illisible (« affiliation + repas ») | 2 | moyenne | Le champ accepte n'importe quel texte. |
| Facture annulée, collab encore en cours | 1 | moyenne | À trancher par Marc. |
| Fiches créateur incomplètes (plateforme, contrat de représentation) | 5 (+1 compte de test) | basse | Rien n'oblige à les remplir. |
| Pastille « nouveau » sur une tâche devenue interne | 1 | basse | La pastille ne suit pas le changement de visibilité. |

## 2. Données mal remplies : où ça entre

### 2.1 D'où vient « Dormeval × À »

- Le titre affiché n'est pas enregistré : `collabLabel` le calcule en prenant le **premier
  mot** du champ `creator` (`src/lib/collabLinks.ts:24-33`). Un créateur « À choisir (sélection
  de Marc) » donne donc « … × À ».
- Le formulaire de l'app impose un créateur du roster (`CreatorPickerField`,
  `src/views/Collabs.tsx`). Deux chemins y échappent :
  1. « Créer la collab » depuis un devis reprend le créateur du devis, en texte libre
     (`Collabs.tsx:217-226`, `src/lib/quotes.ts:106`) ;
  2. `creer_element` sur la table `collabs`, par le connecteur (`ttp-mcp/admin.ts:198-220`).
- Une telle collab est invisible pour le créateur et absente de `fiche_createur` et
  `dossier_createur`, qui cherchent par nom (`tools.ts:385`). Le contrôle ne la voit qu'en
  « hors roster ». Une collab au créateur **vide** n'est pas signalée du tout
  (`controle.ts:519-540`).

### 2.2 Écritures du connecteur sans contrôle

| Outil | Ce qui n'est pas vérifié | Réf. |
|---|---|---|
| `creer_element`, `modifier_element` | Le créateur et la marque, écrits tels quels ; aucun doublon cherché (même marque et même créateur) ; un contact créé ici contourne le contrôle de doublon d'`ajouter_contact` | `admin.ts:198-285` |
| `avancer_collab` | Le nom du créateur est accepté si **un seul mot** correspond (`split(" ").includes`) : « à » suffit pour un créateur nommé « À définir » | `tools.ts:3082-3087` |
| `noter_negociation`, `noter_droits` | Créateur et marque en texte libre, `collab_id` non vérifié en base | `tools.ts:1340-1360`, `4235-4244` |
| `preparer_devis` | Créateur en texte libre, recopié ensuite dans la collab | `admin.ts:586` |
| `ajouter_au_scouting` | Doublon cherché seulement si un @ est donné ; pas comparé au roster | `tools.ts:3010-3023` |
| `ajouter_contact` | Une deuxième fiche pour la même marque est seulement signalée ; l'orthographe de la marque n'est pas ramenée à celle du carnet | `tools.ts:2900-2908` |

Ces outils vérifient bien le créateur dans le roster (`rosterName`, `tools.ts:151`) :
`creer_tache`, `creer_evenement`, `creer_meet`, `prevenir_createur`, `remplir_brief`,
`maj_chiffres_mediakit` et `noter_reversement`.

Le déclencheur `zz_creator_nom_canonique` corrige la casse et les accents d'un nom connu, mais
garde tel quel un nom inconnu (`sql/2026-11-29-noms-canoniques.sql:15-18`).

## 3. De l'app vers Alfred

### 3.1 Ce qu'Alfred ne peut pas lire

Chaque outil du connecteur est bien classé dans `alfred.sh`. `lire_donnees` ouvre une vingtaine
de tables (`_shared/mcpAdmin.ts:29-50`), mais `reglages_app`, l'accès général au blob agence, est
interdit à Alfred. Il ne voit donc une clé du blob que si un outil précis la lit. Les trous :

| Domaine | Ce qu'Alfred ne voit pas |
|---|---|
| Suivi des créateurs | `creatorProfiles`, `creatorMonthly`, `creatorJournal` (profil éditorial, suivi mensuel, journal) |
| Collabs | `contact`, `note` et `brief_id` absents de l'outil `collabs` (`tools.ts:1296`) ; `collabApporteur`, `collabDealOrigin`, `collabConformite` |
| Messagerie agence ↔ créateur | la table `messages`, lue par aucun outil |
| Mails des créateurs | `creator_mail_threads` (statut des fils), `creator_mail_notes` (« Écrire à mon manager »), `creator_mail_status_log` |
| Contrats | `brandContractHistory` (contrats marque et UGC), `contractConfigs`, `representationConfigs`, `contractRefs` (numéros déjà donnés) |
| Prospection | `prospectPerte` (raison de la perte), `prospectRelais`, `sourcingRejects`, `sequence_enrollments` |
| Factures | `invoiceReminders` (relances déjà faites) |
| Planning | `planning` coupé à 80 lignes (`tools.ts:1884`) |
| Notes | la table `notes` et la clé `itemNotes` |
| Radars | TikTok et YouTube (`tt_commercial`, `yt_radar`, `yt_channels`), `ig_profile_history` |
| Media kits | champs JSON coupés à 1 500 caractères (`mcpAdmin.ts:87-96`) |

### 3.2 Ce qui est signalé à Alfred, et ce qui ne l'est pas

L'iMac relève toutes les 15 s une file en base, `agent.evenements` (`telegram.mjs:2283-2310`,
`alfred-pont`). Pour le reste, Alfred va lui-même chercher les nouvelles, à chaque passage
horaire lancé par launchd (`alfred.sh:196-243`).

Ce qui entre dans la file : une tâche cochée par un membre de l'équipe ou un créateur, une pièce
déposée, une facture payée, une action validée, une action d'équipe, une demande du site, les
demandes « Demander à Alfred », Siri et le bouton Modifier.

**Ce qu'Alfred n'apprend qu'au passage suivant, ou jamais :**
1. **Nouveau mail, nouveau DM** : `google-webhook`, `gmail-poll` et `ig-webhook` n'écrivent rien
   dans la file. La nuit et le week-end, rien n'arrive avant le point suivant.
2. **Proposition écartée** (dans l'app ou par Refuser sur Telegram) : elle laisse seulement une
   ligne de journal, et le brouillon Gmail reste en place.
3. **WhatsApp ou DM validé dans l'app**, ou texte modifié par Marc (`marc_modifie`,
   `src/lib/aValiderDb.ts:47-53`) : Alfred ne voit pas la correction, donc n'en tire pas la leçon.
4. **Les gestes de Marc dans l'app** (collab avancée, tâche créée, contact modifié) : le filtre
   `est_marc` part du principe qu'il le sait déjà (`sql/2026-11-18-alfred-relie-a-l-app.sql:47-50`),
   mais Alfred, lui, ne le sait pas.
5. **Le travail du Claude de Gianni** : le connecteur n'écrit pas dans `agency_activity`. Alfred ne
   le voit que par `journal_agents`, à un point.
6. **Leçon confirmée ou supprimée, mémoire supprimée** dans la page Agents (`Agent.tsx:494,515-522`).

### 3.3 Le verrou bloque l'écriture des faits

> **Réglé le 26 décembre 2026** : une note de mémoire sourcée et sans donnée sensible, et les étapes
> 1 à 8 d'une collab, passent sans validation ; `OUTILS_A_VALIDER` et `valides_app` sont comparées
> par un test. Ce qui suit décrit l'état du 5 décembre.

Les consignes demandent à Alfred d'écrire tout de suite ce qu'il apprend sur un créateur
(`agents/alfred/CLAUDE.md:54,158,182`, `fiches/whatsapp.md:9`). Mais le serveur exige une
validation pour `memoire_createur`, `noter_lecon`, `avancer_collab`, `creer_element`
(`_shared/verrouAgent.ts:47-57`). Résultat : l'outil refuse, et l'information reste sur l'iMac.

**Écart de liste.** `valides_app` dans `alfred.sh:338` compte 8 outils, `OUTILS_A_VALIDER`
en compte 20. `CLAUDE.md` exige pourtant qu'elles soient égales, et le test
`agents/alfred/tests/outils.test.ts` vérifie seulement que les noms existent. Voici ce que ça
donne pour une leçon validée dans l'app :
- dans le passage lancé par la validation, `noter_lecon` reste refusé (`alfred.sh:403-405`) ;
- la leçon attend donc que Marc écrive à Alfred, dans un délai de 7 jours ;
- elle est ensuite enregistrée avec `confirmee: false` (`tools.ts:3581`) : Marc doit la
  confirmer une deuxième fois.

## 4. D'Alfred vers l'app

Ce qui remonte : tâches, contacts et échanges, étapes de collab, planning, brouillons, devis,
propositions (`agent.actions`), journal (`agent.journal`), pièces jointes (`alfred-pont`), et
le journal automatique des appels (`mcp_log`).

**Ce qui reste sur l'iMac** (dossier `agents/alfred/etat/`) :

| Fichier | Contenu | Visible dans l'app ? |
|---|---|---|
| `memoire.md` | deals, qui est qui, décisions de Marc | non (sauvegardé) |
| `whatsapp/<créateur>.md` | ce que chaque créateur dit sur WhatsApp | non (sauvegardé) |
| `createurs/*.md`, `marques/*.md`, `cartes/*.md` | une fiche par personne, marque ou sujet | non (sauvegardé) |
| `rappels.md`, `delegations.md` | rappels et délégations en cours | non : Gianni ne voit pas qu'une délégation « envoi autorisé » est en cours |
| `a-valider.md` | ce que Marc a remis à plus tard | non : l'app le montre encore à valider |
| `vigie.md`, `veille-creative.md`, `idees-donnees.md`, `suivi.md`, `annulations.md` | veille, recette de chaque créateur et idées déjà données, brouillons suivis, codes Annuler | non |

Depuis le 1er janvier 2027, tout ce tableau est sauvegardé chaque heure dans le stockage privé
(`agents/alfred/sauvegarde.mjs`, `_shared/sauvegardeAgent.ts`) ; rien n'est perdu si l'iMac casse
(`docs/alfred-changer-d-appareil.md`).

Deux autres trous :
- un WhatsApp envoyé par le pont (`whatsapp.mjs:681-721`) n'appelle jamais l'app ;
- un brouillon fait dans une boîte créateur par `spark.mjs` n'apparaît ni dans `mcp_log` ni
  dans `brouillons_claude`.

## 5. Doublons et sources qui se contredisent

1. **Deux mémoires** : `etat/memoire.md` d'un côté ; collabs, pipeline, `memoire_createurs` et
   leçons de l'autre. Seule garde : la consigne « croiser et signaler ».
2. **Raccourcis** : dans `etat/raccourcis.txt` et dans `memoire_createur`. La seconde écriture
   demande une validation, donc les deux divergent.
3. **Relances** : la date « à relancer » de la fiche contact, plus un rappel local dans
   `etat/rappels.md`.
4. **File à valider** : `agent.actions` d'un côté, `etat/a-valider.md` de l'autre.
5. **Anti-doublon d'équipe** : `_shared/equipeClaude.ts` ne voit que les mails passés par le
   connecteur. Les WhatsApp du pont, les brouillons Spark et les envois de Marc à la main lui
   échappent : Gianni peut écrire à quelqu'un qu'Alfred vient de contacter par WhatsApp.
6. **Commandes « / »** : la plus récente gagne (`telegram.mjs:1758-1764`). Deux changements
   rapprochés, l'un écrase l'autre.
7. **Historique d'une collab** : les écritures d'Alfred n'entrent pas dans `agency_activity`.
   L'historique ne les retrouve que si Alfred les a notées au journal avec le bon nom.

---

## 6. Plan priorisé

Chaque lot = une PR. **SQL** et **fonction** indiquent ce qui demandera un « oui » précis de
Marc (puis la ligne ⏳ du tableau `supabase/sql/README.md`).

### Lot 1 : arrêter les fuites et les noms faux (urgent, petit)

> **Fait le 6 déc. 2026** (PR « Données : lot 1 »). Deux corrections à ce constat :
> - le connecteur passait déjà en interne une tâche **modifiée** avec un passage de trop
>   (`modifier_element`, `_shared/tacheDiscrete.ts`). Le vrai trou était l'app, qui ne faisait
>   qu'avertir (choix du 29/11) : elle crée ou repasse désormais la tâche en interne et dit quoi
>   retirer. Pas de déclencheur en base, donc pas de SQL. Les tâches déjà visibles restent à relire
>   par Marc depuis le contrôle ;
> - le cachet a déjà un choix guidé depuis le 29/11 (`cachet-field.tsx`, `verifierCachet`) : les
>   deux cachets illisibles sont antérieurs et se corrigent à la main.
>
> Un créateur **vide** reste permis (deal pas encore attribué) : il est signalé par le contrôle
> (« Créateur à choisir ») au lieu d'être bloqué. Reste à déployer : `ttp-mcp`.

1. **Tâches visibles** : appliquer la règle « interne d'office » (adresse, montant, taux, autre
   créateur) aussi à la modification et aux tâches écrites dans l'app, par un déclencheur en base
   (**SQL**) et un garde dans `modifier_element` (**fonction**).
   Marc relit les 27 tâches signalées (le contrôle les liste) : rien n'est masqué sans lui.
2. **Créateur obligatoire et du roster** pour une collab : le bouton « Créer la collab » d'un devis
   passe par le sélecteur ; `creer_element` et `modifier_element` refusent un nom hors roster
   pour `collabs`, `briefs`, `gifting` (**fonction**).
   `avancer_collab` compare le nom complet, plus un seul mot.
3. **Contrôle** : signaler aussi une collab sans créateur, et un nom provisoire (« à choisir »,
   « à définir », « ? »).
4. **Cachet** : un champ structuré (montant fixe, gifting, affiliation, fixe + affiliation) au lieu
   du texte libre, à la création comme dans le connecteur.

### Lot 2 : remettre Alfred d'accord avec le verrou (petit)

Fait le 6 déc. 2026 (branche `lot2-alfred-verrou`) : SQL `2026-12-06-lecon-validee-dans-l-app.sql` et `ttp-mcp` à appliquer.

5. Aligner `valides_app` sur `OUTILS_A_VALIDER`, et remplacer le test par un test d'**égalité**.
6. Une leçon validée dans l'app est enregistrée directement, sans deuxième confirmation (**fonction**).
7. Corriger les consignes d'Alfred (`CLAUDE.md:54,158,182`, `fiches/whatsapp.md`) : un fait
   sur un créateur passe par `proposer_action`, pas par une écriture directe qui sera refusée.

### Lot 3 : Alfred apprend tout de suite ce qui change (moyen)

> **Fait le 6 déc. 2026** (PR « Alfred : lot 3 »). Tout passe par des déclencheurs en base
> (`sql/2026-12-06-alfred-evenements.sql`), sans toucher à `gmail-poll`, `google-webhook` ni
> `ig-webhook` : le mail se lit dans `email_activity` (seul `gmail-poll` y écrit les mails reçus,
> déjà dédoublonnés), le DM dans `ig_messages`, l'écart et le texte modifié dans le journal des
> agents. Une colonne `silencieux` sépare ce qui réveille Alfred de ce qu'il lit au passage
> suivant (gestes de Marc, leçons, mémoire, mail déjà lu). Pour le point 10, le connecteur envoie
> l'en-tête `x-ttp-acteur` prévu le 27/11 et jamais branché : `log_agency_activity` le lit. Il
> n'existait pas de contrainte sur les types d'événements. Reste à appliquer : le SQL, puis
> `alfred-pont` et `ttp-mcp`.

8. Nouveaux types d'événements dans `agent.evenements` (**SQL**, **fonctions**) :
   - nouveau mail (`gmail-poll` ou `google-webhook`) et nouveau DM (`ig-webhook`) ;
   - proposition écartée ;
   - message validé avec texte modifié par Marc (Alfred en tire une leçon proposée) ;
   - leçon confirmée ou supprimée.
9. Les gestes de Marc dans l'app (étape de collab, tâche, contact) entrent aussi dans la file, en
   lot et sans réveiller Alfred : il les lit à son passage suivant, au lieu de les ignorer.
10. Le connecteur écrit dans `agency_activity` (Alfred et le Claude de Gianni) : un seul « qui
    fait quoi » pour l'équipe, les collabs et Alfred (**SQL**).

### Lot 4 : ce qu'Alfred sait revient dans l'app (moyen)

> **Fait le 6 déc. 2026** (PR « Alfred : lot 4 »). Tous les faits WhatsApp passent par une
> validation (décision de Marc) : la fiche locale reste un brouillon. Les rappels et délégations
> arrivent dans la page Agents en fin de passage (table `agent.rappels`) ; « Remis à plus tard »
> est le statut `reporte` (Alfred le pose avec `ecarter_proposition`, `etat/a-valider.md` reste un
> repli tant que le SQL n'est pas passé). Les WhatsApp du pont et les brouillons Spark sont notés
> dans `mcp_log` (`envoi_whatsapp`, `brouillon_spark`) : un brouillon Spark bloque un mail en
> double ; un WhatsApp se voit dans `journal_agents` mais ne bloque pas un mail (pas d'adresse à
> comparer). Reste à appliquer : SQL `2026-12-06-alfred-retour-app.sql`, puis `alfred-pont` et
> `ttp-mcp`.

11. **Fiches WhatsApp** : les faits utiles (dates, accords, préférences) deviennent des
    propositions `memoire_createur`, validées en un geste dans la page Agents. Le fichier local
    reste un brouillon de travail.
12. **Rappels et délégations** visibles dans la page Agents, en lecture (une table `agent.rappels`
    remplie par `alfred-pont`, **SQL** et **fonction**). Gianni sait ce qui est délégué.
13. **« Remis à plus tard »** : un statut `reporte` sur `agent.actions`, à la place de
    `etat/a-valider.md`.
14. **Envois hors connecteur** (WhatsApp du pont, brouillons Spark) notés dans `mcp_log`, pour que
    l'anti-doublon d'équipe les voie.

### Lot 5 : Alfred lit tout ce que l'app sait (moyen)

Fait le 6 déc. 2026.

15. Ajouter à des outils existants (pas de nouvel accès général au blob) :
    - `collabs` : `contact`, `note`, `brief_id`, apporteur, origine du deal, conformité ;
    - `dossier_createur` : suivi éditorial (`creatorProfiles`, `creatorMonthly`, `creatorJournal` ;
      ce journal est aussi écrit par `noter_visio`, `deposer_appel` et `noter_echange_createur` depuis le
      1er janvier 2027 : la date d'un appel et celle du prochain point, jamais ce qui s'y est dit),
      messages agence ↔ créateur, notes « Écrire à mon manager » ;
    - `pipeline` : raison de la perte et relais ;
    - `factures` : relances déjà faites ;
    - `planning` : pagination au-delà de 80 lignes.
16. `fiche_createur` et `dossier_createur` retrouvent aussi les collabs dont le nom est mal écrit
    (nom approché), et le disent.

### Lot 6 : garder les données propres dans la durée

> **Fait le 6 déc. 2026** (PR « Données : lot 6 »). Le contrôle de la semaine tourne le lundi à 8 h, avant le
> point de 9 h, avec seulement les droits de lire et de proposer ; chaque correction sûre arrive dans
> « À valider » avec l'appel exact (`controle_donnees` le donne), le reste va au point du lundi
> (`fiches/points.md`). Les doublons : `doublons_contacts` propose, `fusionner_contacts` fusionne après
> validation (fiche gardée complétée, prospects et DM rattachés, l'autre à la Corbeille) ; Alfred ne
> propose que les doublons sûrs, 10 par semaine au plus. Les tables et clés sans outil de lecture sont
> listées avec leur raison dans [`LECTURE-ALFRED.md`](LECTURE-ALFRED.md) ; celles du lot 5 sont à retirer à
> sa fusion, et une quinzaine restent « à décider » (contrats, radars TikTok et YouTube, notes, modèles de
> mails de prospection). Pas de SQL. Reste à déployer : `ttp-mcp`.

17. Une fois par semaine, Alfred lance `controle_donnees`, corrige ce qui a une « correction sûre »
    par une proposition, et met le reste dans le point du lundi de Marc.
18. Doublons de contacts et de marques : un outil de fusion proposé à Marc (deux fiches, une
    seule gardée), jamais automatique.
19. Un test vérifie que chaque table et chaque clé du blob a au moins un outil de lecture, ou une
    raison écrite de ne pas en avoir (argent réservé, secrets).

### À décider par Marc avant de coder

- Ordre des lots (proposition : 1, 2, 3, 4, 5, 6).
- Lot 1, point 1 : une tâche qui contient une adresse devient-elle interne d'office, ou
  seulement signalée ?
- Lot 4, point 11 : les faits WhatsApp passent-ils tous par une validation, ou certains
  (préférences, disponibilités) s'écrivent-ils directement ?
- Les 8 décisions du contrôle (4 brouillons échus, 2 cachets, 1 facture annulée, 1 nom provisoire).
