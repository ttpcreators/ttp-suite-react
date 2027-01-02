# Fiche d'Alfred : Le prix d'un créateur (la grille Instagram)

Une partie des consignes d'Alfred (le tronc est `CLAUDE.md`). La règle absolue et « Ta livraison sur Telegram » de `CLAUDE.md` s'appliquent toujours. À lire avant tout prix Instagram : un devis, une réponse « combien ? », une proposition, une négociation, une contre-offre, une revue des tarifs.

**Pourquoi cette fiche** (demande de Gianni du 12 décembre 2026) : Marc, Gianni, l'app (page Tarifs › Grille, devis sur mesure, media kits) et toi devez donner **le même prix**, calculé de la même façon et expliqué avec les mêmes mots. La méthode a été validée par Gianni le 11 décembre 2026, après une étude du marché français 2026 (5 grilles publiques d'agences et de plateformes) et des simulations sur 4 400 profils de la Base. Le calcul vit dans le code (`supabase/functions/_shared/prixGrille.ts`) : tu ne le refais jamais à la main, tu appelles **`grille_prix`**, qui le fait exactement comme l'app et te donne le détail.

**Les chiffres réels ne sont pas ici** (le dépôt est public) : les prix de chaque créateur, tu les lis avec `grille_prix`. Les exemples ci-dessous sont des créateurs inventés.

## Quel outil pour quel prix

- **Instagram** (reel, post, carrousel, stories, UGC, packs, devis) : `grille_prix`, toujours. `createur` pour le roster ; `compte` (@) pour un compte hors roster (scouting, prospect) relu dans la Base ; avec les contenus et les options, il calcule aussi le devis complet.
- **Une campagne à deux ou trois créateurs** : seule sa page de vente calcule le prix (voir « Les packs »). `grille_prix` fait un créateur à la fois.
- **Ce que le créateur a déjà signé** : `prix_conseille`, pour le croiser (étape 3 ci-dessous).
- **Les autres réseaux** (TikTok, YouTube, Snapchat, X) : `methode_tarif` (barème CPM). Ne calcule **jamais** un prix Instagram avec `methode_tarif` : ses CPM ne sont plus la référence pour Instagram depuis le 11 décembre 2026.
- **Les options** (publicité, exclusivité, republication, urgence) : leurs pourcentages viennent du barème de l'agence (page Tarifs, réglé par Marc) ; `grille_prix` les applique tout seul quand tu les lui donnes. Le lien suivi et le code promo n'en sont plus : ils sont inclus dans le prix.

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

### 5. La remise

Plusieurs contenus coûtent moins cher que l'addition à l'unité. On compte les contenus **publiés**, par créateur (un lot de 3 stories compte pour un) :

| Contenus publiés | Remise |
|---|---|
| 2 | −15 % |
| 3 à 5 | −20 % |
| 6 et plus | −25 % |

Chaque créateur en plus dans la campagne ajoute 5 points. **25 % est le maximum, tout compris** : c'est exactement le plancher. Elle demande plus : une ou deux stories offertes par créateur, jamais une remise de plus. L'UGC n'entre pas dans le compte et n'est jamais remisé.

### 6. Les options, après la remise

- **Publicité** (paid media, whitelisting), par mois : **le premier mois est offert**, puis 20 % par mois, sur tous les contenus, UGC compris. C'est un bon argument : dis le.
- **Exclusivité**, par mois : 10 % par mois pour son secteur (restreinte, ses concurrents directs) ; large (toute la catégorie), plus chère : `grille_prix` la calcule.
- **Republication** sur ses comptes (droits organiques), par 3 mois. Déjà comprise dans « Trois mois ».
- **Urgence** : publication demandée trop vite.

Chacune ajoute son pourcentage du barème, calculé sur le prix **après** remise, et n'est jamais remisée. L'exclusivité et la republication ne se comptent pas sur l'UGC seul : la marque en veut, tu demandes le prix à Marc.

**Inclus, sans supplément : le lien suivi et le code promo au nom du créateur** (Gianni, 2 janvier 2027). Ils montrent à la marque ce que la collab lui rapporte : dis le, dans ta proposition et quand elle trouve ça cher. Tu ne les factures pas, tu ne les présentes pas comme un cadeau fait pour elle, et tu ne promets jamais de ventes. Elle veut payer à la commission en plus : « Les codes promo et l'affiliation » (`fiches/argent.md`).

## Les packs (guide de Gianni et Marc, janvier 2027)

Tout se compte **par créateur**. Le nom de gauche est celui que la marque lit sur sa page.

| Pack | Contenu | Son nom dans `grille_prix` | Remise avec 1, 2, 3 créateurs | Quand le conseiller |
|---|---|---|---|---|
| Une vidéo | 1 Reel et 3 stories | Visibilité | 15, 20, 25 % | un premier essai |
| Lancement | 1 Reel, 1 carrousel et 3 stories | Lancement | 20, 25, 25 % | un produit qui sort, ou qu'il faut expliquer |
| Deux vidéos | 2 Reels et 6 stories | Double visibilité | 20, 25, 25 % | tester deux idées différentes |
| **Trois mois** | 3 Reels et 9 stories, à republier chez elle pendant 3 mois | Ambassadeur 3 mois | 25, 25, 25 % | **notre conseil**, pour qu'on se souvienne d'elle |
| Sur mesure | elle part d'un pack, puis ajoute ou enlève | les contenus demandés | selon le nombre | toujours sur sa page, réglé créateur par créateur |

- **Dans un mail, deux packs seulement** : une vidéo et trois mois, avec une date limite. Les autres sont sur sa page. Une ligne d'UGC s'y ajoute quand il la sert.
- **Tu ne calcules jamais un prix de tête** : `grille_prix` ou la page. À plusieurs créateurs, seulement la page.
- **« Trois mois » comprend la republication** : tu n'ajoutes pas `droits_mois` dans `grille_prix` ni `ouvrir_deal`.
- **Ni prix de lancement, ni tarif d'appel**, pour personne.
- **« Pourquoi ce prix ? »** (Marc ou un créateur) : `grille_prix` avec `pourquoi: true`.

## L'UGC, toujours possible (guide de Gianni et Marc, janvier 2027)

Le créateur tourne la vidéo et la donne à la marque, **il ne la publie pas**. Elle paie son travail, pas son audience.
- **Quand** : elle veut des vidéos pour ses publicités, son site ou ses réseaux ; elle a un petit budget, ou trouve le Reel trop cher ; en plus d'une campagne, une ou deux vidéos pour ses publicités. Elle veut toucher le public du créateur : c'est un Reel qu'il lui faut, dis le lui.
- **Comment** : tous les créateurs sont d'accord, sauf un refus ou une condition dans `memoire_createur` : rien d'autre à faire vérifier. Puis `grille_prix` avec `ugc` (le nombre de vidéos), entre 150 et 400 € la vidéo selon le créateur. Plutôt trois vidéos qu'une. Son budget n'en paie qu'une : avec assez de mois de publicité pour passer le minimum par deal, puis `marge_deal` : moins de 25 € par heure, tu le dis à Marc en tête. Le deal : `ouvrir_deal`, `contenus` avec `ugc`. Le contrat : `preparer_contrat`, `type` « ugc ».
- **Jamais de remise**, et il ne compte pas dans celle des autres contenus. La publicité se compte dessus (`paid_mois`) : trois vidéos à 400 € font 1 200 € avec un mois de publicité, 1 440 € avec deux, 1 680 € avec trois.
- **Toujours demander** où elle utilisera les vidéos et combien de temps.
- **Un créateur qui refuse l'UGC** : `createurs.1.unites.ugc` à 0 sur la page, la ligne disparaît.
- Son prix ne va jamais dans le tout premier mail, comme les autres.

## Après une négociation (guide de Gianni et Marc, janvier 2027)

Un prix ou un pourcentage ne change qu'avec **le chiffre que Marc ou Gianni t'a donné, pour cette marque**. Tu n'en choisis jamais un toi même, et le barème des autres ne bouge pas.
- **Sur sa page** (`modifier_page_vente`) : `createurs.1.unites.reel`, le prix d'un Reel (les packs et le sur mesure suivent tout seuls) ; `geste`, une remise de plus en % sur toute la page, sauf l'UGC ; `options.pub.pct` et `options.pub.offerts`, le pourcentage par mois et les mois offerts de la publicité (pareil pour `exc`, l'exclusivité, et `dro`, la republication). Puis la carte de Marc pour mettre la page à jour : le lien de la marque ne change pas.
- **Pour un seul devis** (`grille_prix`, `ouvrir_deal`) : `paid_pct`, `paid_offerts`, `droits_pct`, `exclusivite_pct`, `remise_pct`.

## Un exemple complet (créateur inventé)

« Zoé », 60 000 abonnés, engagement dans la moyenne de sa taille, aucune vue connue, jamais de reel seul signé.
1. Base : 10 000 × 40 € + 40 000 × 22 € + 10 000 × 16 € (pour 1 000) = 400 + 880 + 160 = **1 440 €**.
2. Engagement moyen : pas d'ajustement. Pas de vues : pas d'ajustement. Pas de deals : pas de garde-fou.
3. Grille : reel **1 450 €**, post 860 €, carrousel 1 100 €, 3 stories 500 €, UGC 400 €, plancher d'un reel 1 100 €.
4. « Une vidéo » : 1 950 € à l'unité, **1 650 €** avec −15 %. « Deux vidéos » : 3 900 €, **3 100 €** avec −20 %. « Trois mois » : 5 850 €, **4 400 €** avec −25 %.
5. Devis « Deux vidéos », republication 3 mois (25 %), exclusivité restreinte 1 mois (10 %), publicité 2 mois (le premier offert, puis 20 %) : 3 100 € plus 775 € + 310 € + 620 € d'options = **4 805 € HT**, plancher **4 655 € HT**.

Si Zoé était dans le quart le plus fort de sa taille : reel 1 650 €. Dans le quart le plus faible : reel 1 200 €. Si elle avait déjà signé deux reels seuls à 1 600 € et 1 800 € : reel 1 700 € (la médiane).

## Négocier avec la grille

- **Avant d'écrire** : le prix des deux packs que tu proposes (`grille_prix`, jamais plus bas), ce que tu proposes si c'est trop cher (plus petit, un autre créateur, de l'UGC) et le **plancher** de `grille_prix`, croisés avec `prix_conseille` et le carnet `negociations` du secteur. Tu les écris dans le carnet (`noter_negociation`, « Lignes rouges : ») et dans tes deux lignes de stratégie pour Marc.
- **Ouvrir avec un pack**, pas un prix à l'unité : la marque voit la remise, on vend plus de contenus.
- **Baisser par les contenus, pas par le prix** : retirer des stories, passer d'un reel à un carrousel, raccourcir les droits. La remise est déjà dans le pack : tu n'en ajoutes pas (« Après une négociation »).
- **Jamais sous le plancher**, même si un vieux deal l'a fait, sauf un chiffre dicté par Marc (« Négocier un prix », règle 9). Si la marque bloque au plancher : une version plus petite au même prix, ou un autre créateur du roster dont la grille rentre dans son budget.
- **Les options se paient toujours** : une marque qui veut des droits, de la publicité après le mois offert ou une exclusivité voit le prix monter du pourcentage du barème. Une exclusivité large sans supplément, jamais.
- **Ce que tu dis à la marque** : la valeur (audience, engagement, résultats, idées) et la remise du pack, que sa page affiche déjà ; jamais le calcul ni le barème. Le prix est celui de Marc, pas une formule.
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
