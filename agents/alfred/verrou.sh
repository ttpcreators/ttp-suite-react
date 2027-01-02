# Ce que partagent alfred.sh, mise-a-jour.sh et installer.sh : les verrous, et la relance d'un programme de
# launchd (plus bas).
# Le verrou d'un passage : un dossier, avec le numéro du programme qui le tient dans <verrou>/pid.
# Le 29 décembre 2026 à 18 h 10, l'iMac s'est coupé en pleine réponse et le verrou est resté : pendant plus
# d'un jour, chaque message de Marc attendait 20 minutes pour rien, puis le passage de l'heure pile.
# Un verrou dont le programme n'existe plus est donc retiré tout de suite.

# Ce verrou est il resté sans personne derrière ? (0 = oui)
verrou_mort() {
  local v=$1 pid ne
  [ -d "$v" ] || return 1
  pid=$(cat "$v/pid" 2>/dev/null)
  if [[ "$pid" == <-> ]]; then
    # Après un redémarrage, un autre programme peut porter le même numéro : on regarde aussi son nom.
    # (mise-a-jour.sh les prend tous pendant l'installation : aucun passage ne démarre au milieu.)
    [[ "$(ps -o command= -p "$pid" 2>/dev/null)" == *(alfred|mise-a-jour).sh* ]] && return 1
    return 0
  fi
  # Sans numéro (ancienne version, ou coupure à l'instant même) : mort après 60 minutes.
  ne=$(stat -f %m "$v" 2>/dev/null || stat -c %Y "$v" 2>/dev/null)
  [[ "$ne" == <-> ]] && (( $(date +%s) - ne > 3600 ))
}

# Prend le verrou s'il est libre ou mort. (0 = pris)
prendre_verrou() {
  local v=$1
  if verrou_mort "$v"; then
    mv "$v" "$v.mort.$$" 2>/dev/null && rm -rf "$v.mort.$$" && VERROU_REPRIS=1
  fi
  mkdir "$v" 2>/dev/null && echo $$ > "$v/pid"
}

# Rend le verrou, seulement s'il est à ce programme.
rendre_verrou() {
  [[ "$(cat "$1/pid" 2>/dev/null)" == $$ ]] && rm -rf "$1"
}

# ── Relancer un programme de launchd ──
# Le 2 janvier 2027 à 2 h 49, pendant une mise à jour, macOS a refusé de relancer l'écoute : l'ancienne
# n'avait pas fini de partir. Personne n'a insisté, et Alfred est resté muet, sans un mot. On attend donc que
# l'ancienne soit partie, puis on réessaie une demi-minute.
service_charge() { launchctl print "gui/$(id -u)/$1" >/dev/null 2>&1; }
# (0 = le service tourne)
relancer_service() {
  local nom=$1 i
  launchctl bootout "gui/$(id -u)/$nom" 2>/dev/null
  for i in {1..60}; do service_charge "$nom" || break; sleep 0.5; done
  for i in {1..10}; do
    launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/$nom.plist" && return 0
    service_charge "$nom" && return 0
    sleep ${ALFRED_RELANCE_PAUSE:-3}
  done
  echo "$(date '+%Y-%m-%d %H:%M') launchd refuse toujours $nom"
  return 1
}

# L'écoute Telegram note l'heure chaque minute dans etat/ecoute-vu. Muette depuis plus de 10 minutes (figée, ou
# oubliée par launchd), elle est relancée. Jamais sur le Mac de secours (relais.sh) : sa minuterie n'y est pas
# chargée, et deux Alfred se volent les messages. À lancer depuis le dossier d'Alfred. (0 = relancée)
reveiller_ecoute() {
  local vu=$(cat etat/ecoute-vu 2>/dev/null)
  [[ "$vu" == <-> ]] && (( $(date +%s) * 1000 - vu > 600000 )) && service_charge com.ttp.alfred || return 1
  print -rn -- "muette depuis plus de 10 minutes" > etat/ecoute-arret.txt
  relancer_service com.ttp.alfred.ecoute
}
