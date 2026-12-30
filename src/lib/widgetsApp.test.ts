import { describe, expect, it } from "vitest";
import type { AujEvent, AujTodo } from "./aujourdhui";
import type { Mission } from "./creatorMissions";
import { etatAgence, etatCreateur, titreMission } from "./widgetsApp";

const now = new Date(2026, 0, 13, 9, 41);
const todo = (id: string, due: string | null, plus: Partial<AujTodo> = {}): AujTodo => ({ id, text: `Tâche ${id}`, due, done: false, priority: null, creator: null, ...plus });
const ev = (id: string, date: string, time: string | null, title = "Visio Nordik"): AujEvent => ({ id, date, day: null, time, title, type: "meeting", who: null });
const base = { todos: [], events: [], briefs: [], invoices: null, mails: 6, accords: null, now };

describe("widgets de l'agence", () => {
  it("rendez-vous d'aujourd'hui et de demain seulement, dans l'ordre, sans durée écrite", () => {
    const e = etatAgence({ ...base, events: [ev("c", "2026-01-14", "09:00"), ev("b", "2026-01-13", "14:00"), ev("a", "2026-01-13", "10:30"), ev("x", "2026-01-12", "10:00"), ev("y", "2026-01-20", "10:00")] });
    expect(e.rdv.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(e.rdv[0].debut).toBe(new Date(2026, 0, 13, 10, 30).getTime());
    expect(JSON.stringify(e)).not.toMatch(/Dans \d|Demain/);
  });
  it("journée entière quand l'heure manque", () => {
    expect(etatAgence({ ...base, events: [ev("a", "2026-01-13", "—")] }).rdv[0].journee).toBe(true);
  });
  it("à encaisser : les factures dues, le retard compté ; rien pour un membre", () => {
    const f = (status: string, amount: string, date: string) => ({ ref: null, party: null, amount, date, status });
    const e = etatAgence({ ...base, invoices: [f("attente", "1 000 €", "2026-02-10"), f("retard", "500 €", "2026-01-02"), f("payee", "900 €", "2026-01-01"), f("brouillon", "50 €", "2026-01-01")] });
    expect(e.argent).toMatchObject({ ligne: "2 factures", detail: "1 en retard", ton: "retard" });
    expect(e.argent?.valeur.replace(/\s/g, " ")).toBe("1 500 €");
    expect(etatAgence(base).argent).toBeNull();
  });
  it("compte les tâches dues aujourd'hui ou en retard, et trie par échéance", () => {
    const e = etatAgence({ ...base, todos: [todo("a", null), todo("b", "2026-01-13"), todo("c", "2026-01-10"), todo("d", "2026-01-10", { done: true }), todo("e", "2026-01-14")] });
    expect(e.compteurs.taches).toBe(2);
    expect(e.taches.map((t) => t.id)).toEqual(["c", "b", "e", "a"]);
    expect(e.nbTaches).toBe(4);
  });
  it("un chiffre inconnu reste inconnu, jamais 0", () => {
    expect(etatAgence({ ...base, briefs: null, mails: null }).compteurs).toMatchObject({ mails: null, valider: null });
  });
});

describe("widgets du créateur", () => {
  const mission = (id: string, step: number, due: string, plus: Partial<Mission> = {}): Mission => ({
    id, brand: "Nordik", title: "Reel", deliverables: null, step, due: "", publication: "", done: false,
    collab: { id, brand: "Nordik", title: null, deliverables: null, step, status: "active", brief_id: null },
    brief: { id: `b${id}`, brand: "Nordik", deliverables: null, due, status: "cours", consignes: null }, ...plus,
  });
  const x = { lang: "fr" as const, missions: [], todos: [], events: [], gains: null, now, t: (fr: string, v?: Record<string, string | number>) => fr.replace("{mois}", String(v?.mois ?? "")) };

  it("prochaine publication : la plus proche à venir, jamais une mission publiée", () => {
    const e = etatCreateur({ ...x, missions: [mission("1", 6, "2026-01-13"), mission("2", 2, "2026-01-22"), mission("3", 5, "2026-01-14"), mission("4", 2, "2026-01-05")] });
    expect(e.publier).toMatchObject({ id: "3", titre: "Reel Nordik", detail: "Validé", jour: "2026-01-14" });
    expect(e.missions.map((m) => m.id)).toEqual(["4", "3", "2"]);
    expect(e.nbMissions).toBe(3);
  });
  it("gains du mois : les versements du mois, sinon ce qui arrive", () => {
    const l = (amount: number, date: string) => ({ key: date, label: "", amount, status: "verse" as const, date });
    const g = etatCreateur({ ...x, gains: { coming: 300, lines: [l(1250, "2026-01-12"), l(400, "2025-12-20")] } }).argent;
    expect(g).toMatchObject({ ligne: "En janvier", ton: "ok", verse: "2026-01-12" });
    expect(g?.valeur.replace(/\s/g, " ")).toBe("1 250 €");
    expect(etatCreateur({ ...x, gains: { coming: 300, lines: [] } }).argent).toMatchObject({ ligne: "À venir", ton: "" });
  });
  it("ses rendez-vous d'aujourd'hui et de demain, sur son planning", () => {
    const e = etatCreateur({ ...x, events: [ev("b", "2026-01-14", "10:00", "Shooting Alba"), ev("a", "2026-01-13", "16:00"), ev("c", "2026-01-16", "10:00")] });
    expect(e.rdv.map((r) => r.id)).toEqual(["a", "b"]);
    expect(e.rdv[0]).toMatchObject({ genre: "meeting", journee: false });
    expect(e.rdv[0].url).toContain("tab=planning");
  });
  it("les tâches suivies par l'agence ne sont pas à cocher", () => {
    const e = etatCreateur({ ...x, todos: [{ ...todo("a", null), source: "agency", pour_createur: false }, { ...todo("b", null), source: "creator" }] });
    expect(e.taches.map((t) => t.id)).toEqual(["b"]);
  });
  it("le titre ne répète pas la marque", () => {
    expect(titreMission({ title: "Reel Nordik", brand: "Nordik" })).toBe("Reel Nordik");
    expect(titreMission({ title: "1 reel, 2 stories et une vidéo TikTok", brand: "Nordik" })).toBe("Nordik");
  });
});
