// ============================================================================
// _shared/cachet.ts : UNE façon d'écrire le cachet d'une collab (colonne texte
// collabs.cachet). Règles PURES, testées par cachet.test.ts ; lues par l'app (champ
// « Cachet » des collabs, src/components/cachet-field.tsx) et par le connecteur Claude
// (creer_element / modifier_element sur la table collabs : un cachet illisible y est refusé,
// avant même le verrou des agents, voir refusCachetOutil). Alfred écrit par ces outils.
//
// Le formulaire choisit une NATURE (montant fixe, gifting, affiliation seule, fixe +
// affiliation) puis un montant HT quand la nature en demande un. Forme écrite (relue sans
// ambiguïté par parseAmountStrict, cachetCurrency et dealKind de l'app, et par le contrôle) :
//   « 1 500 € HT », « gifting », « affiliation », « 1 500 € HT + affiliation »
//   (autres devises : « 550 $ HT », « 300 £ HT », « 800 CHF HT »).
// Les anciennes formes restent lues (« 550 € », « Affiliation seule », « 550 € + affiliation »).
// Un ancien texte libre illisible (« 300 € + produits offerts », « Affiliation + Repas ») n'est
// jamais réécrit : il reste tel quel tant que personne ne choisit de nature.
// ============================================================================

export const CACHET_DEVISES = ["EUR", "USD", "GBP", "CHF"] as const;
export type CachetDevise = (typeof CACHET_DEVISES)[number];

/** Signe écrit après le montant. */
export const DEVISE_SIGNE: Record<CachetDevise, string> = { EUR: "€", USD: "$", GBP: "£", CHF: "CHF" };

/** Formes écrites sans montant. */
export const CACHET_GIFTING = "gifting";
export const CACHET_AFFILIATION = "affiliation";

/** Message quand le montant tapé ne se lit pas (enregistrement bloqué). */
export const CACHET_ILLISIBLE = "Cachet illisible : un seul montant HT, ex. 1 500";
/** Message quand la nature demande un montant et qu'il manque (enregistrement bloqué). */
export const CACHET_MONTANT_MANQUANT = "Cachet : saisir le montant HT";

/** Formes acceptées, citées quand un cachet reçu d'ailleurs (Claude, Alfred) est refusé. */
export const CACHET_FORMES =
  "Formes acceptées : « 1 500 € HT » (montant fixe), « gifting » (produit offert), « affiliation » (affiliation seule), « 1 500 € HT + affiliation » (fixe + affiliation). Autres devises : $, £ ou CHF à la place de €. Vide pour effacer.";

export type Cachet = { montant: number | null; devise: CachetDevise; affiliation: boolean; gifting?: boolean };
/** Lecture d'un cachet : `lisible` = la saisie se réécrit sans rien perdre. */
export type LectureCachet = Cachet & { lisible: boolean };

/** « 1500 » → « 1 500 », « 1500.5 » → « 1 500,50 » (espace simple entre les milliers). */
function chiffres(n: number): string {
  const [ent, dec] = (Math.round(n * 100) / 100).toFixed(2).split(".");
  const groupes = ent.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return dec === "00" ? groupes : `${groupes},${dec}`;
}

/** Cachet → texte rangé dans la colonne ; null si rien n'est saisi. */
export function ecrireCachet(c: Cachet): string | null {
  if (c.gifting) return CACHET_GIFTING;
  const m = c.montant != null && Number.isFinite(c.montant) && c.montant >= 0 ? c.montant : null;
  if (m === null) return c.affiliation ? CACHET_AFFILIATION : null;
  const txt = `${chiffres(m)} ${DEVISE_SIGNE[c.devise] ?? "€"} HT`;
  return c.affiliation ? `${txt} + affiliation` : txt;
}

const DEVISES: [CachetDevise, RegExp][] = [
  ["EUR", /€|\beur\b|\beuros?\b/gi],
  ["USD", /\$|\busd\b|\bdollars?\b/gi],
  ["GBP", /£|\bgbp\b|\blivres?\b/gi],
  ["CHF", /\bchf\b|\bfrancs? suisses?\b/gi],
];

// Un seul montant propre : « 550 », « 1 500 », « 1.500 », « 1 500,50 », « 1.500,50 », « 1500.5 »,
// « 3k », « 1,5k ». Écriture anglaise aussi : « 1,500 », « 1,500.50 » (virgule = milliers).
const NOMBRE = /^(\d{1,3}(?:[ \u00a0\u202f.]\d{3})+|\d+)(?:,(\d{1,2})|\.(\d{1,2}))?\s*([kK])?$/;
const NOMBRE_EN = /^(\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?\s*([kK])?$/;

/**
 * Lit un cachet écrit (forme de l'app ou ancien texte libre). Montant et devise sont donnés
 * seulement si toute la saisie se relit (un montant, au plus une devise, « HT » toléré,
 * « affiliation » reconnue) ; sinon `lisible` est faux et le texte d'origine doit être gardé.
 */
/** Gifting seul, sans montant ni affiliation : « gifting », « Gifting (produit offert) », « produits offerts ». */
const GIFTING_SEUL = /^(?:gift(?:ing|ed|é)?|produits? offerts?|gift(?:ing)?\s*\(\s*produits? offerts?\s*\))$/i;

export function lireCachet(texte: unknown): LectureCachet {
  return { gifting: false, ...lireSansGifting(texte) };
}

function lireSansGifting(texte: unknown): LectureCachet {
  const t = String(texte ?? "").trim();
  if (!t || /^[—–-]+$/.test(t)) return { montant: null, devise: "EUR", affiliation: false, lisible: true };
  if (GIFTING_SEUL.test(t.replace(/\s+/g, " "))) return { montant: null, devise: "EUR", affiliation: false, gifting: true, lisible: true };
  let reste = t;
  let affiliation = false;
  const af = /\s*(?:\+|\bet\b|\bavec\b|,)?\s*\baffiliation\b(?:\s+seule(?:ment)?)?\s*/i;
  if (af.test(reste)) {
    affiliation = true;
    reste = reste.replace(af, " ").trim();
    // « Affiliation seule » écrit après un montant (« 500 € affiliation seule ») : ce n'est plus lisible.
    if (/\baffiliation\b/i.test(reste)) return { montant: null, devise: "EUR", affiliation, lisible: false };
  }
  const trouvees = DEVISES.filter(([, re]) => new RegExp(re.source, "i").test(reste)).map(([d]) => d);
  const devise: CachetDevise = trouvees[0] ?? "EUR";
  if (trouvees.length > 1) return { montant: null, devise, affiliation, lisible: false };
  for (const [, re] of DEVISES) reste = reste.replace(re, " ");
  reste = reste.replace(/\bht\b/gi, " ").replace(/\s+/g, " ").trim();
  if (!reste) return { montant: null, devise, affiliation, lisible: affiliation && !trouvees.length };
  const m = NOMBRE.exec(reste);
  const en = m ? null : NOMBRE_EN.exec(reste);
  if (!m && !en) return { montant: null, devise, affiliation, lisible: false };
  const ent = m ? m[1].replace(/[ \u00a0\u202f.]/g, "") : en![1].replace(/,/g, "");
  const dec = (m ? (m[2] ?? m[3]) : en![2]) ?? "";
  const k = m ? m[4] : en![3];
  const n = parseFloat(dec ? `${ent}.${dec}` : ent) * (k ? 1000 : 1);
  if (!Number.isFinite(n)) return { montant: null, devise, affiliation, lisible: false };
  return { montant: Math.round(n * 100) / 100, devise, affiliation, lisible: true };
}

/**
 * Cachet reçu d'ailleurs (Claude, import) → forme de l'app si la saisie est lisible,
 * sinon le texte tel quel (jamais d'information perdue). Vide → null.
 */
export function normaliserCachet(texte: unknown): string | null {
  const t = String(texte ?? "").trim();
  if (!t) return null;
  const l = lireCachet(t);
  return l.lisible ? (ecrireCachet(l) ?? t) : t;
}

/**
 * Cachet reçu d'ailleurs (connecteur Claude, Alfred) : forme de l'app si la saisie est
 * lisible, `null` si vide (cachet effacé), sinon une erreur qui donne les formes acceptées.
 * Un cachet illisible n'est jamais enregistré : la facture et les chiffres seraient faux.
 */
export function verifierCachet(texte: unknown): { valeur: string | null } | { erreur: string } {
  const t = String(texte ?? "").trim();
  if (!t) return { valeur: null };
  const l = lireCachet(t);
  const v = l.lisible ? ecrireCachet(l) : null;
  return v ? { valeur: v } : { erreur: `Cachet « ${t.slice(0, 80)} » illisible. ${CACHET_FORMES}` };
}

/**
 * Appel du connecteur qui écrirait un cachet illisible (creer_element ou modifier_element sur
 * une collab) : le message de refus, lu AVANT le verrou des agents pour qu'Alfred ne consomme
 * pas une validation sur un appel qui serait refusé. null sinon.
 */
export function refusCachetOutil(nom: string, args: Record<string, unknown>): string | null {
  if ((nom !== "creer_element" && nom !== "modifier_element") || args.table !== "collabs") return null;
  const champs = args.champs;
  if (!champs || typeof champs !== "object" || !("cachet" in champs)) return null;
  const c = verifierCachet((champs as Record<string, unknown>).cachet);
  return "erreur" in c ? c.erreur : null;
}

// ── Nature du cachet (formulaire de collab) ──────────────────────────────────

export type NatureCachet = "fixe" | "gifting" | "affiliation" | "fixe_affiliation";
export const NATURES_CACHET: { value: NatureCachet; label: string; montant: boolean }[] = [
  { value: "fixe", label: "Montant fixe", montant: true },
  { value: "gifting", label: "Gifting (produit offert)", montant: false },
  { value: "affiliation", label: "Affiliation seule", montant: false },
  { value: "fixe_affiliation", label: "Fixe + affiliation", montant: true },
];
export const natureAvecMontant = (n: NatureCachet | ""): boolean => n === "fixe" || n === "fixe_affiliation";

/**
 * Nature d'un cachet enregistré ; "" si vide ou illisible (le formulaire s'ouvre alors sans
 * nature et montre l'ancien texte). « 0 € » (ancienne façon d'écrire un gifting) → gifting.
 */
export function natureDuCachet(l: LectureCachet): NatureCachet | "" {
  if (!l.lisible) return "";
  if (l.gifting) return "gifting";
  if (l.montant === null) return l.affiliation ? "affiliation" : "";
  if (l.montant === 0 && !l.affiliation) return "gifting";
  return l.affiliation ? "fixe_affiliation" : "fixe";
}

/**
 * Saisie du formulaire (nature, montant tapé, devise, ancien texte) → texte à ranger, ou une
 * erreur qui bloque l'enregistrement. Sans nature, l'ancien texte est gardé tel quel (rien
 * n'est perdu) ; un montant illisible ou manquant ne vide JAMAIS le cachet.
 */
export function cachetDeNature(nature: NatureCachet | "", montant: string, devise: CachetDevise, ancien = ""): { valeur: string } | { erreur: string } {
  if (!nature) return { valeur: ancien };
  if (nature === "gifting") return { valeur: CACHET_GIFTING };
  if (nature === "affiliation") return { valeur: CACHET_AFFILIATION };
  const tape = montant.trim();
  if (!tape) return { erreur: CACHET_MONTANT_MANQUANT };
  const l = lireCachet(tape);
  if (!l.lisible || l.montant === null || l.affiliation || l.gifting || l.montant <= 0) return { erreur: CACHET_ILLISIBLE };
  return { valeur: ecrireCachet({ montant: l.montant, devise, affiliation: nature === "fixe_affiliation" }) ?? ancien };
}
