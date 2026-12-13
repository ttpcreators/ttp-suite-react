// ============================================================================
// _shared/commentaires.ts : le fil de commentaires des fiches marque et collab, et du point
// du lundi, avec les mentions @Marc et @Gianni (idées 15 et 16 du 13 décembre 2026).
// ----------------------------------------------------------------------------
// Blob agence, clé `commentaires` : { [id du commentaire]: Commentaire }. Une entrée par
// commentaire, écrite par fusion (`mergeAppStateKey`) : Marc et Gianni qui écrivent en même
// temps ne s'écrasent pas. La cible dit où il est écrit : « prospect:<id> » (fiche marque du
// Pipeline), « collab:<id> » ou « lundi:<AAAA-MM-JJ> » (point du lundi, _shared/pointLundi.ts).
// Une mention de l'autre crée une tâche « Gianni : répondre à Marc (Marque) » dans la To-do,
// qui sonne sur son téléphone (notification d'équipe, team-notify), et une ligne dans sa
// cloche pendant 7 jours. Règles PURES, partagées par l'app et Alfred (outil `tableau_lundi`),
// testées par commentaires.test.ts.
// ============================================================================

import { type Porteur, porteurLabel } from "./dealsEquipe.ts";

export type Commentaire = {
  cible: string;
  texte: string;
  at: string;
  par: string;
  parUid?: string;
  /** Ce que montre la cible : la marque, « Marque × Créateur », « Point du lundi 14/12 ». */
  titre?: string;
  mentions?: Porteur[];
};
export type CommentaireId = Commentaire & { id: string };

export const TEXTE_MAX = 2000;
export const JOURS_MENTION = 7;

export const cibleProspect = (id: string) => `prospect:${id}`;
export const cibleCollab = (id: string) => `collab:${id}`;
export const cibleLundi = (jour: string) => `lundi:${jour}`;

/** La page de l'app où se lit la cible (identifiants de src/lib/nav.tsx). */
export function pageDeCible(cible: string): string | undefined {
  if (cible.startsWith("prospect:")) return "prospection";
  if (cible.startsWith("collab:")) return "collabs";
  if (cible.startsWith("lundi:")) return "objectifs";
  return undefined;
}

// Une mention : « @Marc » ou « @Gianni » en début de texte ou après un blanc ou une ponctuation,
// pas suivi d'une lettre (« @Marcel » n'en est pas une, ni une adresse « contact@marc.example »).
const MENTION = /(^|[^\p{L}\p{N}_@.])@(marc|gianni)(?![\p{L}\p{N}_])/giu;

/** Les personnes mentionnées, une fois chacune, dans l'ordre du texte. */
export function mentionsDe(texte: string): Porteur[] {
  const out: Porteur[] = [];
  for (const m of texte.matchAll(MENTION)) {
    const p = m[2].toLowerCase() as Porteur;
    if (!out.includes(p)) out.push(p);
  }
  return out;
}

/** Le texte en morceaux, les mentions à part (mises en gras dans l'app). */
export function morceaux(texte: string): { t: string; mention: boolean }[] {
  const out: { t: string; mention: boolean }[] = [];
  let i = 0;
  for (const m of texte.matchAll(MENTION)) {
    const debut = (m.index ?? 0) + m[1].length;
    const fin = debut + 1 + m[2].length;
    if (debut > i) out.push({ t: texte.slice(i, debut), mention: false });
    out.push({ t: texte.slice(debut, fin), mention: true });
    i = fin;
  }
  if (i < texte.length) out.push({ t: texte.slice(i), mention: false });
  return out;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Un nouveau commentaire propre : texte coupé à 2 000 caractères, mentions trouvées. Null s'il est vide. */
export function commentaireDe(
  texte: string,
  cible: string,
  at: string,
  par: { nom?: string | null; uid?: string | null } = {},
  titre = "",
): Commentaire | null {
  const t = texte.replace(/\r\n?/g, "\n").trim().slice(0, TEXTE_MAX);
  if (!t || !cible) return null;
  const c: Commentaire = { cible, texte: t, at, par: str(par.nom, 40) || "L'équipe" };
  if (par.uid) c.parUid = par.uid;
  const ti = str(titre, 120);
  if (ti) c.titre = ti;
  const m = mentionsDe(t);
  if (m.length) c.mentions = m;
  return c;
}

/** La clé du blob, lue sans confiance : seulement les commentaires bien formés. */
export function lireCommentaires(raw: unknown): CommentaireId[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  const out: CommentaireId[] = [];
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const cible = str(o.cible, 200);
    const texte = typeof o.texte === "string" ? o.texte.slice(0, TEXTE_MAX) : "";
    const at = str(o.at, 40);
    if (!cible || !texte.trim() || !Number.isFinite(Date.parse(at))) continue;
    const c: CommentaireId = { id, cible, texte, at, par: str(o.par, 40) || "L'équipe" };
    const uid = str(o.parUid, 80);
    if (uid) c.parUid = uid;
    const titre = str(o.titre, 120);
    if (titre) c.titre = titre;
    const mentions = Array.isArray(o.mentions)
      ? [...new Set(o.mentions.filter((x): x is Porteur => x === "marc" || x === "gianni"))]
      : [];
    if (mentions.length) c.mentions = mentions;
    out.push(c);
  }
  return out;
}

const parDate = (a: CommentaireId, b: CommentaireId) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id);

/** Le fil d'une cible, du plus ancien au plus récent. */
export function filDe(raw: unknown, cible: string): CommentaireId[] {
  return lireCommentaires(raw).filter((c) => c.cible === cible).sort(parDate);
}

/** Ceux à prévenir pour un commentaire : les personnes mentionnées, sauf l'auteur. */
export function aPrevenir(c: Pick<Commentaire, "mentions">, auteur: Porteur | null): Porteur[] {
  return (c.mentions ?? []).filter((p) => p !== auteur);
}

/** La tâche d'une mention : « Gianni : répondre à Marc (Marque A) », le commentaire en description. */
export function tacheMention(c: Commentaire, pour: Porteur): { text: string; descr: string } {
  const ou = c.titre ? ` (${c.titre})` : "";
  return {
    text: `${porteurLabel(pour)} : répondre à ${c.par}${ou}`.slice(0, 200),
    descr: `${c.par} : « ${resume(c.texte, 600)} »`,
  };
}

/** Mes mentions des 7 derniers jours, écrites par quelqu'un d'autre, la plus récente d'abord. */
export function mentionsAPrevenir(raw: unknown, moi: { uid: string; porteur: Porteur | null }, nowMs: number): CommentaireId[] {
  const p = moi.porteur;
  if (!p) return [];
  return lireCommentaires(raw)
    .filter((c) => {
      const t = Date.parse(c.at);
      return !!c.mentions?.includes(p) && c.parUid !== moi.uid && nowMs - t <= JOURS_MENTION * 86_400_000 && t - nowMs <= 86_400_000;
    })
    .sort((a, b) => parDate(b, a));
}

/** La ligne de la cloche : « Marc te mentionne : Marque A ». */
export function texteMention(c: Commentaire): { title: string; description: string } {
  return { title: `${c.par} te mentionne${c.titre ? ` : ${c.titre}` : ""}`, description: resume(c.texte, 160) };
}

/** Pour Alfred : une ligne par commentaire, « - Marc (14/12) : … », les n derniers. */
export function texteFil(fil: Commentaire[], n = 10): string {
  return fil
    .slice(-n)
    .map((c) => `- ${c.par} (${jourMois(c.at)}) : ${resume(c.texte, 400)}`)
    .join("\n");
}

/** Texte sur une ligne, coupé à n caractères. */
export function resume(t: string, n: number): string {
  const s = t.replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
}

/** « 14/12 » : le jour à Paris. */
export function jourMois(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit" }).format(d);
}
