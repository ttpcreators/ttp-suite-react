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
| 2. Accueil créateur | La prochaine étape en bordeaux, ses collabs, ses gains ; To-do une seule fois | À faire |
| 3. Arrivée d'un créateur | Une liste de départ : informations, Instagram, notifications, media kit, puis « Ta première collab » | À faire |
| 4. Collabs | Le gros bouton fait l'action (créer la facture, envoyer le brief) au lieu de cocher l'étape ; la liste remonte sur téléphone | À faire |
| 5. Fiche marque | Toute l'histoire d'une marque sur une page (contact, mails, devis, contrats, collabs, factures) | À faire |

À décider avec Marc au lot 2 : montrer ou non le montant d'une collab au créateur avant la facture.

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
