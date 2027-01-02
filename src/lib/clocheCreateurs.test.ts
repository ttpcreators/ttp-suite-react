import { describe, expect, it } from "vitest";
import { lignesCreateurs, type TraceCreateur } from "./clocheCreateurs";

const trace = (x: Partial<TraceCreateur>): TraceCreateur => ({
  id: "t1", updated_at: "2027-01-02T08:00:00Z", creator: "LINA EXEMPLE", object_type: "document", object_id: "o1",
  object_title: "Facture Exemple", what: "new", excerpt: "facture", read_at: null, ...x,
});
const une = (x: Partial<TraceCreateur>) => lignesCreateurs([trace(x)], () => "1 h")[0];

describe("ce qu'un créateur fait, dans la cloche de l'agence", () => {
  it("dit ce qui est arrivé, de qui, et mène dessus", () => {
    expect(une({})).toMatchObject({ title: "Facture déposée", description: "Lina Exemple · Facture Exemple", page: "documents", link: "/?open=view&view=documents&item=o1", read: false });
    expect(une({ object_type: "creator", what: "update", excerpt: "address, phone" }).description).toBe("Lina Exemple · adresse, téléphone");
    expect(une({ object_type: "todo", what: "done", object_title: "Envoyer la vidéo" }).title).toBe("Tâche terminée");
    expect(une({ object_type: "gift", what: "status", excerpt: "publie" }).title).toMatch(/^Cadeau : /);
  });
  it("un rendez-vous annulé se dit, sans lien vers ce qui n'existe plus", () => {
    const l = une({ object_type: "event", what: "deleted", object_title: "Tournage", excerpt: "2027-01-12 14:00" });
    expect(l).toMatchObject({ title: "Rendez-vous annulé", page: "planning" });
    expect(l.link).toBeUndefined();
  });
  it("ne répète pas une nouvelle tâche ou une nouvelle idée, déjà dans la cloche", () => {
    expect(une({ object_type: "todo" })).toBeUndefined();
    expect(une({ object_type: "idea" })).toBeUndefined();
  });
  it("un type inconnu (base plus récente que l'app) ne casse rien", () => {
    expect(une({ object_type: "futur" })).toBeUndefined();
  });
  it("un objet changé deux fois de la même façon ne fait qu'une ligne, la plus récente", () => {
    const l = lignesCreateurs([trace({ id: "b" }), trace({ id: "a", updated_at: "2027-01-01T08:00:00Z" })], () => "");
    expect(l.map((x) => x.id)).toEqual(["cre:b:2027-01-02T08:00:00Z"]);
  });
  it("un envoi de plusieurs fichiers ne fait qu'une ligne, lue quand tous le sont ; deux marques en font deux", () => {
    const f = (i: number, marque: string, lu = true) => trace({ id: `f${i}`, object_id: `f${i}`, excerpt: "contenu", object_title: `Contenu ${marque} · 2 janv.${i > 1 ? ` (${i})` : ""}`, read_at: lu ? "2027-01-02T09:00:00Z" : null });
    const l = lignesCreateurs([f(3, "MAISON ALBA"), f(2, "MAISON ALBA", false), f(1, "MAISON ALBA"), f(1, "AUTRE")], () => "");
    expect(l.map((x) => [x.description, x.read])).toEqual([["Lina Exemple · Contenu MAISON ALBA · 2 janv. · 3 fichiers", false], ["Lina Exemple · Contenu AUTRE · 2 janv.", true]]);
    expect(lignesCreateurs([trace({ id: "a", object_id: "a" }), trace({ id: "b", object_id: "b" })], () => "")).toHaveLength(2); // deux factures
  });
  it("des chiffres et leur capture : une ligne ; les captures du mois gardent la leur", () => {
    const post = trace({ id: "p", object_type: "post", object_id: "c1", what: "stats", object_title: "MAISON ALBA", excerpt: null });
    const capture = trace({ id: "s", object_id: "s", excerpt: "stats", object_title: "Stats MAISON ALBA · Lina Exemple · 2 janv." });
    const mois = trace({ id: "m", object_id: "m", excerpt: "stats", object_title: "Stats · Lina Exemple · 2 janv." });
    expect(lignesCreateurs([post, capture], () => "").map((x) => x.title)).toEqual(["Chiffres d'un post reçus"]);
    expect(lignesCreateurs([post, mois], () => "")).toHaveLength(2);
  });
  it("un rendez-vous déplacé puis annulé : seulement « annulé »", () => {
    const ev = (id: string, what: string) => trace({ id, object_type: "event", object_id: "e1", what, object_title: "Tournage", excerpt: null });
    expect(lignesCreateurs([ev("2", "deleted"), ev("1", "update")], () => "").map((x) => x.title)).toEqual(["Rendez-vous annulé"]);
  });
  it("lu quand l'objet a été ouvert ; un rendez-vous reste à lire", () => {
    expect(une({ read_at: "2027-01-02T09:00:00Z" }).read).toBe(true);
    expect(une({ object_type: "event", what: "update", read_at: "2027-01-02T09:00:00Z" }).read).toBeUndefined();
  });
});
