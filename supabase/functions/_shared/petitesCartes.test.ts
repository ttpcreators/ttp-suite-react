import { describe, expect, it } from "vitest";
import { carteInutile } from "./petitesCartes.ts";

describe("les cartes qui n'ont rien à demander à Marc", () => {
  it("une note sans source : l'agent la range lui même ; avec de l'argent, la carte reste", () => {
    expect(carteInutile("memoire_createur", { createur: "Zoé", info: "Part au ski du 3 au 10 février." }, "")).toContain("source");
    expect(carteInutile("memoire_createur", { createur: "Zoé", info: "Son tarif passe à 800 €." }, "")).toBeNull();
    expect(carteInutile("memoire_createur", { createur: "Zoé", info: "Son tarif a changé.", source: "WhatsApp" }, "")).toBeNull();
  });
  it("des chiffres vides, un lien Instagram que Marc n'a pas demandé", () => {
    expect(carteInutile("maj_chiffres_mediakit", { createur: "Zoé", plateforme: "instagram", abonnes: "" }, "")).toContain("aucun chiffre");
    expect(carteInutile("maj_chiffres_mediakit", { createur: "Zoé", plateforme: "instagram", abonnes: "0" }, "")).toBeNull();
    expect(carteInutile("lien_connexion_instagram", { createur: "Zoé" }, "Zoé redemande son lien (capture envoyée par Marc le 1er janvier).")).toContain("captures");
    expect(carteInutile("lien_connexion_instagram", { createur: "Zoé" }, "Marc demande le lien de Zoé.")).toBeNull();
    expect(carteInutile("noter_reversement", {}, "")).toBeNull();
  });
});
