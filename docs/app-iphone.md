# App iPhone (dossier `ios/`)

La même app que le site, emballée avec [Capacitor](https://capacitorjs.com/docs/ios) 9. Première
étape (28 décembre 2026) : elle tourne dans le simulateur. Pas encore de TestFlight ni d'App Store.
Le site et l'app installée depuis Safari ou Android ne changent pas.

## Comment ça marche

- Les fichiers du build (`dist/`) sont **copiés dans l'app** et servis depuis
  `capacitor://localhost`. L'app s'ouvre donc sans réseau, mais **une fusion dans `main` ne la met
  pas à jour** : il faut reconstruire et renvoyer une version. Elle peut donc avoir du retard sur le
  site : la base et les fonctions doivent rester compatibles avec l'ancienne version.
- Ce qui diffère du navigateur est réuni dans `src/lib/appNative.ts`. Sur le web, `estAppNative()`
  est faux et rien ne change.
- Pas de service worker dans l'app (iOS ne le permet pas à cette adresse) : aucun conflit de cache.
  `version.json` est embarqué lui aussi, donc `appUpdate.ts` ne recharge jamais l'app pour rien.
- Liens externes, mail, téléphone, WhatsApp : confiés à iOS. Accords Google, Instagram, TikTok,
  YouTube : fenêtre Safari par-dessus l'app, qui se recharge quand on la ferme.

## Lancer dans le simulateur

Il faut Xcode 27 et Node 24 ou plus.

```bash
npm install
npm run ios          # types, build, copie dans ios/
npx cap open ios     # puis Run dans Xcode
```

`npm run ios` est à relancer après chaque changement du code web.

Le simulateur s'éteint toutes les 2 minutes ? Sur le Mac de Marc, un petit programme
(`auto-quit-simulator`) le ferme quand Xcode n'est pas ouvert : ouvrir Xcode le temps du test.

## À changer avant l'App Store

- **Identifiant provisoire** : `pro.ttpcreators.suite`, dans `capacitor.config.json` (`appId`) et
  `ios/App/App.xcodeproj/project.pbxproj` (`PRODUCT_BUNDLE_IDENTIFIER`, deux fois). Presque
  impossible à changer après la première publication.
- L'icône (1024 px) est recomposée depuis `agents/alfred/charte/ttp-logo-white.png`.

## Réglage serveur nécessaire

Les fonctions Supabase n'acceptent que les adresses listées dans le secret `APP_ALLOWED_ORIGINS`.
Marc doit y **ajouter** `capacitor://localhost` (sans retirer les autres). Sans cela, dans l'app :
connexion, tâches et collabs marchent, mais pas ce qui passe par une fonction (mails, Google Agenda,
connexion des réseaux, notifications à l'équipe…).

## Ce qui ne marche pas encore dans l'app

- Notifications et pastille : il faut passer par Apple (APNs), donc le compte développeur.
- Imprimer ou « Enregistrer en PDF », et télécharger un fichier (CSV, PDF, pièce jointe) : à
  remplacer par la feuille de partage d'iOS.
- Ouvrir l'app depuis un lien `https://app.ttpcreators.pro/…` (mail, WhatsApp) : il s'ouvre dans
  Safari. Il faut les liens universels, donc le compte développeur.
- « Mot de passe oublié » : le lien du mail ouvre le site, on y change le mot de passe, puis on
  revient dans l'app.

## Notifications et widgets : design validé par Marc (28 décembre 2026)

À coder après cette étape. Règles :

- jamais de montant dans une notification ; appui long : « Répondre », « Marquer lu », « Archiver »
  (mail), « Voir », « Valider » (contenu), « C'est fait », « Demain » (tâche) ;
- agence : mail, contenu envoyé, tâche donnée, accord attendu par Alfred, résumé du matin ;
- créateur : contenu validé, nouveau brief, rappel de publication, versement envoyé, évènement ;
- widgets agence : Prochain, À encaisser (fondateurs seulement), Ma journée (moyen, grand),
  À traiter ; widgets créateur : À publier, Mes gains, Mes missions, À faire ;
- écran verrouillé : le prochain rendez-vous ou la prochaine publication, et deux compteurs ;
- montants masqués quand l'iPhone est verrouillé ; tâches à cocher dans le widget ; couleurs et
  icônes de l'app, clair et sombre, rouge pour l'argent en retard seulement.

## Pour TestFlight

1. Compte Apple Developer au nom de TTP (99 $ par an), jamais celui d'une autre app.
2. Identifiant définitif, signature dans Xcode, `capacitor://localhost` dans `APP_ALLOWED_ORIGINS`.
3. Notifications Apple et au moins un widget : Apple refuse souvent un site simplement emballé
   (règle 4.2).
4. Fiche de confidentialité, et un compte de test `ZZZ-*` pour la vérification d'Apple.

## Animation d'ouverture choisie (Marc, 28 décembre 2026) : à intégrer

Pas encore dans l'app. Elle remplacera l'écran bordeaux et le logo qui s'efface, dans l'app iPhone
seulement (le site garde son ouverture actuelle, sauf demande de Marc).

- Référence : projet vidéo `ttp-videos`, `video-agent/livrables/Ouverture app TTP (clair).mp4`
  (3,4 s, 60 images par seconde). Une version « sombre » existe pour l'iPhone en mode sombre.
- Déroulé : fond clair, un point bordeaux devient un anneau puis l'ovale du logo ; les deux T se
  forment dedans ; le bordeaux remplit l'écran et le logo passe en blanc ; il se range à gauche et
  « trust the process » s'écrit.
- Source : `video-agent/remotion/src/brand/OuvertureApp.tsx`, tout en tracés SVG (ni image, ni
  police). Le dessin, les durées et les courbes se reprennent tels quels, sans Remotion ni vidéo.
- L'écran de lancement iOS est fixe : il doit devenir un simple fond uni, le même que la première
  image (`#F4F5F7` en clair, `#0E0E10` en sombre), pour que l'animation parte sans saut.
- Prévoir : une seule fois par vrai lancement (pas au retour dans l'app), pas d'attente ajoutée si
  l'app est lente à charger, version courte si « Réduire les animations » est activé.
