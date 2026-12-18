import { describe, expect, it } from "vitest";
import { cibleVise, dureeAttente, lireWhatsAppAttente, quiAttend, quiAvecMarque, tonAttente } from "./quiAttend";

const now = Date.parse("2026-12-18T15:00:00Z");
const H = 3600_000;

describe("tonAttente", () => {
  it("vert sous 2 h, orange sous 24 h, rouge au-delà", () => {
    expect(tonAttente(now - 30 * 60_000, now)).toBe("ok");
    expect(tonAttente(now - 5 * H, now)).toBe("wait");
    expect(tonAttente(now - 30 * H, now)).toBe("late");
  });
});

describe("dureeAttente", () => {
  it("minutes, heures, jours", () => {
    expect(dureeAttente(now - 12 * 60_000, now)).toBe("12 min");
    expect(dureeAttente(now - 5 * H - 10 * 60_000, now)).toBe("5 h");
    expect(dureeAttente(now - 3 * 24 * H, now)).toBe("3 j");
  });
});

describe("quiAvecMarque", () => {
  it("ajoute la marque entre parenthèses", () => {
    expect(quiAvecMarque("Julie", "Nova")).toBe("Julie (Nova)");
    expect(quiAvecMarque("Julie de Nova", "Nova")).toBe("Julie de Nova");
    expect(quiAvecMarque("Julie", null)).toBe("Julie");
  });
});

describe("cibleVise", () => {
  it("reconnaît un @ ou un nom, sans accents", () => {
    expect(cibleVise("@marque_test", "marque_test")).toBe(true);
    expect(cibleVise("Léa Exemple", "lea exemple")).toBe(true);
    expect(cibleVise("Autre", "lea")).toBe(false);
    expect(cibleVise(null, "lea")).toBe(false);
  });
});

describe("quiAttend", () => {
  it("garde les mails entrants à traiter, du plus ancien au plus récent", () => {
    const r = quiAttend({
      now,
      mails: [
        { threadId: "a", box: "partnerships", name: "Julie", email: "julie@nova.test", subject: "Devis", ts: now - 5 * H, direction: "in" },
        { threadId: "b", box: "talent", name: "Paul", email: "paul@x.test", subject: "Re", ts: now - 30 * H, direction: "in" },
        { threadId: "c", box: "partnerships", name: "Moi", email: "moi@x.test", subject: "Envoyé", ts: now - H, direction: "out" },
        { threadId: "d", box: "partnerships", name: "Robot", email: "no@x.test", subject: "Auto", ts: now - H, direction: "in", kind: "auto" },
        { threadId: "e", box: "partnerships", name: "Ancien", email: "old@x.test", subject: "Vieux", ts: now - 10 * 24 * H, direction: "in" },
        { threadId: "f", box: "partnerships", name: "Ignoré", email: "ign@x.test", subject: "Pub", ts: now - H, direction: "in" },
      ],
      ignore: (e) => e === "ign@x.test",
      marqueDe: (e) => (e === "julie@nova.test" ? "Nova" : null),
      reponsesPretes: new Set(["a"]),
      dms: [],
      whatsapp: [],
    });
    expect(r.map((x) => x.id)).toEqual(["mail:talent:b", "mail:partnerships:a"]);
    expect(r[1].qui).toBe("Julie (Nova)");
    expect(r[1].prete).toBe(true);
    expect(r[1].ouvrir).toEqual({ genre: "mail", thread: "a", box: "partnerships" });
  });

  it("DM : seulement quand le dernier message est de l'autre ; réponse prête d'Alfred", () => {
    const r = quiAttend({
      now,
      mails: [],
      dms: [
        { id: "1", username: "marque_test", name: "Marque Test", updated_at: new Date(now - H).toISOString(), last_from_me: false },
        { id: "2", username: "autre", name: null, updated_at: new Date(now - H).toISOString(), last_from_me: true },
        { id: "3", username: "cache", name: null, updated_at: new Date(now - H).toISOString(), last_from_me: false, hidden: true },
      ],
      whatsapp: [],
      propositions: [{ type: "instagram", cible: "@marque_test" }],
    });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ canal: "dm", qui: "Marque Test", prete: true, ouvrir: { genre: "dm", id: "1" } });
  });

  it("WhatsApp : ouvre la page Agents seulement si une réponse est prête", () => {
    const r = quiAttend({
      now,
      mails: [],
      dms: [],
      whatsapp: [
        { nom: "Léa Exemple", depuis: new Date(now - 3 * H).toISOString() },
        { nom: "Léa Exemple", depuis: new Date(now - 2 * H).toISOString() },
        { nom: "Sam", depuis: new Date(now - H).toISOString() },
      ],
      propositions: [{ type: "whatsapp", cible: "Léa Exemple" }],
    });
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ qui: "Léa Exemple", prete: true, ouvrir: { genre: "agent" } });
    expect(r[1]).toMatchObject({ qui: "Sam", prete: false, ouvrir: null });
  });
});

describe("lireWhatsAppAttente", () => {
  it("nettoie la clé du blob", () => {
    expect(lireWhatsAppAttente(null)).toEqual({ maj: null, discussions: [] });
    expect(
      lireWhatsAppAttente({ maj: "2026-12-18T10:00:00Z", discussions: [{ nom: " Sam ", depuis: "2026-12-18T09:00:00Z" }, { nom: "", depuis: "x" }, "bad"] }),
    ).toEqual({ maj: "2026-12-18T10:00:00Z", discussions: [{ nom: "Sam", depuis: "2026-12-18T09:00:00Z" }] });
  });
});
