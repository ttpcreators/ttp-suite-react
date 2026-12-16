# Compta : les lots

Demande de Marc (16 décembre 2026) : « un vrai truc de comptable hyper efficace et optimisé sur le
long terme et bien s'y retrouver ». Statut confirmé par Marc le même jour : **micro-entreprise, en
franchise de TVA**. Comptable et logiciel : pas encore précisés. Règles et sources :
[`compta-micro.md`](compta-micro.md). Un lot = une PR, chacun sur le « oui » de Marc.

| Lot | Contenu | État |
|---|---|---|
| 1. L'année en clair | Compta, onglet « L'année » : 12 mois, seuils, TVA à vérifier, à compléter, livre des recettes, dossier Excel pour le comptable | ✅ En ligne le 16 décembre 2026 (PR 509, `ttp-mcp` déployé) |
| 2. Factures propres | Numéro donné à l'émission (reprise de la PR 314), avoir total « AV-AAAA-NNN » pour annuler une facture émise, mentions (« EI », SIREN, nature de l'opération, jour de la prestation) et rappel de ce qui manque, mode de règlement | 🟡 Écrit le 16 décembre 2026 ; attend la fusion, les deux SQL et `ttp-mcp` (ordre dans `supabase/sql/README.md`) |
| 3. Dépenses | Justificatif en photo, catégorie, registre des achats (demandé en franchise de TVA) ; le « reste » devient un vrai résultat | ⏳ |
| 4. Clôture du mois | Liste à cocher, mois figé, calendrier des échéances (URSSAF, CFE, DAS2 si elle s'applique), déclaration à zéro | ⏳ |
| 5. Banque | Import du relevé, chaque virement relié à sa facture ou à sa dépense | ⏳ |
| 6. Facture électronique | Branchement à la plateforme agréée choisie, Factur-X | ⏳ émission obligatoire le 1er septembre 2027 |

## Facture rapide quand le créateur encaisse (à part, après le lot 2)

Décision de Marc (16 décembre 2026) : depuis une collab « Créateur encaisse », un bouton prépare **les
deux** factures. Pas encore codé.

1. **Créateur → marque**, au nom du créateur : ses mentions, son régime de TVA, son RIB, et une suite de
   numéros propre à chaque créateur, jamais celle de l'agence (BOI-TVA-DECLA-30-20-20-10, § 120 et 130).
   Accord du créateur avant la première facture, acceptation de chaque facture
   (BOI-TVA-DECLA-30-20-10-30, § 110 à 160). Sans SIREN : envoi bloqué.
2. **Agence → créateur**, la commission : existe déjà (`kind: "commission"`), reste en brouillon jusqu'au
   paiement du créateur.

Les collabs déjà facturées par l'agence ne sont ni converties ni renumérotées. À décider : qui saisit
le RIB et le régime de TVA. À voir avec un comptable : créateurs hors de France.

## À faire par Marc, hors de l'app

- **Plateforme agréée** : recevoir des factures électroniques est obligatoire depuis le
  1er septembre 2026, même en franchise. En choisir une si ce n'est pas fait.
- **TVA facturée en franchise** : faire trancher par un comptable (la déclarer, ou envoyer des
  factures rectificatives). Ne rien modifier ni annuler avant.
- **Activité déclarée** (BIC ou BNC) : la lire sur l'attestation URSSAF, puis la choisir dans « Régler ».

## Laissé de côté exprès dans le lot 2

- **Avoir partiel, et avoir sur une facture déjà payée** : il faut d'abord savoir comment traiter
  l'argent rendu (chiffre d'affaires déclaré, TVA encaissée). À trancher avec un comptable.
- **Contenu d'une facture émise** : le numéro est figé, mais ses lignes et ses montants restent
  modifiables dans l'app. Les figer est une décision de Marc.
- **Adresse de livraison** : sans objet pour des prestations de services, pas ajoutée.

## Points à vérifier avant de coder

- **Mention de franchise (lot 2)** : la TVA passe du CGI au code des impositions sur les biens et
  services. D'après les pages officielles trouvées le 16 décembre 2026, l'entrée en vigueur est reportée au
  1er janvier 2027 et « art. 293 B du CGI » reste accepté jusqu'au 31 décembre 2027. Relire Légifrance
  avant de changer le texte des factures.
- **DAS2 (lot 4)** : sommes versées à un même bénéficiaire au-delà de 2 400 € par an. À confirmer avec un
  comptable : si les reversements aux créateurs en font partie, et la date limite.
- **Seuils et taux 2027** : pas encore publiés sur service-public le 16 décembre 2026. À mettre à jour
  dans `src/lib/comptaRates.ts` en janvier.
- **Seuils d'une année passée** : l'app applique les seuils 2026 à toutes les années.

Règles qui ne bougent pas : une facture émise n'est jamais supprimée ni renumérotée ; l'app constate et
prépare, elle ne déclare rien à la place de Marc.
