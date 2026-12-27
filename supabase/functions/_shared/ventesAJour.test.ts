import { describe, expect, it } from "vitest";
import { citeMarque, collabDeLaNego, issueDeLaCollab, lignesAnciennes, livrablesSansPrix, motifsMarque, negosDe, prixObtenu, ventesARanger, type CollabVue, type NegoVue } from "./ventesAJour.ts";

const T = Date.parse("2026-12-27T12:00:00Z");
const nego = (o: Partial<NegoVue> = {}): NegoVue => ({ id: "n1", marque: "Nova", createur: "Léa Exemple", issue: "en_cours", prix_demande: 900, cree_le: "2026-12-14T10:00:00Z", maj_le: "2026-12-14T10:00:00Z", ...o });
const collab = (o: Partial<CollabVue> = {}): CollabVue => ({ id: "c1", brand: "NOVA", creator: "LÉA EXEMPLE", cachet: "690 € HT", status: "active", created_at: "2026-12-21T10:00:00Z", ...o });
const ligne = (o: Record<string, unknown> = {}) => ({ id: "p1", brand: "Nova", creator: "Léa Exemple", stage: "Contact", created_at: "2026-11-09T10:00:00Z", updated_at: "2026-11-09T10:00:00Z", collab_id: null, ...o });
const ranger = (o: { negos?: NegoVue[]; lignes?: ReturnType<typeof ligne>[]; collabs?: CollabVue[] }) => ventesARanger({ negos: [], lignes: [], collabs: [], maintenant: T, ...o });

describe("le prix obtenu", () => {
  it("vient du cachet, écrit de toutes les façons ; ni gifting, ni affiliation, ni autre devise", () => {
    expect(["690 € HT", "2000€", "350 € HT + affiliation", "400 € HT tout compris", "1 500 €"].map(prixObtenu)).toEqual([690, 2000, 350, 400, 1500]);
    expect(["gifting", "affiliation", "Affiliation + Repas", "", null, "500 $"].map(prixObtenu)).toEqual([null, null, null, null, null, null]);
  });
});

describe("la négo gagnée par sa collab", () => {
  it("même marque, même créateur, née après : gagnée au prix du cachet", () => {
    expect(ranger({ negos: [nego()], collabs: [collab()] }).fermees).toMatchObject([{ patch: { issue: "gagnee", collab_id: "c1", prix_obtenu: 690 } }]);
  });
  it("une collab plus ancienne, d'un autre créateur ou d'une autre marque ne gagne rien", () => {
    for (const c of [collab({ created_at: "2026-11-02T10:00:00Z" }), collab({ creator: "Zoé" }), collab({ brand: "Novalis" })]) expect(collabDeLaNego(nego(), [c])).toBeNull();
  });
  it("deux collabs possibles : rien, ni gagnée ni remise au pipeline", () => {
    const r = ranger({ negos: [nego()], collabs: [collab(), collab({ id: "c2" })] });
    expect(r).toEqual({ fermees: [], avancees: [], neuves: [] });
  });
  it("une négo notée deux fois : une seule gagne, l'autre ne revient pas au pipeline", () => {
    const r = ranger({ negos: [nego(), nego({ id: "n2", cree_le: "2026-12-16T10:00:00Z" })], collabs: [collab()] });
    expect(r.fermees.map((f) => f.nego.id)).toEqual(["n2"]);
    expect(r.neuves).toEqual([]);
    expect(ranger({ negos: [nego(), nego({ id: "n2", issue: "gagnee", collab_id: "c1" })], collabs: [collab()] }).fermees).toEqual([]);
  });
  it("collab perdue : négo perdue, sans prix ; prix noté à la main : gardé ; déjà à jour : rien", () => {
    expect(issueDeLaCollab(nego(), collab({ status: "perdue" }))).toEqual({ issue: "perdue", collab_id: "c1" });
    expect(issueDeLaCollab(nego({ prix_obtenu: 700 }), collab())).toEqual({ issue: "gagnee", collab_id: "c1" });
    expect(issueDeLaCollab(nego({ issue: "gagnee", collab_id: "c1", prix_obtenu: 690 }), collab())).toBeNull();
  });
});

describe("la négo et sa ligne de pipeline", () => {
  it("pas de ligne : une nouvelle ; à « Contact » : elle avance ; déjà en négociation : rien", () => {
    expect(ranger({ negos: [nego()] }).neuves).toHaveLength(1);
    expect(ranger({ negos: [nego()], lignes: [ligne()] })).toMatchObject({ neuves: [], avancees: [{ ligne: { id: "p1" } }] });
    expect(ranger({ negos: [nego()], lignes: [ligne({ stage: "Négociation" })] })).toEqual({ fermees: [], avancees: [], neuves: [] });
  });
  it("la ligne d'un autre créateur est un autre deal", () => {
    expect(ranger({ negos: [nego()], lignes: [ligne({ creator: "Zoé" })] })).toMatchObject({ neuves: [{ id: "n1" }], avancees: [] });
  });
  it("ligne passée « Perdu » après la négo : négo perdue ; perdue avant : c'est un nouveau deal", () => {
    expect(ranger({ negos: [nego()], lignes: [ligne({ stage: "Perdu", updated_at: "2026-12-20T10:00:00Z" })] }).fermees).toMatchObject([{ patch: { issue: "perdue" } }]);
    expect(ranger({ negos: [nego()], lignes: [ligne({ stage: "Perdu" })] }).neuves).toHaveLength(1);
  });
  it("une négo sans nouvelles depuis 45 jours ne revient pas au pipeline", () => {
    expect(ranger({ negos: [nego({ cree_le: "2026-10-01T10:00:00Z", maj_le: "2026-10-02T10:00:00Z" })] })).toEqual({ fermees: [], avancees: [], neuves: [] });
  });
  it("les négos d'une marque, avec ou sans créateur", () => {
    const l = [nego(), nego({ id: "n2", createur: "Zoé" }), nego({ id: "n3", issue: "gagnee" })];
    expect(negosDe(l, "Nova", "Léa Exemple").map((n) => n.id)).toEqual(["n1"]);
    expect(negosDe(l, "Nova", null).map((n) => n.id)).toEqual(["n1", "n2"]);
  });
  it("jamais un prix dans ce que le créateur lit", () => {
    expect(livrablesSansPrix("1 Reel + 3 stories")).toBe("1 Reel + 3 stories");
    expect(livrablesSansPrix("1 Reel, 30 € de crédit")).toBe("");
  });
});

describe("les lignes muettes", () => {
  it("seulement « Contact », sans rien depuis 45 jours, jamais une négociation ni une marque repérée", () => {
    const l = [ligne(), ligne({ id: "p2", stage: "Négociation" }), ligne({ id: "p3", stage: "Repérée" }), ligne({ id: "p4", updated_at: "2026-11-27T10:00:00Z" }), ligne({ id: "p5", collab_id: "c1" }), ligne({ id: "p6", created_at: null })];
    expect(lignesAnciennes(l as never, T).map((x) => x.id)).toEqual(["p1"]);
  });
  it("cherche large dans les mails : au doute, la ligne reste", () => {
    expect(motifsMarque("Nova Paris France (groupe X)")).toEqual({ objet: "Nova Paris", adresse: "novaparis" });
    expect(motifsMarque("ab")).toEqual({ objet: "", adresse: "" });
    expect(citeMarque("Relancer Nova Paris lundi", "Nova Paris France")).toBe(true);
    expect(citeMarque("Relancer Novalis", "Nova")).toBe(false);
  });
});
