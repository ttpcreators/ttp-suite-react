# Créer les alias mail depuis l'app : le réglage Google (une seule fois)

Pour qui : Marc (compte super administrateur Google Workspace). Durée : 5 minutes.
Pour quoi : `creer_espace_createur` (connecteur `ttp-mcp`, utilisé par Alfred) crée l'adresse
`prenomnom@` d'un nouveau créateur sur la boîte talent@, et permet d'écrire en son nom.
Tant que ce n'est pas fait, l'accès à l'espace créateur se crée quand même : seul l'alias attend.

## Étape 1 : activer l'API

1. Ouvre <https://console.cloud.google.com/apis/library/admin.googleapis.com>.
2. En haut, choisis le projet du compte de service (celui qui lit déjà talent@).
3. « Admin SDK API » : touche **Activer**.

## Étape 2 : donner les deux droits

1. Ouvre <https://admin.google.com>, puis **Sécurité › Contrôle des accès et des données › Commandes
   des API › Gérer la délégation au niveau du domaine**.
2. Sur la ligne du compte de service qui a déjà `gmail.readonly`, touche **Modifier**. N'en crée pas
   une deuxième et ne retire rien de la liste.
3. Ajoute ces deux lignes à la fin, puis **Autoriser** :

```
https://www.googleapis.com/auth/admin.directory.user.alias
https://www.googleapis.com/auth/gmail.settings.sharing
```

Google applique le changement en quelques minutes, 24 h au plus.

## Étape 3 : dire quel administrateur

Google n'accepte de créer un alias qu'au nom d'un administrateur du domaine. Dans Supabase ›
Edge Functions › Secrets, ajoute `GOOGLE_ADMIN_EMAIL` avec l'adresse d'un compte administrateur.
Si talent@ est lui même administrateur, cette étape ne sert à rien.

## Ce que ces droits ouvrent

La clé du compte de service (secret `GMAIL_SA_KEY`, jamais dans le dépôt ni sur un ordinateur)
pourrait, si elle était volée :
- créer ou retirer des alias sur toutes les boîtes du domaine ;
- changer les réglages d'envoi et de partage des boîtes du domaine.

Elle peut déjà lire et envoyer depuis ces boîtes. Le code ne fait que deux gestes : créer un alias
sur talent@, et l'ajouter à « Envoyer en tant que » de talent@ (`_shared/aliasGoogle.ts`). Il ne
supprime ni ne change rien.

Moins ouvert : n'ajouter que la première ligne. Les alias se créent et reçoivent ; pour écrire en leur
nom, il faut alors ajouter chacun à la main dans talent@ (Gmail › Paramètres › Comptes › Envoyer des
e-mails en tant que).

Pour tout arrêter : retirer les deux lignes à l'étape 2.

## Vérifier

Demander à Alfred, ou à Claude relié à TTP Suite : « crée l'espace de <créateur> ». L'outil répond ✓
ou dit quelle étape manque. Limite de Google : 30 alias par boîte.
