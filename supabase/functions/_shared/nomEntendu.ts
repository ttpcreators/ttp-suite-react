// ============================================================================
// _shared/nomEntendu.ts : un nom tel que Marc le dit, ou tel que son vocal est écrit (1er janvier
// 2027). Un nom de marque entendu à l'oral s'écrit souvent autrement : « Verdon » pour « Vardon »,
// « Johanna » pour « Yoana », « Filipe » pour « Philippe ». Une recherche à la lettre ne trouve rien.
// Logique PURE, testée par nomEntendu.test.ts. Sert aux ordres de Marc (ordreMarc.ts) et aux
// recherches qui ne trouvent rien (rechercheNom.ts).
// ============================================================================

/** Sans accent, en minuscules. */
export const plat = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Les mots d'un texte (lettres et chiffres), sans accent. */
export const motsDe = (s: unknown): string[] => plat(s).split(/[^a-z0-9]+/).filter(Boolean);

/** Distance d'édition (Levenshtein), arrêtée au-delà de `max`. */
export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let mini = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      mini = Math.min(mini, cur[j]);
    }
    if (mini > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Comment un mot sonne, en gros, pour une oreille française : « Johanna » et « Yoana » donnent la même chose. */
export function son(mot: string): string {
  return plat(mot).replace(/[^a-z0-9]/g, "")
    .replace(/^(j|y|i)h?(?=[aeou])/, "j")
    .replace(/ph/g, "f").replace(/sch|sh|ch/g, "x").replace(/h/g, "")
    .replace(/qu?|ck|c(?![eiy])/g, "k").replace(/c/g, "s").replace(/g(?=[eiy])/g, "j").replace(/z/g, "s").replace(/w/g, "v").replace(/y/g, "i")
    .replace(/eau|au/g, "o").replace(/ou/g, "u").replace(/ai|ei/g, "e")
    .replace(/(.)\1+/g, "$1")
    .replace(/(?<=..)[estdxp]$/, "");
}

/**
 * À quel point un mot entendu ressemble à un mot écrit : 3 = le même, 2 = le même son, 1 = une ou deux
 * lettres d'écart, 0 = un autre. Jamais pour un mot de moins de trois lettres.
 */
export function proximite(entendu: string, ecrit: string): 0 | 1 | 2 | 3 {
  const a = plat(entendu).replace(/[^a-z0-9]/g, ""), b = plat(ecrit).replace(/[^a-z0-9]/g, "");
  if (!a || !b) return 0;
  if (a === b) return 3;
  if (a.length < 3 || b.length < 3) return 0;
  const sa = son(a), sb = son(b);
  if (sa === sb && sa.length >= 3) return 2;
  const court = Math.min(a.length, b.length);
  const max = court >= 6 ? 2 : court === 5 ? 1 : 0; // à quatre lettres, une seule d'écart fait déjà un autre prénom
  if (max && distance(a, b, max) <= max) return 1;
  return Math.min(sa.length, sb.length) >= 5 && distance(sa, sb, 1) <= 1 ? 1 : 0;
}

/** Des mots trop courants pour désigner quelqu'un à eux seuls. */
export const COURANTS = new Set("les des une pour avec chez dans groupes team equipe agences collab video photo contact info hello bonjour sur par aux est que qui son ses nos vos the and for group groupe entertainment agency agence studio media france paris company brand marque officiel official sarl sas inc ltd".split(" "));

/**
 * Un nom entendu (un ou plusieurs mots) face à un nom écrit : la note du mot le plus parlant, 0 si l'un
 * des mots qui comptent ne se retrouve pas. « Verdon Entertainment » désigne « Vardon Entertainment ».
 */
export function nomProche(entendu: string, ecrit: string): number {
  const dits = motsDe(entendu), noms = motsDe(ecrit);
  const comptent = dits.filter((m) => m.length >= 3 && !COURANTS.has(m));
  if (!comptent.length || !noms.length) return 0;
  const notes = comptent.map((m) => Math.max(0, ...noms.map((n) => proximite(m, n))));
  // Un nom dit en deux mots et écrit en un (« Body Gold », « bodygold »), ou l'inverse.
  const colle = proximite(dits.join(""), noms.join(""));
  return Math.max(colle, notes.every((n) => n > 0) ? Math.min(...notes) : 0);
}
