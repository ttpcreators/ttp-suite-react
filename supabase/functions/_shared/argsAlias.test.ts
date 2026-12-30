import { describe, expect, it } from "vitest";
import { nomTable, normaliserArgs, normaliserChamps } from "./argsAlias.ts";

describe("normaliserArgs", () => {
  it("recopie un autre nom sous le nom attendu (cas relevés dans mcp_log)", () => {
    expect(normaliserArgs(["requete"], { query: "Seoni" })).toEqual({ args: { requete: "Seoni" }, renommes: ["query → requete"] });
    expect(normaliserArgs(["nom"], { createur: "Léa" }).args).toEqual({ nom: "Léa" });
    expect(normaliserArgs(["tache"], { id: "5089" }).args).toEqual({ tache: "5089" });
    expect(normaliserArgs(["fil", "boite"], { id: "1a04", boite: "talent" }).args).toEqual({ fil: "1a04", boite: "talent" });
  });
  it("ne touche à rien quand le bon nom est là", () => {
    expect(normaliserArgs(["requete"], { requete: "Nova", q: "x" })).toEqual({ args: { requete: "Nova", q: "x" }, renommes: [] });
  });
  it("un vide sous le bon nom est remplacé", () => {
    expect(normaliserArgs(["nom"], { nom: " ", createur: "Léa" }).args.nom).toBe("Léa");
  });
  it("jamais un nom qui est lui même un argument de l'outil", () => {
    // modifier_element a un vrai `id` : il ne devient pas `tache`.
    expect(normaliserArgs(["table", "id", "champs", "tache"], { id: "abc" }).args).toEqual({ id: "abc" });
    expect(normaliserArgs(["nom", "createur"], { createur: "Léa" }).args).toEqual({ createur: "Léa" });
  });
  it("un autre nom ne sert qu'une fois", () => {
    expect(normaliserArgs(["fil", "brief"], { id: "x" }).args).toEqual({ fil: "x" });
  });
});

describe("cas relevés le 26 décembre 2026", () => {
  const n = (props: string[], a: Record<string, unknown>, outil = "") => normaliserArgs(props, a, outil).args;
  it("dossier : « nom » est la marque ; ailleurs, « nom » ne devient jamais une marque", () => {
    expect(n(["marque"], { nom: "Atelier Nova" }, "dossier")).toEqual({ marque: "Atelier Nova" });
    expect(n(["marque", "createur"], { nom: "Léa" }, "lire_brief")).toEqual({ createur: "Léa" });
  });
  it("brouillon, contact, conversation, profil : l'id donné sous un autre nom", () => {
    expect(n(["boite", "brouillon"], { boite: "talent", id: "r-1" })).toEqual({ boite: "talent", brouillon: "r-1" });
    expect(n(["contact", "canal", "note"], { contact_id: "c1", canal: "email", resume: "Oui" })).toEqual({ contact: "c1", canal: "email", note: "Oui" });
    expect(n(["action", "contact"], { action: "voir", email: "a@b.fr" })).toEqual({ action: "voir", contact: "a@b.fr" });
    expect(n(["profil", "statut"], { id: "p1", statut: "ecarte" })).toEqual({ profil: "p1", statut: "ecarte" });
  });
  it("tâche et mail écrits en anglais", () => {
    expect(n(["titre", "details", "echeance", "priorite"], { text: "Relancer", descr: "fil 1", due: "2026-12-30", priority: "haute" })).toEqual({ titre: "Relancer", details: "fil 1", echeance: "2026-12-30", priorite: "haute" });
    expect(n(["boite", "a", "objet", "message"], { boite: "talent", to: "a@b.fr", subject: "Re", body: "Hello" })).toEqual({ boite: "talent", a: "a@b.fr", objet: "Re", message: "Hello" });
  });
  it("« date » n'est l'échéance que d'une tâche ; « nom » n'est jamais un titre", () => {
    expect(n(["titre", "echeance"], { titre: "Relancer", date: "2026-12-30" }, "creer_tache")).toEqual({ titre: "Relancer", echeance: "2026-12-30" });
    expect(n(["marque", "echeance"], { marque: "Nova", date: "2026-12-30" }, "preparer_facture")).toEqual({ marque: "Nova", date: "2026-12-30" });
    expect(n(["titre"], { nom: "Léa" })).toEqual({ nom: "Léa" });
  });
  it("champs envoyés en texte, ou sous « valeurs »", () => {
    expect(n(["table", "id", "champs"], { table: "todos", id: "t1", valeurs: '{"status":"En cours"}' })).toEqual({ table: "todos", id: "t1", champs: { status: "En cours" } });
    expect(n(["table", "id", "champs"], { table: "todos", id: "t1", champs: "pas du JSON" }).champs).toBe("pas du JSON");
  });
  it("tables dites en français", () => {
    expect(nomTable("factures")).toBe("invoices");
    expect(nomTable("Scouting")).toBe("creator_pool");
    expect(nomTable("Rendez-vous")).toBe("events");
    expect(nomTable("collabs")).toBe("collabs");
    expect(nomTable("inconnue")).toBe("inconnue");
  });
});

describe("normaliserChamps", () => {
  it("tâches : title, details, description vers text et descr", () => {
    expect(normaliserChamps("todos", { title: "Relancer", details: "fil 1a2", due: "2026-11-30" })).toEqual({ champs: { text: "Relancer", descr: "fil 1a2", due: "2026-11-30" }, renommes: ["title → text", "details → descr"] });
  });
  it("le vrai nom l'emporte ; une autre table ne change pas", () => {
    expect(normaliserChamps("todos", { text: "A", title: "B" }).champs).toEqual({ text: "A" });
    expect(normaliserChamps("collabs", { title: "X" }).champs).toEqual({ title: "X" });
  });
});
