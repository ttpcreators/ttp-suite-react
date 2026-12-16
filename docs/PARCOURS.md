# Parcours agence et créateur

Direction et lot 1 validés par Marc le 16 décembre 2026. But : signer plus, livrer à l'heure et
encaisser plus tôt. La charte reste celle de [`STYLE-B.md`](STYLE-B.md).

## La direction

- Une phrase en haut de page : l'important en noir, le reste en gris. Pas d'ornement.
- Dessous, des listes : une ligne, un verbe. Seule la première ligne à faire a le bouton bleu.
- Le bordeaux TTP (`--brand`), en aplat, est réservé à la prochaine étape du créateur (lot 2).
- La barre de gauche, la barre du bas, Inter et les boutons bleus ne changent pas.

## Les lots

Chaque lot : une PR, des captures téléphone et ordinateur, puis le « oui » de Marc avant le suivant.

| Lot | Ce qui change | État |
|---|---|---|
| 1. Aujourd'hui | Marques à relancer en premier, « Du contact au paiement », signé du mois face à la cible | Fait, PR du 16 décembre 2026 |
| 2. Accueil créateur | La prochaine étape en bordeaux, ses collabs, ses gains ; To-do une seule fois | Fait, PR du 16 décembre 2026 |
| 3. Arrivée d'un créateur | Une liste de départ : informations, Instagram, notifications, media kit, puis « Ta première collab » | Fait, PR du 16 décembre 2026 |
| 4. Collabs | Le gros bouton fait l'action (créer la facture, envoyer le brief) au lieu de cocher l'étape ; la liste remonte sur téléphone | À faire |
| 5. Fiche marque | Toute l'histoire d'une marque sur une page (contact, mails, devis, contrats, collabs, factures) | À faire |

Décidé par Marc le 16 décembre 2026 : le créateur voit **sa part** (commission déduite) d'une collab
signée, avant la facture. Jamais le cachet brut, jamais pendant une négociation.

## Lot 1 : comment ça marche

- Règles : `src/lib/marquesDuJour.ts` (pur, testé). Aucune règle nouvelle : devis à J+2, J+5 et
  J+10 (`devisPlus.ts`), relances de prospection dues (`sequencesDuJour.ts`), marque contactée ou en
  négociation sans mouvement depuis 14 jours (`prospectMouvement.ts`). Une marque n'apparaît
  qu'une fois.
- Lectures : `src/lib/useMarquesDuJour.ts`, en mémoire seulement.
- « Relancer » : un devis ouvre Facturation › Devis, une relance de prospection ouvre À contacter,
  une marque immobile ouvre un nouveau mail (rien ne part sans « Envoyer »).
- Signé du mois : même calcul que la page Objectifs (`resultatsMois`).
- Un membre qui n'est pas fondateur ne voit ni les devis ni les montants de factures.
- Retirés de la page : les trois grands chiffres, les filtres, les icônes de ligne, « Tout
  parcourir » et les cartes Collabs, Argent et Alfred.

Captures avant et après (noms et montants inventés) : [téléphone](captures/parcours-lot1-telephone.png),
[ordinateur](captures/parcours-lot1-ordinateur.png).

## Lot 2 : comment ça marche

- Règles : `src/lib/creatorAccueil.ts` (pur, testé). Écran : `src/components/creator-accueil.tsx`,
  branché dans `src/views/CreatorSpace.tsx`. Français et anglais.
- Une seule liste : la prochaine étape (`creatorNextStep.ts`, ordre inchangé), puis ce qui attend
  (messages de marques, mot de l'agence, brief à lire), puis la suite. Rien n'est répété.
- « Envoyer mon contenu » ouvre le choix du fichier si le brief est lu ; sinon le bouton ouvre le
  brief. Le titre de la carte ouvre toujours le détail.
- « Ta part » : cachet moins la commission de sa fiche, de l'étape 2 jusqu'à la facture ; ensuite le
  montant est dans « Tes gains ». Rien pour un gifting, une affiliation (même avec un fixe) ou un
  cachet illisible. Dans l'aperçu de l'agence, seuls les fondateurs la voient.
- Aucun droit changé : la règle de lecture des collabs donnait déjà au créateur ses propres lignes,
  cachet compris.
- Retirés de l'accueil : favoris (restent en haut du menu, sur ordinateur), chiffres clés, courbe
  d'abonnés, « À retenir », rendez-vous au-delà de 7 jours, dernière facture, media kit, « Mes
  tâches », « Mes briefs » et le globe. Les cartes Notifications et Instagram passent sous la liste.

Captures avant et après (noms et montants inventés) : [téléphone](captures/parcours-lot2-telephone.png),
[ordinateur](captures/parcours-lot2-ordinateur.png).

## Lot 3 : comment ça marche

- Règles : `src/lib/creatorDemarrage.ts` (pur, testé). Écran : `src/components/creator-demarrage.tsx`,
  branché dans `src/views/CreatorSpace.tsx`. Français et anglais.
- Qui la voit : un créateur sans aucune collab (une négociation perdue ne compte pas), aucun brief et
  aucune facture. Si une de ces lectures échoue, il garde l'accueil normal.
- Les cases se cochent d'après ses données, jamais à la main :
  - informations : téléphone et adresse ; le SIREN est demandé mais peut attendre (décidé par Marc) ;
  - Instagram : compte connecté. Échec côté Meta ou agence : « Ton agence s'en occupe », l'étape n'est
    plus à faire. Autre échec : l'étape passe après les autres, avec « Réessayer » ;
  - notifications : actives sur cet appareil. L'étape n'apparaît pas si elles sont impossibles, coupées
    exprès, ou dans l'aperçu de l'agence. iPhone dans Safari : « Installer » montre les deux gestes ;
  - media kit : page en ligne. Rien à faire pour lui.
- « Compléter » n'écrit que les champs vides qu'il vient de remplir, dans sa propre fiche. Aucun droit changé.
- La carte bordeaux : ce qui presse (en retard ou d'ici 2 jours), puis la liste, puis le reste, puis
  « Partage ton media kit ». Les stats du mois attendent qu'il ait essayé de connecter son Instagram.
- Les cartes Notifications et Instagram du lot 2 restent pour les créateurs qui ont déjà eu une collab.

Captures (données inventées) : [téléphone](captures/parcours-lot3-telephone.png),
[ordinateur](captures/parcours-lot3-ordinateur.png).
