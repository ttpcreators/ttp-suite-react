import { afterEach, describe, expect, it, vi } from "vitest";
import { driveErrorOf, putFile } from "./drive.ts";

describe("driveErrorOf", () => {
  it("API Drive pas activée", () => {
    expect(driveErrorOf(403, '{"error":{"errors":[{"reason":"accessNotConfigured"}]}}')).toBe("api_desactivee");
  });
  it("autorisation Drive manquante", () => {
    expect(driveErrorOf(403, '{"error":{"message":"Request had insufficient authentication scopes."}}')).toBe("autorisation_manquante");
    expect(driveErrorOf(401, "")).toBe("autorisation_manquante");
  });
  it("autre panne", () => {
    expect(driveErrorOf(500, "oops")).toBe("drive_indisponible");
  });
});

describe("putFile", () => {
  const PETIT = new Uint8Array(1000);
  const GROS = new Uint8Array(5 * 1024 * 1024 + 1);
  const LIEU = "https://www.googleapis.com/upload/drive/v3/files?upload_id=abc";
  /** Un faux Drive : note chaque appel, rend `connu` à la recherche, une adresse d'envoi en deux temps. */
  function fauxDrive(connu: string | null, lieu: string | null = LIEU) {
    const appels: { methode: string; url: string; taille: number; fiche?: unknown }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      const corps = init.body;
      const taille = corps instanceof Uint8Array ? corps.length : corps instanceof Blob ? corps.size : typeof corps === "string" ? corps.length : 0;
      appels.push({ methode: init.method ?? "GET", url, taille, ...(typeof corps === "string" ? { fiche: JSON.parse(corps) } : {}) });
      if (!init.method) return new Response(JSON.stringify({ files: connu ? [{ id: connu }] : [] }));
      if (url.includes("uploadType=resumable")) return new Response("", { headers: lieu ? { location: lieu } : {} });
      return new Response(JSON.stringify({ id: connu ?? "neuf" }));
    });
    return appels;
  }
  afterEach(() => vi.unstubAllGlobals());

  it("petit fichier : en une fois, et le même fichier est remplacé", async () => {
    let appels = fauxDrive(null);
    expect(await putFile("jeton", "dossier", "a.csv", "text/csv", PETIT)).toBe("neuf");
    expect(appels[1]).toMatchObject({ methode: "POST" });
    expect(appels[1].url).toContain("uploadType=multipart");
    appels = fauxDrive("ancien");
    expect(await putFile("jeton", "dossier", "a.csv", "text/csv", PETIT)).toBe("ancien");
    expect(appels[1]).toMatchObject({ methode: "PATCH", taille: 1000 });
    expect(appels[1].url).toContain("/ancien?uploadType=media");
  });

  it("gros fichier : en deux temps, neuf ou remplacé, les octets partent entiers", async () => {
    let appels = fauxDrive(null);
    expect(await putFile("jeton", "dossier", "kit.pdf", "application/pdf", GROS)).toBe("neuf");
    expect(appels[1]).toMatchObject({ methode: "POST", fiche: { name: "kit.pdf", mimeType: "application/pdf", parents: ["dossier"] } });
    expect(appels[2]).toEqual({ methode: "PUT", url: LIEU, taille: GROS.length });
    appels = fauxDrive("ancien");
    expect(await putFile("jeton", "dossier", "kit.pdf", "application/pdf", GROS)).toBe("ancien");
    expect(appels[1]).toMatchObject({ methode: "PATCH", fiche: {} });
    expect(appels[1].url).toContain("/ancien?uploadType=resumable");
    expect(appels[2]).toMatchObject({ methode: "PUT", taille: GROS.length });
  });

  it("gros fichier : une adresse d'envoi absente ou étrangère est refusée", async () => {
    fauxDrive(null, null);
    await expect(putFile("jeton", "dossier", "kit.pdf", "application/pdf", GROS)).rejects.toThrow("adresse d'envoi absente");
    fauxDrive(null, "https://ailleurs.example/envoi");
    await expect(putFile("jeton", "dossier", "kit.pdf", "application/pdf", GROS)).rejects.toThrow("adresse d'envoi absente");
  });
});
