import { describe, expect, it } from "vitest";
import { monthlyStatsSent, openBriefs, type NsBrief, type NsCollab } from "./creatorNextStep";
import { BRIEF_DUE_LAST_STEP, briefKey, pairCollabBriefs } from "./creatorMissions";
import { conceptState } from "./briefConcept";
import { hasStats, statsDueDay } from "./collabPosts";
import { toISODate } from "./dates";
import { daysBetween } from "./aujourdhui";
import { CONTENU_JOURS, contenuDejaEnvoye } from "./contenuEnvoye";
import {
  aDesStats,
  apparierBriefs,
  briefsOuverts,
  cleBrief,
  contenuDepose,
  CONTENU_JOURS as CONTENU_JOURS_SERVEUR,
  dateIso,
  ecartJours,
  ETAPE_BRIEF_MAX,
  etatConcept,
  jourStatsPost,
  statsDuMoisEnvoyees,
} from "../../supabase/functions/_shared/rappelsCreateurs.ts";

/*
 * Les rappels du matin (serveur, _shared/rappelsCreateurs.ts) recopient des règles de
 * l'espace créateur. Ce test vérifie que les deux copies disent la même chose : changer une
 * règle d'un côté sans l'autre le fait échouer. Données fictives uniquement.
 */

const briefs: NsBrief[] = [
  { id: "b1", brand: "Alpha", deliverables: null, due: "2026-12-03", status: "cours", consignes: null },
  { id: "b2", brand: "beta ", deliverables: null, due: null, status: "Terminé", consignes: null },
  { id: "b3", brand: "Beta", deliverables: null, due: "04/12/2026", status: "À valider", consignes: null },
  { id: "b4", brand: "Gamma", deliverables: null, due: null, status: "attente", consignes: null },
  { id: "b5", brand: "", deliverables: null, due: null, status: null, consignes: null },
  { id: "b6", brand: "Delta", deliverables: null, due: null, status: "en cours", consignes: null },
];
const collabs: NsCollab[] = [
  { id: "c1", brand: "Alpha", step: 2, status: "active", brief_id: "b1" },
  { id: "c2", brand: "Beta", step: 4, status: "active", brief_id: null },
  { id: "c3", brand: "Gamma", step: 5, status: "gagnee", brief_id: null },
  { id: "c4", brand: "Delta", step: 3, status: "perdue", brief_id: "b6" },
  { id: "c5", brand: "Epsilon", step: 1, status: "active", brief_id: "b5" },
];

describe("rappels du matin : mêmes règles que l'espace créateur", () => {
  it("statut d'un brief", () => {
    for (const s of ["Terminé", "terminé", "En cours", "cours", "À valider", "a valider", "attente", "", "brouillon"]) {
      expect(cleBrief(s)).toBe(briefKey(s));
    }
    expect(ETAPE_BRIEF_MAX).toBe(BRIEF_DUE_LAST_STEP);
  });

  it("brief de chaque collab et briefs encore ouverts", () => {
    expect([...apparierBriefs(collabs, briefs)].map(([c, b]) => [c, b.id])).toEqual([...pairCollabBriefs(collabs, briefs)].map(([c, b]) => [c, b.id]));
    const serveur = briefsOuverts(briefs, collabs).map((x) => [x.brief.id, x.collab?.id ?? null]);
    const app = openBriefs({ briefs, collabs }).map((x) => [x.brief.id, x.collab?.id ?? null]);
    expect(serveur).toEqual(app);
  });

  it("concept proposé", () => {
    for (const c of [{ concept: null, concept_status: null }, { concept: " ", concept_status: "propose" }, { concept: "Idée", concept_status: null }, { concept: "Idée", concept_status: "valide" }]) {
      expect(etatConcept(c)).toBe(conceptState(c));
    }
  });

  it("dates : échéance libre et écart en jours", () => {
    for (const s of ["2026-12-03", "2026-12-03T10:00:00Z", "3/12/2026", "03/12/26", "—", "", "à voir"]) {
      expect(dateIso(s)).toBe(toISODate(s));
    }
    expect(ecartJours("2026-11-30", "2026-12-02")).toBe(daysBetween("2026-11-30", "2026-12-02"));
    expect(ecartJours("2026-03-28", "2026-03-30")).toBe(daysBetween("2026-03-28", "2026-03-30"));
  });

  it("stats à 7 jours : jour attendu et chiffres présents", () => {
    // Midi UTC : même jour à Paris et dans le fuseau de la machine qui lance le test.
    for (const at of ["2026-11-11T12:00:00Z", "2026-03-25T12:00:00Z", ""]) expect(jourStatsPost(at)).toBe(statsDueDay(at));
    const vide = { views: null, likes: null, comments: null, shares: null, saves: null };
    for (const p of [vide, { ...vide, likes: 0 }, { ...vide, saves: 12 }]) expect(aDesStats({ id: "p", collab_id: "c", created_at: null, ...p })).toBe(hasStats(p));
  });

  it("contenu déjà déposé", () => {
    expect(CONTENU_JOURS_SERVEUR).toBe(CONTENU_JOURS);
    const now = new Date("2026-12-10T10:00:00Z");
    const d = { type: "contenu", name: "Contenu L'Épi d'Or · 1 déc.", path: "creator-uploads/u1/a.mp4", created_at: "2026-12-01T09:00:00Z", collab_id: null as string | null };
    const cas = [d, { ...d, collab_id: "c1" }, { ...d, collab_id: "c2" }, { ...d, name: "Content Beta · Dec 1" }, { ...d, name: "video.mp4" }, { ...d, path: "agence/a.mp4" }, { ...d, created_at: "2026-11-01T09:00:00Z" }, { ...d, created_at: "" }, { ...d, type: "stats" }];
    for (const doc of cas) for (const brand of ["L'Épi d'Or", "l'epi d'or", "Beta", "Or", "Bet", "", "A"]) for (const collabId of ["c1", null]) {
      expect(contenuDepose([doc], { brand, collabId }, now.getTime())).toBe(contenuDejaEnvoye([doc], { brand, collabId }, now));
    }
  });

  it("captures des stats du mois", () => {
    const now = new Date("2026-12-02T10:00:00Z");
    const d = { type: "stats", name: "Stats · 1 déc.", path: "creator-uploads/u1/a.png", created_at: "2026-12-01T09:00:00Z", collab_id: null };
    const cas = [[d], [{ ...d, collab_id: "c1" }], [{ ...d, name: "Stats Alpha · 1 déc." }], [{ ...d, path: "agence/a.png" }], [{ ...d, created_at: "2026-11-30T09:00:00Z" }], [{ ...d, type: "facture" }], []];
    for (const docs of cas) expect(statsDuMoisEnvoyees(docs, "2026-12")).toBe(monthlyStatsSent(docs, now));
  });
});
