# Style « B » : suivi de la refonte page par page

Choisi par Marc le 5 décembre 2026. Inspiration : un tableau de bord sobre. Version « B » :
calme, l'usage réel de chaque page reste au centre (ce n'est pas un simple tableau de bord).

> **Depuis la refonte des 21 et 22 décembre 2026** (règles validées par Marc, appliquées par le
> tour visuel, PR 610 à 620) : bleu pour l'action et les sélections (plus de noir), cartes
> blanches à bord fin, coins de 20 px et `shadow-card`, graisses 400 et 500, rouge pour tout
> retard. Depuis le 30 décembre 2026, les titres des pages Facturation, Documents et Contrats
> (ligne, fiche, section) sont en gras : `font-titre`. Quand une règle ci-dessous dit autre chose (orange des retards, cartes sans bordure,
> boutons et repères noirs), c'est la refonte qui gagne.

## Les règles

- Grands chiffres en police très fine (`font-extralight`, `tracking` serré, `tabular-nums`).
- Cartes blanches aux coins très arrondis (`rounded-[22px] bg-surface`) sur le fond gris.
- Bouton rond ↗ en haut à droite d'une carte pour ouvrir la page liée.
- Filtres et onglets en pilules, avec leur compteur (`Tabs`, option `count`).
- Noir et blanc plus une seule couleur : l'orange des retards (jeton `wait` : `text-wait`,
  `bg-wait`, `--color-wait`). Le rouge reste réservé à l'argent en retard et à la priorité
  haute (règles de `CLAUDE.md`).
- Hachures pour « le reste » (barre ou anneau).
- La barre de gauche (rail d'icônes + menu, pilule noire) ne change pas.
- Priorité : le téléphone (375 × 812) doit être très lisible ; vérifier ensuite l'ordinateur
  (1440 × 900).

## Les briques partagées

`src/components/ui/big-stat.tsx` :

| Brique | Pour |
|---|---|
| `BigStat` | Grand chiffre fin avec son libellé ; avec `onClick`, c'est un filtre (`active`). `late` le passe en orange. |
| `CardB` | Carte blanche très arrondie. |
| `OpenButton` | Bouton rond ↗ qui ouvre une page. |
| `SideCard` | Carte de colonne avec titre et bouton ↗ (droite sur ordinateur, sous la liste sur téléphone). |
| `MiniTile` | Petite tuile grise avec un chiffre moyen. |
| `HatchBar` | Barre de progression : fait en noir, reste en hachures, repère orange. |
| `HATCH` | Le motif de hachures, pour un anneau ou une autre forme. |

Deux briques plus anciennes ont été passées en style B (décembre 2026), ce qui habille d'un coup
les pages qui s'en servent :

- `StatsBento` (`src/components/ui/stats-bento.tsx`) : une carte blanche, grands chiffres fins,
  sans filets ; sur iPhone, la même carte en 2 × 2. Pages : Facturation, Briefs, Bilans, Gifting,
  Idées, Prospection, Reversements, WhatsApp, espace créateur.
- `PhoneStrip` (`src/components/ui/phone-bar.tsx`) : la carte 2 × 2 du téléphone ; la case
  choisie prend un fond gris, plus de bleu.

À savoir : le thème « studio » fixe le poids des grands chiffres à 450 (`src/index.css`, règle
« chiffres légers »). `font-extralight` ne s'y voit donc pas : c'est le rendu validé par Marc.

À savoir aussi (22/12/2026) : les anciennes cartes très arrondies sans classe `border` (`CardB`,
`EmptyState`, les blocs `rounded-[24px] bg-surface`…) reçoivent leur arrondi de 20 px et leur bord
fin d'une règle de `src/index.css` (« Anciennes cartes »), en clair comme en sombre. Une carte
neuve s'écrit en toutes lettres : `rounded-[20px] border border-border bg-surface shadow-card`
(c'est ce que fait `DashPanel`).

En sombre, les cartes n'ont pas d'ombre portée, mais `--shadow-card` reste une ombre valable (vide,
`0 0 #0000`), jamais `none` : `shadow-card` se combine aux traits et aux anneaux (`ring-1`, anneau
de focus) dans une seule liste d'ombres, et `none` dans une liste annule toute la liste, le trait
avec. C'est ce qui effaçait le bord des onglets et des éléments choisis en sombre. Le test
`src/lib/cartesBordFin.test.ts` garde les deux points.

## Avancement

Ordre : les pages les plus ouvertes sur téléphone, puis l'espace créateurs, puis le reste.
Chaque page passe par une capture téléphone et ordinateur montrée à Marc, puis son « oui ».

| Page | Fichier | État |
|---|---|---|
| Aujourd'hui | `src/views/Aujourdhui.tsx` | ✅ en ligne (PR 381), refaite au lot 1 de [`PARCOURS.md`](PARCOURS.md) |
| To-do | `src/views/Todo.tsx` | ✅ en ligne (grands chiffres filtrants, « En cours » en gris) |
| Collabs | `src/views/Collabs.tsx` | ✅ en ligne (carte unique : chiffres, barre production, retards par personne ; frise et phases en noir et gris) |
| Centre de notifications | `src/components/ui/notification-panel.tsx`, `notifications.tsx` | ✅ en ligne (grand chiffre des non lues, onglets en pilules, une seule carte, points noirs) |
| Contacts | `src/views/Contacts.tsx` | ✅ en ligne (carte de chiffres sans filets, filtres et barre en noir) |
| Facturation | `src/views/Facturation.tsx` | ✅ en ligne (cartes de chiffres et de marge, commission en noir, tableau sans cadre) |
| Roster | `src/views/Roster.tsx` | ✅ en ligne (carte de chiffres sans filets) |
| Espace créateurs | `src/views/CreatorSpace.tsx` et onglets | ✅ style B en ligne, puis aligné sur l'agence le 22/12/2026 : chaque onglet a les cartes à bord fin de 20 px, les boutons bleus, le retard en rouge et les états vides `EmptyState` ; le menu « Plus » et Paramètres reprennent les briques du Menu de l'agence (`MENU_CARD`, `MenuSection`, `MenuLine` dans `src/components/mobile/more-screen.tsx`) |
| Les autres pages | `src/views/*` | ✅ en ligne (PR 401 : bandeaux à filets remplacés par une carte blanche, cartes sans bordure ni ombre, décor bleu en noir ; tuiles de Comparaison des Stats en gris) |

Changement d'usage à connaître : sur Aujourd'hui, la fiche de détail ne s'ouvre plus d'office
(décembre 2026) ; on clique une ligne pour l'ouvrir. Depuis le lot 1 du parcours
([`PARCOURS.md`](PARCOURS.md)), la colonne de droite montre « Du contact au paiement ».
