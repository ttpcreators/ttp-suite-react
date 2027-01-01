// ============================================================================
// ttp-mcp/dossierPrive.ts : le dossier d'analyse d'un créateur et les chiffres relevés sur ses
// captures (demandes de Gianni, 1er janvier 2027). Fondateurs seulement, comme les deux tables
// (sql/2027-01-01-dossiers-createurs.sql). Règles pures : _shared/dossierPrive.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { titleCase } from "../_shared/controle.ts";
import { completerDossier, dossierVide, lireDossier, PARTIES, texteDossier } from "../_shared/dossierPrive.ts";
import { nomDuRoster } from "../_shared/nomRoster.ts";
import { str } from "../_shared/texteSur.ts";

const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const jourParis = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const rate = (e: { code?: string; message?: string } | null) => fail(e?.code === "42P01" || e?.code === "PGRST205" ? "Les dossiers privés ne sont pas encore ouverts : le SQL du 1er janvier 2027 n'est pas lancé." : `Lecture impossible : ${e?.message ?? "réessaie dans un instant"}`);

type Cree = { id: string; name: string };
async function createur(sb: SupabaseClient, saisi: string): Promise<Cree | ReturnType<typeof fail>> {
  const { data, error } = await sb.from("creators").select("id, name").limit(2000);
  if (error || !data?.length) return fail("Roster illisible pour le moment, réessaie dans un instant.");
  const r = nomDuRoster(saisi, (data as Cree[]).map((c) => c.name));
  return !r || "erreur" in r ? fail(`Créateur refusé : ${r && "erreur" in r ? r.erreur : "nom vide."}`) : (data as Cree[]).find((c) => c.name === r.nom)!;
}
const estRate = (x: unknown): x is ReturnType<typeof fail> => !!(x as { isError?: boolean }).isError;

export const CHIFFRES = { abonnes: "abonnés", vues_habituelles: "vues habituelles par vidéo", vues: "vues", comptes_touches: "comptes touchés", interactions: "interactions", partages: "partages", enregistrements: "enregistrements", vues_story: "vues par story", public: "public (âges, villes, pays)" } as const;
type Releve = { reseau: string; chiffre: keyof typeof CHIFFRES; valeur: number | null; detail: unknown; periode: string | null; releve_le: string; capture: string | null };

const lire: AdminTool = {
  name: "dossier_prive",
  title: "Dossier privé d'un créateur",
  description:
    "Le dossier d'analyse d'un créateur : sa façon de parler, ses formats, comment il tourne, ce qui marche, nos conseils, puis ses derniers chiffres relevés sur captures. À lire avant d'écrire une idée de contenu pour lui. RÉSERVÉ À MARC ET GIANNI : jamais montré ni cité à un créateur, une marque ou un freelance, ni recopié dans une page de vente, un brief ou un mail.",
  inputSchema: { type: "object", properties: { createur: { type: "string", description: "Créateur du roster" } }, required: ["createur"], additionalProperties: false },
  founder: true,
  run: async (sb, _c, a) => {
    const c = await createur(sb, str(a.createur, 120));
    if (estRate(c)) return c;
    const [d, r] = await Promise.all([
      sb.from("dossiers_createurs").select("contenu").eq("creator_id", c.id).maybeSingle(),
      sb.from("releves_createurs").select("reseau, chiffre, valeur, detail, periode, releve_le, capture").eq("creator_id", c.id).order("releve_le", { ascending: false }).limit(60),
    ]);
    if (d.error || r.error) return rate(d.error ?? r.error);
    const dossier = lireDossier((d.data as { contenu?: unknown } | null)?.contenu), vus = new Set<string>();
    // Le dernier relevé de chaque chiffre : un ancien ne se mélange pas au nouveau.
    const derniers = ((r.data as Releve[] | null) ?? []).filter((x) => { const k = `${x.reseau}:${x.chiffre}`; return !vus.has(k) && vus.add(k); });
    return ok([
      dossierVide(dossier) ? `Pas encore de dossier pour ${titleCase(c.name)}.` : texteDossier(titleCase(c.name), dossier),
      ...(derniers.length ? [`## Relevés sur captures\n${derniers.map((x) => `- ${x.reseau}, ${CHIFFRES[x.chiffre] ?? x.chiffre} : ${x.valeur ?? JSON.stringify(x.detail)}${x.periode ? ` (${x.periode})` : ""}, relevé le ${x.releve_le}${x.capture ? "" : ", sans capture rangée"}`).join("\n")}`] : []),
    ].join("\n\n"));
  },
};

const ecrire: AdminTool = {
  name: "ecrire_dossier_prive",
  title: "Écrire le dossier privé d'un créateur",
  description:
    "Écrit ou complète le dossier d'analyse d'un créateur, pour Marc et Gianni seulement. Donne seulement les parties à changer, les autres restent. Chaque affirmation vient d'une vraie publication, citée dans `sources` : jamais une supposition. Le travail seulement : jamais de santé, de vie privée ni de jugement sur la personne.",
  inputSchema: {
    type: "object",
    properties: {
      createur: { type: "string", description: "Créateur du roster" },
      parties: { type: "object", properties: Object.fromEntries(PARTIES.map(([k, t]) => [k, { type: "string", description: t }])), additionalProperties: false },
      sources: { type: "array", maxItems: 40, items: { type: "object", properties: { lien: { type: "string", description: "Lien de la vidéo ou du post" }, quoi: { type: "string", description: "Ce qu'il montre" } }, required: ["lien", "quoi"], additionalProperties: false } },
    },
    required: ["createur", "parties"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const c = await createur(sb, str(a.createur, 120));
    if (estRate(c)) return c;
    const { data, error } = await sb.from("dossiers_createurs").select("contenu, version").eq("creator_id", c.id).maybeSingle();
    if (error) return rate(error);
    const avant = data as { contenu: unknown; version: number } | null;
    const { dossier, changees } = completerDossier(avant?.contenu, { parties: a.parties, sources: a.sources }, jourParis());
    if (!changees.length && !(Array.isArray(a.sources) && a.sources.length)) return fail("Rien à changer : ces textes y sont déjà.");
    const t = sb.from("dossiers_createurs");
    const w = avant ? await t.update({ contenu: dossier, maj_par: "Claude" }).eq("creator_id", c.id).eq("version", avant.version).select("version") : await t.insert({ creator_id: c.id, contenu: dossier, maj_par: "Claude" }).select("version");
    return w.error || !w.data?.length ? fail("Le dossier vient de changer ailleurs : relis le, puis recommence.") : ok(`✓ Dossier privé de ${titleCase(c.name)} à jour${changees.length ? ` (${changees.join(", ")})` : ""}, ${dossier.sources.length} preuve${dossier.sources.length > 1 ? "s" : ""}. Visible par Marc et Gianni seulement.`);
  },
};

const noter: AdminTool = {
  name: "noter_releve",
  title: "Noter un chiffre lu sur une capture",
  description:
    "Range un chiffre lu sur une capture de statistiques envoyée par un créateur, avec son nom EXACT, sa période et sa date. « Vues » et « comptes touchés » sont deux chiffres différents : recopie le mot écrit sur la capture. N'arrondis jamais, ne déduis jamais. Ne change pas le media kit.",
  inputSchema: {
    type: "object",
    properties: {
      createur: { type: "string" },
      reseau: { type: "string", enum: ["instagram", "tiktok", "youtube"] },
      chiffre: { type: "string", enum: Object.keys(CHIFFRES) },
      valeur: { type: "number", description: "Le nombre écrit sur la capture (pas pour « public »)" },
      detail: { type: "object", description: "Pour « public » : ages, villes, pays (listes de nom et pct), femmes, hommes" },
      periode: { type: "string", description: "La période écrite sur la capture, ex. 30 jours" },
      date: { type: "string", description: "Jour de la capture, AAAA-MM-JJ" },
      capture: { type: "string", description: "Où est la capture (lien ou nom du fichier)" },
    },
    required: ["createur", "reseau", "chiffre", "date"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const c = await createur(sb, str(a.createur, 120));
    if (estRate(c)) return c;
    const date = str(a.date, 10), chiffre = str(a.chiffre, 30), jour = jourParis();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || date > jour) return fail("La date de la capture est illisible ou dans le futur.");
    if (!(chiffre in CHIFFRES) || !["instagram", "tiktok", "youtube"].includes(String(a.reseau))) return fail("Réseau ou chiffre inconnu.");
    const valeur = typeof a.valeur === "number" && Number.isFinite(a.valeur) && a.valeur >= 0 ? a.valeur : null;
    const detail = a.detail && typeof a.detail === "object" && !Array.isArray(a.detail) ? a.detail : null;
    if (chiffre === "public" ? !detail : valeur === null) return fail(chiffre === "public" ? "Donne le détail du public (ages, villes, pays, femmes, hommes)." : "Donne la valeur écrite sur la capture.");
    if (["vues", "comptes_touches", "interactions"].includes(chiffre) && !str(a.periode, 40)) return fail("Donne la période écrite sur la capture (30 jours, 7 jours…) : sans elle, le chiffre ne veut rien dire.");
    const { error } = await sb.from("releves_createurs").insert({ creator_id: c.id, reseau: a.reseau, chiffre, valeur: chiffre === "public" ? null : valeur, detail: chiffre === "public" ? detail : null, periode: str(a.periode, 40) || null, releve_le: date, capture: str(a.capture, 300) || null, saisi_par: "Claude" });
    return error ? rate(error) : ok(`✓ Noté pour ${titleCase(c.name)} : ${CHIFFRES[chiffre as keyof typeof CHIFFRES]}${valeur !== null && chiffre !== "public" ? ` ${valeur}` : ""}, ${a.reseau}, capture du ${date}.${str(a.capture, 300) ? "" : " ⚠ Aucune capture rangée à côté : garde la pour pouvoir le prouver."}`);
  },
};

export const DOSSIER_PRIVE_TOOLS: AdminTool[] = [lire, ecrire, noter];
