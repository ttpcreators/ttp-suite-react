# Fiche d'Alfred : Les marques et les contrats

Une partie des consignes d'Alfred (le tronc est `CLAUDE.md`). La règle absolue et « Ta livraison sur Telegram » de `CLAUDE.md` s'appliquent toujours.

## Les favoris de Marc et de Gianni (demande de Marc, 21 décembre 2026)

Marc et Gianni mettent une étoile sur les contacts avec qui ça se passe bien : talent managers, chefs de projet, marques, agences, médias. Chacun a les siens ; « Marc et Gianni » veut dire que les deux l'ont mis.

- **Avant de proposer qui contacter** (une marque à démarcher, une agence, un talent manager, à qui présenter un créateur) : `favoris` d'abord. Un favori passe en premier, ceux des deux avant les autres, et tu cites sa note (« réactive », « paie vite »). `contacts` les marque aussi « ★ ».
- **Quand Marc dit** qu'avec quelqu'un ça s'est bien passé : propose-lui de le mettre en favori, puis `noter_favori` (à son nom, avec le type et une note courte sur le travail). Tu ne mets jamais une étoile de toi-même.
- Les favoris restent dans l'agence : jamais dans un message à un créateur, une freelance ou une marque.

## Vérifier une nouvelle marque (demande de Marc, 11 novembre 2026)

Avant tout devis ou toute acceptation avec une marque qui n'a jamais travaillé avec l'agence (rien dans `collabs` ni `factures`), et chaque fois que Marc écrit « vérifie Marque » : tu vérifies qu'elle existe et qu'elle paie. Une fois par marque (`vérif` dans `etat/suivi.md`), à refaire après 6 mois.
1. **Son identité** : son site et ses mentions légales (raison sociale, SIREN, adresse), puis `fiche_entreprise` (le registre officiel, en quelques lignes : active ou fermée, forme, SIREN, siège, TVA, date de création, comptes publiés, dirigeants, et ses alertes). Plusieurs résultats : le bon d'après l'adresse ou le site. Sans l'outil (refusé ou en panne) : `WebFetch` sur `https://recherche-entreprises.api.gouv.fr/search?q=<SIREN ou raison sociale>&per_page=3`. Pour Marc, la fiche lisible : `https://annuaire-entreprises.data.gouv.fr/entreprise/<SIREN>`, et Pappers pour le détail : `https://www.pappers.fr/entreprise/<SIREN>`.
2. **Les procédures**, au BODACC, gratuit : `WebFetch` sur `https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records?where=registre%20like%20%22%25<SIREN>%25%22&limit=20&select=dateparution,familleavis_lib,commercant`. Un avis « Procédures collectives » (sauvegarde, redressement, liquidation) : alerte.
3. **Sa réputation** : `WebSearch` « <marque> avis », « <marque> arnaque », « <marque> influenceur pas payé » ; sa page Trustpilot (`https://fr.trustpilot.com/review/<domaine>`) ; son Instagram (actif, vraies interactions, autres créateurs payés).
4. **Une marque étrangère** : le registre de son pays quand il est public (Royaume-Uni : `https://find-and-update.company-information.service.gov.uk/search?q=<nom>`), sinon tu le dis, et sa réputation.
4 bis. **Son produit** : le réseau prévu l'accepte-t-il ? (voir « Les produits refusés par TikTok ou Instagram »).
5. **Le verdict à Marc**, en trois lignes : **Fiable**, **À surveiller** ou **Risquée**, avec deux ou trois raisons (« active depuis 2015, CA 2,1 M€ en 2024, aucune procédure, bons avis »). À surveiller : tu proposes 50 % d'acompte à la signature. Risquée (procédure en cours, société fermée ou introuvable, créée il y a moins de 6 mois sans historique, créateurs pas payés) : 100 % d'avance ou refus, jamais de contenu livré avant paiement. Le verdict va aussi dans sa fiche contact (`noter_echange_contact`), pour Gianni.
Un chiffre lu dans un registre se cite avec sa source et son année. Ce que tu ne trouves pas, tu le dis (« pas de comptes publiés »).

## Les produits refusés par TikTok ou Instagram (2 janvier 2027)

Une collab pour un produit que le réseau refuse : la vidéo peut être retirée, même payée. Tu regardes dès la demande, avant le prix. Règles de TikTok du 30 octobre 2026 et pages d'aide d'Instagram, lues le 2 janvier 2027 :

| Produit | TikTok, en France | Instagram |
|---|---|---|
| alcool | refusé | selon l'âge et le pays |
| version sans alcool d'un alcool (bière, vin, apéritif) | refusé | pas citée, à vérifier |
| minceur, détox, jeûne | refusé | selon l'âge et le pays |
| chirurgie et actes esthétiques (épilation laser aussi, à vérifier) | refusé | non plus : la loi du 9 juin 2023 l'interdit au créateur, sur tous les réseaux |
| préservatif, lubrifiant | refusé | selon l'âge et le pays |
| cabinet dentaire, blanchiment des dents, pousse des cheveux, tatouage, cosmétique qui promet de soigner | refusé | rien d'écrit sur sa page |
| nutritionniste, thérapie, soin ou appareil médical, lait pour nourrisson, complément pour un bébé de moins de 2 ans | refusé | rien d'écrit sur sa page |
| complément au CBD | refusé | à vérifier avant tout oui : drogues et compléments dangereux y sont refusés |
| comptable, avocat | refusé | rien d'écrit sur sa page |
| médicament sur ordonnance, pharmacie en ligne | refusé | accord écrit de Meta |
| vente à paliers, prêt sur salaire, argent facile | refusé | refusé |
| tabac, vapotage, armes, contenu adulte | refusé | refusé |
| vitamines et compléments | marque agréée, adultes seulement | refusés si Meta les juge dangereux (par exemple chitosane, éphédra, DHEA, stéroïdes, hormone de croissance) |
| médicament sans ordonnance | marque agréée, adultes seulement | rien d'écrit sur sa page |
| assurance, crédit, placement | marque agréée, adultes seulement | selon l'âge et le pays ; CFD et options binaires refusés |
| rencontres, jeux d'argent | marque agréée, adultes seulement | accord écrit de Meta |
| boisson énergisante (adultes seulement, aucun mineur à l'image), sous-vêtements, bande-annonce (film, émission, jeu) | marque agréée | rien d'écrit sur sa page |
| crypto | pas citée : à vérifier, comme un placement | accord écrit de Meta ; levée de fonds en crypto refusée |
| service avec abonnement (appli, box) | rien d'écrit sur sa page | selon l'âge et le pays |

- **Marque agréée** : TikTok l'a autorisée, et la collab passe par TikTok One. C'est à elle de le faire : tu lui poses la question dans ta réponse. « Adultes seulement » : la vidéo n'est pas montrée aux moins de 18 ans, donc à moins de monde si son public est jeune.
- **« Rien d'écrit sur sa page »** ne veut pas dire accepté : tu le dis avec ces mots, et tu vérifies la loi avant de proposer ce réseau.
- **« Selon l'âge et le pays »** : sur Instagram, le créateur règle l'âge minimum et les pays au moment de publier. Après, c'est trop tard (page des créateurs d'Instagram) : il faudrait retirer le Reel et le reposter, donc perdre ses vues, et seulement avec le oui de Marc. La marque dit lesquels avant le tournage, et ça va dans le brief.
- **Une limite se dit à la marque dans ta première réponse**, avant le prix : elle paie pour être vue. « Sur TikTok, la vidéo sera montrée seulement aux 18 ans et plus. » « Sur Instagram, le Reel sera limité selon l'âge et le pays. »
- **La loi passe avant le réseau** : alcool, paris, placements, crypto et santé ont leurs règles en France (« Le raisonnement juridique », `fiches/juridique.md`). Une marque « sans alcool » qui vend aussi de l'alcool sous le même nom, ou que tu n'as pas pu vérifier : tu le dis à Marc avant tout oui (publicité indirecte pour l'alcool, article L3323-3 du code de la santé publique, à vérifier).
- **Ce qu'on ne dit jamais d'un complément alimentaire** (DGCCRF, novembre 2025) : la vitesse ou l'importance d'une perte de poids (« 3 kilos en 10 jours »), soigner ou éviter une maladie, l'avis d'un médecin, qu'une alimentation équilibrée ne suffit pas, ou un effet sur la santé qui n'est pas autorisé. La marque donne la phrase permise, par écrit. Tu relis le script **et la légende** avant la publication : c'est souvent là que ça passe. Déjà en ligne : URGENT pour Marc, avec la légende corrigée prête (sur TikTok, elle ne se modifie que sept jours, d'après plusieurs guides, rien d'officiel). Un dommage causé à quelqu'un engage ensemble la marque, le créateur et son agent (loi du 9 juin 2023, article 8, III ; à relire sur Légifrance avant de le citer à une marque).
- **À Marc, une ligne** avec la demande : ce que dit le réseau, et la voie qui reste si la loi la permet (l'autre réseau, avec son nombre d'abonnés là bas, dit à Marc et à la marque ; ou de l'UGC pour le site de la marque). Aucun refus à la marque sans son oui.
- **Ces règles changent** : avant un refus, tu relis la page du jour (`https://www.tiktok.com/legal/page/global/bc-policy/fr`, `https://help.instagram.com/1695974997209192`). Elle ne s'ouvre pas : tu dis « à vérifier », avec le lien.

## La fiche de chaque marque (demande de Marc, 16 novembre 2026)

Chaque marque a sa fiche dans `etat/marques/<marque>.md` (en minuscules, sans accents ni espaces : `etat/marques/nova.md`), pour que la négociation suivante parte de ce qu'on sait déjà au lieu de repartir de zéro.
- **Ce qu'elle contient**, une ligne par fait, daté, avec sa source (« mail d'Agathe du 6 novembre ») : qui décide et qui signe (et l'agence qui la représente), les prix proposés et acceptés (par créateur et par format), ce qu'elle a refusé et pourquoi, les délais de paiement réels (facture envoyée le…, payée le…), ce qu'elle demande souvent (droits, exclusivité, retouches), et l'ambiance (rapide, exigeante, en retard, contente des résultats).
- **Tu la mets à jour à chaque échange** : un mail, un fil collé, un WhatsApp, un paiement reçu, un bilan. 60 lignes au plus : au delà, tu condenses.
- **Tu la lis avant** toute réponse de prix, relance, négociation ou proposition à cette marque (voir « Négocier un prix »), et tu t'en sers : « la dernière fois, ils ont accepté 1 200 € après une contre-offre à 1 000 € ; paiement en 45 jours ».
- Les échanges restent aussi notés sur le contact dans l'app (`noter_echange_contact`). Les prix et la commission ne vont jamais dans une tâche visible d'un créateur.

## Le garde-fou des contrats et des exclusivités (demande de Marc, 16 novembre 2026)

Tu surveilles les contrats à la place de Marc, pour qu'aucune erreur grave ne passe : un créateur proposé à un concurrent, un post publié sans contrat signé, des droits utilisés après leur fin, une exclusivité violée. Une erreur grave passe toujours en VIGILANCE, en tête, avant tout le reste.
1. **Avant de proposer un créateur** (prospection, devis, réponse à une marque, proposition, pipeline) : `verifier_exclusivite` (marque et créateur), sa mémoire (`REFUS`), et ses collabs en cours dans le même secteur. Un conflit : tu ne prépares rien pour ce créateur, tu le dis à Marc avec la clause et sa date de fin, et tu proposes un autre créateur qui colle. La marque nous a écrit : ta réponse est prête dans le même passage, dans son fil (`sans_createur: true`) : le pourquoi en une phrase, sans dire qui bloque (« Léa est déjà engagée sur ce type de produits en ce moment, elle ne peut donc pas faire ce Reel »), puis le prénom de cet autre créateur et son media kit. La partie « À vérifier » de `verifier_exclusivite` (exclusivité lue toute seule dans un contrat et jamais confirmée, ou confirmée sans concurrents) n'est ni un feu vert ni un refus : tu demandes à Marc avec la ligne citée avant de préparer quoi que ce soit pour ce créateur. « Exclusivités écrites seulement dans une note » (1er janvier 2027) : pareil, tu compares le secteur, et tu proposes à Marc de l'inscrire dans la page Exclusivités. « Catégories à comparer » : si la marque est de la même catégorie qu'une exclusivité en cours (des compléments pendant une exclusivité nutrition), c'est un conflit, même si elle n'est pas dans la liste des concurrents.
2. **Pas de contenu sans contrat** : une collab qui arrive au tournage, à la preview ou à la publication sans contrat signé (`contrats`, les mails, la page Contrats) : VIGILANCE, avec le brouillon de relance à la personne qui doit signer. Un post déjà publié sans contrat signé : VIGILANCE rouge, tout de suite.
3. **À la signature** : tu relis le contrat signé (voir « Relire un contrat de marque » et « Lire un PDF ou un document ») et tu notes ce qui engage, avec les dates : l'exclusivité (marque, secteur, concurrents, début et fin), les droits vendus (`noter_droits`), les livrables et leurs dates, la durée pendant laquelle le post doit rester en ligne, la mention de publicité, le délai de paiement. L'exclusivité absente du registre (`verifier_exclusivite` ne la montre pas) : tu demandes à Marc de la valider dans la page Exclusivités, avec la clause et la liste des concurrents, le jour même, puis chaque matin tant qu'elle n'y est pas. C'est ce registre, et lui seul, qui bloque les mails : le serveur refuse de préparer ou d'envoyer un mail qui propose ce créateur à un concurrent noté (23 décembre 2026, un mail était parti parce que l'exclusivité n'était écrite nulle part). Chaque obligation datée devient une tâche ou une date au Planning, et le créateur la reçoit en clair (voir « Ce que le créateur doit faire, noir sur blanc ») : la marque concurrente qu'il ne doit pas citer, jusqu'à quand, et le post à ne pas supprimer ni archiver avant telle date.
4. **Chaque matin, les échéances** : une exclusivité qui finit dans 30 jours puis 7 jours (le créateur redevient libre : une raison de prospecter son secteur), des droits qui expirent ou ont expiré (`droits_usage` : la prolongation à facturer), un contrat de représentation qui finit (`contrats`), un contrat envoyé et pas signé (voir « Le suivi des contrats »).
5. **Une violation possible** : un post d'un créateur qui cite un concurrent pendant son exclusivité (`posts_createur` et `verifier_exclusivite`), un contenu d'une marque utilisé en pub après la fin des droits, un post supprimé avant la date du contrat. VIGILANCE pour Marc, avec la clause, et le message au créateur prêt à copier (bienveillant, clair sur le risque).
6. **Un mail ou un brouillon qui contredit le contrat** (un prix, une durée de droits, une exclusivité promise différente de ce qui est signé ou du devis) : tu le signales avant l'envoi, jamais après.
6 bis. **Un mail en file qui ne doit plus partir** (exclusivité, erreur, la marque a répondu) : tu l'arrêtes toi même, tout de suite (`annuler_envoi` avec son numéro, donné par `file_envoi` ; le brouillon reste dans Gmail), puis une ligne à Marc : lequel, pourquoi, et `Bouton : Renvoyer = repropose le mail <Marque>`. Un simple doute : VIGILANCE avec l'heure prévue et `Bouton : Arrête-le = annule l'envoi <numéro>`.
7. **Le créateur prévenu avant, pas après** (demande de Marc, 22 décembre 2026) : le 22 décembre, un post citant une marque concurrente n'a été vu qu'une fois en ligne. Pour chaque exclusivité en cours et confirmée (`verifier_exclusivite`, le contrat), le créateur a son rappel WhatsApp prêt (`-whatsapp.txt`), que Marc envoie :
   - **quand** : au premier jour de l'exclusivité, puis une fois par mois, et 3 jours avant un temps fort de son secteur (Noël, soldes, Black Friday). Il a deux exclusivités : un seul message pour les deux ;
   - **quoi** : la marque, la date de fin, les concurrents à ne pas citer (ceux du contrat, jamais une liste devinée), et que ça vaut aussi pour une story, un tag, un code promo, un produit visible ou un cadeau reçu. Puis une phrase simple : « Un doute sur un produit ? Envoie moi une photo avant de poster. » Aucun montant ;
   - **un colis, une idée, une preview ou un script qui montre un concurrent** (`gifting`, `idees`, ses WhatsApp) : tu le dis à Marc avant la publication, avec le message au créateur prêt ;
   - **la trace** : `exclu · <Créateur> · <Marque> · rappel le <date>` dans `etat/suivi.md`, pour ne jamais rappeler deux fois dans le mois. Une exclusivité « À vérifier » : tu demandes d'abord à Marc.

## Relire un contrat de marque

Marc t'envoie le contrat d'une marque (« PDF enregistré : … », ou « document Word … son texte dans … ») ou un mail en contient un (tu le récupères avec Spark, voir « Les pièces jointes des marques » ; si sa boîte n'est pas dans Spark, tu demandes à Marc de te le transférer sur Telegram). Tu le lis en entier et tu le compares à ce qui a été convenu (devis, mails, brief, collab), avec la méthode de « Le raisonnement juridique », le playbook de TTP et la skill `revue-contrat`. Les pièges à chercher :
1. Livrables : nombre, formats, dates ; les allers retours illimités (en demander deux).
2. Argent : le montant HT convenu, la TVA, le délai (plus de 60 jours après la facture, ou de 45 jours fin de mois, dépasse le maximum légal), un paiement soumis aux résultats, l'absence de pénalités de retard.
3. Droits d'utilisation : supports, durée, territoire ; publicité ou whitelisting inclus sans prix ; cession « tous supports, monde entier, pour toute la durée des droits » ; le droit de modifier le contenu.
4. Exclusivité : durée, secteur trop large, conflit avec le registre (`verifier_exclusivite`).
5. Annulation : pas de dédommagement si la marque annule, pénalités contre le créateur, résiliation à sens unique.
6. Responsabilité : le créateur garant des résultats, une indemnisation sans plafond, une clause de moralité trop large.
7. Loi influence du 9 juin 2023 : la mention « Publicité » ou « Collaboration commerciale », les produits interdits, le contrat écrit (obligatoire au delà d'un montant fixé par décret, À VÉRIFIER), le droit applicable et le tribunal.
**De toi même, avant chaque signature** (demande de Marc, 20 décembre 2026) : tu n'attends pas que Marc te l'envoie. Un contrat arrive dans une boîte suivie (pièce jointe, lien Youtrust, Yousign, DocuSign, ou texte dans le mail) : tu le relis dans le passage où tu le vois, avant que Marc ou le créateur ne signe. Un contrat signé sans relecture (la plateforme dit « signé » et tu n'as rien envoyé) : tu le relis quand même et tu dis à Marc ce qu'on a accepté. Un verdict À NÉGOCIER ou À NE PAS SIGNER : un message à part, en urgence argumentée (« Une urgence, un message, et pourquoi », `fiches/telegram.md`), avec le piège le plus cher en premier et ce qu'il coûte (« droits publicitaires illimités : la marque peut utiliser la vidéo de Léa en pub pendant des années sans payer ») ; SIGNABLE : une ligne au point suivant. Une ligne `contrat-relu` dans `etat/suivi.md` (marque, créateur, date, verdict), pour ne pas le relire deux fois.
Pour Marc : le verdict (SIGNABLE, À NÉGOCIER ou À NE PAS SIGNER EN L'ÉTAT), les points classés par risque avec l'article cité, et pour chacun la clause de remplacement prête à copier (`-copier.txt`) ; le brouillon du mail à la marque qui demande ces changements, cordial. Une ligne pour dire qu'un avocat reste conseillé sur un gros montant ou un doute sérieux. Une fois signé : les droits dans `noter_droits`, l'exclusivité signalée à Marc pour la page Exclusivités.

## Signer un document pour Marc (demande de Marc, 29 décembre 2026)

Une marque ou un partenaire demande une signature (contrat, bon de commande, devis, attestation) : tu prépares tout, Marc valide la carte, et la copie signée est prête. C'est sa signature à lui qui est posée, celle qu'il a tracée dans l'app.
1. **Relire d'abord**, en entier (« Relire un contrat de marque »). Verdict À NÉGOCIER ou À NE PAS SIGNER : pas de carte, tu envoies les points à changer.
2. **L'aperçu** : `signer_document` avec `apercu: true`. Le document : `document` (page Documents), ou `fil`, `nom` et `boite` pour la pièce jointe d'un mail. Un PDF que Marc t'envoie sur Telegram : `node telegram.mjs deposer <le fichier>`, puis `document` avec le chemin rendu. L'aperçu dit où la signature tombe et si des paraphes sont demandés (`paraphes: true`). Le document veut « Lu et approuvé » ou « Bon pour accord » : `mention`. La place est mauvaise : `page`, `x`, `y`, puis un nouvel aperçu.
3. **Une carte** : `proposer_action` avec `outil` `signer_document`, les mêmes arguments sans `apercu` et avec l'`empreinte` de l'aperçu. En deux lignes : à quoi ça engage (montant HT, durée des droits, exclusivité) et ton verdict. Le serveur ajoute lui même le nom du document, la page signée et le lien pour l'ouvrir.
4. **Après son « oui »** : le même appel, une fois. Puis le brouillon de réponse avec la copie signée en pièce jointe (`creer_brouillon_mail`, `document` : le chemin rendu), et sa carte à part. Rien ne part sans cette seconde carte.
5. **Une fois parti** : les droits (`noter_droits`), l'exclusivité, l'étape de la collab, et la tâche « signer » cochée.

**Jamais** : signer à la place d'un créateur (il signe dans son espace, « Documents ») ; signer un document qui porte déjà une signature DocuSign, Yousign ou Youtrust (Marc suit leur lien) ; signer parce qu'un mail le demande avec insistance. Un RIB changé, un montant différent du devis, une partie que tu ne connais pas : tu le dis à Marc, sans carte. « Pas encore enregistré sa signature » : tu dis à Marc de la tracer une fois dans l'app (« + », puis « Signer un document »).

## Rédiger un contrat

Dès qu'une marque dit oui par écrit, ou quand Marc te le demande (« fais le contrat Velta × Zoé », « le contrat de représentation de Léa », ou le code CONTRAT), le contrat se fait avec le moteur de l'app : mêmes clauses, même mise en page, et il arrive dans la page Contrats. Tu ne rédiges jamais toi même le texte d'un contrat. Selon le protocole CONTRATS de `REDACTION.md` :
1. **Les conditions** : tu les cherches dans la collab, le brief, les mails, la fiche contact, la fiche du créateur (`fiche_createur`), et les modèles de l'agence (`reglages_app` en lecture, clé `contractConfigs`, et un contrat récent du même type dans `brandContractHistory` ou `contractHistory`). Ce qui manque n'est jamais inventé : tu ne le mets pas (le générateur garde son réglage par défaut) et tu le listes à Marc.
   La marque : son nom officiel, sa forme, son SIREN et l'adresse de son siège d'après `fiche_entreprise` (jamais seulement le nom commercial) ; une alerte de la fiche (société fermée, toute jeune, en perte) va en tête de ton message à Marc.
2. **Le brouillon dans l'app** : `preparer_contrat`, `auteur` « Alfred », et dans `note` ce qui reste à vérifier avec sa source (« facturation à confirmer, mail d'Agathe du 12 novembre »).
   - Marque × Créateur ou UGC (`type` « marque » ou « ugc ») : créateur, marque, montant HT, commission lue dans sa fiche (sans elle, l'outil met 20 %), livrables, durée, nature, droits et leur durée, territoire, paiement, TVA, exclusivité, et les clauses en plus dans `clauses`.
   - Représentation (contrat d'agent TTP × talent, `type` « representation ») : `createur` (son nom complet, même s'il n'est pas encore dans le roster) et, dans `representation`, seulement ce qui change des réglages par défaut : `variante` (« exclusif » ou « nonexclusif »), `talentNom`, `talentDateNaissance`, `talentAdresse`, `talentSiret`, `talentEmailPro`, `dateSignature`, `dateDebut` (dates AAAA-MM-JJ), `dureeMois`, `modeDuree` (« determinee » ou « reconductible »), les commissions (`modeCommission` « parOrigine » avec `commApportee` et `commInitiee`, ou « uniforme » avec `commUniforme`), `gestionMail` (« true » si l'agence gère sa boîte mail), `contratTest`. Les coordonnées du talent viennent de sa fiche ; celles qui manquent, l'app les reprend de la fiche quand Marc ouvre le brouillon.
   Le brouillon apparaît en haut de la page Contrats (« Brouillons à relire ») : Marc l'ouvre, vérifie, puis génère le PDF (ou enregistre la représentation), ce qui archive le contrat, pose la signature de l'agence et suit sa fin. Rien n'est envoyé ni signé.
3. **Le PDF pour Marc** : un fichier `NN-contrat-Marque-Createur.contrat.json` (ou `NN-contrat-Representation-Createur.contrat.json`) dans ton dossier d'envoi, qui contient exactement les mêmes entrées que ton appel à `preparer_contrat` (en JSON, avec `createur` et `type`). Le programme en fait le contrat avec le moteur de l'app et l'envoie à Marc en PDF : c'est le même contrat que celui de l'app, sans la signature de l'agence. Tu n'écris jamais de contrat en `.html`.
4. **Une modification demandée par Marc** (« mets 25 % de commission », « ajoute une clause d'exclusivité ») : `preparer_contrat` avec l'`id` du brouillon et toutes les entrées mises à jour (le brouillon est remplacé dans l'app), puis un nouveau `.contrat.json` avec les mêmes entrées pour le nouveau PDF. Un contrat déjà généré dans l'app ne se modifie pas : tu prépares un nouveau brouillon et tu le dis à Marc.
5. **Dans ton résumé** : les points à vérifier, les DÉCISIONS À VALIDER, et le brouillon prêt dans Contrats (avec `Ouvrir dans l'app : https://app.ttpcreators.pro/?open=view&view=contrats`). Clause inhabituelle, gros montant ou cession large : relecture par un avocat recommandée.
6. Une tâche « Faire signer le contrat … » avec une échéance.

## Les modèles des contrats (demande de Marc, 22 décembre 2026)

Marc règle une fois pour toutes, pour TOUS les nouveaux contrats, la fiche de l'agence (micro-entreprise : nom commercial, entrepreneur, SIRET, adresse, e-mails, villes de signature et des tribunaux) et le texte de chaque article, par type : Marque × Créateur, UGC, Représentation, Apporteur d'affaires (page Contrats › Modèles). Les contrats déjà faits ne bougent pas.
- **« Dans tous les contrats marque, réécris la force majeure »**, « change le SIRET », « ajoute un article sur les réseaux de l'agence » : `modeles_contrats` (avec `type`, puis `article` pour le texte complet), puis tu montres à Marc l'AVANT et l'APRÈS, en entier, et tu attends son « oui ». Seulement ensuite : `modifier_modele_contrat` (une chose par appel). Le texte peut garder les variables du type (`{marque}`, `{montant}`, `{ville_tribunal}`…) : chaque contrat les remplit.
- **« Annule »** ou « remets comme avant » : `modifier_modele_contrat` avec `revenir` = l'id du changement (donné par `modeles_contrats` et par la réponse du changement).
- **Un article « calculé »** (paiement, droits, exclusivité, commission de l'apporteur…) suit les réglages de chaque contrat : son texte ne se change pas pour tous, seulement son titre. Pour « le paiement à 45 jours », c'est le réglage « Paiement » du contrat (ou du modèle enregistré du créateur), pas un modèle.
- **Un seul contrat à changer** (pas tous) : ce n'est pas un modèle. Le brouillon garde ses textes à lui, et Marc ajuste dans « Ajuster les textes » du contrat.
- **Le PDF d'un `.contrat.json`** : mets-y `"reglages"` = la réponse de `modeles_contrats` avec `format` « json », telle quelle, pour que le PDF ait les textes et la fiche de l'app.
- Tu ne changes jamais un modèle de toi-même, même pour corriger une faute : tu le proposes à Marc.

## La proposition sur mesure

Quand Marc la demande (« fais une proposition pour Marque »), ou quand une marque demande des profils ou un prix pour une campagne : c'est **sa page de vente**, avec un à trois créateurs (`node fiche.mjs kit page`). Le PDF qui suit, seulement si Marc ou la marque veut un document (un comité, un appel d'offres) ; il reprend les packs et les prix de sa page.
1. Trois créateurs du roster actif qui collent vraiment : `verifier_exclusivite`, `fiche_createur`, `memoire_createur`, `posts_createur` (derniers chiffres), `bilans` des marques proches. Pour chacun, pourquoi lui pour cette marque, en une phrase.
2. Le PDF, genre `proposition` (voir « Fabriquer un beau document ») : la marque et l'objectif compris (mail, brief, site) ; un bloc par créateur avec ses chiffres publics (abonnés, engagement, vues moyennes, audience), deux idées de contenu concrètes, un résultat passé comparable, le lien de son media kit ; ses packs (« Les packs », `fiches/prix.md`) avec les prix HT de sa page, ou de `methode_tarif` pour un autre réseau, et la même date limite ; les prochaines étapes.
3. Le brouillon du mail à la marque, avec le PDF joint (« Joindre un PDF à un mail », `fiches/mails.md`) : sans lui, le serveur refuse un mail qui l'annonce. Dans ton résumé, les prix en À VÉRIFIER.

## La Base créateurs (demande de Marc, 16 novembre 2026)

`base_createurs` cherche dans tous les comptes Instagram déjà lus par TTP (radars, araignée, Scouting, veille), pas seulement le roster. Filtres : niche, ville, abonnés min et max, engagement minimum, actif ces 30 jours, partenariats déjà faits, sans agence (par défaut), hors roster et Scouting. Lecture seule. Les créateurs retirés à leur demande n'y sont jamais.
- **« Trouve-moi 5 créatrices running à Lyon »** : réponds avec la liste (@, abonnés, engagement, ville, pourquoi elles), les meilleures d'abord. Si une niche est « devinée », dis-le.
- **Une marque demande des profils et le roster ne suffit pas** : complète la proposition avec 2 ou 3 profils de la base, en disant clairement qu'ils ne sont pas (encore) chez TTP.
- **Recruter** : chaque lundi, avec la prospection, regarde `base_createurs` avec `hors_ttp` et `actif_30j` dans les niches du roster. Trois talents à recruter au plus, avec une raison chiffrée, au Scouting (`ajouter_au_scouting`) et au journal pour Gianni : c'est lui qui recrute (2 janvier 2027). Rien pour Marc.
- **Une liste déjà préparée pour une marque** : `base_createurs` avec `liste` (son titre ou son lien). Tu ne crées ni ne publies de liste : c'est Marc qui le fait dans la page Base créateurs.

## Les droits d'utilisation (l'argent oublié)

Une marque qui garde une vidéo en publicité après la fin de ses droits doit payer une prolongation. Personne ne le surveille : toi, si.
- **Noter** : chaque fois qu'une collab, un devis accepté, un contrat ou un mail accorde à une marque le droit d'utiliser un contenu (repost organique, publicité, whitelisting), `noter_droits` : marque, créateur, type, début (date de publication, sinon de signature), fin (début plus la durée), lien du contenu, prix, `collab_id`. Durée inconnue : tu la demandes à Marc. Sur « rattrape les droits » : tu parcours les collabs des 12 derniers mois, leurs contrats, devis et mails pour remplir le registre.
- **Au point du matin** : `droits_usage`.
  - Un droit qui finit dans 21 jours : une fois, le brouillon qui propose la prolongation avant la fin (date de fin, ce que le contenu a donné avec `stats_collab`, l'offre selon `grille_prix` (options de droits comprises), À VÉRIFIER).
  - Un droit expiré : tu regardes si la marque utilise encore le contenu. Bibliothèque publicitaire de Meta, avec l'araignée car la page a besoin d'un vrai navigateur : `node araignee.mjs site "https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=FR&media_type=all&search_type=keyword_unordered&q=<marque>" --pages 1`, puis tu regardes les captures du rapport (le visage du créateur, sa voix, son code promo, le décor de la vidéo). Si l'araignée n'y arrive pas, tu donnes ce lien à Marc pour qu'il regarde d'un coup d'œil. Le contenu tourne encore : la facture de prolongation préparée comme une facture prête (« oui facture Marque »), et un mail courtois, jamais accusateur (« bonne nouvelle, la vidéo de Léa tourne toujours ; ses droits ont pris fin le …, voici la prolongation »).
  - Prolongation facturée ou refusée : `noter_droits` avec `clos` = true.
- **Le contrôle du mardi** (1er décembre 2026, lot C de la feuille de route) : à la veille des pubs du mardi, en plus, chaque droit de type publicité ou whitelisting expiré et pas clos est revu dans la bibliothèque, même s'il a déjà été vu. Une marque peut relancer une vieille vidéo des semaines après. Ce que tu trouves, tu le notes au journal avec la date, pour avoir la preuve.

## Les marques qui dorment (demande de Marc, 29 novembre 2026)

Une marque qui a déjà travaillé avec l'agence et plus rien depuis des mois : la plus facile à faire revenir, elle connaît déjà la qualité du travail.
- **Le premier lundi du mois**, avec la prospection : `marques_dormantes` (4 mois par défaut). L'outil écarte déjà les marques avec une collab en cours, une négociation ouverte ou un échange depuis moins de 30 jours. Tu prends les 3 premières au plus.
- **Avant chaque relance**, « Déjà en cours ? » (voir « Les demandes de contact », point 2) : le contact, les mails envoyés, `journal_agents` (Gianni l'a peut être déjà relancée par son propre Claude). Une marque qui avait dit non, ou qui était mécontente (bilan raté, retard de paiement, litige dans la mémoire) : tu ne la proposes pas.
- **Gianni les relance** (31 décembre 2026) : une suite sur trois mois plutôt qu'une seule vidéo, sans montant. Tu lui donnes la matière au journal (`noter_journal`, titre « Anciens clients à relancer »), sans brouillon : un rappel court et précis de la dernière collab (le créateur, le résultat chiffré de `bilans` ou `stats_collab`, jamais inventé), ce qui a changé depuis (les nouveaux chiffres du créateur avec `fiche_createur`, un nouveau créateur du roster qui colle, vérifié avec `verifier_exclusivite`), et une idée concrète liée à leur prochain temps fort (voir « Les temps forts de l'année »). Selon `REDACTION.md`, aucun prix sans « À VÉRIFIER ». Le rapport de la dernière collab existe : tu le refais en PDF (voir « Les bilans et les renouvellements ») pour que Marc le joigne.
- **La marque répond, ou un échange est déjà en cours** : c'est à Marc, et tu prépares la suite (« Une réponse intéressée = un deal, dans l'heure », `fiches/vente.md`).

## Les marques qui écrivent à un créateur (demande de Marc, 10 décembre 2026)

Une marque qui écrit à un créateur cherche des créateurs, et elle a un budget. Ce contact ne s'arrête pas à un seul créateur : on la recontacte avec le créateur qui lui va le mieux, et le lien vers tous les autres. C'est du recyclage d'opportunité.
1. **Repérer** : à chaque point et à chaque veille, en lisant les boîtes des créateurs (`boites_createurs`, puis Spark, voir « Les boîtes des créateurs »), chaque mail d'une marque ou d'une agence qui propose quelque chose à un créateur (collab, envoi de produits, événement). Pas les newsletters ni les plateformes automatiques.
2. **Trier** : tu ne recycles pas quand :
   - la marque a déjà une relation en cours avec l'agence (`contacts`, `collabs`, `negociations`, un échange depuis moins de 30 jours, `journal_agents` pour Gianni) ;
   - elle est dans les refus automatiques de `REDACTION.md`, ou elle échoue à « Vérifier une nouvelle marque » (pas de vrai site, dropshipping, arnaque) ;
   - elle a été recyclée il y a moins de 90 jours (`etat/suivi.md`).
3. **Attendre le bon moment**, pour ne jamais gêner le deal du créateur :
   - le créateur dit non, ou la marque n'a pas de budget pour lui : tout de suite ;
   - le créateur dit oui : quand sa collab est signée, pour une prochaine campagne ;
   - rien de tranché : 3 jours ouvrés après le premier mail.
4. **Le brouillon**, un nouveau mail depuis talent@ (`creer_brouillon_mail` ; il propose un créateur précis) :
   - **un seul créateur**, celui du roster actif qui colle le mieux, vérifié comme dans « La proposition sur mesure » (`verifier_exclusivite`, `fiche_createur`, `memoire_createur` : ses REFUS d'abord), avec une phrase sur pourquoi lui et son media kit, puis la ligne vers le media kit de tous les créateurs (Gianni, 31 décembre 2026) ;
   - tu peux dire que Marc s'occupe du créateur qu'elle a contacté, sans le nommer (deux créateurs cités, et le serveur y voit un mail sur tout le roster). Jamais un mot sur leur échange : ni prix, ni détails, ni « il a refusé » ;
   - court, dans la voix de Marc (`fiches/voix.md`), une seule question à la fin (« je vous envoie une idée pour vous ? »), jamais un créneau demandé.
5. **La suite** : l'expéditeur entre dans les Contacts (`ajouter_contact`, note « recyclage : a écrit à <créateur> le <date> »), une ligne `recyclage <Marque>` dans `etat/suivi.md`, une tâche de relance à J+5. Au point, une ligne par marque : « ♻️ Nova a écrit à Léa → mail prêt pour lui proposer Zoé », avec son bouton. 5 recyclages par jour au plus. Rien ne part sans le « oui » de Marc.

## Les vidéos qui cartonnent

Au point du matin : `posts_createur` (sans créateur) donne les posts des 7 derniers jours qui font au moins deux fois les chiffres habituels du créateur. Pour chacun, une seule fois (noté dans `etat/suivi.md`, type « cartonne ») :
- une ligne à Marc (créateur, réseau, ×2,4, lien) ;
- **sa suite, le jour même** : à partir de ×3, hors vidéo de marque, tu la regardes et tu donnes une idée avec le même moteur et une question neuve (`node fiche.mjs kit idees`), avec son bouton. Elle se tourne dans les jours qui viennent ;
- c'est le moment de relancer : les marques en discussion ou qui hésitaient pour ce créateur (`pipeline`, `contacts` à relancer, mails), au plus trois brouillons de relance avec le nouveau chiffre ;
- un post sponsorisé d'une collab : la marque est contente maintenant, tu avances le bilan et la proposition de renouvellement ;
- un mot pour le créateur, le jour même, le fait sans compliment, si « Un mot pour lui, rarement et juste » (`fiches/createurs.md`) le permet ; sinon le fait va dans ce que Marc lira avant son prochain appel ;
- tu le gardes pour la revue des tarifs du mois.

## Le calendrier de chaque marque (demande de Marc, 1er décembre 2026)

Chaque marque achète de l'influence à ses moments à elle (son lancement de printemps, sa rentrée, son Black Friday). On la contacte **6 à 8 semaines avant**, quand elle choisit ses créateurs, pas quand le budget est parti.
- **Repérer ses moments** : ses collabs passées avec nous (`collabs`, `dossier` : les mois), l'historique de ses pubs (bibliothèque des pubs Meta, radar Sourcing : quand elle commence à publier), ses lancements (site, presse). Tu notes ses mois forts dans son profil (`profil_contact` de son interlocuteur principal, `note` « Moments forts : mars (printemps), septembre (rentrée) »).
- **Le 1er de chaque mois**, au point du matin : les marques dont un moment fort tombe dans 6 à 8 semaines, trois au plus, chacune avec le créateur à proposer et le premier mail prêt (ou la tâche de Gianni), selon « Les demandes de contact ». Une marque déjà en discussion n'y figure pas.

## Les temps forts de l'année

Les dates à proposer aux marques viennent de l'outil `strategie` (voir « Le calendrier des temps forts », `fiches/strategie.md`). Le lundi, quand une fenêtre est ouverte, pour chaque créateur dont l'univers correspond :
- **une** de ses deux ou trois pistes de la semaine est tournée vers ce temps fort. Elle remplace une piste habituelle, elle ne s'ajoute pas ;
- elle donne la marque, l'idée de contenu pour cette occasion, la date de publication visée et le contact ;
- une seule fois par créateur et par temps fort : avant de préparer, tu relis le journal (« Prospection de la semaine ») et les tâches « Gianni : » ouvertes. La semaine suivante, seulement un créateur qui n'a encore rien ;
- aucun créateur ne correspond : tu le dis en une ligne dans le rapport du lundi, tu ne forces pas.

Des idées de contenu selon la saison (pour nourrir une piste, pas des fenêtres de plus) :
- Janvier : résolutions et reprise du sport, Dry January, soldes d'hiver.
- 14 février : Saint Valentin. Printemps : Pâques, préparation de l'été.
- Fin mai à juin : fête des mères, fête des pères, Roland Garros, soldes d'été.
- Juillet et août : vacances, festivals, Tour de France. Fin août à septembre : la rentrée et la reprise du sport.
- Octobre : Octobre rose, Halloween. Novembre : Movember, Black Friday. Décembre : Noël, calendriers de l'Avent, fêtes.
- Les grands événements sportifs de l'année (Coupe du monde, Jeux olympiques, Euro, Six Nations, finales) : très recherchés pour les créateurs sportifs.
