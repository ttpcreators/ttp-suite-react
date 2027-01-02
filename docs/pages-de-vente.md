# Pages de vente

Demande de Marc (28 décembre 2026) : au lieu d'un mail avec des prix, la marque reçoit un lien rien que pour elle. Elle y voit ce qu'on a compris d'elle, une idée par créateur, leurs points forts prouvés et le prix, puis **elle répond au mail de Marc**.

Refonte du 1er janvier 2027 (Gianni) :
- **Rien à remplir sur la page** : ni choix à envoyer, ni question, ni accord à cliquer (« ça fait trop formulaire »). Cocher un créateur ou une formule ne fait que montrer le prix.
- **Aucun chiffre sans preuve.** Chaque chiffre porte sa source et sa date. Ils viennent de la relève quotidienne (`creators.ig`) ou d'une capture (`releves_createurs`), jamais du media kit. Trois au plus, seulement ceux à l'avantage du créateur (`pointsForts.ts`). La mise en ligne refuse un chiffre sans preuve, trop vieux (7 jours pour la relève, 90 pour une capture) ou écrit dans une phrase. « Relire les chiffres » les remet au jour.
- **Un à trois créateurs, un seul prix.** Le serveur calcule le prix de chaque formule pour chaque choix de créateurs (`tarifs`) avec les remises validées (`prixEnsemble.ts`).

Page plus complète, 1er janvier 2027 au soir (Gianni : « une seule ligne, c'est pas suffisant », « plus complet sans trop l'alourdir ») :
- **Deux ou trois idées par créateur** (`createurs[].idees`), chacune racontée : résumé, première seconde, déroulé moment par moment, produit, stories, pourquoi lui. Elles sont repliées : on lit le titre et le résumé, le détail s'ouvre. Moins de deux idées complètes : la mise en ligne est refusée. Une page d'avant garde son idée, à compléter.
- **À plusieurs** : deux à quatre raisons, l'ordre de publication (`ensemble.ordre`) et un conseil.
- **Le simulateur** : quatre formules (trois mois, deux vidéos, lancement, une vidéo) et « Sur mesure » (Reels, carrousels, photos, stories, créateur par créateur coché). Les options se choisissent par durée, en euros. Le détail du prix et le calendrier suivent. « Copier mon choix » copie un texte : rien n'est envoyé ni gardé.
- **Le calcul sur mesure** est dans `public/proposition/calcul.js`, avec la même règle que `prixCampagne` : `src/lib/calculProposition.test.ts` les compare. Jamais un plancher ni une commission dans la page. Une page sans prix à l'unité ne montre pas « Sur mesure » : ouvrir le brouillon les ajoute.
- **Retour de Gianni et Marc, 20 h 14** :
  - le sur mesure est sur TOUTES les pages : les boutons + et − sont toujours visibles, une formule les remplit. Une page sans prix à l'unité ne part pas ;
  - négocier : un prix à l'unité changé entraîne ses formules (`depuisUnites`) ; `geste` retire quelques % de plus à toute la page, et Marc est prévenu que les 25 % sont dépassés. « Mettre à jour » change la page derrière le même lien ;
  - six chiffres au plus, dans l'ordre où une marque les cherche : abonnés, vues par Reel (à partir de 30 % des abonnés), prix pour 1 000 vues (25 € au plus), âge, genre, France, engagement (3 à 12 %). Le public vient aussi du media kit, daté par la dernière capture déposée, 90 jours ;
  - `atouts` et `choisir` se voient, `limites` est pour Marc seulement ;
  - sous le total : les vues attendues, et le prix pour 1 000 vues s'il est à notre avantage ;
  - une idée se comprend en une lecture : qui fait quoi, puis comment ça finit.
- **Retour de Gianni, 21 h 24** :
  - « Chaque créateur séparément » : deux Reels avec l'un, un seul avec l'autre. Chacun a la remise de son volume, plus 5 points par autre créateur, à proportion de ce que l'autre publie. 25 % au plus. Au même contenu pour tous : les prix validés ne bougent pas. Ajouter un créateur ne fait jamais baisser le total ;
  - `collabs` (trois au plus par créateur) : ce qu'il a déjà fait pour d'autres marques, avec la vidéo, le résultat et l'avis. Marc les remplit, dans la page ou dans le dossier du créateur. Un résultat sans source ni date, ou un avis sans nom, bloque la mise en ligne. Vide : la section n'existe pas ;
  - jamais de dates libres ni de calendrier de tournage d'un créateur : la plupart sont vides, on ne le dit pas à une marque.
- **L'UGC** (Gianni, 21 h 55) : une ligne « Vidéos UGC » avec + et −, en plus de n'importe quelle formule, ou seule. Prix de la grille (`unites.ugc`, 150 à 400 €), jamais remisé, hors `geste`, hors vues attendues. La publicité se paie aussi dessus, comme sur tous les contenus ; l'exclusivité et la republication, seulement sur ce qui est publié. `unites.ugc` à 0 : ce créateur n'en fait pas, la ligne n'existe pas. Une page d'avant se remplit en ouvrant le brouillon.
- **Publicité** (Gianni, 21 h 59) : le premier mois offert, puis 20 % par mois, sur tous les contenus. Au barème : `paidPct` et `paidFree` (Tarifs › barème). Sur une page : `pct` et `offerts` de l'option.
- **Tout pourcentage se change à la main, au cas par cas** (Gianni, 22 h 02) : sur une page, dans « Les options » ; pour un devis, « Pourcentages de ce devis » dans Tarifs › Grille (`propre` et `remisePct` de `composer`) ; par Alfred, `paid_pct`, `paid_offerts`, `droits_pct`, `exclusivite_pct`, `remise_pct`, seulement avec le chiffre de Marc ou Gianni.
- **Des questions** repliées en bas, avec des réponses vraies pour toute campagne (`QUESTIONS`).

## Le parcours

1. **Préparer.** Dans l'app : le bouton « Page de vente » d'une négociation (Pipeline), ou « Nouvelle page » (Prospection › Pages de vente). Alfred : `preparer_page_vente`, dès qu'une marque est intéressée. La page part du media kit, de la grille de prix et du dossier de vente de chaque créateur.
2. **Modifier.** Tout se change dans l'éditeur, avec l'aperçu de la vraie page à côté ; ça s'enregistre tout seul. Alfred change les mêmes champs avec `modifier_page_vente`. La marque ne voit rien.
3. **Mettre en ligne.** Un clic de Marc, ou sa validation de la carte d'Alfred (page et version exactes). Rien n'est envoyé : le lien se copie, ou « Écrire » prépare le mail.
4. **Suivre.** Une ouverture prévient Marc et Alfred. La réponse arrive par mail, comme d'habitude. Chaque jour, `pages_vente` finit par « À suivre » : marques intéressées sans page, pages à finir ou prêtes, ouvertes sans réponse depuis trois jours, bientôt expirées.
5. **Couper.** Le lien s'arrête tout de suite, ou tout seul après la date de fin.

Le dossier de vente d'un créateur (onglet « Créateurs ») : rôle, univers, photo, vidéo, prix et « ne jamais citer ses abonnés », repris dans ses PROCHAINES pages. « Garder » y range un bloc réussi.

## Les règles

- **Deux copies.** `brouillon` se modifie, `publie` est ce que la marque voit. Changer un prix ne touche jamais une page déjà en ligne sans « Mettre à jour ».
- **Ce qui sort est choisi champ par champ** (`pagePublique`, `_shared/pageVente.ts`) : jamais la note, l'identifiant d'un créateur, le plancher, la commission. `problemes` bloque la mise en ligne si un mot interne traîne dans un texte.
- **Lien envoyé par mail** (Gianni et Marc, 1er janvier 2027) : il porte le code du contact, son ouverture est comptée sans question, et le bas de la page dit comment refuser. Voir [`suivi-liens.md`](suivi-liens.md).
- **Un lien donné autrement (WhatsApp, DM) ne compte rien.** « Aucune comptée » ne veut donc pas dire « pas venue ». Aucun cookie, aucune adresse IP. Les visites depuis un navigateur connecté à TTP Suite ne comptent pas. On ne dit jamais à une marque qu'on a vu son ouverture.
- **Le lien** : court, avec le nom de la marque puis 12 signes tirés par la base (`…/proposition/?cote-mer-3fa9c1d27b60`), pour inspirer confiance (Marc, 29 décembre 2026). Le nom n'ouvre rien, seul le code compte. Les anciens liens à 64 signes marchent toujours. Page non indexée. Toute personne qui a le lien peut lire la page. « Changer le lien » s'il est parti chez la mauvaise personne. Sur WhatsApp, en DM et dans certains mails, il s'affiche avec un titre et une image (`apercu.jpg`), sans le nom de la marque : la page est la même pour toutes.
- **Le style** (Marc, 29 décembre 2026) : rien qui « fasse IA ». Un fond est bordeaux ou blanc, rien d'autre : ni noir, ni rose, ni gris. Une seule graisse par titre (400), coins droits, photos bord à bord, jamais de texte sur une photo. Pas de tableau ni de liste entre des traits gris : les chiffres sont des phrases, les prix une feuille de devis (on coche, le total suit, les conditions en petit dessous), les étapes sont numérotées.
- **Deux tons dans une phrase** (Marc, 29 décembre 2026) : l'information en noir, les mots de liaison en gris. C'est automatique : `tons` fait ressortir les quantités et les dates (« 3 Reels », « 3 mois »), `tete` la première phrase d'un texte.
- **Des textes courts qui font choisir** (Marc, 29 décembre 2026) : une idée par texte, ce que la marque y gagne d'abord, le chiffre le plus fort en vue, aucune promesse qu'on ne peut pas prouver. `COURT` donne la longueur visée ; au-delà, l'éditeur et Alfred le signalent sans bloquer.
- **Le téléphone d'abord** : les marques ouvrent le lien depuis leur boîte mail. « Voir les prix » est dès le premier écran. À vérifier de 320 à 430 px à chaque changement.
- **La page de rendez-vous** (`public/rdv/`) suit la même charte et vouvoie, comme la page de vente : un jour, une heure, une phrase à compléter.
- **Style ou script changé** : augmenter le `?v=` dans `index.html`, sinon les navigateurs gardent l'ancien quelques minutes.
- **La langue** : « Français » ou « English » dans l'éditeur (`langue` du contenu). Les textes de départ, les boutons, les dates et les montants suivent (`_shared/pageVenteLangue.ts`) ; ce que tu as écrit toi-même n'est pas traduit.
- **Images et vidéos** : stockage public `pages-vente`, noms au hasard. Les images sont réencodées (le lieu de la photo est retiré). Vidéo MP4, 50 Mo au plus.
- **Deux personnes à la fois** : chaque écriture porte la `version` lue ; la deuxième est refusée et la page se recharge.

## Où est le code

| Quoi | Où |
|---|---|
| Contenu, contrôles, montants, modifications | `supabase/functions/_shared/pageVente.ts` (testé) |
| Français et anglais | `supabase/functions/_shared/pageVenteLangue.ts` (testé) |
| Page de la marque | `public/proposition/` et la fonction `proposition` |
| Éditeur | `src/views/PagesVente.tsx`, `src/components/page-vente-*.tsx`, `src/lib/pagesVenteDb.ts` |
| Outils d'Alfred | `supabase/functions/ttp-mcp/pagesVente.ts`, `node telegram.mjs media-page`, `agents/alfred/fiches/vente.md` |
| Base | `supabase/sql/2026-12-28-pages-de-vente.sql` |

## Pas fait, exprès

- La page qui devient le suivi de la collab après la signature.
