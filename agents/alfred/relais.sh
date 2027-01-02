#!/bin/zsh
# Le relais d'Alfred par une seconde machine (demande de Marc, 1er décembre 2026, lot F).
# Deux Alfred branchés sur le même bot Telegram se volent les messages : un seul tourne à la fois.
# Sur la machine de secours (le MacBook), Alfred est installé une fois avec installer.sh, puis mis
# en veille avec « relais.sh rendre ». Si l'iMac tombe : « relais.sh prendre » sur le MacBook.
# Quand l'iMac revient : « relais.sh rendre » sur le MacBook, PUIS rallumer l'iMac.
#   zsh relais.sh prendre   lance Alfred ici (points, écoute Telegram, mise à jour)
#   zsh relais.sh rendre    l'arrête ici (la machine repasse en secours)
#   zsh relais.sh etat      dit s'il tourne ici
set -u
ici=${0:A:h}
cd "$ici" || exit 1
source ./verrou.sh || exit 1
AGENTS="$HOME/Library/LaunchAgents"
NOMS=(com.ttp.alfred com.ttp.alfred.ecoute com.ttp.alfred.maj)
case "${1:-etat}" in
  prendre)
    for nom in $NOMS; do
      [[ -f "$AGENTS/$nom.plist" ]] || { print "Alfred n'est pas installé ici : lance d'abord zsh installer.sh"; exit 1; }
    done
    print -n "L'iMac est-il bien éteint ou débranché d'Internet ? Deux Alfred en même temps se gênent. (oui/non) "
    read -r rep
    [[ "$rep" == oui ]] || { print "Rien n'est lancé."; exit 1; }
    # La mémoire de l'iMac, sauvegardée chaque heure, arrive ici avant le premier message.
    node sauvegarde.mjs remettre || { print "Sa mémoire n'est pas arrivée : vérifie la connexion, puis relance. Rien n'est lancé."; exit 1; }
    for nom in $NOMS; do
      relancer_service "$nom" || { print "macOS refuse de lancer Alfred : redémarre ce Mac, puis relance zsh relais.sh prendre."; exit 1; }
    done
    date '+%Y-%m-%d %H:%M' > etat/relais-depuis
    node telegram.mjs texte "Je tourne maintenant sur la machine de secours, avec toute ma mémoire." >/dev/null 2>&1
    print "Alfred tourne ici. Pour rendre la main : zsh relais.sh rendre, puis rallumer l'iMac."
    ;;
  rendre)
    # « disable » tient après un redémarrage : sans lui, ce Mac relancerait Alfred tout seul en s'allumant, et ils
    # seraient deux. « prendre » (relancer_service) le lève.
    for nom in $NOMS; do launchctl bootout "gui/$(id -u)/$nom" 2>/dev/null; launchctl disable "gui/$(id -u)/$nom"; done
    # Ce qui s'est passé ici part dans la sauvegarde : l'autre Mac le reprend en s'allumant.
    node sauvegarde.mjs auto > /dev/null || { print "Alfred est arrêté ici, mais sa dernière heure n'est pas sauvegardée : vérifie la connexion, puis relance zsh relais.sh rendre avant d'allumer l'autre Mac."; exit 1; }
    rm -f etat/relais-depuis
    print "Alfred est arrêté ici. Tu peux rallumer l'iMac."
    ;;
  etat)
    if launchctl print "gui/$(id -u)/com.ttp.alfred.ecoute" >/dev/null 2>&1; then
      print "Alfred tourne ici${$(cat etat/relais-depuis 2>/dev/null):+ (en relais depuis $(cat etat/relais-depuis))}."
    else
      print "Alfred ne tourne pas ici (machine en secours)."
    fi
    ;;
  *) print "Usage : zsh relais.sh prendre | rendre | etat"; exit 1 ;;
esac
