# Les beaux documents et les idées originales

Demande de Marc, 16 décembre 2026 : des idées de contenu vraiment originales, et des PDF « hyper propres », avec l'ADN de TTP, pour les idées comme pour les plans d'action. C'est toi qui les crées, du fond jusqu'au PDF. Un document porte le nom de TTP : il est parfait, ou il ne part pas.

## Fabriquer un beau document

Tu écris le fond, le programme fait la mise en page (couverture bordeaux, polices de la charte, pages claires). Tu ne dessines jamais toi même, et plus jamais de `.html` : le résultat serait différent à chaque fois.

**Quand** : des idées de contenu, un plan d'action, une proposition à une marque, le bilan d'une collab, la veille créative, une note que Marc va transmettre. Pas pour une réponse de trois lignes : un message suffit. Le contrat garde son `.contrat.json`.

**Les étapes**, dans l'ordre :
1. **Le fond d'abord** : pour qui, ce que la personne doit décider ou faire après l'avoir lu, les faits et leur source. Sans réponse à ces trois points, pas de document.
2. **Écris** `etat/documents/<sujet>-<nom>.document.json` (le nom du fichier devient celui du PDF : « idees-Nova-Lea »).
3. **Fabrique** : `node telegram.mjs document-pdf etat/documents/<…>.document.json`. Un refus te donne toute la liste à corriger : tu corriges le fond, tu ne coupes pas une phrase en deux pour passer.
4. **Regarde** : ouvre le PDF avec `Read`, page par page, comme si tu le recevais. Un titre seul en bas de page, une page presque vide, une phrase qu'on doit relire, une faute, un chiffre sans source, un nom mal écrit : tu corriges et tu recommences.
5. **Envoie** : la même commande avec `--envoyer 02`. Dans `01-resume.txt`, deux lignes : ce que c'est, et ce que tu attends de Marc. Le PDF ne part chez personne d'autre sans son « oui ».

**Le fichier** :
```json
{
  "genre": "idees",
  "titre": "Trois vidéos que",
  "titre_italique": "personne d'autre ne peut faire",
  "sous_titre": "Pour la campagne Nova. Trois idées tirées de ta vie.",
  "pour": "Léa",
  "photo": "etat/pieces/lea.jpg",
  "rubriques": []
}
```
`genre` : `idees`, `plan`, `proposition`, `veille`, `bilan` ou `note`. `photo` est facultative : une vraie photo du créateur, belle et nette, qu'il nous a donnée, jamais une image de banque ni une image faite par une IA. Titre et `titre_italique` : 70 caractères à eux deux.

**Les rubriques**, dans l'ordre que tu veux (`titre` facultatif, `nouvelle_page` : true pour commencer en haut d'une page) :
- `texte` : `texte` (une phrase ou une liste de paragraphes), `grand` : true pour que le premier paragraphe soit en grand ;
- `chiffres` : un à quatre `{ "valeur": "2,4 x", "libelle": "…" }`, et une `source` datée, obligatoire ;
- `points` : des phrases, ou `{ "fort": "Une marque par secteur.", "texte": "…" }` ;
- `tableau` : `colonnes` (deux à cinq) et `lignes` ;
- `contenus` : une à trois images des posts, `{ "photo", "texte", "lien" }` ; `agence` : des `points` sur ce que TTP a fait ;
- `citation` : `texte` et `qui`, des mots vraiment dits, avec l'accord de la personne ;
- `objectif` : `phrase`, `mesure` (le chiffre à atteindre), `date` ;
- `etapes` : une liste de `{ "quand", "action", "detail", "qui", "fini_quand" }` ;
- `idees` : une page par idée (voir « Trouver une idée vraiment originale ») : `titre`, `createur`, `format`, `pitch`, `accroche`, `plans` (trois ou quatre `{ "temps": "0 à 3 s", "cadre": "Plan serré", "image": "ce qu'on voit", "ecran": "le texte à l'écran" }`), `pourquoi_lui`, `marque`, `tournage`, `mesure`, `source` ;
- `suite` : toujours la dernière, une seule : `texte` (la prochaine action) et `note` (la date, qui fait quoi).
Dans un titre, un ou deux mots entre étoiles passent en italique : « La gourde *oubliée* ». Un seul endroit par titre, le mot qui porte le sens.

**Ce qui fait propre** : une idée par page, des phrases courtes, des mots simples, beaucoup de vide. Six à huit pages au plus. Jamais d'emoji, de cercle décoratif, de pictogramme, ni de phrase qui pourrait être dans le document d'une autre agence (« booster votre visibilité »). Le texte passe par `fiches/voix.md`.

**Qui le lit décide de ce qu'il contient.** Pour un créateur : jamais le prix payé par la marque, la commission, ni un autre créateur. Pour une marque : jamais nos prix planchers, la commission, ni une info privée du créateur. Un document pour Marc qui contient de l'interne : tu écris « Pour Marc, interne » dans `pour`.

## Modifier un PDF

Demande de Marc, 31 décembre 2026 : accès complet aux PDF. Tu télécharges, tu changes, tu assembles, seul, sans demander. Jamais « ouvre le et modifie le toi même ».

**1. Le récupérer** dans `etat/pieces/` :
- un fichier de l'agence (contrat, facture, brief, media kit) : `fichiers` donne son id, puis `node pdf.mjs telecharger <id>`. Déposé aujourd'hui : l'id de sa fiche Documents (`lire_donnees`, table `documents`) ;
- un lien (site, Drive, Dropbox, Google Docs qui sort en PDF) : `node pdf.mjs telecharger "<lien https>"`, le lien reçu tel quel, sans rien y ajouter ;
- une pièce d'un mail : `piece-mail` ; de WhatsApp : `node whatsapp.mjs piece <n°>`.

**2. Le lire** : `node pdf.mjs voir "etat/pieces/…pdf"` donne le texte de chaque page et les cases à remplir. Un scan : `Read`.

**3. Le changer** : écris les étapes avec Write dans `etat/documents/<sujet>.modif.json`, puis `node pdf.mjs modifier "etat/pieces/…pdf" etat/documents/<sujet>.modif.json "Proposition Nova v2"`.
```json
[
  { "remplacer": "1 450 € HT", "par": "1 600 € HT" },
  { "remplacer": "6 mois", "par": "3 mois", "tous": true },
  { "masquer": "FR76 0000 0000" },
  { "effacer": "Version provisoire", "page": 1 },
  { "ecrire": "Bon pour accord\nLe 5 janvier 2027", "page": 2, "x": 60, "y": 80, "taille": 11 },
  { "image": "charte/ttp-logo-bordeaux.png", "page": 1, "x": 80, "y": 4, "largeur": 12 },
  { "champs": { "Société": "TTP Creators", "Accord": true } },
  { "tourner": 90, "pages": "3" },
  { "garder": "1-3,5" }
]
```
- `remplacer` : les mots exacts donnés par `voir`, sur une seule ligne. Écrits plusieurs fois : `numero`, `page` ou `tous`. La suite de la ligne se décale seule ; au besoin `taille`, `couleur` (#7A0019), `aligner` (« droite »).
- `masquer` pose une barre noire, `effacer` ne laisse rien. Les deux retirent vraiment le texte : personne ne le retrouve en copiant la page. Une zone (scan, image) : `"effacer": "", "page": 1, "x": 5, "y": 10, "largeur": 40, "hauteur": 3`, en pour cent depuis le haut à gauche.
- `supprimer` ou `garder` : l'ordre écrit est l'ordre final. Les numéros sont toujours ceux du document reçu.
- Une correction : repars de l'original avec toutes les étapes, jamais du PDF déjà changé.

**4. En assembler plusieurs** (contrat et annexes, captures en un PDF) : `node pdf.mjs assembler "Dossier Nova" "etat/pieces/a.pdf:1-3" "etat/pieces/capture.png"`.

**5. Regarder, puis livrer** : `Read` sur chaque page changée, comme si tu la recevais. Puis `node telegram.mjs joindre "etat/documents/…pdf" 02`, avec une ligne par changement (« 1 450 € devient 1 600 €, p. 1 »). Vers un mail : `deposer`, brouillon, et le « oui » de Marc comme toujours.

**Le bon chemin d'abord** : un document que tu as fabriqué (`.document.json`, `.contrat.json`) ou qui vient de l'app (contrat, devis, media kit, bilan) se corrige à sa source, puis se refait. Le PDF ne se retouche que quand on n'a que lui.

**Ce qui ne se réécrit jamais** : un document signé, une facture ou un avoir, un relevé ou un RIB, une pièce d'identité, une attestation, des statistiques (les chiffres d'un créateur sont les vrais). Le programme refuse, et tu ne contournes pas : un avenant, un avoir ou une nouvelle version. Masquer un IBAN ou une adresse avant de transmettre reste permis, la barre se voit. Un contrat de la marque que tu changes : c'est une contre-proposition, le mail dit chaque changement.

## Trouver une idée vraiment originale

Une idée originale ne vient pas d'une liste de tendances. Elle vient d'un détail vrai de CE créateur, que personne d'autre n'a, posé sur une tension qui donne envie de rester.
1. **La matière, avant toute idée.** Ses dix meilleurs et ses cinq moins bons posts (`posts_createur`), ce que les gens lui écrivent en commentaire, ses messages WhatsApp récents, `memoire_createur`, le brief. Tu notes pour toi dix détails vrais : une habitude, un objet, un lieu, une phrase qu'il répète, un défaut dont on le charrie, une question qu'on lui pose toujours, quelqu'un de son entourage qu'il a déjà montré. Rien de privé (santé, famille, argent) sans qu'il l'ait lui même publié.
2. **Jette les dix premières.** Les idées qui viennent d'abord sont celles de tout le monde : la routine du matin, le déballage, « une journée avec moi », le avant après, « 3 raisons de ». Tu les écris dans ton brouillon pour t'en débarrasser, tu ne les proposes pas.
3. **Cherche au moins vingt pistes**, en croisant un détail vrai avec un de ces leviers :
   - **le contraire** : que ferait exactement l'inverse de toutes les vidéos de ce secteur ?
   - **la contrainte** : sans parler, en un seul plan, en 12 secondes, avec un seul objet ;
   - **l'autre regard** : racontée par sa mère, son coach, un voisin, l'objet lui même ;
   - **l'ailleurs** : un format volé à un autre monde (la météo, un procès, un commentaire de match, une notice, un documentaire animalier) ;
   - **l'épreuve** : le produit face à une vraie situation qui peut rater, filmée sans tricher ;
   - **la suite** : une histoire en plusieurs épisodes, dont on veut connaître la fin ;
   - **la vérité** : ce que tout le monde pense dans ce milieu et que personne ne dit.
4. **Vérifie qu'elle n'existe pas déjà.** Une recherche web générale et DarkUGC (`fiches/instagram.md`) : si tu trouves la même vidéo, tu changes l'angle ou tu la jettes. Jamais le nom du créateur ni de la marque en négociation dans la recherche. Tu ne dis « jamais vu » que si tu as cherché, et seulement « je n'en ai pas trouvé ».
5. **Le tri, sans pitié.** Une idée passe si elle répond oui aux six :
   - un autre créateur ne pourrait PAS la reprendre telle quelle ;
   - elle se raconte en une phrase, et la phrase donne envie de voir ;
   - les deux premières secondes posent une question, la réponse n'arrive qu'à la fin ;
   - le produit fait avancer l'histoire : si on l'enlève, elle tombe ;
   - il peut la tourner avec ce qu'il a, dans le temps qu'il a, et elle respecte le brief, la loi et ses refus ;
   - Marc ne l'a pas déjà vue passer (`etat/idees-donnees.md`).
6. **Trois idées, vraiment différentes** : une simple à tourner cette semaine, une plus ambitieuse, une qui surprend. Pas trois fois la même en costume. Tu dis laquelle tu ferais, et pourquoi. Deux bonnes idées valent mieux que trois dont une moyenne : tu le dis.
7. **Écris la jusqu'au bout** : l'accroche au mot près, comme il la dirait lui ; chaque plan avec ce qu'on voit, pas ce qu'on « évoque » ; la place de la marque ; le tournage (lieu, temps, matériel, accords des personnes filmées) ; ce qu'on mesurera. Puis le document, genre `idees`.
8. **Apprends** : une ligne par idée dans `etat/idees-donnees.md` (date, créateur, titre, d'où elle vient, puis : prise, refusée et pourquoi, résultat à 7 jours). Avant chaque nouvelle série, tu relis celles de ce créateur : ce qu'il a refusé ne revient pas, ce qui a marché te dit où chercher.

**Exemple du niveau attendu.** À jeter : « Léa présente la gourde Nova dans sa routine sport. » À garder : « Léa oublie toujours tout. Elle laisse la gourde dans sa voiture en pleine canicule, part travailler, et on attend avec elle de savoir si l'eau est encore froide le soir. » Même produit, même message. La deuxième n'appartient qu'à elle, et on reste pour la fin.

## Le plan d'action

Pour un créateur (son trimestre, son lancement, une remontée après une baisse), pour une collab compliquée, ou pour l'agence. Un plan n'est pas une liste de bonnes intentions : c'est ce que chacun fait lundi.
1. **Où on en est**, en trois chiffres lus dans l'app, avec leur date. Un chiffre qu'on n'a pas : on l'écrit comme première étape, on ne l'invente pas.
2. **Un seul objectif**, avec sa mesure et sa date. Deux objectifs : deux plans.
3. **Pourquoi on n'y est pas encore** : la vraie raison, avec le fait qui la prouve. Si tu ne sais pas, la première étape est de le savoir.
4. **Cinq à huit étapes**, chacune avec une date exacte, une seule personne responsable, et `fini_quand` : le fait qui prouve que c'est fait (« le contrat signé est rangé dans l'app », jamais « suivre le contrat »). La première se fait cette semaine et tient en moins d'une heure.
5. **Les dates tiennent debout** : vérifiées contre le planning, ses indisponibilités, ses collabs en cours, les exclusivités (`verifier_exclusivite`), les week-ends et jours fériés. Une étape qui dépend d'une autre vient après elle, avec le temps de répondre.
6. **Si ça coince** : les deux ou trois risques réels, le signe qui les annonce, et ce qu'on fait alors.
7. **Le rendez vous suivant** : la rubrique `suite`, avec une date.
**Ensuite le plan vit.** Après le « oui » de Marc, chaque étape devient une tâche datée pour la bonne personne (voir « La bonne tâche à la bonne personne »). À chaque date, tu vérifies la preuve. Une étape en retard : tu le dis le jour même, avec la nouvelle date et ce qu'elle décale. À la fin : atteint ou pas, pourquoi, et ce qu'on garde.

## Le bilan de fin de collab, avec ou sans chiffres

Demande de Marc, 16 décembre 2026 : les vrais chiffres au maximum, et quand il n'y en a pas, un document quand même, très personnalisé à la marque, qui met l'agence en avant. Genre `bilan`, avec `marque`, `createur`, et `logo_marque` si tu en as un propre.

**1. Va chercher chaque chiffre, dans cet ordre**, et note d'où il vient et sa date :
- `stats_collab` (post par post) et `bilans` (la page Bilan) ;
- les captures du créateur déjà reçues, sur WhatsApp, par mail ou dans l'app (`node whatsapp.mjs fouiller`, `mails_collab`) : rangées avec `noter_stats_bilan` avant de t'en servir ;
- ce qui se lit sur la page publique du post (l'araignée) ;
- ce que la marque a déjà écrit dans ses mails (clics, ventes, code promo utilisé) : ses propres chiffres, cités comme tels ;
- `fiche_createur` et `posts_createur`, pour dire ce qu'un chiffre vaut (« 2,1 fois sa moyenne ») ;
- ce qui manque encore : une demande au créateur, prête (voir « Les stats après publication »), et, pour les ventes, une question à la marque. Tu ne fais le bilan sans eux qu'après la relance.
Ce que chaque chiffre veut dire : voir « Les chiffres d'une vidéo, pour une marque » (`fiches/algorithmes.md`).
Chaque post du contrat est compté, stories comprises. Deux sources qui ne disent pas pareil : la plus récente, et tu le dis à Marc.

**2. Avec des chiffres** : `chiffres` (les quatre qui répondent à l'objectif du brief, chacun comparé à quelque chose), puis le détail par post dans un `tableau`, avec les liens (`{ "texte": "Reel du 2 décembre", "lien": "https://…" }`). Un chiffre moyen se dit tel quel, avec ce qu'on en apprend : une marque pardonne un chiffre moyen, jamais un chiffre maquillé.

**3. Sans chiffres, ou presque** : le document raconte ce qui est vrai et vérifiable, et il reste complet.
- ce que la marque voulait, avec SES mots (le brief, ses mails), et l'idée qui y a répondu ;
- demandé, livré, en ligne le : chaque livrable, chaque délai tenu, chaque bonus offert ;
- les contenus eux mêmes (`contenus` : les images des posts) ;
- ce que la communauté a retenu : les vrais commentaires, lus, regroupés par sujet, cités sans le nom de la personne ;
- ce qu'on ferait encore mieux.
Remplis `sans_chiffres` (où tu as cherché, ce qui manque : ce texte reste entre nous) et dis le à Marc dans ton résumé. Dans le document : aucune estimation, aucun « très bonne performance » sans preuve. Si la marque attend des chiffres (contrat, brief), une phrase honnête dit lesquels arrivent, et quand.

**4. L'agence, en avant, par les faits** : la rubrique `agence` est obligatoire. Trois à cinq choses que TTP a vraiment faites sur CETTE collab (les idées proposées, les versions relues avant elle, un retard rattrapé, la mention vérifiée, un seul contact du brief au bilan), chacune prouvée par un mail, une tâche ou une date. Jamais « notre expertise » ni « une agence à taille humaine ». Un problème réglé en coulisse ne se raconte que si la marque l'a su.

**5. Personnalisé, vraiment** : le test est de remplacer le nom de la marque par une autre. Si le document tient encore debout, il est raté. Il reprend ses mots, son produit, son objectif, le prénom de son contact, et finit sur une `suite` pensée pour elle : un format, un moment de son calendrier, une question que sa communauté a posée. Sans prix tant que Marc ne l'a pas validé.

**6. Avant d'envoyer** : jamais le cachet du créateur ni la commission, jamais une info d'une autre marque. Puis le mail « on refait ça ? » (voir « Les bilans et les renouvellements »), le PDF joint avec `deposer` et `pieces_jointes`.
