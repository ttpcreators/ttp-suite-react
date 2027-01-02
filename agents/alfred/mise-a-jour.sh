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
dire() { (cd "$DEST" && node telegram.mjs texte "$1" >> "$LOG" 2>&1); }
# Marc a demandé « /maj » : il sait toujours ce qui se passe. La nuit, seulement le journal.
dire_si_demande() { [[ -z "$ALFRED_MAJ_DEMANDEE" ]] || dire "$1"; }
# Le titre de la PR, dit simplement : « Alfred : le lien suivi est inclus (#12) » → « Le lien suivi est inclus. »
nouveaute() {
  local LC_ALL=fr_FR.UTF-8 t="${1#Alfred : }"
  t="${t% \(\#<->\)}"
  print -r -- "${(U)t[1]}${t[2,-1]}."
}

# Une seule mise à jour à la fois (31 décembre 2026 : trois « /maj » attendaient en même temps, sans un
# mot). La seconde laisse une marque : la première revérifie à la fin s'il y a plus récent.
source "$DEST/verrou.sh" || { note "verrou.sh manquant"; exit 1; }
VERROU_MAJ="$DEST/etat/verrou-maj"
if ! prendre_verrou "$VERROU_MAJ"; then
  touch "$DEST/etat/maj-encore"
  attend=$(cat "$DEST/etat/maj-attend" 2>/dev/null)
  dire_si_demande "Ma mise à jour est déjà en cours${attend:+ : je finis d'abord $attend}. Tu n'as rien à refaire, je te dis quand c'est bon."
  exit 0
fi
rm -f "$DEST/etat/maj-encore" "$DEST/etat/maj-attend"
tmp=""
pris=()
rendre_tout() { local v; for v in $pris; do rendre_verrou "$v"; done; pris=(); }
trap 'rendre_tout; rendre_verrou "$VERROU_MAJ"; rm -f "$DEST/etat/maj-attend"; [[ -n "$tmp" ]] && rm -rf "$tmp"' EXIT
trap 'exit 143' TERM INT HUP

# Appel à GitHub, avec la clé si elle est réglée. Elle passe par l'entrée de curl, jamais dans la
# liste des programmes en cours, et curl ne la suit pas vers un autre site.
jeton=$(grep -m1 '^ALFRED_GITHUB_TOKEN=' "$DEST/config.env" 2>/dev/null | cut -d= -f2- | tr -d "\"' \r")
[[ -z "$jeton" || "$jeton" =~ '^[A-Za-z0-9_]+$' ]] || { note "ALFRED_GITHUB_TOKEN mal écrit dans config.env, ignoré"; jeton=""; }
github() {
  { [[ -n "$jeton" ]] && print -r -- "header = \"Authorization: Bearer $jeton\""; } | curl -K - -sSL "$@"
}

# Dernière version publiée du dossier agents/alfred.
reponse=$(github --max-time 30 -w '\n%{http_code}' "https://api.github.com/repos/$REPO/commits?path=agents/alfred&sha=main&per_page=1") || { note "GitHub injoignable"; dire_si_demande "Je n'arrive pas à joindre GitHub, donc pas de mise à jour. Je réessaie cette nuit à 4 h."; exit 0; }
code="${reponse##*$'\n'}"
info="${reponse%$'\n'*}"
if [[ "$code" != 200 ]]; then
  note "GitHub refuse la lecture (code $code)"
  # Clé absente, expirée ou retirée : sans ce message, Alfred resterait sur une vieille version sans
  # que personne ne le sache. Une seule fois par panne, ou à chaque « /maj » de Marc.
  if [[ "$code" == (401|404) || ( "$code" == 403 && -n "$jeton" ) ]] && { [[ -n "$ALFRED_MAJ_DEMANDEE" ]] || [ ! -f "$DEST/etat/maj-acces-refuse" ]; }; then
    (cd "$DEST" && node telegram.mjs texte "Je ne peux plus lire mes mises à jour sur GitHub : ma clé manque ou a expiré. Je tourne sur la version actuelle. À refaire sur l'iMac : ALFRED_GITHUB_TOKEN dans config.env (marche à suivre dans docs/depot-prive.md)." >> "$LOG" 2>&1) && touch "$DEST/etat/maj-acces-refuse"
  else
    dire_si_demande "GitHub ne me répond pas bien (code $code), donc pas de mise à jour. Je réessaie cette nuit à 4 h."
  fi
  exit 0
fi
rm -f "$DEST/etat/maj-acces-refuse"
sha=$(print -r -- "$info" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const c=JSON.parse(s)[0];console.log(c.sha)}catch{}})')
titre=$(print -r -- "$info" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s)[0].commit.message.split("\n")[0])}catch{}})')
[[ "$sha" =~ '^[0-9a-f]{40}$' ]] || { note "réponse GitHub illisible"; dire_si_demande "Je n'ai pas compris la réponse de GitHub, donc pas de mise à jour. Je réessaie cette nuit à 4 h."; exit 0; }
# Déjà la dernière : rien à faire. Sur « /maj » de Marc (ALFRED_MAJ_DEMANDEE), il le sait.
if [[ "$(cat "$DEST/etat/version-programme" 2>/dev/null)" == "$sha" ]]; then
  (cd "$DEST" && reveiller_ecoute) >> "$LOG" 2>&1 && note "écoute muette, relancée"
  [[ -n "$ALFRED_MAJ_DEMANDEE" ]] && (cd "$DEST" && node telegram.mjs texte "**Déjà à jour**"$'\n'"$(nouveaute "${titre:-dernière version}")" >> "$LOG" 2>&1)
  exit 0
fi

# Téléchargement de cette version précise, dans un dossier temporaire.
tmp=$(mktemp -d "${TMPDIR:-/tmp}/alfred-maj.XXXXXX")
# L'archive de l'API (et pas codeload) : la seule qui accepte la clé d'un dépôt privé.
if ! github -f --max-time 300 "https://api.github.com/repos/$REPO/tarball/$sha" | tar -xz -C "$tmp" --strip-components=2 "*/agents/alfred"; then
  note "téléchargement raté ($sha)"
  dire_si_demande "Le téléchargement de ma mise à jour a raté. Rien n'est cassé, renvoie /maj dans quelques minutes."
  exit 0
fi
neuf="$tmp/alfred"
# Contrôle avant d'installer : les fichiers attendus sont là et lisibles.
for f in installer.sh alfred.sh verrou.sh ecoute.sh mise-en-page.mjs telegram.mjs spark.mjs passage.mjs contrats.mjs texte.mjs photo.mjs fiche.mjs CLAUDE.md mise-a-jour.sh fiches/points.md; do
  [ -s "$neuf/$f" ] || { note "version $sha incomplète ($f manquant), pas installée"; dire_si_demande "Cette mise à jour est incomplète, je ne l'installe pas. Je reste sur ma version actuelle."; exit 0; }
done
# Tous les scripts, pas une liste à la main : un module ajouté plus tard est vérifié aussi (1er janvier 2027).
lisible() {
  local f
  for f in "$neuf"/*.sh(N); do zsh -n "$f" || return 1; done
  for f in "$neuf"/*.mjs(N); do node --check "$f" || return 1; done
}
lisible || { note "version $sha illisible, pas installée"; dire_si_demande "Cette mise à jour contient une erreur, je ne l'installe pas. Je reste sur ma version actuelle."; exit 0; }

# On attend qu'Alfred ait fini, puis on prend tous ses verrous le temps de l'installation : un passage
# qui démarre à ce moment-là patiente au lieu d'être coupé. Tous ou aucun : pendant l'attente, Marc a
# ses réponses. Un verrou laissé par une coupure ne compte pas. Au bout d'une heure, le passage est
# figé (les plus longs durent un quart d'heure) : la mise à jour, qui peut le réparer, s'installe.
source "$neuf/verrou.sh"
typeset -A nom_verrou=(
  verrou-reponse "la réponse en cours" verrou "le passage en cours"
  verrou-nouvelles "les nouvelles de l'app" verrou-examen "mon examen de la semaine"
)
prendre_tout() {
  local v
  for v in ${(k)nom_verrou}; do
    prendre_verrou "$DEST/etat/$v" && { pris+=("$DEST/etat/$v"); continue; }
    rendre_tout
    occupe=$v
    return 1
  done
}
limite=$(( $(date +%s) + ${ALFRED_MAJ_ATTENTE:-3600} ))
until prendre_tout; do
  (( $(date +%s) >= limite )) && { note "toujours occupé (${nom_verrou[$occupe]}) : installation quand même"; break; }
  if [ ! -f "$DEST/etat/maj-attend" ]; then
    print -r -- "${nom_verrou[$occupe]}" > "$DEST/etat/maj-attend"
    dire_si_demande "Nouvelle version trouvée. Je finis d'abord ${nom_verrou[$occupe]}, puis je m'installe. Tu n'as rien à refaire, je te dis quand c'est bon."
  fi
  sleep ${ALFRED_MAJ_PAUSE:-5}
done
rm -f "$DEST/etat/maj-attend"

mkdir -p "$SRC"
rsync -a --delete --exclude "*.test.ts" "$neuf/" "$SRC/"
ALFRED_MAJ=1 zsh "$SRC/installer.sh" >> "$LOG" 2>&1
installe=$?
rendre_tout
# L'écoute doit repartir, installation réussie ou non (coupures du 20 novembre 2026, de 4 h à 10 h, et du 2
# janvier 2027). Elle note l'heure dans etat/ecoute-vu dès son démarrage puis chaque minute : 2 minutes sans
# signe, elle est relancée à neuf, et Marc est prévenu si elle ne repart toujours pas.
avant=$(( $(date +%s) * 1000 ))
ecoute_repart() {
  local vu fin=$(( $(date +%s) + ${ALFRED_ECOUTE_ATTENTE:-120} ))
  while (( $(date +%s) < fin )); do
    vu=$(cat "$DEST/etat/ecoute-vu" 2>/dev/null)
    [[ "$vu" == <-> ]] && (( vu >= avant )) && return 0
    sleep 1
  done
  return 1
}
muette=0
if ! ecoute_repart; then
  note "écoute pas repartie après l'installation : relance"
  print -rn -- "pas repartie après une mise à jour" > "$DEST/etat/ecoute-arret.txt"
  relancer_service com.ttp.alfred.ecoute >> "$LOG" 2>&1
  ecoute_repart || muette=1
fi
# 3 : tout est copié, et macOS a seulement refusé un moment. Tout tourne à la fin : c'est réussi.
if (( installe == 3 && ! muette )) && { service_charge com.ttp.alfred || relancer_service com.ttp.alfred >> "$LOG" 2>&1; }; then installe=0; fi
if (( installe == 0 )); then
  echo "$sha" > "$DEST/etat/version-programme"
  # Le menu « / » de Telegram (commandes et raccourcis) remis à jour.
  (cd "$DEST" && node telegram.mjs raccourcis >> "$LOG" 2>&1)
  (cd "$DEST" && node telegram.mjs clavier >> "$LOG" 2>&1)
  note "installé : $sha · $titre"
  (( muette )) || dire "**Mise à jour installée**"$'\n'"$(nouveaute "${titre:-version du $(date '+%d/%m')}")"
else
  note "installation ratée ($sha)"
  if (( muette )); then :
  elif service_charge com.ttp.alfred; then dire "Ma mise à jour n'est pas passée. Je continue comme avant, et je réessaie au prochain passage de 4 h."
  else dire "Ma mise à jour n'est pas passée : je t'entends, mais mes points de la journée sont arrêtés. Redémarre l'iMac pour les relancer."
  fi
fi
(( muette )) && dire "Ma mise à jour s'est mal finie : je n'entends plus tes messages. Je réessaie à chaque heure pile. Pour aller plus vite, redémarre l'iMac."

# Un « /maj » reçu pendant celle-ci : une version encore plus récente s'installe dans la foulée.
if [ -f "$DEST/etat/maj-encore" ] && (( installe == 0 )); then
  rm -f "$DEST/etat/maj-encore"
  rendre_verrou "$VERROU_MAJ"
  rm -rf "$tmp"
  unset ALFRED_MAJ_DEMANDEE
  exec /bin/zsh "$DEST/mise-a-jour.sh"
fi
