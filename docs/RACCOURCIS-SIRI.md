# Les raccourcis Siri et iPhone de Marc

Demande de Marc, 2 décembre 2026. Trois niveaux, du plus simple au plus utile.

## 1. Ouvrir une page de l'app en un toucher (rien à installer)

App **Raccourcis** › **+** › action **Ouvrir les URL**, avec un de ces liens, puis **Ajouter à l'écran d'accueil** (ou un nom que Siri reconnaît : « Dis Siri, mes validations ») :

| Raccourci | Lien |
|---|---|
| Aujourd'hui | `https://app.ttpcreators.pro/?open=view&view=aujourdhui` |
| Validations d'Alfred | `https://app.ttpcreators.pro/?open=view&view=agent` |
| To-do | `https://app.ttpcreators.pro/?open=view&view=todo` |
| Facturation | `https://app.ttpcreators.pro/?open=view&view=facturation` |
| Relances | `https://app.ttpcreators.pro/?open=view&view=relances` |
| Planning | `https://app.ttpcreators.pro/?open=view&view=planning` |
| Mails | `https://app.ttpcreators.pro/?open=view&view=mails` |

## 2. « Dis Siri, Alfred » : parler à Alfred sans ouvrir Telegram

**Une seule fois, sur le Mac** (le code secret du raccourci) :

```bash
openssl rand -hex 32
```

Copie le résultat, puis :

```bash
supabase secrets set ALFRED_RACCOURCI_SECRET=<le code> --project-ref zizvggziggswhrbuyhuo
```

**Sur l'iPhone**, app **Raccourcis** › **+**, nomme-le « Alfred », puis ces actions dans l'ordre :
1. **Dicter le texte** (langue : français).
2. **Obtenir le contenu de l'URL** :
   - URL : `https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/alfred-raccourci`
   - Méthode : **POST**
   - En-têtes : `x-alfred-cle` = le code secret
   - Corps de la requête : **JSON**, un champ `texte` = **Texte dicté**
3. **Obtenir la valeur du dictionnaire** `message` dans **Contenu de l'URL**.
4. **Afficher la notification** avec cette valeur.

« Dis Siri, Alfred », puis tu parles : « relance la facture Nova ». La demande arrive chez Alfred dans la minute, marquée « demande dictée à Siri », et il te répond sur Telegram. Rien ne part chez personne sans ton oui.

Code perdu ou téléphone volé : refais `openssl rand -hex 32` et `supabase secrets set` avec un nouveau code, l'ancien ne marche plus.

## 3. Des phrases toutes faites

Même raccourci que le 2, mais à la place de **Dicter le texte**, une action **Texte** avec la phrase fixe. Un raccourci par phrase, nommé comme tu veux le dire à Siri :

| « Dis Siri… » | Texte envoyé |
|---|---|
| Point Alfred | `POINT` |
| Je suis en rendez-vous | `je suis en rdv 2 h` |
| Conso Alfred | `conso` |
| Où j'en suis | `où j'en suis ?` |
| Mets-toi à jour | `mets-toi à jour` |

(« Mets-toi à jour » passe par Alfred : pour la mise à jour immédiate de l'iMac, `/maj` sur Telegram reste le plus rapide.)
