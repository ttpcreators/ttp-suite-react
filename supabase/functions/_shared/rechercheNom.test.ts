import { describe, expect, it } from "vitest";
import { lettresDeDepart, nomDeLaRequete, nomsPropres, pistesPour, textePistes, type Trace } from "./rechercheNom.ts";

const TRANSFERE: Trace = {
  source: "mail reçu", nom: "Zoé Test", texte: "Fwd: DEMANDE DE RENSEIGNEMENT COLLAB · Hello Marc ---------- Forwarded message --------- De : Vardon Entertainment <contact@vardon.test>", le: "2026-12-30T20:29:00Z", ref: "fil 1a2b · boîte talent",
};
const TRACES: Trace[] = [
  { source: "contact", nom: "Nova Cosmétiques", le: "2026-12-01", ref: "contact 1" },
  { source: "contact", nom: "Verdun Tourisme", le: "2026-10-01", ref: "contact 2" },
  { source: "mail reçu", nom: "Julie Nova", texte: "Re: Vidéo · Merci pour votre retour, on valide le montage", le: "2027-01-01T09:00:00Z", ref: "fil 9 · boîte partnerships" },
  TRANSFERE,
  { source: "tâche", nom: "", texte: "Donner un avis à Zoé sur la collab Vardon", le: "2026-12-31", ref: "tâche 7" },
];

describe("un nom introuvable à la lettre, retrouvé à l'oreille", () => {
  it("la société dont le mail a été transféré, même mal entendue (cas du 1er janvier 2027)", () => {
    const p = pistesPour("Verdon Entertainment", TRACES);
    expect(p.map((x) => x.ref)).toContain("fil 1a2b · boîte talent");
    expect(p.find((x) => x.ref?.startsWith("fil"))?.lu).toBe("Vardon Entertainment");
    expect(p.map((x) => x.nom)).not.toContain("Julie Nova");
    const t = textePistes("Verdon Entertainment", p);
    expect(t).toContain("- Vardon Entertainment · mail reçu de Zoé Test · 30/12");
    expect(t).toContain("[fil 1a2b · boîte talent]");
  });

  it("un mail transféré montre son objet, pas tout le mail comparé", () => {
    const p = pistesPour("Verdon", [{ source: "mail transféré", nom: "Zoé Test", texte: "Fwd: Collab · Salut Marc, je te transfère un mail. De : Vardon Entertainment", montre: "Fwd: Collab", le: "2026-12-30T20:29:00Z", ref: "fil 1a2b · boîte talent" }]);
    expect(textePistes("Verdon", p)).toContain("- Vardon Entertainment · mail transféré de Zoé Test · 30/12 · « Fwd: Collab » [fil 1a2b · boîte talent]");
  });

  it("le nom exact d'abord, puis le même son, puis le plus récent", () => {
    const p = pistesPour("Nova", [...TRACES, { source: "contact", nom: "Nauva", le: "2027-01-01" }]);
    expect(p.map((x) => x.lu)).toEqual(["Julie Nova", "Nova Cosmétiques", "Nauva"]);
    expect(pistesPour("Johanna", [{ source: "créateur", nom: "Yoana Test", le: null }])[0]).toMatchObject({ note: 2, nom: "Yoana Test" });
  });

  it("un nom dit en deux mots, écrit en un", () => {
    expect(pistesPour("Body Gold", [{ source: "contact", nom: "Bodygold" }])[0]?.nom).toBe("Bodygold");
    expect(pistesPour("Bodygold", [{ source: "contact", nom: "Body Gold France" }]).length + pistesPour("Bodygold", [{ source: "contact", nom: "Body Gold" }]).length).toBeGreaterThan(0);
  });

  it("rien qui ressemble : rien d'inventé", () => {
    expect(pistesPour("Halto", TRACES)).toEqual([]);
    expect(textePistes("Halto", [])).toBe("");
    // « Merci » en tête d'un mail n'est pas « Marci ».
    expect(pistesPour("Marci", TRACES)).toEqual([]);
    // Des mots courants ne désignent personne.
    expect(pistesPour("le contact de l'agence", TRACES)).toEqual([]);
  });

  it("le nom dans une recherche Gmail", () => {
    expect(nomDeLaRequete("from:verdon newer_than:30d")).toBe("verdon");
    expect(nomDeLaRequete("\"Verdon Entertainment\" in:inbox -in:spam")).toBe("Verdon Entertainment");
    expect(nomDeLaRequete("from:contact@verdon.test subject:(collab)")).toBe("verdon collab");
    expect(nomDeLaRequete("in:inbox is:unread")).toBe("");
  });

  it("les lettres par où le nom écrit peut commencer", () => {
    expect(lettresDeDepart("Johanna")).toEqual(["j", "y", "i", "g", "h"]);
    expect(lettresDeDepart("Verdon Entertainment")).toEqual(["v", "w"]);
    expect(lettresDeDepart("les")).toEqual([]);
  });

  it("les noms propres d'un texte", () => {
    expect(nomsPropres("De : Vardon Entertainment <x@y.z> pour Zoé, merci")).toEqual(["Vardon Entertainment", "Zoé"]);
  });

  it("vite, même sur deux mois de mails", () => {
    const tous = Array.from({ length: 8000 }, (_, i) => ({ ...TRANSFERE, nom: `Personne ${i}`, texte: `Objet numéro ${i} · Bonjour Madame, Merci Beaucoup de votre retour sur la vidéo de Léa, à bientôt Paul Martin${i}` }));
    const t0 = performance.now();
    pistesPour("Verdon Entertainment", tous);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
