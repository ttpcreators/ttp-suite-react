import { describe, expect, it } from "vitest";
import { contentTarget, creatorTodayItems, creatorTodaySections, creatorVerb, ctDoneMode, sectionFor } from "./creatorToday";
import { markHandled, snooze } from "./aujourdhui";
import { creatorSteps, type NsDoc } from "./creatorNextStep";

const NOW = new Date(2026, 9, 22, 10);
const base = { briefs: [], collabs: [], todos: [], events: [], invoices: [], statsStale: false, now: NOW, snoozed: {}, handled: {} };

describe("Aujourd'hui du créateur", () => {
  it("range par moment", () => {
    expect([null, -2, 0, 1, 2, 7, 8, 30, 31].map(sectionFor)).toEqual(["today", "late", "today", "tomorrow", "week", "week", "later", "later", null]);
  });

  it("vague 1 : pas de « Terminer » ni de retard pour une tâche suivie par l'agence", () => {
    const items = creatorTodayItems({
      ...base,
      todos: [
        { id: "suivie", text: "Relancer Marque X", due: "2026-10-19", priority: null, done: false, source: "agency", pour_createur: false },
        { id: "demandee", text: "Envoyer tes stats à Marque X", due: "2026-10-21", priority: null, done: false, source: "agency", pour_createur: true },
      ],
    });
    expect(items.map((i) => [i.id, i.section])).toEqual([["todo:demandee", "late"]]);
  });

  it("tâches, rendez-vous et contenus jusqu'à 30 jours", () => {
    const items = creatorTodayItems({
      ...base,
      todos: [
        { id: "t1", text: "Envoyer le script", due: "2026-10-23", priority: "haute", done: false },
        { id: "t2", text: "Ranger", due: null, priority: null, done: false },
        { id: "t3", text: "Fait", due: null, priority: null, done: true },
      ],
      events: [
        { id: "e1", date: "2026-10-27", day: null, time: "16:00", title: "Call marque", type: "call" },
        { id: "e2", date: "2026-11-06", day: null, time: null, title: "Tournage", type: "tournage" },
        { id: "e3", date: "2026-12-30", day: null, time: null, title: "Trop loin", type: null },
      ],
      briefs: [{ id: "b1", brand: "Marque X", deliverables: "1 Reel", due: "2026-11-15", status: "en cours", consignes: "ok" }],
    });
    expect(items.map((i) => [i.id, i.section])).toEqual([
      ["todo:t2", "today"],
      ["todo:t1", "tomorrow"],
      ["event:e1", "week"],
      ["event:e2", "later"],
      ["brief-later:b1", "later"],
    ]);
    // Un rendez-vous (même au-delà de la semaine) ouvre CE rendez-vous dans le Planning.
    expect(items.find((i) => i.id === "event:e2")?.target).toEqual({ tab: "planning", eventId: "e2" });
    const sections = creatorTodaySections(items, NOW);
    expect(sections.map((s) => [s.id, s.from ?? null, s.to ?? null])).toEqual([
      ["today", null, null],
      ["tomorrow", "2026-10-23", null],
      ["week", "2026-10-24", "2026-10-29"],
      ["later", "2026-10-30", "2026-11-21"],
    ]);
    expect(items.map(creatorVerb)).toEqual(["Terminer", "Terminer", "Préparer", "Préparer", "Ouvrir"]);
  });

  it("cache ce qui est reporté ou fait aujourd'hui", () => {
    const todos = [
      { id: "t1", text: "A", due: null, priority: null, done: false },
      { id: "t2", text: "B", due: null, priority: null, done: false },
      { id: "t3", text: "C", due: null, priority: null, done: false },
    ];
    const items = creatorTodayItems({
      ...base,
      todos,
      snoozed: snooze({}, "todo:t1", "2026-10-23", "2026-10-22"),
      handled: markHandled({}, "todo:t2", "B", "2026-10-22"),
    });
    expect(items.map((i) => i.id)).toEqual(["todo:t3"]);
  });

  it("« À anticiper » : seulement les briefs qui demandent encore quelque chose, comme « Ta prochaine étape »", () => {
    // Échéance dans 20 jours pour chaque brief.
    const b = (id: string, status = "en cours") => ({ id, brand: `Marque ${id}`, deliverables: "1 Reel", due: "2026-11-11", status, consignes: "ok" });
    const items = creatorTodayItems({
      ...base,
      collabs: [
        { id: "c1", brand: "Marque b1", step: 1, status: "active", brief_id: "b1" },
        { id: "c3", brand: "Marque b3", step: 3, status: "active", brief_id: "b3" },
        { id: "c5", brand: "Marque b5", step: 5, status: "active", brief_id: "b5" },
      ],
      // b1 : signature ; b5 : contenu validé ; bv : « À valider » (attend l'agence).
      briefs: [b("b1"), b("b3"), b("b5"), b("bv", "À valider"), b("bs")],
    });
    expect(items.map((i) => [i.id, i.section])).toEqual([
      ["brief-later:b3", "later"],
      ["brief-later:bs", "later"],
    ]);
  });

  it("un contenu dit envoyé ne revient pas le lendemain (pas de nouveau dépôt ni de nouveau push)", () => {
    // Le 21/10, « C'est fait » sur « Rendre ton contenu Marque X » : dépôt relié à la collab.
    const briefs = [
      { id: "b1", brand: "Marque X", deliverables: "1 Reel", due: "2026-10-20", status: "en cours", consignes: "ok" },
      { id: "b2", brand: "Marque Y", deliverables: "1 Story", due: "2026-10-21", status: "en cours", consignes: "ok" },
    ];
    const collabs = [{ id: "c1", brand: "Marque X", step: 4, status: "active", brief_id: "b1" }];
    const depot: NsDoc = { type: "contenu", name: "Contenu Marque X · lien WeTransfer · 21 oct.", path: "creator-uploads/u1/contenu-lien-1.txt", created_at: "2026-10-21T18:00:00Z", collab_id: "c1" };
    const handledHier = markHandled({}, "brief-late:b1", "Rendre ton contenu Marque X", "2026-10-21");
    // Le 22/10 : la marque d'hier est échue, mais le dépôt garde la ligne cachée.
    const ids = (docs: NsDoc[]) => creatorTodayItems({ ...base, briefs, collabs, docs, handled: handledHier }).map((i) => i.id);
    expect(ids([])).toEqual(["brief-late:b1", "brief-late:b2"]);
    expect(ids([depot])).toEqual(["brief-late:b2"]);
    // Brief seul (sans collab) : un dépôt sans lien de la même marque suffit.
    expect(ids([depot, { ...depot, name: "Contenu Marque Y · envoyé par mail · 21 oct.", collab_id: null }])).toEqual([]);
    // Jamais un fichier de l'agence, ni un dépôt d'une autre collab, ni un dépôt de plus de 30 jours.
    expect(ids([{ ...depot, path: "agence/contenu.txt" }])).toEqual(["brief-late:b1", "brief-late:b2"]);
    expect(ids([{ ...depot, collab_id: "autre" }])).toEqual(["brief-late:b1", "brief-late:b2"]);
    expect(ids([{ ...depot, created_at: "2026-09-01T10:00:00Z" }])).toEqual(["brief-late:b1", "brief-late:b2"]);
    // « Ta prochaine étape » de l'Accueil suit la même règle.
    expect(creatorSteps({ ...base, briefs, collabs, docs: [depot] }).map((s) => s.id)).toEqual(["brief-late:b2"]);
    // « À anticiper » (au-delà de 14 jours) aussi.
    const loin = [{ ...briefs[0], due: "2026-11-11" }];
    expect(creatorTodayItems({ ...base, briefs: loin, collabs }).map((i) => i.id)).toEqual(["brief-later:b1"]);
    expect(creatorTodayItems({ ...base, briefs: loin, collabs, docs: [depot] }).map((i) => i.id)).toEqual([]);
  });

  it("« C'est fait » ne fait jamais croire que l'agence est prévenue", () => {
    const step = (id: string, kind: Parameters<typeof ctDoneMode>[0]["kind"], target: Parameters<typeof ctDoneMode>[0]["target"] = { tab: "missions", briefId: "b1" }) => ({ id, kind, target });
    expect(ctDoneMode(step("todo:t1", "todo", { tab: "todo", todoId: "t1" }))).toBe("todo");
    expect(ctDoneMode(step("brief-late:b1", "deliverable"))).toBe("contenu");
    expect(ctDoneMode(step("brief-soon:b1", "deliverable"))).toBe("contenu");
    expect(ctDoneMode(step("brief-next:b1", "deliverable"))).toBe("contenu");
    expect(ctDoneMode(step("brief-later:b1", "deliverable"))).toBe("contenu");
    // « Lire le brief » est de type deliverable mais n'est pas un contenu à rendre.
    expect(ctDoneMode(step("brief-read:b1", "deliverable"))).toBe("masquer");
    expect(ctDoneMode(step("brief-script:b1", "script"))).toBe("masquer");
    expect(ctDoneMode(step("event:e1", "event", { tab: "planning" }))).toBe("masquer");
    expect(ctDoneMode(step("stats", "stats", { tab: "stats" }))).toBe("envoi");
    expect(ctDoneMode(step("invoice:c1", "invoice", { tab: "gains", collabId: "c1" }))).toBe("envoi");
  });

  it("retrouve la marque et la collab d'un contenu à rendre", () => {
    const data = {
      briefs: [
        { id: "b1", brand: "Marque X", deliverables: null, due: null, status: "en cours", consignes: null },
        { id: "b2", brand: "Marque Y", deliverables: null, due: null, status: "en cours", consignes: null },
      ],
      collabs: [{ id: "c1", brand: "Marque X", step: 4, status: "active", brief_id: "b1" }],
    };
    expect(contentTarget({ target: { tab: "missions", briefId: "b1" }, vars: { brand: "Marque X" } }, data)).toEqual({ brand: "Marque X", collabId: "c1" });
    expect(contentTarget({ target: { tab: "missions", briefId: "b2" }, vars: { brand: "Marque Y" } }, data)).toEqual({ brand: "Marque Y", collabId: null });
    expect(contentTarget({ target: { tab: "missions", briefId: "inconnu" }, vars: { brand: "—" } }, data)).toEqual({ brand: "", collabId: null });
  });
});
