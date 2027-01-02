import { describe, expect, it } from "vitest";
import { argumentsIgnores, nomTable, normaliserArgs, normaliserChamps, texteIgnores, typerArgs } from "./argsAlias.ts";

describe("normaliserArgs", () => {
  it("recopie un autre nom sous le nom attendu (cas relevés dans mcp_log)", () => {
    expect(normaliserArgs(["requete"], { query: "Selia" })).toEqual({ args: { requete: "Selia" }, renommes: ["query → requete"] });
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

describe("typerArgs : une valeur envoyée en texte prend le type annoncé", () => {
  const props = { oui: { type: "boolean" }, nb: { type: "integer" }, prix: { type: "number" }, liste: { type: "array" }, champs: { type: "object" }, texte: { type: "string" } };
  it("vrai, faux, nombres, listes et objets", () => {
    expect(typerArgs(props, { oui: "true", nb: "12", prix: " 99.5 ", liste: '["a","b"]', champs: '{"due":"2027-01-05"}' }))
      .toEqual({ oui: true, nb: 12, prix: 99.5, liste: ["a", "b"], champs: { due: "2027-01-05" } });
    expect(typerArgs(props, { oui: "False", nb: "-3" })).toEqual({ oui: false, nb: -3 });
  });
  it("rien d'autre ne bouge : un texte reste un texte, un doute reste tel quel", () => {
    const a = { texte: "true", oui: "peut-être", nb: "12 h", prix: "1 200", liste: "a, b", champs: "{pas du json", inconnu: "12" };
    expect(typerArgs(props, a)).toEqual(a);
    expect(typerArgs(props, { texte: "0612345678", nb: "", oui: true, liste: "[1, 2" })).toEqual({ texte: "0612345678", nb: "", oui: true, liste: "[1, 2" });
    expect(typerArgs({}, { oui: "true" })).toEqual({ oui: "true" });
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

describe("relevé du 2 janvier 2027 : ce qui se perdait sans un mot", () => {
  const n = (props: string[], a: Record<string, unknown>, outil = "") => normaliserArgs(props, a, outil).args;
  it("une note du journal écrite sous « titre » et « texte » arrive entière", () => {
    const p = ["agent", "action", "detail"];
    for (const [titre, texte] of [["titre", "texte"], ["titre", "contenu"], ["titre", "details"], ["sujet", "resume"]]) {
      expect(n(p, { agent: "Alfred", [titre]: "Mail envoyé", [texte]: "Nova a répondu" }, "noter_journal")).toEqual({ agent: "Alfred", action: "Mail envoyé", detail: "Nova a répondu" });
    }
    expect(n(p, { agent: "Alfred", resume: "Nova a répondu" }, "noter_journal")).toEqual({ agent: "Alfred", detail: "Nova a répondu" });
  });
  it("une recherche, quel que soit son nom", () => {
    expect(n(["faites", "createur", "recherche"], { q: "Nova" }, "taches")).toEqual({ recherche: "Nova" });
    expect(n(["recherche", "max"], { marque: "Nova" }, "contacts")).toEqual({ recherche: "Nova" });
    expect(n(["cible", "portee"], { nom: "Nova" }, "regles")).toEqual({ cible: "Nova" });
    // `marque` et `recherche` tous deux lus : chacun garde le sien.
    expect(n(["marque", "recherche"], { marque: "Nova" })).toEqual({ marque: "Nova" });
  });
  it("un texte à noter ne devient pas une recherche, ni un nombre d'abonnés une limite", () => {
    expect(normaliserArgs(["contact", "recherche", "note"], { contact: "c1", texte: "répond vite" }, "noter_favori").args).toEqual({ contact: "c1", note: "répond vite" });
    expect(normaliserArgs(["niche", "limite"], { min: 5000, max: 50000 }, "base_createurs").args).toEqual({ min: 5000, max: 50000 });
  });
  it("dit ce qui n'a pas été lu ; un doublon ou un nom vide ne perd rien", () => {
    const p = ["boite", "a", "cci", "message"];
    expect(argumentsIgnores(p, { boite: "talent", a: "a@b.fr", message: "Bonjour", cc: "c@b.fr" })).toEqual(["cc"]);
    expect(argumentsIgnores(["requete"], { requete: "Nova", q: "Nova" })).toEqual([]);
    expect(argumentsIgnores(["requete"], { requete: "Nova", q: "Velta", vide: " ", rien: null, _noop: true })).toEqual(["q"]);
    expect(argumentsIgnores([], {})).toEqual([]);
  });
  it("la phrase nomme l'oubli et les bons noms, sans pousser à recréer", () => {
    expect(texteIgnores("creer_brouillon_mail", ["cc"], ["a", "cci"], true)).toBe("\n\n⚠️ Pas lu : « cc ». creer_brouillon_mail ne lit que : a, cci. Si ça compte, corrige ce qui vient d'être écrit, sans le recréer.");
    expect(texteIgnores("planning", ["jours"], ["du", "au"], false)).toMatch(/Pas lu : « jours »\. planning ne lit que : du, au\. Si ça compte, refais l'appel/);
    expect(texteIgnores("planning", [], ["du"], false)).toBe("");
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
