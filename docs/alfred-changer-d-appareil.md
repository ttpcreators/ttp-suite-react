# Alfred : nouveau téléphone, nouvel ordinateur, panne

Demande de Marc, 1er janvier 2027 : « si je dois être amené à changer d'ordinateur, de téléphone, que je puisse
tout retrouver en un claquement de doigts ». Rien n'est à préparer à l'avance : tout est déjà sauvegardé.

| Où | Ce qu'il y a | Quand |
|---|---|---|
| Stockage privé de l'app (`backups`, dossier `alfred/memoire`) | toute la mémoire d'Alfred : carnet, fiches, rappels, consignes, échanges | chaque heure si elle a changé ; une copie par jour pendant 30 jours, puis une par mois pendant un an |
| Telegram, le message « Ma mémoire » | la même, en une page à ouvrir sur le téléphone | remise à jour chaque jour ; tout de suite avec `/sauvegarde` |
| GitHub | son programme, ses fiches de méthode, ses skills | à chaque mise à jour |
| L'app | créateurs, marques, collabs, tâches, factures, mails | en direct, avec ses propres sauvegardes |

Jamais sauvegardé : les clés (`config.env`), que Marc remet lui-même ; les enregistrements d'appels et les pièces
jointes, effacés au bout de quelques jours.

## Un nouveau téléphone (5 minutes)

1. Telegram : se connecter avec le même numéro. La discussion avec Alfred et le groupe sont là.
2. TTP Suite : réinstaller l'app, se connecter, accepter les notifications.
3. L'appli Claude : se connecter au même compte, le connecteur TTP Suite suit.
4. WhatsApp : le transférer comme d'habitude, puis relier de nouveau le Mac d'Alfred. Sur le Mac, ouvrir WhatsApp
   et scanner son QR code avec le téléphone, puis dans le Terminal :

```bash
zsh ~/Code/TTPAlfred/installer-whatsapp.sh --qr
```

## Un nouvel ordinateur (20 minutes, devant le Mac)

Une session Claude peut faire ces étapes avec Marc. Il lui faut le jeton du bot d'Alfred (Telegram, @BotFather,
`/mybots`, le bot d'Alfred, « API Token ») et son identifiant Telegram (écrire `/id` à TTP Validation, en privé).

1. Éteindre Alfred sur l'ancien Mac s'il marche encore : deux Alfred se volent les messages.

```bash
zsh ~/Code/TTPAlfred/relais.sh rendre
```

2. Installer les programmes : Homebrew (brew.sh), puis

```bash
brew install node git ffmpeg whisper-cpp yt-dlp
```

3. Installer Claude Code et se connecter au compte de Marc (`claude`, puis `/login`).
4. Télécharger Alfred :

```bash
git clone --depth 1 https://github.com/ttpcreators/ttp-suite-react.git ~/Code/reprise-alfred
```

5. Donner le jeton du bot, demandé et caché :

```bash
zsh ~/Code/reprise-alfred/agents/alfred/installer.sh --bot IDENTIFIANT_TELEGRAM
```

6. Installer. Toute sa mémoire revient, puis l'écran dit exactement ce qu'il reste à rebrancher sur ce Mac
   (son connecteur, WhatsApp, Chrome, sa voix…) :

```bash
zsh ~/Code/reprise-alfred/agents/alfred/installer.sh
```

7. Écrire « tu es là ? » à Alfred. Quand il répond, le dossier `~/Code/reprise-alfred` peut partir à la corbeille.

La liste de ce qu'il reste à rebrancher se redemande à tout moment :

```bash
node ~/Code/TTPAlfred/sauvegarde.mjs bilan
```

## L'iMac est tombé, et Marc est dehors

- Rien n'est perdu : au pire, la dernière heure.
- Ce qui marche sans Alfred : l'app, les cartes à valider dans Telegram (le serveur envoie lui-même ce que Marc
  valide), et l'appli Claude du téléphone. Lui demander « qu'est-ce qu'Alfred sait sur Nova ? » : elle lit sa
  mémoire (`lire_sauvegarde`).
- Si le MacBook est prêt : `zsh ~/Code/TTPAlfred/relais.sh prendre`. La mémoire arrive avant le premier message.
  Quand l'iMac revient : `relais.sh rendre` sur le MacBook, puis rallumer l'iMac. Il reprend tout seul ce qui
  s'est passé entre-temps.

## Revenir en arrière (une note effacée par erreur)

Demander à Alfred : « remets ta fiche Nova comme lundi ». Pour tout remettre comme un autre jour, sur le Mac :

```bash
node ~/Code/TTPAlfred/sauvegarde.mjs remettre --jour 2027-01-04
```

Ce qui est remplacé n'est pas effacé : c'est rangé dans `~/Code/TTPAlfred/archives/avant-reprise-…`.

## Comment ça marche

- `agents/alfred/sauvegarde.mjs` lit la mémoire, masque ce qui ressemble à une clé, compresse et envoie à
  `alfred-pont` (action `sauvegarde`). Lancé par `alfred.sh` chaque heure et au démarrage de l'écoute. Aucun token.
- Règles et durées : `_shared/sauvegardeAgent.ts` ; stockage : `_shared/sauvegardeAgentDb.ts`.
- Un Mac neuf, vidé par accident ou de retour après un relais reprend d'abord la dernière mémoire : il ne peut
  pas écraser la bonne.
- Plus de 26 heures sans sauvegarde réussie : Alfred le dit à Marc (`pannes.mjs`).
- Conversations de plus de quelques semaines : `archives/conversation-AAAA-MM.md`, un fichier par mois, un an.
