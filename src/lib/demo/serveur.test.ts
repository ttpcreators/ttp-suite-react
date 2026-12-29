import { describe, expect, it } from "vitest";
import { buildMissions } from "../creatorMissions";
import { etatCreateur } from "../widgetsApp";
import { condition, filtrer } from "./serveur";
import { donneesDemo, type Ligne } from "./donnees";

const LIGNES: Ligne[] = [
  { id: "1", brand: "Maison Alba", step: 7, creator: "Nina Valois", data: { a: "x" }, creators: ["Nina Valois"] },
  { id: "2", brand: "Studio Velta", step: 3, creator: null, data: null, creators: null },
  { id: "3", brand: "Cime, Équipement", step: 10, creator: "Sacha Roux", data: { a: "y" }, creators: ["Sacha Roux", "Nina Valois"] },
];
const ids = (q: string) => filtrer(LIGNES, new URLSearchParams(q)).map((l) => l.id);

describe("démonstration : filtres du serveur local", () => {
  it("lit les conditions de PostgREST", () => {
    expect(condition(LIGNES[0], "brand", "eq.Maison Alba")).toBe(true);
    expect(condition(LIGNES[1], "creator", "is.null")).toBe(true);
    expect(condition(LIGNES[0], "creator", "not.is.null")).toBe(true);
    expect(condition(LIGNES[1], "creator", "neq.Nina Valois")).toBe(false); // comme SQL : null n'est jamais « différent »
    expect(condition(LIGNES[0], "data->>a", "eq.x")).toBe(true);
    expect(condition(LIGNES[2], "brand", 'in.("Cime, Équipement",Autre)')).toBe(true);
    expect(condition(LIGNES[0], "brand", "ilike.%alba%")).toBe(true);
    expect(condition(LIGNES[2], "creators", 'cs.{"Nina Valois"}')).toBe(true);
  });
  it("compare les nombres comme des nombres", () => {
    expect(ids("step=gte.7")).toEqual(["1", "3"]);
    expect(ids("order=step.desc")).toEqual(["3", "1", "2"]);
  });
  it("combine or, and, ordre et limite", () => {
    expect(ids("or=(brand.eq.Maison Alba,and(step.lt.5,creator.is.null))")).toEqual(["1", "2"]);
    expect(ids("order=brand.asc&limit=1&offset=1")).toEqual(["1"]);
  });
});

describe("démonstration : données inventées", () => {
  const jour = new Date("2026-12-29T09:41:00");
  it("un créateur ne voit que ses lignes", () => {
    const { tables } = donneesDemo("creator", jour);
    expect(tables.creators).toHaveLength(1);
    for (const t of ["collabs", "events", "invoices", "documents"]) for (const l of tables[t]) expect(l.creator ?? l.who).toBe("Nina Valois");
    expect(tables.contacts).toEqual([]);
    expect(tables.prospects).toEqual([]);
  });
  it("une publication à venir, pour l'écran verrouillé", () => {
    const { tables } = donneesDemo("creator", jour);
    const missions = buildMissions(tables.collabs as never, tables.briefs as never);
    const e = etatCreateur({ lang: "fr", missions, todos: [], events: [], gains: null, now: jour, t: (s) => s });
    expect(e.publier?.jour).toBe("2027-01-02");
  });
  it("aucune adresse ni aucun compte réel", () => {
    const tout = JSON.stringify(donneesDemo("agency", jour).tables);
    for (const [adresse] of tout.matchAll(/[\w.+-]+@[\w-]+\.[a-z]+/gi)) expect(adresse).toMatch(/@example\.com$|\.example$|\.demo$|^\S+@\S+\.demo$/);
    expect(tout).not.toMatch(/gmail|ttpcreators|\+33|FR\d{2}/i);
  });
});
