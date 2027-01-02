import { describe, expect, it } from "vitest";
import { aChercher, alertesPersonne, completerContact, dernierExterne, lienLinkedin, ligneQuiEcrit, lireAdresse, nomProbable, texteQuiEcrit, type DossierPersonne } from "./quiEcrit.ts";

const nous = (de: string) => /@agence\.test/.test(de);
const vide: DossierPersonne = { email: "julie.martin@nova.test", nom: "", marque: "Nova", contact: null, profil: null, createur: null, mails: [], total: 0, fiche: null, collabs: [], collegues: [], etape: null };

describe("qui écrit", () => {
  it("lit une adresse, avec ou sans nom", () => {
    expect(lireAdresse('"Julie M." <Julie@Nova.test>')).toEqual({ nom: "Julie M.", email: "julie@nova.test" });
    expect(lireAdresse("julie@nova.test")).toEqual({ nom: "", email: "julie@nova.test" });
    expect(lireAdresse("rien")).toBeNull();
  });
  it("prend le dernier message qui n'est pas de nous, jamais un brouillon", () => {
    const fil = "Objet : x\n---\nDe : Julie <julie@nova.test>\nÀ : a\n\nBonjour\n---\nDERNIER MESSAGE\nDe : Marc <marc@agence.test>\n\nMerci\n---\nBROUILLON (pas envoyé)\nDe : Faux <faux@autre.test>\n\nx";
    expect(dernierExterne(fil, nous)).toEqual({ nom: "Julie", email: "julie@nova.test" });
    expect(dernierExterne("\n---\nDe : marc@agence.test\n", nous)).toBeNull();
  });
  it("devine un nom seulement d'après prénom.nom@, et le dit", () => {
    expect(nomProbable("", "julie.martin@nova.test")).toEqual({ nom: "Julie Martin", devine: true });
    expect(nomProbable("", "contact@nova.test").nom).toBe("");
    expect(nomProbable("Julie Martin", "j@nova.test").devine).toBe(false);
  });
  it("la ligne en tête du fil : connu, sans poste, inconnu, automate", () => {
    expect(ligneQuiEcrit("j@nova.test", { contact: { id: "1", person: "Julie Martin", role: "Cheffe de projet", brand: "Nova" } })).toBe("[Qui écrit] Julie Martin, Cheffe de projet (Nova).");
    expect(ligneQuiEcrit("j@nova.test", { contact: { id: "1", person: "Julie" } })).toContain("qui_ecrit le retrouve");
    expect(ligneQuiEcrit("j@nova.test", {})).toContain("inconnu de l'app");
    expect(ligneQuiEcrit("noreply@nova.test", {})).toBeNull();
    expect(ligneQuiEcrit("l@x.test", { createur: "Léa" })).toContain("créateur du roster");
  });
  it("un créateur du Scouting : son @ tout de suite, ou la demande d'aller le chercher (Marc, 2 janvier 2027)", () => {
    const zoe = { nom: "Zoé Test", compte: "@zoe.test", lien: "https://www.instagram.com/zoe.test/" };
    const l = ligneQuiEcrit("zoe@exemple.test", { scouting: zoe });
    expect(l).toContain("[Qui écrit] Zoé Test (@zoe.test), créateur du Scouting");
    expect(l).not.toContain("inconnu");
    expect(ligneQuiEcrit("zoe@exemple.test", { scouting: { ...zoe, compte: "", lien: "" } })).toContain("Son @ manque : cherche le");
    expect(ligneQuiEcrit("j@nova.test", { contact: { id: "1", person: "Julie Martin", role: "Cheffe de projet", brand: "Nova" }, scouting: zoe })).toBe("[Qui écrit] Julie Martin, Cheffe de projet (Nova). Aussi au Scouting : Zoé Test (@zoe.test).");
    expect(ligneQuiEcrit("l@x.test", { createur: "Léa", scouting: zoe })).toContain("créateur du roster");
    const s = texteQuiEcrit({ ...vide, email: "zoe@exemple.test", marque: "", scouting: { ...zoe, lien: "https://www.tiktok.com/@zoe.test" } });
    expect(s).toContain("« Qui : Zoé Test (@zoe.test, TikTok), créateur »");
    expect(s).not.toContain("LinkedIn");
    expect(texteQuiEcrit({ ...vide, contact: { id: "1", person: "Julie Martin" }, scouting: zoe })).toContain("- Aussi au Scouting : Zoé Test (@zoe.test).");
  });
  it("l'agent d'un créateur n'est jamais pris pour ce créateur", () => {
    const zoe = { nom: "Zoé Test", compte: "@zoe.essai", lien: "https://www.instagram.com/zoe.essai/" };
    const l = ligneQuiEcrit("julie@agence.test", { nom: "Julie Martin", scouting: zoe })!;
    expect(l).toContain("julie@agence.test : l'adresse notée pour Zoé Test (@zoe.essai)");
    expect(l).toContain("son agent, ou lui sous un autre nom");
    expect(l).not.toContain("Julie Martin"); // le nom affiché vient du mail : comparé, jamais recopié
    const s = texteQuiEcrit({ ...vide, email: "julie@agence.test", nom: "Julie Martin", marque: "", scouting: zoe });
    expect(s).toContain("# Qui écrit · Julie Martin");
    expect(s).toContain("- Cette adresse est notée pour Zoé Test (@zoe.essai), créateur du Scouting : son agent");
    expect(s).not.toContain("« Qui : Zoé Test");
    // Un pseudo, mais une adresse à son compte ou à son prénom : c'est lui.
    for (const e of ["zoe.essai@exemple.test", "contact@zoe-essai.test", "zoe@exemple.test"]) expect(ligneQuiEcrit(e, { nom: "Mimi Crée", scouting: zoe }), e).toContain("[Qui écrit] Zoé Test (@zoe.essai), créateur du Scouting");
  });
  it("dit quoi chercher, sans jamais mettre l'adresse dans une recherche", () => {
    const l = aChercher(vide);
    expect(l).toHaveLength(3);
    expect(l[0]).toContain('"Julie Martin" Nova LinkedIn');
    expect(l[0]).toContain("deviné");
    expect(l.join(" ")).not.toContain("@");
    expect(aChercher({ ...vide, total: 4, contact: { id: "1", person: "Julie Martin", role: "CMO", linkedin: "x" }, fiche: { activite: "Des sacs" } })).toEqual([]);
  });
  it("prévient d'une marque qui écrit d'une adresse gratuite et d'une société fermée", () => {
    expect(alertesPersonne({ ...vide, email: "nova@gmail.com" })[0]).toContain("adresse gratuite");
    expect(alertesPersonne({ ...vide, fiche: { fermee: true } })[0]).toContain("fermée");
    expect(alertesPersonne(vide)).toEqual([]);
  });
  it("la fiche complète : l'historique, puis la ligne pour Marc", () => {
    const s = texteQuiEcrit({ ...vide, total: 2, mails: [{ direction: "in", subject: "Reel", created_at: "2026-12-20T10:00:00Z" }] });
    expect(s).toContain("2 mail(s), le dernier le 20/12/2026");
    expect(s).toContain("non fiable : Reel");
    expect(s).toContain("« Qui : Julie Martin");
  });
  it("LinkedIn : un profil seulement, et jamais une case déjà remplie", () => {
    expect(lienLinkedin("https://fr.linkedin.com/in/julie-martin-1a2/?trk=x")).toBe("https://www.linkedin.com/in/julie-martin-1a2");
    expect(lienLinkedin("https://linkedin.com/company/nova")).toBeNull();
    expect(lienLinkedin("https://faux.test/linkedin.com/in/julie")).toBeNull();
    expect(completerContact({ id: "1" }, { poste: "CMO", linkedin: "L" }).champs).toEqual({ role: "CMO", linkedin: "L" });
    const r = completerContact({ id: "1", role: "Stagiaire" }, { poste: "CMO", linkedin: null });
    expect(r.champs).toEqual({});
    expect(r.restent[0]).toContain("Stagiaire");
  });
});
