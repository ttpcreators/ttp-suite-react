// ============================================================================
// _shared/memoireAgence.ts : la mémoire de travail des sessions Claude (décision de Gianni du
// 17/12/2026 : « utile pour toi, ça consommera moins de tokens », rien de visible dans l'app).
// 1. Les règles de l'agence (table regles_agence) : une ligne par décision (« Prepmymeal : aucun
//    mail avant le 16/02/2027 »), avec sa cible et sa date de fin, au lieu d'être dispersées dans
//    les docs et les consignes des routines. Une règle échue ne s'applique plus toute seule.
// 2. Les DM Instagram à envoyer (table dm_a_envoyer) : la liste que Gianni copie-colle quand il
//    veut, et ce qui est vraiment parti, au lieu d'un doc devenu trop gros pour être relu.
// Logique PURE (ni réseau ni base), testée par memoireAgence.test.ts ; les outils du connecteur
// sont dans ttp-mcp/memoireAgence.ts.
// ============================================================================

export const PORTEES = ["agence", "marque", "createur", "contact", "routine"] as const;
export type Portee = (typeof PORTEES)[number];

export type Regle = {
  id: string;
  portee: Portee;
  /** Nom de la marque, du créateur, du contact ou de la routine ; vide pour toute l'agence. */
  cible: string | null;
  sujet: string;
  regle: string;
  /** AAAA-MM-JJ : la règle s'applique à partir de ce jour (vide : tout de suite). */
  debut: string | null;
  /** AAAA-MM-JJ : dernier jour où elle s'applique (vide : sans fin). */
  fin: string | null;
  decide_par: string | null;
  decide_le: string | null;
  source: string | null;
  close_le: string | null;
};

/** « Léna », « LENA », « léna  » → « lena » ; « @Lunivana_ » → « lunivana_ ». */
export function plier(s: string | null | undefined): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/\s+/g, " ")
    .trim();
}

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
export const jourValide = (v: unknown): string | null => (typeof v === "string" && JOUR.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) ? v : null);

/** Le jour de Paris (AAAA-MM-JJ). */
export const jourParis = (now = Date.now()) => new Date(now).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

/** Une règle s'applique ce jour-là : pas close, commencée, pas finie. */
export function regleActive(r: Pick<Regle, "debut" | "fin" | "close_le">, jour: string): boolean {
  if (r.close_le) return false;
  if (r.debut && r.debut > jour) return false;
  if (r.fin && r.fin < jour) return false;
  return true;
}

/**
 * Les règles qui comptent pour une cible : celles de toute l'agence, et celles dont la cible
 * correspond (même nom sans accent ni majuscule, ou l'un contient l'autre : « Prepmymeal » et
 * « prepmymeal.fr »). Sans cible : toutes les règles actives. Les plus récentes d'abord.
 */
export function reglesPour(rows: Regle[], o: { cible?: string; portee?: Portee | null; jour: string; toutes?: boolean }): Regle[] {
  const c = plier(o.cible);
  return rows
    .filter((r) => (o.toutes ? true : regleActive(r, o.jour)))
    .filter((r) => !o.portee || r.portee === o.portee || r.portee === "agence")
    .filter((r) => {
      if (!c) return true;
      if (r.portee === "agence" || !r.cible) return true;
      const rc = plier(r.cible);
      return rc === c || (rc.length >= 3 && c.includes(rc)) || (c.length >= 3 && rc.includes(c));
    })
    .sort((a, b) => String(b.decide_le ?? "").localeCompare(String(a.decide_le ?? "")));
}

/** La longueur d'une règle et d'une leçon. Au delà : refus clair. Trois règles du 1er janvier 2027 avaient perdu leur fin, coupées à 1 000 signes sans que personne ne le voie. */
export const REGLE_MAX = 4000;
export const LECON_MAX = 1000;
/** Le texte entier, ou pourquoi il n'est pas noté : jamais un texte coupé en silence. */
export function texteEntier(v: unknown, max: number, quoi: string): { texte: string } | { erreur: string } {
  const t = typeof v === "string" ? v.trim() : "";
  return t.length > max ? { erreur: `${quoi} trop longue : ${t.length} signes, ${max} au plus. Rien n'est noté : fais en deux, une idée chacune.` } : { texte: t };
}

const jourFr = (j: string) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", year: "numeric" });

/** Une ligne lisible : « [marque · Prepmymeal] Aucun mail… (jusqu'au 16 févr. 2027 ; Gianni, 16 déc. 2026) ». */
export function ligneRegle(r: Regle, jour: string): string {
  const qui = r.portee === "agence" || !r.cible ? "agence" : `${r.portee} · ${r.cible}`;
  const quand = [r.debut && r.debut > jour ? `à partir du ${jourFr(r.debut)}` : "", r.fin ? `jusqu'au ${jourFr(r.fin)}` : ""].filter(Boolean).join(", ");
  const origine = [r.decide_par, r.decide_le ? jourFr(r.decide_le) : ""].filter(Boolean).join(", ");
  const etat = r.close_le ? ` · CLOSE le ${jourFr(r.close_le)}` : !regleActive(r, jour) ? " · plus en vigueur" : "";
  const parens = [quand, origine].filter(Boolean).join(" ; ");
  return `- [${qui}] ${r.sujet} : ${r.regle}${parens ? ` (${parens})` : ""}${etat} · id ${r.id.slice(0, 8)}`;
}

// ── DM Instagram à envoyer ──────────────────────────────────────────────────

export const STATUTS_DM = ["a_envoyer", "envoye", "ecarte"] as const;
export type StatutDm = (typeof STATUTS_DM)[number];

export type Dm = {
  id: string;
  compte: string;
  nom: string | null;
  texte: string;
  priorite: number;
  source: string | null;
  note: string | null;
  statut: StatutDm;
  propose_le: string;
  traite_le: string | null;
};

const COMPTE = /^[a-z0-9._]{1,30}$/;
/** « @Zoe.Test », « instagram.com/zoe.test/ » → « zoe.test » ("" si illisible). */
export function compteIg(v: unknown): string {
  const u = String(v ?? "").trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "").toLowerCase();
  return COMPTE.test(u) ? u : "";
}

export type DmPropose = { compte: string; nom: string | null; texte: string; priorite: number; source: string | null; note: string | null };

/**
 * Les DM proposés, nettoyés : @ lisible, texte de 20 à 1 500 caractères, sans tiret long (règle
 * d'écriture de l'agence), sans doublon dans le lot ni avec un DM déjà en attente ou déjà envoyé.
 */
export function preparerDms(
  items: unknown[],
  deja: { compte: string; statut: StatutDm }[],
): { garder: DmPropose[]; refus: string[] } {
  const garder: DmPropose[] = [];
  const refus: string[] = [];
  const pris = new Map(deja.map((d) => [d.compte, d.statut]));
  for (const it of items) {
    const o = (it && typeof it === "object" ? it : {}) as Record<string, unknown>;
    const compte = compteIg(o.compte);
    const texte = typeof o.texte === "string" ? o.texte.trim() : "";
    const affiche = typeof o.compte === "string" ? o.compte.trim().slice(0, 40) : "?";
    if (!compte) { refus.push(`${affiche} : @ illisible`); continue; }
    if (texte.length < 20 || texte.length > 1500) { refus.push(`@${compte} : texte de 20 à 1 500 caractères`); continue; }
    if (/[—–]/.test(texte)) { refus.push(`@${compte} : tiret long dans le texte (règle d'écriture)`); continue; }
    const avant = pris.get(compte);
    if (avant === "a_envoyer") { refus.push(`@${compte} : déjà dans la liste à envoyer`); continue; }
    if (avant === "envoye") { refus.push(`@${compte} : DM déjà envoyé`); continue; }
    if (garder.some((g) => g.compte === compte)) { refus.push(`@${compte} : en double dans le lot`); continue; }
    const p = Number(o.priorite);
    garder.push({
      compte,
      nom: typeof o.nom === "string" && o.nom.trim() ? o.nom.trim().slice(0, 120) : null,
      texte,
      priorite: Number.isFinite(p) ? Math.max(0, Math.min(9, Math.round(p))) : 5,
      source: typeof o.source === "string" && o.source.trim() ? o.source.trim().slice(0, 120) : null,
      note: typeof o.note === "string" && o.note.trim() ? o.note.trim().slice(0, 500) : null,
    });
  }
  return { garder, refus };
}

/** Les DM à envoyer, les plus prioritaires d'abord (0 = tout en haut), puis les plus anciens. */
export function trierDms(dms: Dm[]): Dm[] {
  return [...dms].sort((a, b) => a.priorite - b.priorite || a.propose_le.localeCompare(b.propose_le));
}

/** Un DM prêt à copier-coller : le @, puis le texte tel quel (une ligne vide entre les blocs). */
export function blocDm(d: Dm, n: number): string {
  const tete = `${n}. @${d.compte}${d.nom ? ` (${d.nom})` : ""}${d.source ? ` · ${d.source}` : ""} · proposé le ${jourFr(d.propose_le.slice(0, 10))}`;
  return [tete, d.note ? `   À savoir : ${d.note}` : "", "", d.texte].filter((l, i) => i !== 1 || l).join("\n");
}
