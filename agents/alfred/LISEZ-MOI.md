# Alfred, le bras droit et talent manager

Alfred est l'assistant de Marc, avec **son propre bot Telegram**. Il tourne sur le Mac de Marc avec l'abonnement Claude de Marc, sans clé API.

| Ce qu'il fait | Comment |
|---|---|
| Répond tout de suite quand Marc lui écrit | Écoute Telegram en continu, lance Claude dès qu'un message arrive ; sa réponse cite le message de Marc (comme « Répondre ») |
| Réponse rapide | Quand Marc écrit : seulement sa demande, avec un modèle rapide (Sonnet ; Opus pour les points, la prospection et les revues ; Opus aussi quand le message parle de vente : négociation, prix, devis, contrat, refus ; réglables dans config.env avec `ALFRED_MODELE_REPONSE`, `ALFRED_MODELE_VENTE` et `ALFRED_MODELE_POINT`). Une demande simple prend moins de réflexion (`ALFRED_EFFORT_REPONSE`, low par défaut ; medium ou high pour revenir en arrière), la vente garde tout. Les nouvelles de l'app ne bloquent plus l'écoute. Chaque message part dès qu'il est écrit (`telegram.mjs suivre`), et la réponse n'attend pas la fin d'un point en cours (verrou et dossier `etat/envoi-reponse` à part). Un verrou laissé par une coupure de l'iMac se retire tout seul (`verrou.sh`), et le message coupé en route repart. Claude sans nouvelle depuis 8 minutes est arrêté et relancé ; Marc reçoit « je suis encore dessus » à 3 minutes, et au bout de 20 minutes sans réponse le passage repart à neuf (`surveillerReponse`, telegram.mjs). `caffeinate` empêche l'iMac de s'endormir tant que l'écoute tourne |
| Consignes en fiches | `CLAUDE.md` est un tronc court lu à chaque fois ; le détail par sujet est dans `fiches/` (points, mails, WhatsApp, Telegram, app, créateurs, marques, vente, argent, semaine, organisation, stratégie, juridique, Instagram, araignée), lu une section à la fois quand le sujet arrive (`fiche.mjs`) |
| Va à l'essentiel | Messages à Marc très courts (une ligne par point, 6 lignes visibles pour une réponse ou un point), le reste replié sous « Détail » ; les textes à copier et documents restent complets |
| Nouvelles groupées | Nouveaux mails et gestes de Gianni dans l'app : lus ensemble, toutes les 20 minutes au plus (`GROUPER_MS`, telegram.mjs), au lieu d'un passage chacun ; validation, paiement, DM, demande du site, pièce déposée : dans la minute |
| Pannes | WhatsApp (envoi ou lecture), un outil de l'app, ou l'écoute Telegram qui redémarre en boucle (`etat/ecoute-departs.json`) : dit quand ça arrive, redit chaque jour à partir de 9 h tant que ça dure, puis quand c'est réparé (`pannes.mjs`, `etat/pannes.json`, action `pannes` d'alfred-pont), sans réveiller Claude |
| Comprend les vocaux de Marc | Transcrits sur le Mac (whisper.cpp et ffmpeg, gratuit, sans internet), puis traités comme un message écrit |
| Ta journée en clair, à 17 h en semaine | Un message avant le point du soir : les affaires du jour avec leur contexte, pour Marc seul (« résume ma journée » le donne à toute heure) |
| Le point à 9 h et 17 h en semaine | Mails des marques et DM, devis, factures en retard, créateurs, argent à aller chercher |
| Prospection du jour | Du lundi au vendredi à 10 h : en soutien de Gianni tant qu'il prospecte (pistes en tâches « Gianni : contacter … », garde des doublons, listes LinkedIn et Instagram pour lui) ; si Marc reprend la prospection, les automatisations de la stratégie, tout dans « À valider » |
| Bilans et renouvellements | 7 jours après une publication : stats relevées par l'app, bilan de fin de collab en PDF, personnalisé à la marque, avec les vrais chiffres ou, sans chiffres, ce qui a été demandé, livré et dit par la communauté et mail « on refait ça ? » avec une offre plus grosse |
| Veille des pubs | Mardi 11 h : la bibliothèque publicitaire de Meta (avec l'araignée), les marques qui paient déjà des créateurs proches des nôtres ; prospect et tâche pour Gianni (mode soutien), sinon aussi le premier mail prêt |
| Visios sans vocal | Les visios enregistrées par Spark (boîtes de l'agence seulement) : compte rendu, tâches, dates et mail récap faits tout seuls à la veille ou au point suivant |
| Prospection du lundi | Lundi 11 h : deux ou trois marques par créateur actif (radar à marques de l'app, agences concurrentes, bilans, pipeline, web) ; pistes confiées à Gianni en tâches « Gianni : contacter … » tant qu'il prospecte (mode soutien) ; sinon premier mail prêt et « oui tout », qui part par la file d'envoi (`programmer_envoi`) |
| Données propres | Lundi 8 h : le contrôle des données de la semaine (`controle_donnees`, `doublons_contacts`), droits limités à lire et proposer ; chaque correction sûre et chaque doublon sûr part dans « À valider » avec l'appel exact, le reste va au point de 9 h |
| Tarifs du mois | Le 1er du mois, 14 h : qui mérite une hausse, quels précédents sont trop bas, et les chiffres des media kits mis à jour |
| Facture prête | Collab publiée sans facture : facture préparée et montrée, créée dans Facturation sur « oui facture Marque » |
| Reversements | Marque payée, créateur pas encore payé : rappel, tâche et message au créateur |
| Contrats | Contrats pas signés relancés à J+3, signalés à J+7 ; collab avancée quand c'est signé |
| Relances automatiques | Sur « active les relances automatiques » : relances de factures (J+1, J+8) et de marques (J+4, J+10) envoyées seules, avec compte rendu ; jamais la mise en demeure |
| Fiche avant rendez vous | Une heure avant chaque rendez vous du jour : les échanges relus, où on en est, l'objectif, 3 à 5 questions à poser, le point de vigilance. La veille au soir : ses questions à Marc |
| Rapport du lundi | Argent, deals, créateurs, ce qu'Alfred a fait, priorités ; envoyé à Marc et noté au journal pour Gianni |
| Recrutement du mercredi | Mercredi 11 h : 25 approches par semaine avec la séquence de recrutement ; les meilleurs profils du scouting et leur premier DM, sans reprendre ceux que Gianni a déjà approchés |
| Media kits | Le 1er du mois, dans la revue des tarifs : Alfred met à jour lui même les chiffres des media kits relevés par l'app (`maj_chiffres_mediakit`, écart raisonnable) ; au delà, il demande le « oui » de Marc |
| Nouveau créateur | Contrat de représentation, fiche, accès, media kit, bienvenue, mémoire, chacun en tâche |
| Droits d'utilisation | Registre des droits vendus aux marques (`droits_usage`) : prolongation proposée 21 jours avant la fin ; droits expirés vérifiés dans la bibliothèque publicitaire de Meta, et facture de prolongation si la vidéo tourne encore |
| Vidéos qui cartonnent | Chaque matin, les posts qui font au moins deux fois les chiffres habituels du créateur (`posts_createur`) : relances des marques qui hésitaient, avec le nouveau chiffre |
| Temps forts | Saint-Valentin, marathon, rentrée, Black Friday, Noël… : la prospection s'y prépare 6 à 8 semaines avant (liste dans `_shared/tempsForts.ts`) |
| Proposition sur mesure | « Fais une proposition pour Marque » : trois créateurs adaptés, leurs chiffres, des idées et des formules chiffrées, en PDF |
| Relecture des contrats | Contrat d'une marque envoyé en PDF ou Word : pièges repérés (droits, exclusivité, paiement, annulation, loi influence), clauses de remplacement et mail à la marque |
| Contrôle de publication | Le lendemain d'une publication prévue : post en ligne, mention « Collaboration commerciale », @, code promo ; sinon le message au créateur |
| Créateurs à risque | Revue du mois : le créateur qui a moins de deals, attend un paiement ou une réponse, et l'action pour le garder |
| Après chaque appel | Une question dès que Marc est libre (une seule pour des appels qui s'enchaînent), puis à 19 h. Il répond en vocal, en deux lignes, ou partage le compte rendu ou l'enregistrement de son appli d'appel : résultat noté, compte rendu gardé dans la page Appels (Marc et Gianni) et relu avant le prochain appel, tâches, dates, mail récap en une carte. Un appel enregistré par Duo Calls App n'a pas de question : il se traite seul |
| Mode vacances | « Je pars jusqu'au 20 » : seulement l'urgent, réponses d'attente aux marques (sur délégation), résumé au retour |
| Appels de Marc | Un appel enregistré par Duo Calls App : résumé court à Marc, chaque chose dite devient une tâche avec une échéance, un rendez-vous, une carte à valider ou un « À vérifier », puis résumé et texte entier dans la page Appels de l'app, lue par Marc et Gianni seulement. Une voix ou le texte manque : il demande tout de suite un vocal de 30 secondes, et le redemande une fois le soir (`duo.mjs`, `fiches/appels.md`) |
| Trésorerie | Chaque lundi et sur demande : sur le compte, à encaisser, à reverser, à mettre de côté, fin de mois prévue |
| Skills | 30 savoir faire dans le dépôt, chargés au bon moment (`skills/`, liste dans `skills/LISEZ-MOI.md`) : marques et prospection, comptabilité, Instagram, juriste, mesure des vidéos ; plus ses skills privées remises par le pont (vidéo, métiers de l'agence) |
| Boutons sur Telegram | Une facture, une invitation, une suppression ou une leçon arrive en carte : un seul toucher. Envoyer, Fait, Rappelle-moi demain, Ajouter au calendrier (ou avec Meet), Copier, Ouvrir dans WhatsApp (message déjà écrit) ; « Ouvrir dans l'app » ouvre TTP Suite dans Telegram (connexion une seule fois) ; chaque bouton d'action demande « Confirmer » ou « Annuler » avant d'agir |
| PDF modifiés | « Change le prix dans ce PDF », « masque l'IBAN », « réunis ces trois fichiers » : Alfred télécharge le fichier (app, mail, lien), en change une copie et la montre à Marc. Moteur `pdf/Pdf.swift` (PDFKit de macOS, rien à installer), commande `pdf.mjs`. Un document signé, une facture ou un papier officiel ne se réécrit pas |
| Beaux documents en PDF | Idées de contenu (une page par idée, plan par plan), plans d'action, propositions, bilans, veille : Alfred écrit le fond dans un `.document.json`, `src/lib/documentTtp.ts` fait la mise en page aux polices de la charte. `node telegram.mjs document-pdf` fabrique le PDF, Alfred le relit page par page, puis `--envoyer`. Il faut Chrome sur le Mac |
| Alerte si Alfred tombe | Chaque jour de semaine, l'app vérifie qu'Alfred a fait son point du matin ; sinon notification à Marc et Gianni |
| Réponses aux mails, relances | Brouillons Gmail montrés sur Telegram, avec un lien qui les ouvre dans Spark (Marc peut les envoyer lui même) ; envoyés par Alfred seulement sur « oui Marque » de Marc |
| Brouillons en double | Quand Marc a répondu lui même dans un fil, Alfred supprime son brouillon devenu inutile (jamais un brouillon écrit par Marc) |
| Boîtes des créateurs | Les boîtes pro des créateurs gérées dans Spark (par `spark.mjs`, seulement les boîtes de TTP Creators ; Spark Desktop ouvert) : lues à chaque point, brouillons dans le fil quand l'accès « triage » est ouvert ; Marc envoie depuis Spark |
| WhatsApp (tout le pro) | Lecture de la copie de WhatsApp Desktop sur l'iMac (`whatsapp.mjs`), seulement les discussions de `etat/whatsapp-autorises.txt` validées par Marc (créateurs, marques, équipe ; jamais famille, amis, santé). Envoi (depuis le 2026-11-15) : bouton « Envoyer » sous chaque texte WhatsApp, avec confirmation, par le pont de l'iMac (`installer-whatsapp.sh`, appareil lié, 127.0.0.1 seulement) ; Alfred n'envoie que le texte que Marc a vu, à un contact de la liste, sur son « oui » |
| Spams | Fouille les spams à chaque point pour repêcher les vraies demandes de marques |
| Captures d'écran | Marc envoie des captures d'une discussion (WhatsApp, Instagram, LinkedIn) : Alfred les lit, retrouve le contexte et prépare la réponse à copier |
| Devis | Brouillon dans Facturation › Devis ; Marc l'envoie depuis l'app |
| Messages aux créateurs, DM, réponse à un fil collé | Texte prêt à copier d'un toucher sur Telegram |
| To-do | Crée les tâches tirées des mails, à la bonne personne, et coche ce qui est fait sur preuve. Ce que Marc seul peut faire vient de `a_faire` (trois lignes matin et soir, tout sur demande, dans l'ordre) et ne revient pas tous les jours ; attendre, relancer et préparer sont à Alfred, hors de sa liste (1er janvier 2027) |
| Ménage des tâches | Chaque jour à 19 h, sans message : Alfred avance sa part, puis vérifie les tâches ouvertes une par une et coche avec la preuve ; le compte est dans le bilan de 20 h |
| Retour après une absence | Cinq heures sans nouvelles en journée : au premier message de Marc, un résumé court part tout seul (ce qui a bougé, ce qui attend son oui, la première chose à faire) |
| Contacts | Chaque personne intéressante qui écrit entre dans la page Contacts (signature lue : rôle, email, téléphone pro, Instagram), sans doublon, avec l'échange noté ; rattrapage d'une période sur demande |
| Collabs | Pipeline, création de la collab quand c'est confirmé, brief, contact, échange, rendez vous, étapes ; il le fait puis le dit |
| Toute l'app sur demande | Quand Marc écrit, il a tous les outils de TTP Suite (factures, réglages, suppressions vers la Corbeille…) et fait ce qui est demandé ; ses points automatiques gardent les règles prudentes |
| Contrats | Rédigés sur demande à partir des modèles de l'app et du protocole CONTRATS, envoyés en document sur Telegram |
| Réflexion | Vérifie ses sources (app, mails, mémoire, web), croise, recalcule, cite d'où vient chaque info |
| Valider un contenu | Marc transfère la preview d'un créateur : images de la vidéo (accroche de près) et transcription horodatée préparées sur le Mac, comparées au brief et aux mails ; verdict, points bloquants, améliorations, détails, et le message au créateur prêt à copier. Une image par seconde (jusqu'à 90 s). Sur Telegram : 20 Mo au plus (limite des bots) ; au delà, un lien WeTransfer, SwissTransfer, Google Drive ou Dropbox (3 Go au plus) |
| Lire une pièce jointe sur demande | « Lis le contrat que Nova a envoyé » : la pièce jointe d'un mail des boîtes reliées à l'app (partnerships@, talent@, boîtes des créateurs) copiée sur l'iMac (`telegram.mjs piece-mail`, par le pont), puis lue en entier ; une vidéo jointe passe par `preparer`. Depuis le 31 décembre 2026 (`pieces.mjs`) : la liste de tout ce qu'un mail contient (photos collées dans le texte, liens WeTransfer, SwissTransfer, Drive et Dropbox, images d'un site), photos HEIC converties, zip ouverts, programmes refusés, et `--marc` pour les envoyer à Marc |
| Avis sur une vidéo | Une vidéo envoyée, jointe à un mail, ou un lien Instagram, TikTok, YouTube, X, Facebook, Vimeo (`telegram.mjs telecharger`, avec yt-dlp sur l'iMac) : images et transcription, puis son avis en trois lignes |
| Photos dans l'app | « Mets cette photo en photo de profil de Léa », « ajoute la au media kit » : téléversée par le pont (`telegram.mjs photo`), seulement quand Marc vient d'écrire, avec un bouton Annuler |
| Descriptions de posts | « Léa me demande une description pour le reel Lumio » : deux propositions prêtes à copier, à partir du brief, des mails et du style du créateur |
| Date proposée, pas à l'agenda | Une visio ou un rendez vous avec une date dans un mail reçu, absent du Planning : rappelé deux heures après, puis chaque jour, un bouton par créneau, jusqu'à ce qu'il y soit, réglé ou passé (`alarmes.mjs`, `_shared/dateProposee.ts`). Les dates vues ailleurs : `etat/dates-a-caler.txt` |
| Planning et Meet | Dates des marques et rendez vous confirmés (mails, échanges, captures) ajoutés tout seuls au Planning, donc au Google Agenda de partnerships@, avec lien Google Meet pour une visio ; jamais de doublon (refusé par l'app même) ; invitation Google aux participants seulement quand Marc le demande |
| Roster à jour | Relit les créateurs actifs dans l'app à chaque fois, ne propose jamais quelqu'un qui est parti, annonce les arrivées et départs |
| Second cerveau | Ses promesses (« je te reviens lundi » dans un mail ou sur WhatsApp) deviennent des tâches rappelées à temps, avec le texte pour les tenir ; chaque matin, les personnes qui attendent sa réponse, comptées en une ligne, chaque réponse prête en dessous (mails, WhatsApp, DM, `whatsapp.mjs en-attente`) ; « Demain » en 3 lignes à la fin du point du soir |
| Pièces jointes des marques | Script, brief ou contrat reçu par mail : le fichier arrive sur Telegram (`node telegram.mjs joindre`, depuis Spark), suivi du message au créateur ; Marc transfère en deux touches. Pour talent@ et partnerships@, la boîte doit être dans Spark sur l'iMac (accès « Lecture seule » suffit) |
| Colis | Numéro de suivi repéré dans les mails ou WhatsApp : une tâche par colis, la page du transporteur lue chaque matin, puis « tu as bien reçu ? » prêt à envoyer au créateur ; alerte et mail à la marque si rien 3 jours après la date prévue |
| Programme de la semaine | Le lundi : un message WhatsApp par créateur (tournages, rushes, publications, colis, contrats), prêt à envoyer |
| Vérification d'une nouvelle marque | Avant un devis : annuaire officiel des entreprises et BODACC (gratuits), Pappers, avis ; verdict Fiable, À surveiller (acompte) ou Risquée (paiement d'avance) |
| Idées de vidéo | Trois idées pour un créateur et une marque, tirées du brief et de ses vidéos qui ont le mieux marché, avec l'accroche exacte |
| Suivi en tête à tête des créateurs | `suivi_createurs` : qui a besoin de Marc en premier, le prochain point de chacun, ce qui est en retard. Chaque appel compte comme un point, enregistré ou raconté (`deposer_appel`, `noter_visio`), et chaque discussion WhatsApp qui décide quelque chose (`noter_echange_createur`). Un seul message non demandé par semaine et par créateur ; un mot court sur un fait vrai, toutes les deux semaines au plus |
| Refus et préférences des créateurs | Notés dans la mémoire du créateur (`REFUS :`, `PRÉFÉRENCE :`) et relus avant chaque proposition |
| Rappels | « Rappelle moi jeudi 15 h… », et ses propres rappels de ce que Marc risque d'oublier |
| Délégation | « Gère les relances jusqu'à vendredi, tu peux envoyer » : il agit dans ce périmètre et rend compte |
| Mémoire commune avec Gianni | Tout ce qui compte va dans l'app (collabs, contacts, planning, tâches, mémoire des créateurs) et dans le journal des agents (`noter_journal`), repris par `point_du_jour` et `journal_agents` : l'assistant de Gianni voit la même chose que Marc |
| Questions | Contrats, briefs, collabs, factures : il cherche dans TTP Suite et répond avec la source |
| L'araignée | « Scrape tel site », « fais le tour du site de la marque » : il lance l'araignée de Marc (`araignee.mjs`, pages publiques), lit le rapport et résume ; ses recherches à la main se voient aussi dans la fenêtre de l'araignée. Chaque passage d'Alfred apparaît dans la salle de l'araignée. « Surveille cette page » : la veille d'une page publique de marque, de créateur ou d'agence concurrente, un passage par jour (`node araignee.mjs surveille`) |

**Alfred reste dans TTP Creators** (choix de Marc, 11 novembre 2026). Sur l'iMac, il ne lit que son dossier `~/Code/TTPAlfred`, ne charge pas les réglages, skills et consignes globaux de Claude sur ce Mac (`--setting-sources project,local`), et ne touche Spark que par `spark.mjs`, qui refuse toute boîte hors de TTP Creators : les adresses en @ttpcreators.pro, plus celles listées dans `config.env` :

```
ALFRED_SPARK_BOITES="contact.lea@example.com nova.pro@example.com"
```

Alfred ne peut pas modifier `config.env` ni sa liste WhatsApp. Côté connecteurs, il n'a droit qu'à « TTP Suite » (son propre connecteur `ttp_alfred` une fois activé, voir plus bas) et à Légifrance (`mcp__legifrance`, en lecture seule, s'il est installé).

**Rien ne part vers l'extérieur sans un « oui » de Marc**, sauf pour un mail de prospection validé par Gianni dans la page Agents. Son « oui » : un toucher dans le groupe TTP Validation, la page Agents, ou son ordre écrit ou dit en vocal (« envoie tous les mails », depuis le 1er janvier 2027 : `ordres.mjs` sur l'iMac, `alfred-pont/ordre.ts` côté serveur). Le mail part alors tout seul, par le serveur, 20 secondes après ; « stop » l'arrête. Un lot de prospection passe par la file d'envoi (`programmer_envoi` : envois étalés, plafond par jour, règle des 30 jours par société), jamais par `envoyer_brouillons_valides`. WhatsApp : envoyé par le pont de l'iMac sur le « oui » de Marc pour ce texte (bouton « Envoyer »), ou copié par Marc.

### Les appels de Duo Calls App

Rien à envoyer à la main : iCloud copie le dossier du Mac de Marc vers l'iMac. Alfred le cherche à deux endroits :

1. `~/Documents/Duo Calls App` ;
2. `~/Library/Mobile Documents/com~apple~CloudDocs/Documents/Duo Calls App` (iCloud Drive), où il arrive même si « Bureau et documents » est éteint sur l'iMac.

Après sa mise à jour, il écrit une fois à Marc « Je vois tes appels : N ». Si rien n'arrive, ou si l'iMac refuse le dossier, il dit quoi faire au bout d'une heure, puis le redit une fois par semaine au plus. Toujours entre 9 h et 21 h. Ce qu'il faut sur l'iMac :

- le même compte iCloud que le Mac de Marc, avec iCloud Drive allumé ;
- si macOS refuse : Réglages › Confidentialité et sécurité › Fichiers et dossiers (ou Accès complet au disque), autoriser « node ».

Pour vérifier soi même : `node duo.mjs etat` dans `~/Code/TTPAlfred`.

Autre emplacement : `ALFRED_DUO_DOSSIER` dans `config.env`, qui devient alors le seul regardé. Ce qui se dit dans un appel ne va ni dans le journal, ni dans la mémoire, ni dans une fiche : seulement à Marc et dans la page Appels.

## Les fichiers

Dans le dépôt (`agents/alfred/`, public, aucun secret) :

| Dossier ou fichier | Ce que c'est |
|---|---|
| `CLAUDE.md` | Le tronc de ses consignes, lu à chaque passage (37 000 caractères au plus) |
| `fiches/` | Le détail par sujet, lu seulement quand le sujet arrive |
| `agents/` | Ses sous-agents, copiés dans `.claude/agents` : `relecteur` (relit un message), `chercheur` (le web public, sans accès à l'app), `conseiller` (un second avis, sans accès au web) |
| `fiche.mjs` | Rend une section de fiche à la fois, et les règles de chaque passage, collées par `alfred.sh` au message de lancement |
| `skills/` | Ses savoir faire, sous licence libre, copiés dans `.claude/skills` sur l'iMac |
| `examen/` | L'examen du dimanche (questions, réponses attendues, noms fictifs) |
| `legifrance/` | Le serveur Légifrance et Judilibre, facultatif (clés PISTE) |
| `lancement/` | Les trois réglages launchd : passages, écoute, mise à jour |
| `tests/` | Les tests (`npm test`), jamais copiés sur l'iMac |
| `alfred.sh` | Un passage (point, réponse, nouvelles, examen) et les droits d'Alfred : chaque outil du connecteur est classé dans une liste (`lire`, `agir`, `sur_oui`, `interdits`), ce que vérifie `tests/outils.test.ts` |
| `ecoute.sh`, `telegram.mjs` | L'écoute et tout Telegram |
| `mise-en-page.mjs` | L'allure de chaque message (2 janvier 2027) : titres en capitales et leur icône, une ligne vide entre deux sujets, une case devant une tâche, un numéro devant une priorité, le message épinglé, et le @ d'un créateur qui ouvre son profil d'un toucher. Alfred écrit simplement, sans emoji ; tout le reste se règle là |
| `whatsapp.mjs`, `installer-whatsapp.sh` | La lecture de WhatsApp Desktop et le pont d'envoi |
| `spark.mjs` | Sa seule porte vers Spark |
| `duo.mjs` | Sa seule porte vers les appels de Duo Calls App ; où en est chaque appel : `etat/duo/` |
| `araignee.mjs` | Sa seule porte vers l'araignée |
| `passage.mjs` | Le bilan de chaque passage : nouvel essai, limite de l'abonnement, raison d'un échec |
| `alarmes.mjs` | L'alarme avant chaque rendez-vous (10 minutes avant, puis à l'heure sans « J'y suis »), lue par l'écoute chaque minute ; ce qui a sonné : `etat/alarmes.json` |
| `appel.mjs`, `appel/` | Le copilote d'appel : l'écoute (petite app Swift), la transcription sur le Mac, les aides, le compte rendu |
| `voix/` | La voix clonée des audios : `dire.py` la fabrique sur le Mac, `installer-voix.sh` l'installe une fois |
| `enregistrements.mjs` | Un appel enregistré par une appli du téléphone, partagé sur Telegram : transcrit sur le Mac à côté de l'écoute, le son effacé aussitôt, la transcription après 3 jours (1er janvier 2027) |
| `candidatures.mjs` | Les créateurs qui veulent nous rejoindre, présentés à Marc avec leurs boutons jusqu'à sa réponse, trois au plus par jour de travail (l'app choisit, `alfred-pont`) |
| `moments.mjs` | Le bon moment pour ce qui peut attendre : il vient d'écrire, jamais en rendez-vous, sinon en fin de journée ; sa dernière activité : `etat/marc-vu.json` |
| `retour.mjs` | Marc revient après des heures sans écrire : le résumé envoyé tout seul (l'app le calcule, `alfred-pont`), ou l'heure de départ donnée à Alfred s'il demande un débrief |
| `sauvegarde.mjs` | Toute sa mémoire dans le stockage privé de l'app, chaque heure, sans token ; la remet en place sur un nouveau Mac ; le fichier « Ma mémoire » sur Telegram (`docs/alfred-changer-d-appareil.md`) |
| `cartes.mjs` | Ses fiches mémoire (une marque, une personne, un sujet) : celles dont Marc parle sont données avec son message, pas les autres |
| `ordres.mjs` | Les ordres de Marc, écrits ou en vocal (« envoie tous les mails », « stop ») : passés à l'app avant Alfred, faits tout de suite, une ligne de réponse |
| `conversation.mjs` | Ce qui parle d'un appel dans la conversation : marqué « (appel) », il ne va ni dans une réponse lue dans l'app, ni dans la sauvegarde, et s'efface avec l'appel |
| `tri.mjs` | Le grand tri (`/tri`) et le score du vendredi : ce que Marc fait des messages d'Alfred (`etat/tri.log`, la sorte et le geste, jamais le texte ; `etat/scores.log`) |
| `contrats.mjs` | Le moteur des contrats de l'app (fabriqué par `scripts/alfred-contrats.mjs`) |
| `texte.mjs` | Sépare le texte à copier des notes pour Marc |
| `installer.sh`, `mise-a-jour.sh` | L'installation et la mise à jour de 4 h |

Chaque installation range aussi le dossier de l'iMac : ce qui traîne à sa racine et n'est plus au programme part dans `archives/rangement-<date>` (rien n'est supprimé), et les fichiers temporaires oubliés dans `etat/` sont retirés. Les journaux (`passages.log`, `ecoute.log`, `mises-a-jour.log`) sont raccourcis à chaque passage.

Sur le Mac seulement (`~/Code/TTPAlfred/`) :
- `config.env` : jeton du bot d'Alfred, identifiant Telegram de Marc, `ALFRED_SPARK_BOITES` (les boîtes Spark des créateurs qu'Alfred peut lire) et, au besoin, `ALFRED_PONT_SECRET` (le pont avec l'app, fonction `alfred-pont` : pouls chaque minute, nouvelles de l'app, demandes « Demander à Alfred », réglages). Sans lui, le pont reconnaît Alfred à l'empreinte du jeton de son bot, posé aussi côté Supabase (`ALFRED_BOT_TOKEN`) ;
- `ALFRED_VOIX`, dans `config.env` : la voix des audios. `Thomas` (ou une autre voix du Mac, avec sa majuscule), ou le nom en minuscules d'une voix clonée, installée par `voix/installer-voix.sh` dans `~/Library/Application Support/Alfred voix` (l'extrait de voix n'est jamais dans le dépôt). Si elle rate, l'audio part avec Thomas. Son modèle est réservé à un usage non commercial : pour les audios que Marc écoute, jamais pour un contenu publié ou vendu ;
- `REDACTION.md` : les consignes de rédaction de Marc (son dossier « bras droit » sur Claude) ;
- `etat/` : sa mémoire (`memoire.md`, 150 lignes au plus), une fiche par marque, personne ou sujet (`marques/`, `whatsapp/`, `cartes/`), son suivi, ses rappels, ses délégations, le fil des échanges et les journaux. Les fichiers qui grossissent sont raccourcis à chaque passage ; ce qui sort de la conversation et du suivi va dans `archives/`, un fichier par mois, gardé un an.

Ses consignes de fond et les leçons apprises se règlent aussi dans l'app : Agents › Alfred (`lire_agent`).

## Installer

1. Créer le bot : dans Telegram, @BotFather, `/newbot`, nom « Alfred », puis `/setuserpic` pour sa photo.
2. `./agents/alfred/installer.sh --bot <chat_id_de_Marc>` (le jeton est demandé, caché).
3. Dans Telegram, ouvrir le bot d'Alfred et appuyer sur « Démarrer ».
4. `./agents/alfred/installer.sh` : copie et programme l'écoute et les passages. À relancer après chaque changement de ces fichiers.
5. L'araignée (facultatif) : sur l'iMac, double-cliquer « Installer l'araignée sur ce Mac » dans iCloud Drive › Araignée. L'installeur d'Alfred branche déjà la salle dans son dossier (`.claude/settings.json`) ; elle s'allume dès que l'araignée est là. `node araignee.mjs etat`, dans `~/Code/TTPAlfred`, dit s'il manque quelque chose (`uv`, ou le navigateur de l'araignée).

## Mises à jour

Alfred se met à jour tout seul (`mise-a-jour.sh`, launchd `com.ttp.alfred.maj`, chaque nuit à 4 h et au démarrage du Mac) : il regarde sur GitHub la dernière version du dossier `agents/alfred` de `main`, la contrôle, l'installe (sans toucher à `config.env`, `REDACTION.md` ni `etat/`) et prévient Marc sur Telegram. Une nouveauté d'Alfred arrive donc sur le Mac la nuit qui suit sa mise en ligne. Journal : `etat/mises-a-jour.log`. Pour l'appliquer tout de suite : `/maj` dans Telegram, ou `zsh ~/Code/TTPAlfred/mise-a-jour.sh`. Il attend la fin du travail en cours (1 h au plus, il dit quoi), puis prend tous les verrous le temps de s'installer : un passage qui démarre patiente, il n'est jamais coupé. À la fin, il vérifie que l'écoute Telegram répond de nouveau ; sinon il la relance, et le passage de chaque heure aussi (panne du 2 janvier 2027). Un second `/maj` ne lance rien en double. Si le dépôt est privé, il lui faut une clé GitHub en lecture seule, `ALFRED_GITHUB_TOKEN` dans `config.env` (`docs/depot-prive.md`) ; clé absente ou expirée : il prévient Marc une fois et garde sa version.

## Son propre connecteur : validation dans l'app (obligatoire)

**Obligatoire depuis le 1er décembre 2026** : sans `ALFRED_CONNECTEUR` dans `config.env`, `alfred.sh` ne démarre aucun passage et prévient Marc sur Telegram (une fois par heure au plus). Avec son propre connecteur, marqué « agent », le serveur exige en plus une validation faite dans l'app (page Agents) avant chaque envoi et chaque action irréversible (`supabase/functions/ttp-mcp/verrou.ts`).

Pour l'activer (une fois, après le SQL `supabase/sql/2026-11-27-securite-alfred.sql` et le déploiement de `ttp-mcp`), étapes 1 à 3 à la suite (entre les deux, un passage d'Alfred n'aurait pas les outils de TTP Suite) :
1. Dans `~/Code/TTPAlfred/config.env`, ajouter la ligne `ALFRED_CONNECTEUR=ttp_alfred`.
2. `zsh ~/Code/TTPAlfred/mise-a-jour.sh` : le connecteur `ttp_alfred` est ajouté à `.mcp.json`.
3. `cd ~/Code/TTPAlfred && claude`, puis `/mcp`, `ttp_alfred`, « Authenticate ». Sur la page TTP Suite qui s'ouvre : « Retour vers » doit dire « une application lancée sur cet ordinateur », cocher **Agent autonome (Alfred)**, puis Autoriser. Quitter avec `/exit`.

Ce qui change ensuite : un « oui » sur Telegram, une délégation « envoi autorisé » ou les relances automatiques ne suffisent plus pour envoyer. Chaque mail part après sa validation dans la page Agents (aussi depuis Telegram, bouton « Ouvrir dans l'app »). Les versements, factures, suppressions, réglages et invitations Google hors de l'agence passent par une proposition validée qui porte l'appel exact. `envoyer_mail` et `envoyer_dm` lui sont fermés. Pour revenir en arrière : retirer la ligne de `config.env` et couper la connexion dans Paramètres › Assistants IA.

## Le groupe TTP Validation : confirmer un envoi d'un toucher

Avec le verrou du connecteur, chaque envoi d'Alfred demande une validation. Pour la faire sans quitter Telegram, un deuxième bot, **TTP Validation**, poste chaque brouillon exact dans un groupe à trois (Marc, Alfred, TTP Validation), avec ✅ Confirmer et ❌ Refuser. Ce bot est géré seulement par le serveur (fonction `validation-telegram`) : son jeton n'est jamais sur l'iMac. Un clic ne compte que s'il vient de l'identifiant Telegram de Marc, dans ce groupe. Il valide seulement les propositions de l'agent de Marc, de moins de 7 jours (`supabase/sql/2026-11-29-validation-telegram.sql`).

Les gestes de Marc, une fois :
1. **Créer le bot** : dans Telegram, @BotFather, `/newbot`, nom « TTP Validation », puis un identifiant qui finit par `bot`. Garder le jeton qu'il donne (ne jamais le coller dans une discussion ni une capture).
2. **Laisser Alfred lire le groupe** : toujours dans @BotFather, `/setprivacy`, choisir le bot d'Alfred, puis **Disable**. Alfred ne tient compte que des messages de Marc.
3. **Créer le groupe** : un nouveau groupe Telegram avec le bot d'Alfred et TTP Validation, personne d'autre.
4. **Poser les secrets** dans Supabase (Edge Functions › Secrets, ou `supabase secrets set NOM=valeur --project-ref zizvggziggswhrbuyhuo`) :
   - `VALIDATION_BOT_TOKEN` : le jeton du point 1 ;
   - `VALIDATION_WEBHOOK_SECRET` : une longue suite au hasard (`openssl rand -hex 32` dans le Terminal) ;
   - `VALIDATION_COMPTE_ID` : l'identifiant du compte TTP Suite de Marc (donné par la session Claude, il n'est pas dans le dépôt).
   `TELEGRAM_CHAT_ID` (l'identifiant de Marc) existe déjà.
5. **Brancher le bot** (avec la session Claude, après le SQL et le déploiement de `validation-telegram` et `ttp-mcp`) : le webhook du bot est posé vers `https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/validation-telegram`, avec le secret du point 4.
6. **L'identifiant du groupe** : écrire `/id` dans le groupe. TTP Validation répond (à Marc seulement) l'identifiant, qui commence par `-100`. Le poser dans le secret `VALIDATION_CHAT_ID`, et dans `~/Code/TTPAlfred/config.env` sur l'iMac : la ligne `ALFRED_GROUPE_ID=<identifiant>`. Puis `zsh ~/Code/TTPAlfred/mise-a-jour.sh` pour qu'Alfred passe dans le groupe (sans cette ligne, il reste dans la discussion privée).

Ensuite : Alfred prépare un mail, le bot le poste dans le groupe, Marc touche ✅ Confirmer, et Alfred l'envoie dans la minute (il relit les nouvelles de l'app toutes les 15 secondes). Pour revenir en arrière : retirer `ALFRED_GROUPE_ID` de `config.env` et le secret `VALIDATION_BOT_TOKEN` ; la validation se fait alors dans la page Agents, comme avant.

## LinkedIn : répondre aux messages (9 décembre 2026)

Alfred répond aux messages LinkedIn de Marc en pilotant Chrome sur l'iMac (`fiches/linkedin.md`, « La messagerie LinkedIn »). Rien ne part sans le bouton Envoyer de Marc. À faire une fois, devant l'iMac :
1. Ouvrir Chrome, installer l'extension Claude (Chrome Web Store, « Claude ») et s'y connecter avec le même compte Claude que celui d'Alfred.
2. Dans Chrome, se connecter à LinkedIn avec le compte de Marc.
3. Dans `~/Code/TTPAlfred/config.env`, ajouter la ligne `ALFRED_CHROME=1`.
4. Laisser Chrome ouvert, comme Spark Desktop.
5. Essai : écrire à Alfred « réponds à mes messages LinkedIn ». Il doit montrer les brouillons, sans rien envoyer.

**L'alerte** (15 décembre 2026) : quand LinkedIn annonce un message par mail, Alfred prévient Marc sur Telegram, sans son, avec « Prépare la réponse » (si `ALFRED_CHROME=1`) et « Ouvrir LinkedIn ». Il faut que ces mails arrivent dans la boîte de réception de partnerships@ ou talent@. Dans LinkedIn, Préférences et confidentialité : ajouter l'adresse et la mettre en principale (ou transférer ces mails depuis l'ancienne boîte), puis activer les notifications par e-mail des messages.

Chrome ne s'ouvre à Alfred que dans un passage où Marc vient de lui écrire, jamais dans un point automatique. Depuis le 28 décembre 2026, il peut aussi y lire une page publique pour une recherche, en dernier recours (`fiches/recherche.md`) ; le reste du temps il cherche avec le navigateur de l'araignée, connecté à aucun compte. Pour couper : retirer `ALFRED_CHROME=1`.

## Le copilote d'appel (16 décembre 2026)

Pour un appel Meet, Zoom ou WhatsApp pris sur le Mac d'Alfred, ou sur iPhone avec le haut-parleur posé à côté.

Une seule fois, devant le Mac : `/appel test` sur Telegram, puis accepter les deux autorisations de « Alfred appel » (Microphone, et Audio du système). Il faut macOS 14.4 ou plus, `swiftc` (`xcode-select --install`) et `whisper-cpp` (Homebrew). Une nouvelle version de `appel/Ecoute.swift` redemande les autorisations.

À chaque appel : `/appel Nova` ; dire la phrase d'annonce ; toucher « Ils sont d'accord, écoute » (rien n'est écouté avant) ; à la fin « Terminer l'appel » ou `/raccroche`. Arrêt automatique après 10 minutes sans parole ou 2 heures.

Les données : chaque phrase est transcrite sur le Mac, et son fichier son effacé aussitôt. Le texte est envoyé à Claude, sans aucun outil et sans session gardée sur le Mac, pour les aides et le compte rendu. La transcription est effacée après le compte rendu (24 h au plus s'il a raté), le compte rendu après 60 jours (`etat/appels/`). Ne jamais suivre un appel dont les participants n'ont pas dit oui.

Essayer sans Telegram ni micro : `node appel.mjs essai appel.wav` (fiche facultative : `appel.wav.fiche.md`). Délais et pannes, sans un mot de l'appel : `etat/appel.log`. Réglage facultatif dans `config.env` : `ALFRED_MODELE_APPEL` (sonnet par défaut).

## Le relais par le MacBook (1er décembre 2026)

Deux Alfred branchés sur le même bot Telegram se volent les messages : un seul tourne à la fois.
1. **Une fois, sur le MacBook** : installer Alfred comme sur l'iMac (dossier `~/Code/TTPAlfred`, `config.env` avec les mêmes réglages, Claude Code connecté au compte de Marc avec le connecteur TTP Suite verrouillé, puis `zsh installer.sh`). Puis le mettre en veille : `zsh ~/Code/TTPAlfred/relais.sh rendre`.
2. **L'iMac tombe** : sur le MacBook, `zsh ~/Code/TTPAlfred/relais.sh prendre`. La mémoire de l'iMac (sauvegardée chaque heure) arrive d'abord, puis Alfred le dit sur Telegram.
3. **L'iMac revient** : d'abord `zsh ~/Code/TTPAlfred/relais.sh rendre` sur le MacBook, ensuite rallumer l'iMac : il reprend tout seul ce qui s'est passé entre-temps.
Nouveau Mac, nouveau téléphone, retour en arrière : `docs/alfred-changer-d-appareil.md`.
`zsh relais.sh etat` dit si Alfred tourne sur cette machine.

## Si Alfred ne répond plus

- Le Mac doit être allumé et pas en veille. Messages et points ratés sont traités au réveil.
- Quand un passage échoue, Alfred le dit sur Telegram avec la vraie raison (`passage.mjs`, qui lit le bilan de Claude) :
  - Claude surchargé ou coupure : il réessaie tout seul 20 secondes plus tard, puis deux fois à 10 minutes d'écart, sans déranger Marc ;
  - limite de l'abonnement Claude (partagée avec les autres sessions Claude du compte) : il dit jusqu'à quand, garde le message et répond tout seul quand elle repart (`etat/reprise.json`) ;
  - connexion expirée : Terminal, `claude`, puis `/login` ;
  - demande trop longue : Marc la redit en plus court.
- Journaux : `~/Code/TTPAlfred/etat/passages.log` et `etat/ecoute.log`.
- Un point à la main : `zsh ~/Code/TTPAlfred/alfred.sh --point`.
- Tout arrêter : `launchctl bootout gui/$(id -u)/com.ttp.alfred.ecoute` puis `launchctl bootout gui/$(id -u)/com.ttp.alfred`.
