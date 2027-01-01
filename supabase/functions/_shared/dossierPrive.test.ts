import { describe, expect, it } from "vitest";
import { completerDossier, dossierVide, lireDossier, PARTIE_MAX, texteDossier } from "./dossierPrive.ts";

describe("dossier privé", () => {
  it("ne garde que les parties connues, bornées, et les liens des réseaux", () => {
    const d = lireDossier({ parties: { voix: " Posée  et douce ", inconnu: "x", formats: "a".repeat(9000) }, sources: [{ lien: "https://www.instagram.com/reel/abc/", quoi: "Voix off" }, { lien: "javascript:alert(1)", quoi: "non" }, { lien: "https://exemple.fr/x", quoi: "non" }], le: "hier" });
    expect(d.parties.voix).toBe("Posée et douce");
    expect(d.parties.formats.length).toBeLessThanOrEqual(PARTIE_MAX);
    expect(d).not.toHaveProperty("parties.inconnu");
    expect(d.sources).toHaveLength(1);
    expect(d.le).toBe("");
    expect(dossierVide(lireDossier(null))).toBe(true);
  });
  it("complète sans effacer le reste, et vide une partie si on le demande", () => {
    const a = completerDossier(null, { parties: { voix: "Posée", conseils: "Poster le soir" }, sources: [{ lien: "https://www.instagram.com/reel/a/", quoi: "1" }] }, "2027-01-01").dossier;
    const b = completerDossier(a, { parties: { voix: "Vive", conseils: "" }, sources: [{ lien: "https://www.instagram.com/reel/a/", quoi: "2" }] }, "2027-02-01");
    expect(b.dossier.parties).toMatchObject({ voix: "Vive", conseils: "" });
    expect(b.dossier.sources).toEqual([{ lien: "https://www.instagram.com/reel/a/", quoi: "2" }]);
    expect(b.changees).toEqual(["Sa façon de parler", "Nos conseils"]);
    expect(completerDossier(a, { parties: {} }, "2027-02-01").changees).toEqual([]);
  });
  it("rappelle toujours qui a le droit de le lire", () => {
    expect(texteDossier("Nova", lireDossier({ parties: { voix: "Posée" } }))).toContain("SEULEMENT");
  });
});
