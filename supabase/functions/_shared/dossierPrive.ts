// ============================================================================
// _shared/dossierPrive.ts : le dossier d'analyse d'un créateur, pour Marc et Gianni SEULEMENT.
// ----------------------------------------------------------------------------
// Demande de Gianni (1er janvier 2027) : sa façon de parler, ses formats, comment il tourne, ce qui
// marche et des conseils, pour des idées vraiment à lui et pour le talent management de Marc. Un
// créateur ne le voit jamais : table `dossiers_createurs`, fondateurs seulement (RLS). Rien n'en sort
// vers une page de vente, un brief ou un mail : on s'en sert pour écrire, on ne le recopie pas.
// Le travail seulement : jamais de santé, de vie privée ni de jugement sur la personne. Un créateur
// peut demander légalement ce qui est gardé sur lui. Logique pure, testée par dossierPrive.test.ts.
// ============================================================================

import { couper } from "./texteSur.ts";

/** Les parties, dans l'ordre d'affichage. Un id ne change jamais. */
export const PARTIES = [
  ["voix", "Sa façon de parler"],
  ["formats", "Ses formats"],
  ["tournage", "Comment il tourne"],
  ["accroches", "Ses premières secondes"],
  ["resultats", "Ce qui marche, ce qui rate"],
  ["public", "Son public"],
  ["marques", "Les marques et lui"],
  ["conseils", "Nos conseils"],
] as const;
export type ClePartie = (typeof PARTIES)[number][0];
export const PARTIE_MAX = 3000;
export const SOURCES_MAX = 40;

export type SourceDossier = { /** Le lien de la vidéo ou du post. */ lien: string; /** Ce qu'il montre. */ quoi: string };
export type DossierPrive = { parties: Record<ClePartie, string>; sources: SourceDossier[]; /** AAAA-MM-JJ : jour de l'analyse. */ le: string };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const txt = (v: unknown, max: number) => (typeof v === "string" ? couper(v.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim(), max) : "");
const LIEN = /^https:\/\/(?:www\.)?(?:instagram\.com|tiktok\.com|youtube\.com|youtu\.be)\/[^\s"'<>]{1,200}$/;

/** Un contenu quelconque ramené à sa forme : tout champ inconnu tombe, tout est borné. */
export function lireDossier(v: unknown): DossierPrive {
  const o = obj(v), p = obj(o.parties);
  return {
    parties: Object.fromEntries(PARTIES.map(([k]) => [k, txt(p[k], PARTIE_MAX)])) as Record<ClePartie, string>,
    sources: (Array.isArray(o.sources) ? o.sources : []).map((x) => ({ lien: txt(obj(x).lien, 240), quoi: txt(obj(x).quoi, 200) })).filter((x) => LIEN.test(x.lien)).slice(0, SOURCES_MAX),
    le: /^\d{4}-\d{2}-\d{2}$/.test(String(o.le ?? "")) ? String(o.le) : "",
  };
}
export const dossierVide = (d: DossierPrive) => !PARTIES.some(([k]) => d.parties[k]);

/** Change seulement les parties données ; une source déjà là n'est pas ajoutée deux fois. */
export function completerDossier(avant: unknown, patch: { parties?: unknown; sources?: unknown }, jour: string): { dossier: DossierPrive; changees: string[] } {
  const d = lireDossier(avant), neuf = obj(patch.parties), n = lireDossier({ parties: neuf, sources: patch.sources });
  const changees = PARTIES.filter(([k]) => k in neuf && n.parties[k] !== d.parties[k]);
  const sources = [...n.sources, ...d.sources.filter((s) => !n.sources.some((x) => x.lien === s.lien))].slice(0, SOURCES_MAX);
  return {
    dossier: { parties: { ...d.parties, ...Object.fromEntries(changees.map(([k]) => [k, n.parties[k]])) }, sources, le: jour },
    changees: changees.map(([, nom]) => nom),
  };
}

export function texteDossier(nom: string, d: DossierPrive): string {
  return [
    `# Dossier privé de ${nom} · analyse du ${d.le || "?"}`,
    "POUR MARC ET GIANNI SEULEMENT : ne jamais le montrer ni le citer à un créateur, une marque ou un freelance. Sers t'en pour écrire, ne le recopie pas.",
    ...PARTIES.filter(([k]) => d.parties[k]).map(([k, t]) => `## ${t}\n${d.parties[k]}`),
    ...(d.sources.length ? [`## Preuves\n${d.sources.map((s) => `- ${s.quoi || "Vidéo"} : ${s.lien}`).join("\n")}`] : []),
  ].join("\n\n");
}
