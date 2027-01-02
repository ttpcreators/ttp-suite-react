import { describe, expect, it } from "vitest";
import { LIEN_DEPOT, contenuDejaEnvoye, lienContenu, lienDuDepot, marqueDepotContenu, nomDepotContenu, serviceDuLien, texteDepotContenu } from "./contenuEnvoye";

describe("contenu envoyé hors de l'app", () => {
  it("lit le lien collé, même au milieu d'un message", () => {
    expect(lienContenu("https://we.tl/t-AbC123")).toBe("https://we.tl/t-AbC123");
    expect(lienContenu("we.tl/t-AbC123")).toBe("https://we.tl/t-AbC123");
    expect(lienContenu("Je t'ai envoyé la vidéo : https://we.tl/t-AbC123.")).toBe("https://we.tl/t-AbC123");
    expect(lienContenu("(https://drive.google.com/file/d/xyz/view)")).toBe("https://drive.google.com/file/d/xyz/view");
    expect(lienContenu("<https://we.tl/t-AbC123>")).toBe("https://we.tl/t-AbC123");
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

  it("lit la marque d'un dépôt de contenu, jamais la date", () => {
    expect(marqueDepotContenu("Contenu Nova · lien WeTransfer · 30 nov.")).toBe("Nova");
    expect(marqueDepotContenu("Contenu Nova Paris · 30 nov. (2)")).toBe("Nova Paris");
    expect(marqueDepotContenu("Content Nova · Nov 30")).toBe("Nova");
    expect(marqueDepotContenu("Contenu · envoyé par mail · 30 nov.")).toBe("");
    expect(marqueDepotContenu("Facture Nova · Créateur A · 30 nov.")).toBe("");
    expect(marqueDepotContenu(null)).toBe("");
  });

  it("sait si le contenu d'un brief est déjà parti", () => {
    const now = new Date("2026-11-30T10:00:00Z");
    const depot = { type: "contenu", name: "Contenu Nova · lien WeTransfer · 29 nov.", path: "creator-uploads/u1/contenu-lien-1.txt", created_at: "2026-11-29T18:00:00Z", collab_id: "c1" };
    expect(contenuDejaEnvoye([depot], { brand: "Nova", collabId: "c1" }, now)).toBe(true);
    // Relié à une autre collab, ou le brief n'a pas de collab : non.
    expect(contenuDejaEnvoye([depot], { brand: "Nova", collabId: "c2" }, now)).toBe(false);
    expect(contenuDejaEnvoye([depot], { brand: "Nova", collabId: null }, now)).toBe(false);
    // Sans lien : la marque du nom décide.
    const libre = { ...depot, collab_id: null };
    expect(contenuDejaEnvoye([libre], { brand: "Nova", collabId: null }, now)).toBe(true);
    expect(contenuDejaEnvoye([libre], { brand: "Orbite", collabId: null }, now)).toBe(false);
    expect(contenuDejaEnvoye([{ ...libre, name: "Contenu · envoyé par mail · 29 nov." }], { brand: "Nova", collabId: null }, now)).toBe(false);
    // Autre type, fichier de l'agence, trop vieux ou sans date : non.
    expect(contenuDejaEnvoye([{ ...depot, type: "facture" }], { brand: "Nova", collabId: "c1" }, now)).toBe(false);
    expect(contenuDejaEnvoye([{ ...depot, path: "briefs/nova.pdf" }], { brand: "Nova", collabId: "c1" }, now)).toBe(false);
    expect(contenuDejaEnvoye([{ ...depot, created_at: "2026-10-20T10:00:00Z" }], { brand: "Nova", collabId: "c1" }, now)).toBe(false);
    expect(contenuDejaEnvoye([{ ...depot, created_at: null }], { brand: "Nova", collabId: "c1" }, now)).toBe(false);
    expect(contenuDejaEnvoye(undefined, { brand: "Nova", collabId: "c1" }, now)).toBe(false);
  });
});
