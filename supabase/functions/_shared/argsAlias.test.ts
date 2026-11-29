import { describe, expect, it } from "vitest";
import { normaliserArgs, normaliserChamps } from "./argsAlias.ts";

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

describe("normaliserChamps", () => {
  it("tâches : title, details, description vers text et descr", () => {
    expect(normaliserChamps("todos", { title: "Relancer", details: "fil 1a2", due: "2026-11-30" })).toEqual({ champs: { text: "Relancer", descr: "fil 1a2", due: "2026-11-30" }, renommes: ["title → text", "details → descr"] });
  });
  it("le vrai nom l'emporte ; une autre table ne change pas", () => {
    expect(normaliserChamps("todos", { text: "A", title: "B" }).champs).toEqual({ text: "A" });
    expect(normaliserChamps("collabs", { title: "X" }).champs).toEqual({ title: "X" });
  });
});
