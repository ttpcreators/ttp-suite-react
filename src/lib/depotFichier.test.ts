import { describe, expect, it } from "vitest";
import {
  DOCUMENTS_MAX_MO,
  DOCUMENTS_MAX_OCTETS,
  estVideo,
  messageEchecDepot,
  messageTropLourd,
  raisonEchecEnvoi,
  raisonEchecStockage,
  tailleMo,
  tropLourds,
} from "./depotFichier";

const MO = 1024 * 1024;

describe("limite du bucket documents", () => {
  it("vaut 25 Mo, comme file_size_limit en base (26 214 400 octets)", () => {
    expect(DOCUMENTS_MAX_OCTETS).toBe(26214400);
    expect(DOCUMENTS_MAX_MO).toBe(25);
  });

  it("repère les fichiers trop lourds et garde le plus lourd", () => {
    const a = { name: "a.mov", size: 10 * MO };
    const b = { name: "b.mov", size: 38 * MO };
    const c = { name: "c.mov", size: 30 * MO };
    expect(tropLourds([a])).toBeNull();
    expect(tropLourds([a, { name: "pile.mov", size: DOCUMENTS_MAX_OCTETS }])).toBeNull();
    expect(tropLourds([a, c, b])).toEqual({ plusLourd: b, nombre: 2 });
  });
});

describe("taille lisible", () => {
  it("entière quand elle dépasse nettement la limite", () => {
    expect(tailleMo(38.2 * MO)).toBe("38");
    expect(tailleMo(DOCUMENTS_MAX_OCTETS)).toBe("25");
  });

  it("jamais égale à la limite pour un fichier qui la dépasse", () => {
    expect(tailleMo(DOCUMENTS_MAX_OCTETS + 1)).toBe("25,1");
    expect(tailleMo(25.3 * MO)).toBe("25,3");
    expect(tailleMo(25.3 * MO, DOCUMENTS_MAX_OCTETS, "en-GB")).toBe("25.3");
  });
});

describe("message d'un fichier trop lourd", () => {
  it("une vidéo : exporter en 1080p ou WeTransfer", () => {
    expect(messageTropLourd({ name: "IMG_0001.MOV", type: "video/quicktime", size: 38 * MO })).toEqual({
      key: "Ta vidéo fait {size} Mo, la limite est {max} Mo. Exporte-la en 1080p ou envoie un lien WeTransfer.",
      vars: { size: "38", max: "25" },
    });
  });

  it("un autre fichier : WeTransfer", () => {
    expect(messageTropLourd({ name: "dossier.zip", type: "application/zip", size: 40 * MO }).key).toBe(
      "Ton fichier fait {size} Mo, la limite est {max} Mo. Envoie-le par WeTransfer.",
    );
  });

  it("plusieurs fichiers : un seul message avec le plus lourd", () => {
    expect(messageTropLourd({ name: "b.mov", size: 38 * MO }, DOCUMENTS_MAX_OCTETS, "fr-FR", 2).vars).toEqual({ size: "38", max: "25", n: 2 });
  });

  it("reconnaît une vidéo par son type ou son extension", () => {
    expect(estVideo({ name: "clip", type: "video/mp4" })).toBe(true);
    expect(estVideo({ name: "clip.MOV", type: "" })).toBe(true);
    expect(estVideo({ name: "photo.heic", type: "image/heic" })).toBe(false);
  });
});

describe("raison d'un envoi refusé par le stockage", () => {
  it("« trop gros », quelle que soit la façon de le dire", () => {
    expect(raisonEchecStockage({ status: 413, statusCode: "413", message: "Payload too large" })).toBe("trop-gros");
    expect(raisonEchecStockage({ status: 400, statusCode: "413", message: "The object exceeded the maximum allowed size" })).toBe("trop-gros");
    expect(raisonEchecStockage({ status: 400, code: "EntityTooLarge", message: "x" })).toBe("trop-gros");
    expect(raisonEchecEnvoi(400, JSON.stringify({ statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" }))).toBe("trop-gros");
    expect(raisonEchecEnvoi(413, "<html>Request Entity Too Large</html>")).toBe("trop-gros");
  });

  it("type refusé", () => {
    expect(raisonEchecStockage({ status: 400, statusCode: "415", message: "mime type text/xml is not supported" })).toBe("type");
    expect(raisonEchecStockage({ status: 400, code: "InvalidMimeType" })).toBe("type");
  });

  it("autre refus du serveur", () => {
    expect(raisonEchecStockage({ status: 403, statusCode: "403", message: "new row violates row-level security policy" })).toBe("refuse");
    expect(raisonEchecEnvoi(500, "")).toBe("refuse");
  });

  it("pas de réponse : réseau", () => {
    expect(raisonEchecEnvoi(0, "")).toBe("reseau");
    expect(raisonEchecStockage(new Error("Failed to fetch"))).toBe("reseau");
    expect(raisonEchecStockage(null)).toBe("reseau");
  });
});

describe("message d'un envoi refusé", () => {
  const video = { name: "IMG_0001.MOV", type: "video/quicktime", size: 38 * MO };

  it("trop gros : la taille et une solution, jamais « Vérifie ta connexion »", () => {
    expect(messageEchecDepot("trop-gros", video).key).toMatch(/^Ta vidéo fait/);
    expect(messageEchecDepot("trop-gros", { ...video, size: 20 * MO }).key).toBe("Vidéo trop lourde pour l'envoi. Exporte-la en 1080p ou envoie un lien WeTransfer.");
    expect(messageEchecDepot("trop-gros", { name: "f.pdf", type: "application/pdf", size: 2 * MO }).key).toBe("Fichier trop lourd pour l'envoi. Envoie-le par WeTransfer.");
  });

  it("type, refus et réseau", () => {
    expect(messageEchecDepot("type", video).vars).toEqual({ file: "IMG_0001.MOV" });
    expect(messageEchecDepot("refuse", video).key).toBe("Envoi refusé. Réessaie dans un instant ou préviens ton agence.");
    expect(messageEchecDepot("reseau", video).key).toBe("Envoi interrompu. Vérifie ta connexion et réessaie.");
  });
});
