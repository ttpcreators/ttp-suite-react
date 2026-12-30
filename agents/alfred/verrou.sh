# Le verrou d'un passage (chargé par alfred.sh et mise-a-jour.sh) : un dossier, avec le numéro du
# programme qui le tient dans <verrou>/pid.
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
