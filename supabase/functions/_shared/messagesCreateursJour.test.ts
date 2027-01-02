import { describe, expect, it } from "vitest";
import { createursDe, estPublication, jourLong, jourParis, messagesDuJour, plusJours, publicationsSansRendezVous, texteMessages, type Entrees } from "./messagesCreateursJour.ts";

// Noms et marques fictifs (dépôt public).
const ROSTER = ["Léa Test", "Zoé Test", "Léo Test"];
const base = (x: Partial<Entrees> = {}): Entrees => ({
  aujourdhui: "2026-12-10", depuis: "2026-12-09", roster: ROSTER,
  events: [], collabs: [], etapes: [], paiements: [], versements: [], bilans: [], ...x,
});

describe("dates à l'heure de Paris", () => {
  it("un horodatage de 23 h 30 UTC compte le lendemain à Paris", () => {
    expect(jourParis("2026-12-08T23:30:00Z")).toBe("2026-12-09");
    expect(jourParis("2026-07-08T22:30:00Z")).toBe("2026-07-09"); // heure d'été : UTC+2
    expect(jourParis("2026-12-08T22:30:00Z")).toBe("2026-12-08"); // hiver : UTC+1
    expect(jourParis("2026-12-08")).toBe("2026-12-08");
    expect(jourParis("n'importe quoi")).toBeNull();
  });
  it("plusJours passe les mois, les années et le changement d'heure", () => {
    expect(plusJours("2026-12-31", 2)).toBe("2027-01-02");
    expect(plusJours("2027-03-01", -2)).toBe("2027-02-27");
    expect(plusJours("2026-10-26", -2)).toBe("2026-10-24");
  });
  it("jourLong", () => expect(jourLong("2026-12-10")).toBe("jeudi 10 déc."));
});

describe("estPublication et createursDe", () => {
  it("reconnaît une publication, pas un tournage ni un call", () => {
    expect(estPublication("Poster le reel Nova")).toBe(true);
    expect(estPublication("Publication TikTok Filaya")).toBe(true);
    expect(estPublication("Story Opera")).toBe(true);
    expect(estPublication("Tournage reel Nova")).toBe(false);
    expect(estPublication("Call Nova")).toBe(false);
    expect(estPublication("Preview reel Nova")).toBe(false);
    expect(estPublication("Tâche : poster le reel Nova")).toBe(false);
  });
  it("le champ who d'abord, sinon le nom cité dans le titre", () => {
    expect(createursDe({ who: "léa test" }, ROSTER)).toEqual(["Léa Test"]);
    expect(createursDe({ who: "Léa Test, Zoé Test" }, ROSTER)).toEqual(["Léa Test", "Zoé Test"]);
    expect(createursDe({ title: "Reel Nova zoé test" }, ROSTER)).toEqual(["Zoé Test"]);
    expect(createursDe({ who: "ancien nom" }, ROSTER)).toEqual(["Ancien Nom"]);
    expect(createursDe({ title: "Reel Nova" }, ROSTER)).toEqual([]);
  });
});

describe("contenus à rendre (créateurs sans notifications)", () => {
  it("en tête du message, avec la collab et l'échéance", () => {
    const [c] = messagesDuJour(base({ livraisons: [{ creator: "Léa Test", brand: "Nova", due: "2026-12-13", jours: 3, briefId: "b1", collabId: "c1" }] }));
    expect(c).toMatchObject({ createur: "Léa Test", items: [{ type: "contenu à rendre", collabId: "c1", ref: "brief b1" }] });
    expect(c.items[0].texte).toBe("Nova · à rendre dimanche 13 déc. · rien de déposé dans l'app");
  });
});

describe("messagesDuJour", () => {
  const collabs = [
    { id: "c1", brand: "Nova", creator: "Léa Test", step: 5, status: "active" },
    { id: "c2", brand: "Filaya", creator: "Zoé Test", step: 7, status: "active" },
    { id: "c3", brand: "Opera", creator: "Léo Test", step: 6, status: "active" },
    { id: "c4", brand: "Glowelle", creator: "Léo Test", step: 8, status: "perdue" },
  ];

  it("rappels J-2 et J depuis le Planning, avec la collab reconnue par la marque du titre", () => {
    const r = messagesDuJour(base({
      collabs,
      events: [
        { id: "e1", date: "2026-12-12", time: "18:00", title: "Reel Nova", who: "Léa Test" },
        { id: "e2", date: "2026-12-10", title: "Story Filaya", who: "zoé test" },
        { id: "e3", date: "2026-12-11", title: "Reel Nova", who: "Léa Test" }, // J-1 : rien
        { id: "e4", date: "2026-12-12", title: "Tournage Nova", who: "Léa Test" }, // pas une publication
        { id: "e5", date: "2026-12-12", title: "Reel Nova", who: "Léa Test", deleted: true },
      ],
      bilans: [{ brand: "Opera", creator: "Léo Test" }, { brand: "Filaya" }],
    }));
    expect(r.map((c) => c.createur)).toEqual(["Zoé Test", "Léa Test"]);
    expect(r[0].items[0]).toMatchObject({ type: "rappel J", collabId: "c2" });
    expect(r[1].items).toHaveLength(1);
    expect(r[1].items[0]).toMatchObject({ type: "rappel J-2", collabId: "c1" });
    expect(r[1].items[0].texte).toContain("samedi 12 déc. à 18:00");
  });

  it("captures à 48 h et 7 j : Planning et étape Publication, sans doublon", () => {
    const r = messagesDuJour(base({
      collabs,
      events: [{ id: "e6", date: "2026-12-08", title: "Reel Opera", who: "Léo Test" }],
      etapes: [
        { collab_id: "c3", step: 6, reached_at: "2026-12-08T09:00:00Z" }, // même publication que e6
        { collab_id: "c2", step: 6, reached_at: "2026-12-02T23:30:00Z" }, // 3 déc. à Paris = J-7
        { collab_id: "c2", step: 7, reached_at: "2026-12-09T10:00:00Z" },
        { collab_id: "c4", step: 6, reached_at: "2026-12-08T10:00:00Z" }, // perdue : rien
      ],
      bilans: [{ brand: "Filaya", creator: "zoé test" }, { brand: "Opera", creator: "Léo Test" }],
    }));
    const leo = r.find((c) => c.createur === "Léo Test")!;
    expect(leo.items.map((i) => i.type)).toEqual(["stats 48 h"]);
    const zoe = r.find((c) => c.createur === "Zoé Test")!;
    expect(zoe.items.map((i) => i.type)).toEqual(["stats 7 j"]);
    expect(zoe.items[0].texte).toContain("jeudi 3 déc.");
  });

  it("argent : factures payées et versements depuis le dernier passage seulement", () => {
    const r = messagesDuJour(base({
      paiements: [
        { creator: "Léa Test", id: "f1", brand: "Nova", ref: "2026-001", paidAt: "2026-12-09T15:00:00Z", part: 640, collabId: "c1" },
        { creator: "Léa Test", id: "f2", brand: "Opera", ref: "2026-002", paidAt: "2026-12-08T22:30:00Z", part: 100, collabId: null }, // 8 déc. à Paris : déjà dit
      ],
      versements: [
        { creator: "zoé test", id: "p1", date: "2026-12-10", amount: 300, note: "Filaya" },
        { creator: "Zoé Test", id: "p2", date: "2026-12-01", amount: 50 },
      ],
    }));
    const lea = r.find((c) => c.createur === "Léa Test")!;
    expect(lea.items).toHaveLength(1);
    expect(lea.items[0]).toMatchObject({ type: "argent marque", collabId: "c1" });
    expect(lea.items[0].texte).toContain("640,00 €");
    const zoe = r.find((c) => c.createur === "Zoé Test")!;
    expect(zoe.items.map((i) => i.type)).toEqual(["argent virement"]);
    expect(zoe.items[0].texte).toContain("300,00 €");
  });

  it("collabs à l'étape Publication ou plus sans bilan, jamais au Bilan ni perdues", () => {
    const r = messagesDuJour(base({
      collabs: [...collabs, { id: "c5", brand: "Curelia", creator: "Léa Test", step: 11 }],
      bilans: [{ brand: "Filaya", creator: "Zoé Test" }],
    }));
    expect(r.flatMap((c) => c.items.map((i) => `${c.createur}:${i.type}:${i.collabId}`))).toEqual(["Léo Test:sans bilan:c3"]);
  });

  it("plusieurs sujets pour un créateur : le plus urgent d'abord", () => {
    const r = messagesDuJour(base({
      collabs,
      events: [{ id: "e1", date: "2026-12-10", title: "Reel Nova", who: "Léa Test" }],
      paiements: [{ creator: "Léa Test", id: "f1", brand: "Opera", ref: "", paidAt: "2026-12-09", part: 10, collabId: null }],
      etapes: [{ collab_id: "c1", step: 6, reached_at: "2026-12-03T10:00:00Z" }],
    }));
    expect(r[0].items.map((i) => i.type)).toEqual(["rappel J", "argent marque", "stats 7 j"]);
  });
});

describe("texteMessages", () => {
  it("rien : une ligne claire", () => {
    expect(texteMessages([], { aujourdhui: "2026-12-10", depuis: "2026-12-09" })).toContain("Aucun message à préparer aujourd'hui.");
  });
  it("une section par créateur, le type entre crochets comme dans etat/suivi.md", () => {
    const t = texteMessages([{ createur: "Léa Test", items: [{ type: "rappel J-2", texte: "Nova · samedi 12 déc.", collabId: "c1", ref: "planning e1" }] }], { aujourdhui: "2026-12-10", depuis: "2026-12-09" });
    expect(t).toContain("## Léa Test");
    expect(t).toContain("- [rappel J-2] Nova · samedi 12 déc. [collab c1] [planning e1]");
    expect(t).not.toMatch(/[—–]/);
  });
});

describe("date de publication notée sur la collab", () => {
  const c = (x = {}) => ({ id: "c1", brand: "Nova", creator: "LÉA TEST", step: 5, status: "active", publication_le: "2026-12-12", ...x });
  const types = (x: Partial<Entrees>) => messagesDuJour(base(x)).flatMap((m) => m.items.map((i) => i.type));

  it("rappel à J-2 et le jour même, sans rendez-vous au Planning", () => {
    expect(messagesDuJour(base({ collabs: [c()] }))).toEqual([{ createur: "Léa Test", items: [{ type: "rappel J-2", texte: "Nova · samedi 12 déc. · étape 5", collabId: "c1", ref: null }] }]);
    expect(types({ collabs: [c({ publication_le: "2026-12-10" })] })).toEqual(["rappel J"]);
    expect(types({ collabs: [c({ publication_le: "2026-12-11" })] })).toEqual([]);
  });

  it("déjà en ligne, perdue ou sans date : aucun rappel", () => {
    expect(types({ collabs: [c({ step: 6 })], bilans: [{ brand: "Nova" }] })).toEqual([]);
    expect(types({ collabs: [c({ status: "perdue" }), c({ publication_le: null })] })).toEqual([]);
  });

  it("le même jour au Planning : un seul rappel, celui qui a l'heure", () => {
    const events = [{ id: "e1", date: "2026-12-12", time: "18:00", title: "Reel Nova", who: "Léa Test" }];
    const r = messagesDuJour(base({ collabs: [c()], events }));
    expect(r[0].items).toHaveLength(1);
    expect(r[0].items[0].texte).toContain("à 18:00");
    expect(publicationsSansRendezVous([c()], events, ROSTER)).toEqual([]);
  });

  it("un autre jour, un autre créateur ou un tournage : la publication reste annoncée", () => {
    for (const ev of [{ date: "2026-12-13", title: "Story Nova", who: "Léa Test" }, { date: "2026-12-12", title: "Reel Nova", who: "Zoé Test" }, { date: "2026-12-12", title: "Tournage Nova", who: "Léa Test" }]) {
      expect(publicationsSansRendezVous([c()], [ev], ROSTER)).toMatchObject([{ date: "2026-12-12", collab: { id: "c1" } }]);
    }
  });
});
