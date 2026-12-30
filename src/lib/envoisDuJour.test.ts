import { describe, expect, it } from "vitest";
import { adressesDe, debutDuJourParis, envoisDuJour, retrouveDansFil } from "./envoisDuJour";

const now = Date.parse("2026-12-18T20:30:00Z");

describe("adressesDe", () => {
  it("lit « À : … » et les listes", () => {
    expect(adressesDe("À : Julie@Nova.test, paul@x.test")).toEqual(["julie@nova.test", "paul@x.test"]);
    expect(adressesDe(["a@b.test"])).toEqual(["a@b.test"]);
    expect(adressesDe(null)).toEqual([]);
  });
});

describe("debutDuJourParis", () => {
  it("minuit à Paris, l'hiver (UTC+1) et l'été (UTC+2)", () => {
    expect(debutDuJourParis(new Date("2026-12-18T20:30:00Z"))).toBe("2026-12-17T23:00:00.000Z");
    expect(debutDuJourParis(new Date("2026-07-10T12:00:00Z"))).toBe("2026-07-09T22:00:00.000Z");
  });
});

describe("envoisDuJour", () => {
  const notes = [
    { created_at: "2026-12-18T19:56:55Z", box: "talent", contact_email: "julie@nova.test", gmail_message_id: "m1", thread_id: "t1", subject: "Devis", source: "claude" },
    { created_at: "2026-12-18T19:56:56Z", box: "partnerships", contact_email: "autre@x.test", gmail_message_id: "m2", thread_id: "t2", subject: "Autre", source: "claude" },
    { created_at: "2026-12-18T10:00:30Z", box: "partnerships", contact_email: "file@x.test", gmail_message_id: "m3", thread_id: "t3", subject: "Prospection", source: "claude-file" },
  ];

  it("rattache une validation au mail noté parti (même boîte, même destinataire)", () => {
    const r = envoisDuJour({
      now,
      notes,
      file: [],
      actions: [
        { id: "a1", statut: "envoye", valide_le: "2026-12-18T19:55:52Z", traite_le: "2026-12-18T19:56:54Z", cible: "À : julie@nova.test", contexte: null, outil: { arguments: { boite: "talent" } } },
        { id: "a2", statut: "valide", valide_le: "2026-12-18T19:00:00Z", traite_le: null, cible: "À : rien@x.test", contexte: "Relance", outil: { arguments: { boite: "partnerships" } } },
      ],
    });
    expect(r[0]).toMatchObject({ id: "action:a2", etat: "pas_parti", a: "rien@x.test" });
    expect(r[1]).toMatchObject({ id: "action:a1", etat: "parti", objet: "Devis", gmail: { thread: "t1", message: "m1" } });
  });

  it("un mail n'est rattaché qu'une fois, et pas d'une autre boîte", () => {
    const r = envoisDuJour({
      now,
      notes,
      file: [],
      actions: [
        { id: "a1", statut: "envoye", valide_le: "2026-12-18T19:55:00Z", traite_le: "2026-12-18T19:56:00Z", cible: "julie@nova.test", contexte: null, outil: { arguments: { boite: "talent" } } },
        { id: "a3", statut: "envoye", valide_le: "2026-12-18T19:55:00Z", traite_le: "2026-12-18T19:56:00Z", cible: "julie@nova.test", contexte: null, outil: { arguments: { boite: "partnerships" } } },
      ],
    });
    expect(r.find((x) => x.id === "action:a1")?.etat).toBe("parti");
    expect(r.find((x) => x.id === "action:a3")?.etat).toBe("pas_parti");
  });

  it("file d'envoi : parti, programmé, en retard, échec", () => {
    const r = envoisDuJour({
      now,
      notes,
      actions: [],
      file: [
        { id: "f1", statut: "envoye", boite: "partnerships", destinataires: ["file@x.test"], objet: "Prospection", prevu_a: null, envoye_at: "2026-12-18T10:00:28Z" },
        { id: "f2", statut: "en_attente", boite: "partnerships", destinataires: ["b@x.test"], objet: "B", prevu_a: "2026-12-18T21:00:00Z", envoye_at: null },
        { id: "f3", statut: "en_attente", boite: "partnerships", destinataires: ["c@x.test"], objet: "C", prevu_a: "2026-12-18T18:00:00Z", envoye_at: null },
        { id: "f4", statut: "echec", boite: "talent", destinataires: ["d@x.test"], objet: "D", prevu_a: null, envoye_at: null, erreur: "rebond" },
        { id: "f5", statut: "annule", boite: "talent", destinataires: ["e@x.test"], objet: "E", prevu_a: null, envoye_at: null },
      ],
    });
    expect(r.map((x) => [x.id, x.etat])).toEqual([
      ["file:f3", "pas_parti"],
      ["file:f4", "echec"],
      ["file:f2", "programme"],
      ["file:f1", "parti"],
    ]);
  });
});

describe("retrouveDansFil", () => {
  it("le message doit être là et pas en brouillon", () => {
    expect(retrouveDansFil([{ id: "m1", ts: 5 }], "m1")).toBe(5);
    expect(retrouveDansFil([{ id: "m1", ts: 5, draft: true }], "m1")).toBeNull();
    expect(retrouveDansFil([], "m1")).toBeNull();
  });
});
