// ============================================================================
// _shared/lectureAlfred.ts : « Alfred lit tout ce que l'app sait » (lot 5 de
// docs/DONNEES-ET-ALFRED.md, 6 déc. 2026). Logique PURE, testée par lectureAlfred.test.ts.
// ----------------------------------------------------------------------------
// Sert les outils de LECTURE du connecteur (ttp-mcp/tools.ts) : pas de nouvel accès général
// au blob agence, chaque outil lit seulement les clés de son sujet.
//   - `texteCollabBlob` : apporteur, origine du deal et conformité d'une collab (clés
//     `collabApporteur`, `collabDealOrigin`, `collabConformite`, clé = id de la collab) ;
//   - `textePerteRelais` : qui suit la marque, raison de la perte, relais à Marc et fin du deal
//     (`prospectSuivi`, `prospectPerte`, `prospectRelais`, `prospectIssue`, clé = id du prospect) ;
//   - `texteRelances` : relances déjà faites d'une facture (`invoiceReminders`, clé = id) ;
//   - `pageDe` : une page de lignes lues avec une ligne de plus (pagination de `planning`) ;
//   - `nomsApproches` : les noms de créateur écrits autrement (accent, faute de frappe,
//     prénom seul) qui désignent sans doute le créateur du roster ;
//   - `texteSuiviEditorial` : fiche éditoriale, suivi mensuel, journal (`creatorProfiles`,
//     `creatorMonthly`, `creatorJournal`, clé = nom en minuscules).
// Formes des clés : celles de l'app (src/lib/apporteurs.ts, commission.ts, conformite.ts,
// pilotage.ts, relance.ts, creatorTracking.ts, src/views/Prospection.tsx).
// ============================================================================

import { noteRelais, porteurDe, porteurLabel } from "./dealsEquipe.ts";
import { foldName } from "./exclusivites.ts";
import { designeCreateur, nomProvisoire } from "./nomRoster.ts";

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? (v as J) : {});
const s = (v: unknown, n = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const jour = (v: unknown) => {
  const d = s(v, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return "";
  const [, m, j] = d.split("-");
  return `${Number(j)}/${m}`;
};

// ── Collabs ─────────────────────────────────────────────────────────────────
const APPORTEUR: Record<string, string> = { gianni: "Gianni", marc: "Marc", alfred: "Alfred", entrant: "demande entrante", createur: "le créateur" };
const ORIGINE: Record<string, string> = { agence: "apporté par l'agence", talent: "initié par le talent", autonome: "géré par le talent seul" };
const CONFORMITE: [string, string][] = [["contrat", "contrat écrit"], ["mention", "mention Publicité"], ["produits", "produit autorisé"], ["retouche", "retouche signalée"], ["mineur", "mineur vérifié"]];

/** « · apporteur Gianni · origine : initié par le talent · conformité 3/5 (manque : …) », ou "". */
export function texteCollabBlob(id: string, st: J): string {
  const out: string[] = [];
  const app = s(obj(st.collabApporteur)[id], 20);
  if (APPORTEUR[app]) out.push(`apporteur ${APPORTEUR[app]}`);
  const ori = s(obj(st.collabDealOrigin)[id], 20);
  if (ORIGINE[ori]) out.push(`origine : ${ORIGINE[ori]}`);
  const raw = obj(st.collabConformite)[id];
  if (raw && typeof raw === "object") {
    const c = obj(raw);
    const manque = CONFORMITE.filter(([k]) => c[k] !== true).map(([, l]) => l);
    out.push(`conformité ${CONFORMITE.length - manque.length}/${CONFORMITE.length}${manque.length ? ` (manque : ${manque.join(", ")})` : ""}`);
  }
  return out.map((x) => ` · ${x}`).join("");
}

// ── Pipeline ────────────────────────────────────────────────────────────────
/**
 * « · suivie par Gianni · raison de la perte : Prix · relais à Marc le 3/12 par Gianni : Budget : …
 * · perdue le 12/12 par Marc (mot) ». Qui suit, relais et fin du deal : _shared/dealsEquipe.ts.
 */
export function textePerteRelais(id: string, st: J): string {
  const out: string[] = [`suivie par ${porteurLabel(porteurDe(id, st.prospectSuivi, st.prospectRelais))}`];
  const perte = s(obj(st.prospectPerte)[id], 40);
  if (perte) out.push(`raison de la perte : ${perte}`);
  const rel = obj(st.prospectRelais)[id];
  if (rel && typeof rel === "object") {
    const r = obj(rel);
    const note = noteRelais(r) || s(r.note, 160);
    out.push(`relais à Marc${jour(r.at) ? ` le ${jour(r.at)}` : ""}${s(r.par, 40) ? ` par ${s(r.par, 40)}` : ""}${note ? ` : ${note}` : ""}`);
  }
  const fin = obj(obj(st.prospectIssue)[id]);
  if (fin.resultat === "signe" || fin.resultat === "perdu") {
    const mot = s(fin.detail, 160);
    out.push(`${fin.resultat === "signe" ? "signée" : "perdue"}${jour(fin.at) ? ` le ${jour(fin.at)}` : ""}${s(fin.par, 40) ? ` par ${s(fin.par, 40)}` : ""}${mot ? ` (${mot})` : ""}`);
  }
  return out.map((x) => ` · ${x}`).join("");
}

// ── Factures ────────────────────────────────────────────────────────────────
/** « · relancée 2 fois, dernière le 4/12 », ou "". */
export function texteRelances(id: string, st: J): string {
  const r = obj(obj(st.invoiceReminders)[id]);
  const n = Math.max(0, Math.floor(Number(r.count) || 0));
  const last = jour(r.last);
  if (!n && !last) return "";
  return ` · relancée ${n || "?"} fois${last ? `, dernière le ${last}` : ""}`;
}

// ── Pagination ──────────────────────────────────────────────────────────────
/**
 * Lignes lues de `depuis` à `depuis + taille` (une de plus que la page) : la page, et la
 * position de la suite s'il en reste. `entete` est vide quand tout tient dans la première page.
 */
export function pageDe<T>(recues: T[], depuis: number, taille: number): { lignes: T[]; suite: number | null; entete: string } {
  const lignes = recues.slice(0, taille);
  const suite = recues.length > taille ? depuis + taille : null;
  const entete = depuis > 0 || suite != null
    ? `Lignes ${lignes.length ? `${depuis + 1} à ${depuis + lignes.length}` : "aucune"}${suite != null ? ` (suite avec depuis = ${suite})` : " (fin)"}`
    : "";
  return { lignes, suite, entete };
}

// ── Noms écrits autrement ───────────────────────────────────────────────────
/** Distance d'édition (Levenshtein), arrêtée au-delà de `max`. */
function distance(a: string, b: string, max: number): number {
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

/**
 * À quel point `ecrit` désigne `nom` : 3 = même nom sans casse, accents ni espaces ;
 * 2 = une ou deux lettres de différence ; 1 = prénom seul, ou nom complet suivi d'autre chose.
 * 0 = autre personne.
 */
export function procheDuNom(ecrit: string, nom: string): number {
  const a = foldName(ecrit);
  const b = foldName(nom);
  if (!a || !b) return 0;
  const ca = a.replace(/ /g, "");
  const cb = b.replace(/ /g, "");
  if (ca === cb) return 3;
  const max = cb.length >= 9 ? 2 : cb.length >= 5 ? 1 : 0;
  if (max && distance(ca, cb, max) <= max) return 2;
  if (designeCreateur(ecrit, nom) || designeCreateur(nom, ecrit)) return 1;
  return 0;
}

/**
 * Les noms écrits (`ecrits`, créateur des collabs) qui ne sont pas exactement `nom` (à la
 * casse près, comme la recherche `ilike` des outils) mais le désignent sans doute : `nom` est
 * le seul créateur du roster qui leur correspond le mieux. Jamais un nom provisoire
 * (« À choisir »). Les noms sont rendus tels qu'écrits (espaces compris), pour les relire en base.
 */
export function nomsApproches(nom: string, ecrits: readonly string[], roster: readonly string[]): string[] {
  const k = nom.toLowerCase();
  const autres = [...new Set(roster.map((r) => r.trim()).filter((r) => r && r.toLowerCase() !== nom.trim().toLowerCase()))];
  const vus = new Set<string>();
  const out: string[] = [];
  for (const brut of ecrits) {
    const e = String(brut ?? "");
    if (!e.trim() || e.toLowerCase() === k || vus.has(e) || nomProvisoire(e)) continue;
    vus.add(e);
    const score = procheDuNom(e, nom);
    if (!score) continue;
    if (autres.some((r) => procheDuNom(e, r) >= score)) continue;
    out.push(e);
  }
  return out.sort((x, y) => x.localeCompare(y, "fr"));
}

// ── Suivi éditorial ─────────────────────────────────────────────────────────
const CADENCE: [string, string][] = [["reels", "Reels"], ["carrousels", "carrousels"], ["stories", "stories"], ["tiktoks", "TikTok"], ["youtube", "YouTube"]];
const texteCadence = (c: unknown) => {
  const o = obj(c);
  return CADENCE.map(([k, l]) => [Math.max(0, Math.floor(Number(o[k]) || 0)), l] as const).filter(([n]) => n > 0).map(([n, l]) => `${n} ${l}`).join(", ");
};
const TYPE_ECHANGE: Record<string, string> = { appel: "appel", message: "message", reunion: "réunion" };

/**
 * Lignes du suivi éditorial d'un créateur (page Suivi créateurs) : sa fiche, ses 2 derniers
 * mois, ses 3 derniers échanges. Tableau vide si rien n'est noté.
 */
export function texteSuiviEditorial(profil: unknown, mois: unknown, journal: unknown): string[] {
  const out: string[] = [];
  const p = obj(profil);
  const piliers = Array.isArray(p.piliers) ? p.piliers.map((x) => s(x, 40)).filter(Boolean).slice(0, 6) : [];
  const plats = Array.isArray(p.plateformes) ? p.plateformes.map((x) => s(x, 15)).filter(Boolean) : [];
  const cadence = texteCadence(p.cadenceReco);
  const fiche = [
    piliers.length ? `piliers : ${piliers.join(", ")}` : "",
    s(p.tonalite, 100) ? `ton : ${s(p.tonalite, 100)}` : "",
    s(p.positionnement, 140) ? `positionnement : ${s(p.positionnement, 140)}` : "",
    plats.length ? `plateformes : ${plats.join(", ")}` : "",
    cadence ? `cadence conseillée par mois : ${cadence}` : "",
    jour(p.dateEntree) ? `entré le ${jour(p.dateEntree)}/${s(p.dateEntree, 4)}` : "",
  ].filter(Boolean);
  if (fiche.length) out.push(`- Fiche : ${fiche.join(" · ")}`);
  if (s(p.objectifs90)) out.push(`- Objectifs à 90 jours : ${s(p.objectifs90, 200)}`);
  if (s(p.conformite)) out.push(`- Conformité (interne) : ${s(p.conformite, 160)}`);
  const ms = (Array.isArray(mois) ? mois : []).map(obj).filter((m) => /^\d{4}-\d{2}$/.test(s(m.month, 7)))
    .sort((a, b) => s(b.month).localeCompare(s(a.month))).slice(0, 2);
  for (const m of ms) {
    const bits = [
      texteCadence(m.cadence) ? `publié : ${texteCadence(m.cadence)}` : "",
      s(m.erInsta, 12) ? `engagement Instagram ${s(m.erInsta, 12)}` : "",
      s(m.erTiktok, 12) ? `engagement TikTok ${s(m.erTiktok, 12)}` : "",
      s(m.vuesMoy, 15) ? `vues moyennes ${s(m.vuesMoy, 15)}` : "",
      s(m.faits) ? `faits : ${s(m.faits, 160)}` : "",
      m.derive === true ? `DÉRIVE éditoriale${s(m.deriveNote) ? ` : ${s(m.deriveNote, 120)}` : ""}` : "",
    ].filter(Boolean);
    out.push(`- Mois ${s(m.month, 7)} : ${bits.join(" · ") || "rien de noté"}`);
  }
  const js = (Array.isArray(journal) ? journal : []).map(obj).sort((a, b) => s(b.date, 10).localeCompare(s(a.date, 10))).slice(0, 3);
  for (const e of js) {
    const bits = [
      s(e.resume) ? s(e.resume, 160) : "",
      s(e.decisions) ? `décisions : ${s(e.decisions, 120)}` : "",
      s(e.actions) ? `à faire : ${s(e.actions, 120)}` : "",
      jour(e.prochainPoint) ? `prochain point le ${jour(e.prochainPoint)}` : "",
    ].filter(Boolean);
    out.push(`- ${jour(e.date) || "?"} ${TYPE_ECHANGE[s(e.type, 10)] ?? "échange"} : ${bits.join(" · ") || "sans résumé"}`);
  }
  return out;
}
