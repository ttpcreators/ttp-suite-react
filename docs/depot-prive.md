# Passer le dépôt en privé

Décision de Marc à prendre. Vérifié dans la documentation de GitHub le 16 décembre 2026.
Tant que le dépôt est public, rien de ce qui suit ne change le fonctionnement.

## Ce qui change en privé

| Élément | Effet |
|---|---|
| App en ligne (GitHub Pages) | Demande GitHub Pro. Avec la formule gratuite, l'app est coupée. Le site reste visible de tous |
| Contrôles et mises en ligne (Actions) | Payants au-delà du montant compris (18 $ par mois avec Pro). Mesure du 16 novembre au 16 décembre 2026 : environ 2 500 minutes, soit 15 $ |
| Protection de `main` | Comprise dans Pro ; à revérifier juste après le passage |
| Approbation des déploiements | N'existe plus. Remplacée par « Compte autorisé » : seul le compte propriétaire peut déployer |
| Mise à jour d'Alfred à 4 h | Demande une clé en lecture seule |
| Historique et copies déjà faites | L'historique n'est plus public ; une copie déjà téléchargée le reste |

L'approbation protégeait mieux : elle demandait un clic de Marc à chaque déploiement.

## Dans l'ordre

1. **Fusionner** cette préparation, puis attendre qu'Alfred l'ait installée (4 h, ou `/maj` sur Telegram).
2. **Ranger le jeton Supabase**, utile même si le dépôt reste public. Sinon, un compte qui peut écrire
   dans le dépôt peut s'en servir sans approbation.
   - Supabase › Account › Access Tokens : créer un nouveau jeton.
   - GitHub › Settings › Environments › « fonctions » : y créer le secret `SUPABASE_ACCESS_TOKEN`.
   - GitHub › Settings › Secrets and variables › Actions : supprimer le secret du même nom.
   - Faire un déploiement d'essai, puis supprimer l'ancien jeton dans Supabase.
3. **Prendre GitHub Pro** sur le compte propriétaire, et fixer un plafond de dépense (Settings › Billing).
4. **Créer la clé d'Alfred** : GitHub › Settings du compte › Developer settings › Fine-grained tokens.
   - Repository access : ce dépôt seulement.
   - Permissions : Contents en lecture seule (Metadata s'ajoute seule). Rien d'autre.
   - Noter la date d'expiration dans l'agenda.
   - Sur l'iMac, l'ajouter dans `~/Code/TTPAlfred/config.env` : `ALFRED_GITHUB_TOKEN=…`
   - Contrôle : envoyer `/maj` à Alfred. Il répond « Déjà à jour ».
5. **Passer en privé** : GitHub › Settings › General › Danger Zone › Change visibility.
6. **Vérifier tout de suite** : l'app s'ouvre, une fusion met bien en ligne, une poussée directe sur `main`
   est refusée, `/maj` répond, un déploiement de fonction passe.

Pour revenir en arrière : même écran, « Public ». L'historique redevient alors visible.

Après le passage, les règles ne changent pas : toujours aucun secret ni vrai nom dans le code.
