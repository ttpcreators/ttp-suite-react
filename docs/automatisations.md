# Automatiser l'agence : où on en est

Demandes de Marc du 16 décembre 2026. Un lot = une PR, avec ses tests et son « oui ».
Légende : ✅ en ligne · 🟡 prêt, en attente d'un « oui » · ⏳ à faire · ⏸️ mis de côté par Marc.

## La règle des messages (validée par Marc le 16 décembre 2026)

| Message | À qui | Canal | Sans clic ? |
|---|---|---|---|
| Contenu à rendre : J-3 (nouveau), J-1 et J (en ligne depuis le 30 novembre) | Créateur | Notification de l'app | Oui |
| « Rien reçu », le matin du jour J (nouveau) | Agence | Résumé de 8 h et tâche interne | Oui |
| Rappel à un créateur sans notifications | Créateur | WhatsApp, texte préparé par Alfred | Non |
| Prix, devis, contrat, facture, message à une marque | Marque | Mail | Jamais |

- Au plus un rappel par créateur et par jour. Il peut les couper dans ses réglages.
- Dès que le contenu est déposé dans l'app, les rappels s'arrêtent.
- Les modèles validés une fois pour toutes (idée 19 de la feuille de route) restent à part : rien n'est
  activé sans l'accord de Marc.

## Les demandes

| Demande | Ce qui existe | Ce qui manque | Lot | État |
|---|---|---|---|---|
| Rappels de livraison | Notification à J-1 et J (`_shared/rappelsCreateurs.ts`) ; même chose pour la date de publication d'une collab une fois le contenu validé ; tâche « Relancer » après 14 jours sans mouvement (`relanceFigees.ts`) ; textes WhatsApp à J-2 et J préparés par Alfred, d'après la date de publication | Rappel à J-3 ; arrêt quand le contenu est déposé ; alerte à l'agence si rien n'est arrivé ; WhatsApp seulement sans notification : tout est dans le lot 1 ci-dessous | 1 | ✅ |
| Calendrier des temps forts | Une seule liste (`_shared/tempsForts.ts`), lue par l'app et par Alfred ; prospection du lundi ; « À anticiper » dans l'app | Tout est dans le lot 2 ci-dessous | 2 | ✅ |
| Contrôle avant l'envoi à la marque | Relecture par Alfred d'un contenu reçu sur WhatsApp (`talents.md`) ; mention vérifiée après publication (`_shared/conformite.ts`) ; check-list loi influence cochée à la main (`src/lib/conformite.ts`) ; mentions obligatoires dans le résumé du brief | Contrôle de la légende avant l'envoi, dans l'app, face au brief : mention, @, code promo, consignes. La mention dans la vidéo se vérifie à l'œil ou par Alfred | 3 | ⏳ |
| Du « oui » au lancement | « Créer la collab » préremplie depuis un devis accepté (`quotes.ts`) ; facture d'acompte ; brouillons de contrat et de brief par Alfred ; une tâche à chaque étape franchie | Un seul geste qui prépare collab, contrat, brief, dates et tâches, montré avant d'être créé ; aucun doublon si un morceau existe déjà ; rien de visible par le créateur avant l'accord | 4 | ⏳ |
| De la publication au paiement | Posts repérés par `ig-sync`, `tt-sync`, `yt-sync` ; étape avancée quand le créateur donne son lien ; stats à 7 jours ; bilan prérempli (`campaignRecap.ts`) ; facture préparée par Alfred sur un « oui » | Un post repéré devient la preuve sans ressaisie ; bilan en brouillon à J+7 | 5a | ⏳ |
| | | Facture en brouillon : après la fusion de la PR 513 (numéro à l'émission) | 5b | ⏳ |
| Du mail au devis | Mail reçu : tâche créée (`gmail-poll/tasks.ts`) et Alfred réveillé ; score de la demande, exclusivité (`verifier_exclusivite`), prix conseillé, brouillon de réponse, `preparer_devis` | Un dossier unique à valider : créateur proposé, exclusivité, dates, devis et réponse ensemble ; vérification des dates du créateur faite à chaque fois | 6 | ⏳ |
| Les bons moments | Veille web du lundi (lancements), veille des pubs du mardi, calendrier de chaque marque, anniversaire de signature | Ouvertures de boutique et courses à venir ; une source et une date vérifiées pour chaque piste ; le message du créateur qui correspond | 7 | ⏳ |

La banque viendra avec la compta (`compta-lots.md`).

## Lot 1 : rappels de livraison

- Date suivie : l'échéance du brief. Sans échéance, aucun rappel.
- J-3 passe après les rappels qui n'ont qu'un seul jour (stats à 7 jours, brief pas lu).
- « Déposé » : un contenu envoyé ou signalé depuis l'espace du créateur (`contenuDejaEnvoye`). Un contenu
  reçu par WhatsApp ou par mail n'est pas vu : il faut cocher la tâche et avancer la collab.
- Alerte : `_shared/livraisons.ts` et `livraisonsDb.ts`, appelés par `daily-digest`. Une tâche
  « Contenu attendu » par échéance, jamais en plus d'une tâche « Relancer » de la même collab. Elle se
  coche toute seule quand le contenu arrive. Réglage « Contenus attendus » pour la ligne du résumé.
- Alfred : `messages_createurs_du_jour` ajoute « contenu à rendre » pour un créateur sans notifications.
  Ses rappels de publication (J-2 et J : mention, code, lien) ne changent pas.
- En ligne le 16 décembre 2026 (PR 514) : `daily-digest` et `ttp-mcp` déployés, pas de SQL. Reste à
  vérifier au premier passage de 8 h : `livraisons` sans `arret` dans la réponse.

## Lot 2 : calendrier des temps forts

- Liste validée par Marc le 16 décembre 2026. On propose de 56 à 42 jours avant la date.
- Dans l'app : une ligne dans « À anticiper » (page Aujourd'hui), de 7 jours avant l'ouverture de la
  fenêtre à sa fermeture. Pas de nouvelle notification.
- Alfred : l'outil `strategie` donne les fenêtres ouvertes et la suivante. Le lundi, une des deux ou
  trois pistes de chaque créateur qui correspond est pour ce temps fort. Elle ne s'ajoute pas.
- **À faire chaque année** : relever les dates des courses, de l'été et de la rentrée dans
  `DATES_RELEVEES`. Sans date, les courses affichent « date à vérifier ». Le 4 avril 2027 du marathon
  vient de la presse : à confirmer sur le site officiel.
- En ligne le 16 décembre 2026 (PR 522, `ttp-mcp` déployé). À regarder : la prospection d'Alfred du
  lundi 21 décembre, première dans la fenêtre de la Saint-Valentin.

## Pourquoi cet ordre

- Lot 1 d'abord : presque tout existe, et il corrige un rappel inutile.
- Le calendrier passe en deuxième : petit lot, et la fenêtre de la Saint-Valentin (6 à 8 semaines
  avant) va du 20 décembre au 3 janvier, alors que la liste du code l'arrête le 15 décembre.
- La facture attend la PR 513. Les lots 6 et 7 touchent les consignes d'Alfred : voir avec sa session.

## À savoir avant de coder

- Lots 1, 4, 5 et 6 : un déploiement de fonction, peut-être du SQL. Chacun a son propre « oui ».
- Lot 3 : relire la loi du 9 juin 2023, ses modifications et le décret sur le contrat écrit dans les
  sources officielles avant d'écrire une règle.
- Les écrans du créateur, Collabs et la fiche marque appartiennent au chantier
  [`PARCOURS.md`](PARCOURS.md) : ici, on fait la logique et on s'accorde avant de toucher à un écran.
