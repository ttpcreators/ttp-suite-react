# Spec : une validation encore plus fluide

**Branche** : `001-validation-fluide` (à créer au moment du code)
**Créée** : 2026-12-05
**Statut** : brouillon, à valider par Marc
**Demande** : « Utilise Spec Kit pour les modifs que je veux faire à Alfred. » Suite des boutons du 5 décembre 2026 (deux boutons WhatsApp, Tout envoyer, Modifier dans TTP Validation).

Déjà en place, donc hors de cette spec : le carnet des engagements (les promesses deviennent des tâches), l'examen du dimanche, l'apprentissage par les corrections, la lecture des réponses citées sur WhatsApp.

## Histoires (par priorité)

### Histoire 1 : Modifier et Tout envoyer aussi pour les textes WhatsApp (P1)

Marc reçoit souvent plusieurs textes WhatsApp d'un coup, au point du soir. Aujourd'hui, il doit toucher Envoyer sous chacun, et pour en corriger un, il écrit sa correction à Alfred sans bouton.

**Pourquoi d'abord** : c'est le même geste que pour les mails, qu'il vient de demander. Ça lui fait gagner le plus de touchers chaque jour.

**Test indépendant** : Alfred dépose trois textes WhatsApp que le pont peut envoyer. Marc voit Tout envoyer, le touche une fois, et les trois partent.

**Scénarios** :
1. **Étant donné** deux textes WhatsApp ou plus prêts à partir par le pont dans le même passage, **quand** Marc les reçoit, **alors** le dernier porte aussi « Tout envoyer (N) ».
2. **Étant donné** ce bouton, **quand** Marc le touche, **alors** chaque texte part par le pont, un par un, avec les mêmes contrôles qu'un envoi seul. Chaque bouton touché devient ✅, sans aucun message.
3. **Étant donné** un texte WhatsApp, **quand** Marc touche Modifier, **alors** Alfred lui demande ses consignes en réponse et refait le texte. Le nouveau texte arrive à la place de l'ancien, et l'ancien ne peut plus partir.
4. **Étant donné** un texte que le pont refuse (trop vieux, contact hors liste), **quand** Tout envoyer passe, **alors** les autres partent quand même, et Marc reçoit une seule ligne qui dit lequel n'est pas parti et pourquoi.

---

### Histoire 2 : les consignes de Modifier deviennent des leçons (P2)

Quand Marc donne ses consignes après Modifier (pour un mail ou un WhatsApp), Alfred refait le texte, mais la leçon peut se perdre.

**Pourquoi** : une correction ne doit jamais revenir deux fois (règle « Apprendre de ses corrections »). Le bouton Modifier est l'endroit le plus naturel pour l'apprendre.

**Test indépendant** : Marc écrit « jamais de “je me permets” » après Modifier sur un mail à une marque. Le mail suivant à cette marque ne contient pas la tournure, et la leçon est visible dans l'app.

**Scénarios** :
1. **Étant donné** des consignes qui valent au-delà de ce texte (« toujours vouvoyer », « jamais de prix dans le premier mail »), **quand** Alfred refait le texte, **alors** il propose la leçon (contact, créateur ou style), que Marc confirme d'un toucher.
2. **Étant donné** des consignes qui ne valent que pour ce texte (« mets jeudi au lieu de mardi »), **quand** Alfred refait le texte, **alors** il ne propose aucune leçon.

---

### Histoire 3 : les messages du groupe se mettent à jour partout (P3)

Après Tout envoyer, les anciens messages du groupe TTP Validation gardent leurs boutons. Marc ne voit pas d'un coup d'œil ce qui est fait.

**Pourquoi** : la règle « un coup d'œil suffit » (✅ partout). Mais c'est moins urgent, puisque toucher un ancien bouton répond déjà « Déjà validée ».

**Test indépendant** : avec trois mails en attente, Marc touche Tout envoyer sous le dernier. Les trois messages affichent ✅ Validé, sans boutons.

**Scénarios** :
1. **Étant donné** une proposition postée dans le groupe, **quand** elle est validée, refusée ou modifiée, par n'importe quel chemin (bouton, Tout envoyer, page Agents), **alors** son message dans le groupe montre l'état et perd ses boutons.
2. **Étant donné** un message que Telegram ne laisse plus modifier (plus de 48 h), **quand** l'état change, **alors** rien ne casse, et l'état reste juste dans l'app.

---

### Histoire 4 : une seule carte par personne (P4)

Une même personne écrit parfois par mail, WhatsApp et DM le même jour. Marc reçoit alors trois messages séparés d'Alfred.

**Pourquoi** : moins de messages, et toute la situation d'une personne au même endroit. C'est plus gros à faire, donc en dernier.

**Test indépendant** : un créateur fictif écrit une demande par mail et une autre par WhatsApp. Au point suivant, Marc reçoit une seule carte avec ses deux demandes et les réponses prêtes dessous.

**Scénarios** :
1. **Étant donné** plusieurs demandes d'une même personne depuis le dernier point, **quand** Alfred fait le point, **alors** il les regroupe dans une carte à son nom : une ligne par demande, avec sa source (mail, WhatsApp, DM).
2. **Étant donné** cette carte, **quand** des textes sont prêts pour plusieurs canaux, **alors** chaque texte garde ses propres boutons (Confirmer, Envoyer sur WhatsApp…), juste sous la carte.

---

### Histoire 5 : réponses d'attente et « Ne pas répondre » (P1, ajoutée le 5 décembre 2026)

« Fais en sorte que sur le tour des mails, Alfred sache aussi de lui même faire les réponses d'attente, et un bouton pour ne pas répondre aux spams, aux arnaques ou aux mails auxquels je n'ai pas envie de répondre. »

**Pourquoi** : personne ne doit attendre deux jours une réponse qui dit seulement « bien reçu », et Marc ne doit pas revoir chaque jour un mail auquel il ne veut pas répondre.

**Test indépendant** : un mail de test arrive, Alfred le propose dans TTP Validation. Marc touche « Ne pas répondre » : le message affiche 🚫 Pas de réponse, et ce mail ne revient ni au point du soir ni dans la boîte zéro.

**Scénarios** :
1. **Étant donné** un mail d'une personne dont le fond n'est pas prêt (prix à calculer, créateur à consulter), **quand** Alfred fait le tour des mails, **alors** il propose dès ce passage une réponse d'attente courte et vraie, avec une date réaliste, et la promesse devient une tâche.
2. **Étant donné** un mail proposé dans TTP Validation, **quand** Marc touche « Ne pas répondre », **alors** la proposition est écartée, rien ne part, Alfred supprime le brouillon et compte le mail comme traité.
3. **Étant donné** ce mail, **quand** viennent les passages suivants, **alors** il ne revient ni dans la liste de 17 h, ni dans la boîte zéro, ni en relance. Un nouveau message dans le même fil est un nouveau mail.

---

### Cas limites

- Marc touche Tout envoyer pendant qu'Alfred dépose encore un texte : seuls les textes déjà montrés à Marc partent.
- Deux Modifier de suite sur le même texte : seules les dernières consignes comptent.
- Marc répond aux consignes par un vocal : la transcription sert de consignes. Si le vocal n'est pas transcrit, Alfred lui demande de l'écrire.
- Le pont WhatsApp est arrêté : pas de bouton Tout envoyer pour WhatsApp, seulement « Envoyer depuis WhatsApp » et « J'ai envoyé ».

## Exigences

- **E1** : rien ne part sans un toucher de Marc sur un bouton qu'il a vu (constitution, principe I). Tout envoyer ne vaut que pour les textes affichés au-dessus de lui.
- **E2** : après un toucher, il n'y a jamais de message de confirmation. L'état se voit par une icône (principe II).
- **E3** : chaque envoi groupé repasse par les mêmes contrôles qu'un envoi seul, côté serveur ou dans le programme de l'iMac.
- **E4** : Modifier ne valide rien. Le texte d'origine ne peut plus partir dès que des consignes sont données.
- **E5** : une leçon n'est enregistrée qu'après la confirmation de Marc.
- **E6** : aucun vrai nom, numéro ou montant dans le code, les tests ni ce dossier (principe V).

## Critères de réussite

- Au point du soir, Marc valide tous ses textes en 1 toucher au lieu d'un par texte.
- Aucune correction donnée par Modifier ne revient le mois suivant (vérifié par l'examen du dimanche).
- Zéro message de confirmation après un toucher.
- Dans le groupe TTP Validation, chaque message dit son état (✅, ❌ ou en attente) sans qu'on ait à toucher un bouton.
