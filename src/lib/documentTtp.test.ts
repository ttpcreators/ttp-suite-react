import { describe, expect, it } from "vitest";
import { renderDocumentTtp } from "./documentTtp";

const suite = { type: "suite", texte: "On se reparle le 7 janvier." };
const idee = {
  titre: "La gourde *oubliée*",
  createur: "Léa",
  format: "Reel, 35 secondes",
  accroche: "J'ai oublié ma gourde dans la voiture.",
  plans: [1, 2, 3].map((n) => ({ temps: `${n} s`, image: "Ce qu'on voit", ecran: n === 2 ? "" : "Texte" })),
  pourquoi_lui: "Sa communauté la charrie là-dessus depuis deux ans.",
};
const idees = { genre: "idees", titre: "Trois vidéos", pour: "Léa", rubriques: [{ type: "idees", idees: [idee] }, suite] };
const plan = {
  genre: "plan",
  titre: "Le trimestre",
  titre_italique: "de Léa",
  pour: "Léa",
  rubriques: [
    { type: "objectif", phrase: "Signer une marque sport", mesure: "3 mois", date: "avant le 31 mars" },
    { type: "etapes", etapes: [{ quand: "7 janvier", action: "Écrire à cinq marques", qui: "Gianni", fini_quand: "cinq mails partis" }] },
    suite,
  ],
};
const bilan = {
  genre: "bilan",
  marque: "Nova",
  createur: "Léa",
  titre: "Nova",
  pour: "Julie",
  sans_chiffres: "stats_collab vide et captures demandées deux fois sans réponse",
  rubriques: [
    { type: "tableau", colonnes: ["Demandé", "Livré"], lignes: [["1 Reel", { texte: "1 Reel", lien: "https://example.com/r" }]] },
    { type: "agence", points: ["Deux versions relues avant envoi."] },
    suite,
  ],
};
const ok = (d: unknown, c = {}) => {
  const r = renderDocumentTtp(d, c);
  if ("erreur" in r) throw new Error(r.erreur);
  return r;
};
const refus = (d: unknown) => {
  const r = renderDocumentTtp(d);
  return "erreur" in r ? r.erreur : "";
};

describe("documents de l'agence", () => {
  it("idées : la page, l'accroche, le mot en italique, les polices de la charte", () => {
    const r = ok(idees, { bricolage: "data:font/ttf;base64,AAAA", playfair: "data:font/ttf;base64,BBBB" });
    expect(r.html).toContain("La gourde <i>oubliée</i>");
    expect(r.html).toContain("J’ai oublié ma gourde");
    expect(r.html).toContain("sans texte");
    expect(r.html).toContain('font-family:"Bricolage Grotesque";font-style:normal');
    expect(r.titre).toContain("Idées de contenu");
  });

  it("idée incomplète : tout ce qui manque est dit d'un coup", () => {
    const e = refus({ ...idees, rubriques: [{ type: "idees", idees: [{ titre: "Vide", plans: [] }] }, suite] });
    for (const mot of ["accroche", "pourquoi_lui", "format", "plans"]) expect(e).toContain(mot);
  });

  it("plan : un objectif mesuré, et des étapes avec date, responsable et preuve", () => {
    expect(ok(plan).html).toContain("Fini quand cinq mails partis");
    const e = refus({ ...plan, rubriques: [{ type: "etapes", etapes: [{ quand: "bientôt", action: "Suivre" }] }, suite] });
    for (const mot of ["objectif", "qui", "fini_quand", "pas une date"]) expect(e).toContain(mot);
  });

  it("bilan : sans chiffres il dit pourquoi à Marc, jamais dans le document, et l'agence est présente", () => {
    const r = ok(bilan);
    expect(r.html).not.toContain("stats_collab");
    expect(r.html).toContain("Ce que l’agence a pris en charge");
    expect(r.html).toContain('<a href="https://example.com/r">');
    expect(refus({ ...bilan, sans_chiffres: "" })).toContain("sans_chiffres");
    expect(refus({ ...bilan, rubriques: [bilan.rubriques[0], suite] })).toContain("agence");
  });

  it("des chiffres ont une source, un texte pas fini est refusé, la suite est obligatoire", () => {
    const chiffres = { type: "chiffres", chiffres: [{ valeur: "182 000", libelle: "vues" }] };
    expect(refus({ genre: "note", titre: "A", pour: "B", rubriques: [chiffres, suite] })).toContain("source");
    expect(refus({ genre: "note", titre: "A", pour: "[prénom]", rubriques: [suite] })).toContain("pas fini");
    expect(refus({ genre: "note", titre: "A", pour: "B", rubriques: [{ type: "texte", texte: "Bonjour" }] })).toContain("suite");
    expect(refus(null)).toContain("genre");
  });

  it("échappe le texte, retire les tirets longs, écarte une image ou un lien douteux", () => {
    const r = ok({
      genre: "note",
      titre: "A <b>",
      pour: "Marc",
      photo: "javascript:alert(1)",
      rubriques: [
        { type: "texte", texte: "Un mot — un autre" },
        { type: "tableau", colonnes: ["A", "B"], lignes: [["x", { texte: "y", lien: "javascript:alert(1)" }]] },
        suite,
      ],
    });
    expect(r.html).not.toContain("javascript:");
    expect(r.html).toContain("A &lt;b&gt;");
    expect(r.html).toContain("Un mot, un autre");
  });
});
