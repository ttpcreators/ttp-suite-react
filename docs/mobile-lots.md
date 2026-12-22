# Version téléphone : suivi des lots

État des lieux du 22 décembre 2026, en 375 × 812 : 39 pages agence et 20 pages créateur, aucun
débordement horizontal. Dix défauts relevés, corrigés par lots (une PR par lot, l'ordinateur ne
change pas).

| Lot | Contenu | État |
|---|---|---|
| 1. Socle | Titre du haut qui passait sous les icônes, cloche cachée par son nombre, interrupteurs décalés, ronds de couleur étirés | PR ouverte |
| 2. Messages | Mails : barre « Répondre… » qui peut recouvrir « Envoyer ». DM : trop de boutons au-dessus de la conversation. Clavier de l'iPhone ouvert dans une fenêtre (vu sur « Nouvelle tâche ») : « Annuler » et « Ajouter » sortent de l'écran | À faire |
| 3. Pages | Planning (nom du rendez-vous coupé en vue Jour), Briefs (marque coupée), Base créateurs (filtres étalés), To-do des freelances (champ trop étroit) | À faire |
| 4. Pages en attente | Fiche créateur (raccourcis coupés), Facturation (première facture trop bas), espace créateur | Après les PR 513, 534 et 607 |

Règles à garder :

- `IosNavBar` : le titre est centré s'il a la place, sinon il glisse vers la gauche puis se coupe.
- Zones de toucher de 44 px : posées par `src/index.css`. Un interrupteur (`role="switch"`) et un
  bouton en `size-N` gardent leur dessin ; seule leur zone invisible grandit.
