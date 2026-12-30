import { describe, expect, it } from "vitest";
import type { AujEvent, AujTodo } from "./aujourdhui";
import type { Mission } from "./creatorMissions";
import { couleurWidgets, etatAgence, etatCreateur, titreMission, type CollabWidget } from "./widgetsApp";

const now = new Date(2026, 0, 13, 9, 41);
const todo = (id: string, due: string | null, plus: Partial<AujTodo> = {}): AujTodo => ({ id, text: `Tâche ${id}`, due, done: false, priority: null, creator: null, ...plus });
const ev = (id: string, date: string, time: string | null, title = "Visio Nordik"): AujEvent => ({ id, date, day: null, time, title, type: "meeting", who: null });
const base = { todos: [], moi: "marc", events: [], briefs: [], invoices: null, mails: 6, accords: null, collabs: null, envoyes: null, couleur: "", now };
const collab = (id: string, step: number, plus: Partial<CollabWidget> = {}): CollabWidget => ({ id, brand: "Nordik", creator: "Léa Martin", step, status: "active", cachet: "1 000 €", created_at: "2026-01-05T10:00:00Z", ...plus });
const genres = (e: { semaine: { jour: string; genres: string[] }[] }) => Object.fromEntries(e.semaine.filter((j) => j.genres.length).map((j) => [j.jour, j.genres]));

describe("widgets de l'agence", () => {
  it("rendez-vous des sept prochains jours, dans l'ordre, sans durée écrite", () => {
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
  it("ses tâches et les libres : ni celles confiées à quelqu'un d'autre, ni la liste perso d'un créateur", () => {
    const pour = (id: string, plus: object) => ({ ...todo(id, "2026-01-13"), ...plus });
    const todos = [pour("a", { assignee: "marc" }), pour("b", { assignee: "gianni" }), pour("c", { assignee: null }), pour("d", { source: "creator" })];
    expect(etatAgence({ ...base, todos }).taches.map((t) => t.id)).toEqual(["a", "c"]);
    expect(etatAgence({ ...base, moi: null, todos }).compteurs.taches).toBe(3);
  });
  it("un chiffre inconnu reste inconnu, jamais 0", () => {
    expect(etatAgence({ ...base, briefs: null, mails: null }).compteurs).toMatchObject({ mails: null, valider: null });
    expect(etatAgence(base)).toMatchObject({ etapes: null, objectif: null, envoyes: null, couleur: null });
  });
  it("la semaine : rendez-vous par heure, puis publications, puis tâches ; le retard compte aujourd'hui", () => {
    const e = etatAgence({
      ...base,
      events: [ev("b", "2026-01-13", "15:00"), { ...ev("a", "2026-01-13", "09:00"), type: "call" }, ev("c", "2026-01-15", "—"), ev("t", "2026-01-13", "11:00", "Tâche : relancer Nordik")],
      collabs: [collab("1", 5, { publication_le: "2026-01-13" }), collab("2", 5, { publication_le: "2026-01-16", status: "perdue" }), collab("3", 4)],
      todos: [todo("a", "2026-01-10"), todo("b", "2026-01-15"), todo("c", null), todo("d", "2026-01-13", { done: true })],
    });
    expect(e.semaine).toHaveLength(14);
    expect(genres(e)).toEqual({ "2026-01-13": ["call", "meeting", "publication", "tache"], "2026-01-15": ["meeting", "tache"] });
  });
  it("collabs par grande étape, sans les perdues ni les finies", () => {
    expect(etatAgence({ ...base, collabs: [collab("1", 1), collab("2", 4), collab("3", 5), collab("4", 11), collab("5", 2, { status: "perdue" })] }).etapes).toEqual([1, 0, 2, 0, 0]);
  });
  it("le signé du mois : jamais pour un membre, rien tant que l'agence n'a pas de cible", () => {
    const decembre = new Date(2026, 11, 13, 9, 41);
    const signee = "2026-12-05T10:00:00Z";
    const collabs = [collab("1", 1, { created_at: signee }), collab("2", 4, { created_at: signee, cachet: "2 500 €" }), collab("3", 4)];
    expect(etatAgence({ ...base, now: decembre, collabs }).objectif).toBeNull();
    expect(etatAgence({ ...base, collabs, invoices: [] }).objectif).toBeNull();
    const o = etatAgence({ ...base, now: decembre, collabs, invoices: [] }).objectif;
    expect(o?.mois).toBe("décembre");
    expect(o?.signe.replace(/\s/g, " ")).toBe("3 500 €");
    expect(o?.part).toBeGreaterThan(0);
  });
});

describe("widgets du créateur", () => {
  const mission = (id: string, step: number, due: string, plus: Partial<Mission> = {}): Mission => ({
    id, brand: "Nordik", title: "Reel", deliverables: null, step, due: "", publication: "", done: false,
    collab: { id, brand: "Nordik", title: null, deliverables: null, step, status: "active", brief_id: null },
    brief: { id: `b${id}`, brand: "Nordik", deliverables: null, due, status: "cours", consignes: null }, ...plus,
  });
  const x = { lang: "fr" as const, missions: [], todos: [], events: [], gains: null, mails: null, couleur: "", now, t: (fr: string, v?: Record<string, string | number>) => fr.replace("{mois}", String(v?.mois ?? "")) };

  it("prochaine échéance : la plus proche à venir, jamais une mission publiée", () => {
    const e = etatCreateur({ ...x, missions: [mission("1", 6, "2026-01-13"), mission("2", 2, "2026-01-22"), mission("3", 5, "2026-01-10", { publication: "2026-01-14" }), mission("4", 2, "2026-01-05")] });
    expect(e.publier).toMatchObject({ id: "3", titre: "Reel Nordik", detail: "Validé", jour: "2026-01-14", etape: 2 });
    expect(e.missions.map((m) => m.id)).toEqual(["4", "3", "2"]);
    expect(e.nbMissions).toBe(3);
    expect(e.compteurs).toMatchObject({ envoyer: 2, publier: 1 });
  });
  it("le jour montré : rendre d'abord, publier ensuite ; jamais la date de rendu d'un contenu déjà parti", () => {
    const e = etatCreateur({ ...x, missions: [mission("envoye", 4, "2026-01-15"), mission("valide", 5, "2026-01-15"), mission("brief", 3, "2026-01-16", { publication: "2026-01-20" })] });
    expect(e.missions.map((m) => [m.id, m.jour, m.etape])).toEqual([["brief", "2026-01-16", 0], ["valide", null, 2], ["envoye", null, 1]]);
    expect(e.publier).toMatchObject({ id: "brief", detail: "Brief reçu" });
  });
  it("sa semaine : ce qu'il rend, ce qu'il publie, ses tâches", () => {
    const e = etatCreateur({
      ...x,
      missions: [mission("1", 2, "2026-01-10"), mission("2", 5, "2026-01-10", { publication: "2026-01-16" })],
      events: [ev("a", "2026-01-16", "10:00")],
      todos: [{ ...todo("b", "2026-01-16"), source: "creator" }],
    });
    expect(genres(e)).toEqual({ "2026-01-13": ["rendu"], "2026-01-16": ["meeting", "publication", "tache"] });
  });
  it("les mails envoyés pour lui, seulement quand il y en a assez pour en parler", () => {
    const p = (mails: number) => ({ mails, marques: 3, reponses: 1 });
    expect(etatCreateur({ ...x, mails: { j30: p(48), j7: p(11) } }).envoyes).toEqual({ mois: 48, semaine: 11 });
    expect(etatCreateur(x).envoyes).toBeNull();
  });
  it("gains du mois : les versements du mois, sinon ce qui arrive", () => {
    const l = (amount: number, date: string) => ({ key: date, label: "", amount, status: "verse" as const, date });
    const g = etatCreateur({ ...x, gains: { coming: 300, lines: [l(1250, "2026-01-12"), l(400, "2025-12-20")] } }).argent;
    expect(g).toMatchObject({ ligne: "En janvier", ton: "ok", verse: "2026-01-12" });
    expect(g?.valeur.replace(/\s/g, " ")).toBe("1 250 €");
    expect(g?.suite?.replace(/\s/g, " ")).toBe("300 €");
    const rien = etatCreateur({ ...x, gains: { coming: 300, lines: [] } }).argent;
    expect(rien).toMatchObject({ ligne: "À venir", ton: "" });
    expect(rien).not.toHaveProperty("suite");
    expect(rien).not.toHaveProperty("echeance");
  });
  it("rien versé ce mois : le jour du prochain paiement, jamais une échéance passée", () => {
    const f = (date: string | null) => ({ key: String(date), label: "", amount: 100, status: "avenir" as const, date });
    const lire = (...d: (string | null)[]) => etatCreateur({ ...x, gains: { coming: 300, lines: d.map(f) } }).argent?.echeance;
    expect(lire("2026-02-08", "2026-01-20", null, "2026-01-02")).toBe("2026-01-20");
    expect(lire("2026-01-02", null)).toBeUndefined();
  });
  it("ses rendez-vous de la semaine, sur son planning", () => {
    const e = etatCreateur({ ...x, events: [ev("b", "2026-01-14", "10:00", "Shooting Alba"), ev("a", "2026-01-13", "16:00"), ev("c", "2026-01-20", "10:00")] });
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

describe("couleur des widgets", () => {
  it("rien pour le bleu : le widget garde le sien", () => {
    expect(couleurWidgets("")).toBeNull();
    expect(couleurWidgets("n'importe quoi")).toBeNull();
  });
  it("une teinte claire et une sombre, chacune avec le texte posé dessus et les deux bouts de la jauge", () => {
    const c = couleurWidgets("bordeaux");
    for (const teinte of [...c!.clair, ...c!.sombre]) expect(teinte).toMatch(/^#[0-9a-f]{6}$/);
    expect(c!.clair).toHaveLength(4);
    expect(c!.sombre).toHaveLength(4);
    expect(c!.clair[0]).not.toBe(c!.sombre[0]);
  });
});
