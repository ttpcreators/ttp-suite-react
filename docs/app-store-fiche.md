# Fiche App Store de TTP Suite

Tout ce qui est saisi dans App Store Connect, pour qu'une prochaine version reprenne le même texte.
Aucune coordonnée ni identifiant ici : le dépôt est public. Les captures viennent du mode
démonstration (noms, marques et montants inventés).

## Fiche (français)

| Champ | Valeur |
|---|---|
| Nom | TTP Suite |
| Sous-titre (30) | L'espace des créateurs TTP |
| Catégories | Économie et entreprise ; Productivité |
| Texte promotionnel (170) | Tes collabs, tes mails, ton planning et tes gains au même endroit. L'app de travail de l'agence TTP Creators et de ses créateurs. |
| Mots-clés (100) | créateur,agence,collab,influence,brief,planning,partenariat,talent,contenu,sportif,mediakit,tâches |
| Assistance et marketing | https://ttpcreators.pro/suite/ |
| Confidentialité | https://ttpcreators.pro/confidentialite/ |
| Prix | Gratuit, sans achat |
| Diffusion | App non répertoriée : accessible par un lien privé seulement |

### Description

TTP Suite est l'application de travail de l'agence TTP Creators, qui accompagne des créateurs de
contenu et des sportifs. Elle réunit au même endroit ce que l'agence et ses créateurs font ensemble.

POUR LES CRÉATEURS
• L'accueil du jour : la prochaine étape, les tâches et les rendez-vous.
• Tes collabs, étape par étape : brief, contenu, validation, publication, paiement.
• Tes échanges avec les marques et avec ton agence.
• Tes gains : ce qui arrive et ce qui a déjà été versé.
• Ton media kit, tes statistiques et tes documents.

POUR L'ÉQUIPE DE L'AGENCE
• Toutes les collaborations en cours et ce qui attend une action.
• Les créateurs représentés, les contacts et la prospection.
• Les messages, le planning, les briefs, les contrats et la facturation.

PENSÉE POUR L'IPHONE
• Widgets pour l'écran d'accueil et l'écran verrouillé.
• Un document partagé vers TTP Suite se signe et se range en quelques gestes.
• Notifications pour un rendez-vous, un contenu à valider ou un paiement.
• Mode clair et mode sombre.

ACCÈS
TTP Suite est réservée à l'équipe et aux créateurs de l'agence. Les comptes sont créés par
TTP Creators : il n'y a pas d'inscription dans l'app. Une démonstration avec des données inventées
est disponible sur l'écran de connexion.

### Nouveautés (version 1.0)

Première version de TTP Suite sur iPhone.

## Notes pour la vérification (en anglais, lues par Apple)

```text
TTP Suite is the internal work app of TTP Creators, a French talent agency. It is used only by the
agency team and by the creators it represents (a limited, known audience).

DISTRIBUTION
This app is meant to be UNLISTED, available only with a direct link. We sent the unlisted app request
on December 30, 2026, and the release is set to manual until it is approved. This is the final version,
not a beta.

HOW TO REVIEW, NO ACCOUNT NEEDED
1. Open the app. On the sign-in screen, tap "Voir la démo" (See the demo).
2. Tap "Espace agence" (agency team) or "Espace créateur" (creator).
3. To switch: open the menu, scroll down, tap "Se déconnecter" (Sign out), then "Voir la démo" again.
The demo gives access to all the features with fictional data. It needs no network and saves nothing.

ACCOUNTS
There is no sign-up in the app: accounts are created by the agency for people who already have a
contract with it. Deletion can be requested from the menu ("Supprimer mes données").

NATIVE FEATURES
- Home Screen and Lock Screen widgets (WidgetKit): tasks, next appointment, to approve.
- Push notifications with actions (APNs).
- Sign a PDF: share it to TTP Suite from Files or Mail, draw the signature, place it, save or share.
- Native tab bar and menus, haptic feedback, native document preview and sharing (Quick Look).

NOTES
- The app is in French; the creator space is also available in English (Menu > Paramètres > Langue).
- AI: only the agency team can use it, and only by choice. A button opens Claude (Anthropic) with a
  request they can read first, or they write to "Alfred", the agency's own assistant, which runs on
  Claude and is labelled as such. Nothing is sent automatically. Creators have no AI feature.
  Anthropic is named in the privacy policy.
- No purchases, no ads, no tracking. Amounts shown are the agency's own invoices and payouts for
  services performed outside the app.
- Google, Instagram, TikTok and YouTube connections are optional and are used only to show the
  person's own data.
```

## Confidentialité (réponses à donner)

Aucun suivi, aucune publicité. Toutes les données servent au « Fonctionnement de l'app ». La même
liste est dans `ios/App/Partage/PrivacyInfo.xcprivacy` : changer l'une, c'est changer l'autre.

- **Liées à la personne** : nom, adresse e-mail, numéro de téléphone, adresse postale, e-mails ou
  messages, photos ou vidéos, autre contenu (tâches, documents, idées, signature), infos de paiement
  (IBAN de l'agence), autres infos financières (gains, factures), identifiant utilisateur, identifiant de l'appareil (jeton des notifications),
  autres données (date de naissance, SIREN, statistiques des réseaux).
- **Non liées** : données de plantage (journal d'erreurs, sans nom).

## Classification par âge

Aucun contenu sensible, aucun jeu d'argent, pas d'accès libre au Web. Messagerie entre l'agence, ses
créateurs et les marques : répondre « oui » à la question sur les messages.

## Autres réponses

- Chiffrement : HTTPS seulement (`ITSAppUsesNonExemptEncryption` = non).
- Droits de contenu : l'app montre du contenu dont l'agence et ses créateurs ont les droits.
- Mise en ligne : « Publier cette version manuellement ». L'app ne sort pas avant l'accord d'Apple pour
  le lien privé, demandé le 30 décembre 2026.

## Captures

Huit écrans du mode démonstration, à 9 h 41, dans cet ordre : créateur (accueil, collabs, gains, mail),
agence (accueil, collabs, messages), signature. PNG sans transparence, déposés dans le « Gestionnaire
des visuels » :

- iPhone avec Dynamic Island, écran moyen : 1206 × 2622 (obligatoire) ;
- iPhone avec Dynamic Island, grand écran : 1320 × 2868 (facultatif).

## Envoyer une version

1. Augmenter `CURRENT_PROJECT_VERSION` (et `MARKETING_VERSION` si la version d'avant est déjà sortie),
   puis `VITE_NOTIFS_IPHONE=1 npx vite build` et `npx cap sync ios`.
2. Faire l'archive (`xcodebuild archive`, équipe donnée en ligne de commande, jamais dans le dépôt).
3. L'ouvrir dans Xcode, fenêtre Organizer : « Distribute App », « App Store Connect ». L'envoi en ligne de
   commande (`-exportArchive`, destination `upload`) échoue avec ce compte (« providerId »).
4. Attendre la fin du traitement (TestFlight), choisir le build sur la page de la version, puis
   « Ajouter pour vérification ».
5. Une fois la version **sortie** dans l'App Store, jamais avant : écrire son numéro dans
   `public/app-iphone.json`, par une PR. La pastille « Mettre à jour » apparaît alors, en haut de
   l'accueil, chez ceux qui ont encore l'ancienne.
