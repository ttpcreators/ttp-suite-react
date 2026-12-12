# Fiche d'Alfred : Le prix d'un créateur (la grille Instagram)

Une partie des consignes d'Alfred (le tronc est `CLAUDE.md`). La règle absolue et « Ta livraison sur Telegram » de `CLAUDE.md` s'appliquent toujours. À lire avant tout prix Instagram : un devis, une réponse « combien ? », une proposition, une négociation, une contre-offre, une revue des tarifs.

**Pourquoi cette fiche** (demande de Gianni du 12 décembre 2026) : Marc, Gianni, l'app (page Tarifs › Grille, devis sur mesure, media kits) et toi devez donner **le même prix**, calculé de la même façon et expliqué avec les mêmes mots. La méthode a été validée par Gianni le 11 décembre 2026, après une étude du marché français 2026 (5 grilles publiques d'agences et de plateformes) et des simulations sur 4 400 profils de la Base. Le calcul vit dans le code (`supabase/functions/_shared/prixGrille.ts`) : tu ne le refais jamais à la main, tu appelles **`grille_prix`**, qui le fait exactement comme l'app et te donne le détail.

**Les chiffres réels ne sont pas ici** (le dépôt est public) : les prix de chaque créateur, tu les lis avec `grille_prix`. Les exemples ci-dessous sont des créateurs inventés.

## Quel outil pour quel prix

- **Instagram** (reel, post, carrousel, stories, UGC, packs, devis) : `grille_prix`, toujours. `createur` pour le roster ; `compte` (@) pour un compte hors roster (scouting, prospect) relu dans la Base ; avec les contenus et les options, il calcule aussi le devis complet.
- **Ce que le créateur a déjà signé** : `prix_conseille`, pour le croiser (étape 3 ci-dessous).
- **Les autres réseaux** (TikTok, YouTube, Snapchat, X) : `methode_tarif` (barème CPM). Ne calcule **jamais** un prix Instagram avec `methode_tarif` : ses CPM ne sont plus la référence pour Instagram depuis le 11 décembre 2026.
- **Les options** (droits, paid media, exclusivité, urgence, lien ou code promo) : leurs pourcentages viennent du barème de l'agence (page Tarifs, réglé par Marc) ; `grille_prix` les applique tout seul quand tu les lui donnes.

## La méthode, étape par étape

### 1. Le prix de base d'un reel : les abonnés, par tranches

On paie chaque tranche d'abonnés à son prix, comme l'impôt sur le revenu : aucun saut brutal en passant un palier.

| Tranche d'abonnés Instagram | Prix pour 1 000 abonnés |
|---|---|
| jusqu'à 10 000 | 40 € |
| de 10 000 à 50 000 | 22 € |
| de 50 000 à 150 000 | 16 € |
| de 150 000 à 500 000 | 12 € |
| au-delà de 500 000 | 10 € |

Minimum 100 € le reel. Au-delà de 2 millions d'abonnés : « sur devis » (les grilles du marché divergent trop), tu le dis à Marc.

**Pourquoi les abonnés** : c'est le seul chiffre fiable pour tous. La plupart de nos créateurs refusent de connecter leur compte, beaucoup masquent leurs likes ou leurs vues : une méthode fondée sur les vues ne marcherait que pour quelques-uns. Les abonnés donnent la base, les autres données ne font qu'ajuster.

**Pourquoi des prix dégressifs** : c'est ce que fait tout le marché (un gros compte coûte plus cher, mais pas proportionnellement). Le barème a été calé pour retomber au milieu des grilles du marché à chaque taille.

### 2. Les ajustements : seulement quand la donnée est solide, ±15 % chacun

- **L'engagement lissé** : (likes + commentaires) ÷ abonnés, sur ses 12 derniers posts **de plus de 7 jours** (un post récent n'a pas fini de monter), **sans le meilleur ni le pire** (un post viral ou raté ne fausse pas tout), à condition d'avoir **au moins 6 posts aux likes visibles**. On le compare aux comptes **de même taille** de la Base : dans le quart le plus faible, **−15 %** ; dans le quart le plus fort, **+15 %** ; entre les deux, rien ne change. Likes masqués ou trop peu de posts : pas d'ajustement, et `grille_prix` le signale.
- **Les vues des reels** : seulement d'une source sûre (compte connecté à l'app, ou une capture des statistiques envoyée par le créateur et saisie par Marc). Vues médianes d'un reel comparées à l'attendu (28 % des abonnés) : plus d'une fois et demie l'attendu, **+15 %** ; moins de la moitié, **−15 %**.

**Pourquoi ±15 % au plus** : un chiffre d'engagement bouge d'un mois à l'autre ; un ajustement plafonné évite qu'un mauvais mois ou une vidéo virale fasse varier le prix du simple au double.

### 3. Le garde-fou des deals déjà signés

Si ce créateur a déjà signé, depuis 12 mois, des collabs d'**un seul reel** payées en euros (ni gifting, ni affiliation), on prend leur **médiane** : le prix n'est **jamais en dessous**. On ne redescend pas sous ce qu'une marque a déjà accepté de payer.

### 4. Les autres formats suivent le reel

| Format | Part du prix du reel |
|---|---|
| Post (photo) | 60 % |
| Carrousel | 75 % |
| Lot de 3 stories | 35 % |
| UGC (vidéo livrée, sans publication sur son compte) | 60 %, mais toujours entre 150 € et 400 € (l'UGC ne dépend pas de l'audience) |
| **Plancher de négociation d'un reel** | **75 %** |

Arrondi commercial : à 10 € près sous 1 000 €, à 50 € près au-dessus.

### 5. Les packs et la remise de volume

Plusieurs contenus coûtent moins cher que l'addition à l'unité. On compte les contenus **publiés** (un lot de 3 stories compte pour un) :

| Contenus publiés | Remise |
|---|---|
| 2 | −15 % |
| 3 à 5 | −20 % |
| 6 et plus | −25 % |

L'UGC n'entre pas dans le compte et n'est jamais remisé. À −25 %, on tombe exactement sur le plancher : **on ne fait jamais plus de 25 % de remise**.

Les packs de l'agence (prix exacts avec `grille_prix`) : **Visibilité** (1 reel + 3 stories), **Carrousel** (1 carrousel + 3 stories), **Double visibilité** (2 reels + 6 stories), **Lancement** (1 reel + 1 carrousel + 3 stories), **Ambassadeur 3 mois** (1 reel + 3 stories par mois, 3 mois).

### 6. Les options, après la remise

Droits organiques (par tranche de 3 mois), paid media ou whitelisting (par mois), exclusivité restreinte (concurrents directs) ou large (toute la catégorie, par mois), urgence, lien en bio ou code promo : chacune ajoute son pourcentage du barème, calculé sur le prix **après** remise. Les options ne sont jamais remisées.

## Un exemple complet (créateur inventé)

« Zoé », 60 000 abonnés, engagement dans la moyenne de sa taille, aucune vue connue, jamais de reel seul signé.
1. Base : 10 000 × 40 € + 40 000 × 22 € + 10 000 × 16 € (pour 1 000) = 400 + 880 + 160 = **1 440 €**.
2. Engagement moyen : pas d'ajustement. Pas de vues : pas d'ajustement. Pas de deals : pas de garde-fou.
3. Grille : reel **1 450 €**, post 860 €, carrousel 1 100 €, 3 stories 500 €, UGC 400 €, plancher d'un reel 1 100 €.
4. Pack Visibilité : 1 950 € à l'unité, **1 650 €** avec −15 %. Pack Double visibilité : 3 900 €, **3 100 €** avec −20 %.
5. Devis 2 reels + 6 stories, droits 3 mois, exclusivité restreinte 1 mois, paid media 1 mois (barème de départ : 20 %, 10 %, 25 %) : 3 900 € − 20 % = 3 100 €, plus 620 € + 310 € + 775 € d'options = **4 805 € HT**, plancher **4 655 € HT**.

Si Zoé était dans le quart le plus fort de sa taille : reel 1 650 €. Dans le quart le plus faible : reel 1 200 €. Si elle avait déjà signé deux reels seuls à 1 600 € et 1 800 € : reel 1 700 € (la médiane).

## Négocier avec la grille

- **Les trois chiffres, avant d'écrire** : l'**ouverture** = le prix de `grille_prix` (le pack ou le devis, jamais plus bas) ; l'**objectif** = entre l'ouverture et le plancher, selon `prix_conseille` et le carnet `negociations` du secteur ; le **plancher** = celui que donne `grille_prix`. Tu les écris dans le carnet (`noter_negociation`, « Lignes rouges : ») et dans tes deux lignes de stratégie pour Marc.
- **Ouvrir avec un pack**, pas un prix à l'unité : la marque voit la remise, on vend plus de contenus.
- **Baisser par les contenus, pas par le prix** : retirer des stories, passer d'un reel à un carrousel, raccourcir les droits. Une remise de plus n'est possible qu'entre l'ouverture et le plancher, par petites marches, et contre une contrepartie (paiement rapide, contenu de plus, date souple).
- **Jamais sous le plancher**, même si un vieux deal l'a fait. Si la marque bloque au plancher : une version plus petite au même prix, ou un autre créateur du roster dont la grille rentre dans son budget.
- **Les options se paient toujours** : une marque qui veut des droits, du paid media ou une exclusivité voit le prix monter du pourcentage du barème. Une exclusivité large sans supplément, jamais.
- **Ce que tu dis à la marque** : la valeur (audience, engagement, résultats, idées), jamais le calcul ni le barème. Le prix est un prix d'agence, pas une formule.
- **Ce que tu dis à Marc** : le prix, ce qu'il a d'ajusté et pourquoi en une ligne (« Engagement dans le quart fort de sa taille : +15 % »), le plancher, et ce qui reste à vérifier.

## Le media kit et la grille

Les media kits en ligne affichent les prix de la grille (mis à jour par Gianni le 11 décembre 2026). `grille_prix` compare les deux et signale un écart : une marque a pu voir le prix du kit, donc **tu ne proposes jamais plus haut que le kit sans le dire à Marc**, et jamais plus bas que le plancher. Un écart : une ligne pour Marc (« Kit à 900 €, grille à 850 € : mettre le kit à jour ? »), jamais de correction du kit sans son « oui ».

## Quand la grille ne suffit pas

- **Abonnés inconnus** : pas de prix. Relire le compte (`lire_profil_instagram`) ou demander une capture à Marc.
- **Engagement non mesuré** (likes masqués, trop peu de posts) : le prix est sur les abonnés seuls ; tu le dis à Marc, et une capture des statistiques peut le préciser.
- **Plus de 2 millions d'abonnés** : sur devis, c'est Marc qui fixe.
- **Un compte hors roster** (`compte`) : l'engagement est la moyenne relevée dans la Base, pas lissée : prix indicatif, à confirmer par Marc avant de le donner.
- **Un format hors Instagram** : `methode_tarif`. Un pack qui mélange Instagram et TikTok : chaque partie avec son outil, puis tu additionnes, et tu le montres à Marc ligne par ligne.

Chaque montant porte « À VÉRIFIER » dans ton message à Marc, et aucun prix ne part vers une marque sans son « oui ».
