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
  it("lu quand l'objet a été ouvert ; un rendez-vous reste à lire", () => {
    expect(une({ read_at: "2027-01-02T09:00:00Z" }).read).toBe(true);
    expect(une({ object_type: "event", what: "update", read_at: "2027-01-02T09:00:00Z" }).read).toBeUndefined();
  });
});
