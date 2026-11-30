import { describe, expect, it } from "vitest";
import { LIEN_DEPOT, lienContenu, lienDuDepot, nomDepotContenu, serviceDuLien, texteDepotContenu } from "./contenuEnvoye";

describe("contenu envoyé hors de l'app", () => {
  it("lit le lien collé, même au milieu d'un message", () => {
    expect(lienContenu("https://we.tl/t-AbC123")).toBe("https://we.tl/t-AbC123");
    expect(lienContenu("we.tl/t-AbC123")).toBe("https://we.tl/t-AbC123");
    expect(lienContenu("Je t'ai envoyé la vidéo : https://we.tl/t-AbC123.")).toBe("https://we.tl/t-AbC123");
    expect(lienContenu("(https://drive.google.com/file/d/xyz/view)")).toBe("https://drive.google.com/file/d/xyz/view");
    expect(lienContenu("")).toBeNull();
    expect(lienContenu("pas un lien")).toBeNull();
    expect(lienContenu("javascript:alert(1)")).toBeNull();
  });

  it("reconnaît les services d'envoi courants", () => {
    expect(serviceDuLien("https://wetransfer.com/downloads/abc")).toBe("WeTransfer");
    expect(serviceDuLien("https://we.tl/t-abc")).toBe("WeTransfer");
    expect(serviceDuLien("https://drive.google.com/file/d/x")).toBe("Drive");
    expect(serviceDuLien("https://www.dropbox.com/s/x")).toBe("Dropbox");
    expect(serviceDuLien("https://www.icloud.com/iclouddrive/x")).toBe("iCloud");
    expect(serviceDuLien("https://exemple.fr/x")).toBe("lien");
    expect(serviceDuLien("pas une adresse")).toBe("lien");
    // Un domaine qui finit pareil sans être le service n'est pas reconnu.
    expect(serviceDuLien("https://fauxwetransfer.com/x")).toBe("lien");
  });

  it("nomme le dépôt pour l'agence", () => {
    expect(nomDepotContenu("Nova", { via: "lien", url: "https://we.tl/t-abc" }, "30 nov.")).toBe("Contenu Nova · lien WeTransfer · 30 nov.");
    expect(nomDepotContenu("Nova", { via: "lien", url: "https://exemple.fr/x" }, "30 nov.")).toBe("Contenu Nova · lien · 30 nov.");
    expect(nomDepotContenu("Nova", { via: "mail" }, "30 nov.")).toBe("Contenu Nova · envoyé par mail · 30 nov.");
    expect(nomDepotContenu("—", { via: "mail" }, "30 nov.")).toBe("Contenu · envoyé par mail · 30 nov.");
  });

  it("écrit un texte que l'agence comprend, et relit le lien", () => {
    const t = texteDepotContenu({ creator: "Léa Test", brand: "Nova", envoi: { via: "lien", url: "https://we.tl/t-abc" }, quand: "30 nov." });
    expect(t).toBe("Léa Test dit avoir envoyé son contenu pour Nova (30 nov.).\nLien : https://we.tl/t-abc\n");
    expect(lienDuDepot(t)).toBe("https://we.tl/t-abc");
    const m = texteDepotContenu({ creator: "Léa Test", brand: "", envoi: { via: "mail" }, quand: "30 nov." });
    expect(m).toContain("par mail");
    expect(lienDuDepot(m)).toBeNull();
    expect(lienDuDepot("Lien : javascript:alert(1)")).toBeNull();
  });

  it("reconnaît le fichier d'un dépôt de lien", () => {
    expect(LIEN_DEPOT.test("creator-uploads/u1/contenu-lien-1732950000000.txt")).toBe(true);
    expect(LIEN_DEPOT.test("creator-uploads/u1/contenu-mail-1732950000000.txt")).toBe(false);
    expect(LIEN_DEPOT.test("creator-uploads/u1/contenu-1732950000000-0.mp4")).toBe(false);
  });
});
