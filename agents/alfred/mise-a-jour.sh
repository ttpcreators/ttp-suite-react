#!/bin/zsh
# Mise à jour automatique d'Alfred (launchd : com.ttp.alfred.maj, chaque nuit à 4 h et au
# démarrage du Mac). Regarde sur GitHub la dernière version du dossier agents/alfred de la
# branche main (ttpcreators/ttp-suite-react : toute PR fusionnée dans main qui touche
# agents/alfred/ s'installe ici à 4 h, qu'elle vienne de Marc ou de Gianni). Si elle est
# nouvelle : téléchargement, contrôle, installation, et Marc est prévenu sur Telegram. Ne touche
# jamais à config.env, REDACTION.md ni etat/. Aucun secret ici.
# Dépôt privé : la clé ALFRED_GITHUB_TOKEN de config.env (lecture seule, ce dépôt seulement) est
# envoyée à GitHub. Sans clé, la lecture marche tant que le dépôt est public (docs/depot-prive.md).
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$HOME/.local/bin"
DEST="$HOME/Code/TTPAlfred"
SRC="$HOME/Code/agents-alfred"
REPO="ttpcreators/ttp-suite-react"
mkdir -p "$DEST/etat"
LOG="$DEST/etat/mises-a-jour.log"
note() { echo "$(date '+%Y-%m-%d %H:%M') $*" >> "$LOG"; }

# Appel à GitHub, avec la clé si elle est réglée. Elle passe par l'entrée de curl, jamais dans la
# liste des programmes en cours, et curl ne la suit pas vers un autre site.
jeton=$(grep -m1 '^ALFRED_GITHUB_TOKEN=' "$DEST/config.env" 2>/dev/null | cut -d= -f2- | tr -d "\"' \r")
[[ -z "$jeton" || "$jeton" =~ '^[A-Za-z0-9_]+$' ]] || { note "ALFRED_GITHUB_TOKEN mal écrit dans config.env, ignoré"; jeton=""; }
github() {
  { [[ -n "$jeton" ]] && print -r -- "header = \"Authorization: Bearer $jeton\""; } | curl -K - -sSL "$@"
}

# Dernière version publiée du dossier agents/alfred.
reponse=$(github --max-time 30 -w '\n%{http_code}' "https://api.github.com/repos/$REPO/commits?path=agents/alfred&sha=main&per_page=1") || { note "GitHub injoignable"; exit 0; }
code="${reponse##*$'\n'}"
info="${reponse%$'\n'*}"
if [[ "$code" != 200 ]]; then
  note "GitHub refuse la lecture (code $code)"
  # Clé absente, expirée ou retirée : sans ce message, Alfred resterait sur une vieille version sans
  # que personne ne le sache. Une seule fois par panne, ou à chaque « /maj » de Marc.
  if [[ "$code" == (401|404) || ( "$code" == 403 && -n "$jeton" ) ]] && { [[ -n "$ALFRED_MAJ_DEMANDEE" ]] || [ ! -f "$DEST/etat/maj-acces-refuse" ]; }; then
    (cd "$DEST" && node telegram.mjs texte "Je ne peux plus lire mes mises à jour sur GitHub : ma clé manque ou a expiré. Je tourne sur la version actuelle. À refaire sur l'iMac : ALFRED_GITHUB_TOKEN dans config.env (marche à suivre dans docs/depot-prive.md)." >> "$LOG" 2>&1) && touch "$DEST/etat/maj-acces-refuse"
  fi
  exit 0
fi
rm -f "$DEST/etat/maj-acces-refuse"
sha=$(print -r -- "$info" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const c=JSON.parse(s)[0];console.log(c.sha)}catch{}})')
titre=$(print -r -- "$info" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s)[0].commit.message.split("\n")[0])}catch{}})')
[[ "$sha" =~ '^[0-9a-f]{40}$' ]] || { note "réponse GitHub illisible"; exit 0; }
# Déjà la dernière : rien à faire. Sur « /maj » de Marc (ALFRED_MAJ_DEMANDEE), il le sait.
if [[ "$(cat "$DEST/etat/version-programme" 2>/dev/null)" == "$sha" ]]; then
  [[ -n "$ALFRED_MAJ_DEMANDEE" ]] && (cd "$DEST" && node telegram.mjs texte "Déjà à jour : ${titre:-dernière version}." >> "$LOG" 2>&1)
  exit 0
fi

# Téléchargement de cette version précise, dans un dossier temporaire.
tmp=$(mktemp -d "${TMPDIR:-/tmp}/alfred-maj.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
# L'archive de l'API (et pas codeload) : la seule qui accepte la clé d'un dépôt privé.
if ! github -f --max-time 300 "https://api.github.com/repos/$REPO/tarball/$sha" | tar -xz -C "$tmp" --strip-components=2 "*/agents/alfred"; then
  note "téléchargement raté ($sha)"
  exit 0
fi
neuf="$tmp/alfred"
# Contrôle avant d'installer : les fichiers attendus sont là et lisibles.
for f in installer.sh alfred.sh verrou.sh ecoute.sh telegram.mjs spark.mjs passage.mjs contrats.mjs texte.mjs photo.mjs fiche.mjs CLAUDE.md mise-a-jour.sh fiches/points.md; do
  [ -s "$neuf/$f" ] || { note "version $sha incomplète ($f manquant), pas installée"; exit 0; }
done
zsh -n "$neuf/alfred.sh" && zsh -n "$neuf/verrou.sh" && zsh -n "$neuf/installer.sh" && node --check "$neuf/telegram.mjs" && node --check "$neuf/spark.mjs" && node --check "$neuf/passage.mjs" && node --check "$neuf/contrats.mjs" && node --check "$neuf/texte.mjs" && node --check "$neuf/photo.mjs" && node --check "$neuf/fiche.mjs" && { [ ! -f "$neuf/whatsapp.mjs" ] || node --check "$neuf/whatsapp.mjs"; } && { [ ! -f "$neuf/alarmes.mjs" ] || node --check "$neuf/alarmes.mjs"; } && { [ ! -f "$neuf/araignee.mjs" ] || node --check "$neuf/araignee.mjs"; } && { [ ! -f "$neuf/formulaires.mjs" ] || node --check "$neuf/formulaires.mjs"; } || { note "version $sha illisible, pas installée"; exit 0; }

# On attend qu'Alfred ait fini son passage en cours, point ou réponse rapide (30 minutes au plus).
# Un verrou laissé par une coupure ne compte pas (verrou.sh de la nouvelle version).
source "$neuf/verrou.sh"
occupe() { [ -d "$1" ] && ! verrou_mort "$1"; }
for i in {1..180}; do
  occupe "$DEST/etat/verrou" || occupe "$DEST/etat/verrou-reponse" || occupe "$DEST/etat/verrou-nouvelles" || break
  sleep 10
done

mkdir -p "$SRC"
rsync -a --delete --exclude "*.test.ts" "$neuf/" "$SRC/"
if ALFRED_MAJ=1 zsh "$SRC/installer.sh" >> "$LOG" 2>&1; then
  echo "$sha" > "$DEST/etat/version-programme"
  # L'écoute doit repartir (coupure du 20 novembre 2026 : muette de 4 h à 10 h après une mise à
  # jour). Elle note l'heure dans etat/ecoute-vu dès son démarrage : 2 minutes sans signe, elle est
  # relancée à neuf, et Marc est prévenu si elle ne repart toujours pas.
  avant=$(( $(date +%s) * 1000 ))
  repartie=0
  for i in {1..24}; do
    sleep 5
    vu=$(cat "$DEST/etat/ecoute-vu" 2>/dev/null)
    [[ "$vu" == <-> ]] && (( vu >= avant )) && { repartie=1; break; }
  done
  if (( ! repartie )); then
    note "écoute pas repartie après l'installation : relance"
    launchctl kickstart -k "gui/$(id -u)/com.ttp.alfred.ecoute" >> "$LOG" 2>&1
    sleep 60
    vu=$(cat "$DEST/etat/ecoute-vu" 2>/dev/null)
    [[ "$vu" == <-> ]] && (( vu >= avant )) || (cd "$DEST" && node telegram.mjs texte "Après ma mise à jour de cette nuit, mon écoute ne repart pas. Sur l'iMac : Terminal, puis launchctl kickstart -k gui/\$(id -u)/com.ttp.alfred.ecoute" >> "$LOG" 2>&1)
  fi
  # Le menu « / » de Telegram (commandes et raccourcis) remis à jour.
  (cd "$DEST" && node telegram.mjs raccourcis >> "$LOG" 2>&1)
  (cd "$DEST" && node telegram.mjs clavier >> "$LOG" 2>&1)
  note "installé : $sha · $titre"
  (cd "$DEST" && node telegram.mjs texte "${ALFRED_MAJ_DEMANDEE:+✅ }Mis à jour. Nouveauté : ${titre:-version du $(date '+%d/%m')}." >> "$LOG" 2>&1)
else
  note "installation ratée ($sha)"
  (cd "$DEST" && node telegram.mjs texte "Ma mise à jour automatique a échoué cette nuit. Rien n'est cassé, je tourne sur l'ancienne version. Détail dans etat/mises-a-jour.log sur l'iMac." >> "$LOG" 2>&1)
fi
