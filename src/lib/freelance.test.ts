import { describe, expect, it } from "vitest";
import {
  FL_BARRE, FL_PAGE_IDS, FL_AIDES, actionJournal, collabOuverte, etapeCollab, etatBrouillon, messageErreurFreelance,
  messageInvitation, motDePasseProvisoire, nombreCourt, rdvAVenir, resumeCreateur, tacheEnRetard, tachesOuvertes, toneCollab,
  type FlCollab, type FlRdv, type FlTache,
} from "./freelance";

const now = new Date(2026, 11, 20, 10, 0);
const collab = (o: Partial<FlCollab>): FlCollab => ({
  id: "c", brand: "Marque Exemple", creator: "Créateur A", contact: null, title: null, deliverables: null,
  step: 4, status: "active", brief_id: null, created_at: "2026-12-01", updated_at: null, ...o,
});
const tache = (o: Partial<FlTache>): FlTache => ({
  id: "t", text: "Relancer", descr: null, due: null, creator: "Créateur A", priority: "moyenne", done: false, created_at: "2026-12-01", ...o,
});
const rdv = (o: Partial<FlRdv>): FlRdv => ({ id: "r", date: "2026-12-21", time: "10:00", title: "Tournage", type: "call", who: "Créateur A", ...o });

describe("pages", () => {
  it("chaque page a sa phrase d'aide et la barre du bas n'a que des pages connues", () => {
    for (const id of FL_PAGE_IDS) expect(FL_AIDES[id]).toBeTruthy();
    for (const id of FL_BARRE) expect(FL_PAGE_IDS).toContain(id);
  });
  it("aucune page d'argent, de prospection ou d'agent", () => {
    expect(FL_PAGE_IDS.join(" ")).not.toMatch(/factur|gain|compta|revers|prospect|agent|strat|tarif|pricing/);
  });
});

describe("collabs", () => {
  it("étape bornée et lisible", () => {
    expect(etapeCollab(4)).toEqual({ label: "Tournage", rang: "4/11" });
    expect(etapeCollab(0).rang).toBe("1/11");
    expect(etapeCollab(42).rang).toBe("11/11");
  });
  it("couleur d'état", () => {
    expect(toneCollab(collab({ step: 2 }))).toBe("wait");
    expect(toneCollab(collab({ step: 5 }))).toBe("progress");
    expect(toneCollab(collab({ step: 10 }))).toBe("ok");
    expect(toneCollab(collab({ status: "archivée" }))).toBe("closed");
    expect(collabOuverte(collab({ step: 11 }))).toBe(false);
  });
});

describe("planning et tâches", () => {
  it("rendez-vous à venir, triés, dans la fenêtre", () => {
    const l = rdvAVenir([rdv({ id: "b", date: "2026-12-22" }), rdv({ id: "a", date: "2026-12-21" }), rdv({ id: "x", date: "2026-12-19" }), rdv({ id: "y", date: "2027-03-01" }), rdv({ id: "z", date: null })], 14, now);
    expect(l.map((r) => r.id)).toEqual(["a", "b"]);
  });
  it("tâches ouvertes : retard d'abord, puis priorité", () => {
    const l = tachesOuvertes([
      tache({ id: "sans", due: null, priority: "haute" }),
      tache({ id: "demain", due: "2026-12-21" }),
      tache({ id: "faite", done: true, due: "2026-12-01" }),
      tache({ id: "retard", due: "2026-12-18" }),
    ]);
    expect(l.map((t) => t.id)).toEqual(["retard", "demain", "sans"]);
    expect(tacheEnRetard(tache({ due: "2026-12-18" }), now)).toBe(true);
    expect(tacheEnRetard(tache({ due: "2026-12-18", done: true }), now)).toBe(false);
  });
  it("résumé d'un créateur", () => {
    const r = resumeCreateur("Créateur A", [collab({}), collab({ step: 11 }), collab({ creator: "Autre" })], [tache({ due: "2026-12-01" }), tache({ done: true })], [rdv({})], now);
    expect(r).toMatchObject({ collabs: 1, taches: 1, retard: 1 });
    expect(r.prochain?.id).toBe("r");
  });
});

describe("textes", () => {
  it("nombres compacts", () => {
    expect(nombreCourt(950)).toBe("950");
    expect(nombreCourt(12_300)).toBe("12,3 k");
    expect(nombreCourt(2_500_000)).toBe("2,5 M");
    expect(nombreCourt(null)).toBe("—");
  });
  it("brouillons et journal", () => {
    expect(etatBrouillon("a_valider")).toEqual({ label: "À valider", tone: "wait" });
    expect(actionJournal("brouillon", "marque")).toBe("A écrit un mail pour une marque");
    expect(actionJournal("createurs", "")).toBe("Plus aucun créateur suivi");
    expect(actionJournal("inconnue")).toBe("inconnue");
  });
  it("erreurs en mots simples", () => {
    expect(messageErreurFreelance({ message: "createur_non_assigne" })).toMatch(/ne fait pas partie/);
    expect(messageErreurFreelance({ code: "42501", message: "x" })).toBe("Accès refusé.");
    expect(messageErreurFreelance(null)).toBe("Erreur, réessaie");
  });
  it("mot de passe provisoire : 14 caractères, sans caractère ambigu", () => {
    const m = motDePasseProvisoire();
    expect(m).toHaveLength(14);
    expect(m).not.toMatch(/[0O1lI]/);
  });
  it("message d'invitation", () => {
    const t = messageInvitation("Alex Exemple", "alex@exemple.test", "abc");
    expect(t).toContain("Bonjour Alex,");
    expect(t).toContain("Identifiant : alex@exemple.test");
    expect(t).not.toMatch(/[—–]/);
  });
});
