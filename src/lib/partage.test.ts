import { describe, expect, it, vi } from "vitest";
import { estAnnulation, partagerFichier, partagerLien, peutPartager, peutPartagerFichier } from "./partage";

const lien = { title: "Media kit de Léa Test", url: "https://ttpcreators.pro/mediakit/lea/" };
const abort = () => Object.assign(new Error("annulé"), { name: "AbortError" });

describe("partager un lien", () => {
  it("ouvre le menu de partage avec le lien quand il existe", async () => {
    const share = vi.fn(async () => {});
    const copy = vi.fn(async () => {});
    expect(await partagerLien(lien, { share, copy })).toBe("partage");
    expect(share).toHaveBeenCalledWith(lien);
    expect(copy).not.toHaveBeenCalled();
  });

  it("menu fermé sans choisir : rien n'est copié", async () => {
    const copy = vi.fn(async () => {});
    expect(await partagerLien(lien, { share: async () => { throw abort(); }, copy })).toBe("annule");
    expect(copy).not.toHaveBeenCalled();
  });

  it("partage refusé ou absent : copie du lien", async () => {
    const copy = vi.fn(async () => {});
    expect(await partagerLien(lien, { share: async () => { throw new Error("NotAllowedError"); }, copy })).toBe("copie");
    expect(await partagerLien(lien, { copy })).toBe("copie");
    expect(copy).toHaveBeenCalledWith(lien.url);
  });

  it("ni partage ni copie : échec", async () => {
    expect(await partagerLien(lien, {})).toBe("echec");
    expect(await partagerLien(lien, { copy: async () => { throw new Error("bloqué"); } })).toBe("echec");
  });

  it("reconnaît une annulation et un navigateur sans partage", () => {
    expect(estAnnulation(abort())).toBe(true);
    expect(estAnnulation(new Error("x"))).toBe(false);
    expect(estAnnulation(null)).toBe(false);
    expect(peutPartager({})).toBe(false);
    expect(peutPartager({ share: async () => {} })).toBe(true);
  });
});

describe("partager un fichier", () => {
  const file = new File(["%PDF"], "Statistiques Instagram - Zzz Test.pdf", { type: "application/pdf" });

  it("ouvre le menu avec le fichier quand le navigateur sait le partager", async () => {
    const share = vi.fn(async () => {});
    expect(await partagerFichier(file, "Stats", { canShare: () => true, share })).toBe("partage");
    expect(share).toHaveBeenCalledWith({ files: [file], title: "Stats" });
  });

  it("navigateur sans partage de fichier : échec, l'appelant télécharge", async () => {
    const share = vi.fn(async () => {});
    expect(peutPartagerFichier(file, { canShare: () => false, share })).toBe(false);
    expect(await partagerFichier(file, "Stats", { canShare: () => false, share })).toBe("echec");
    expect(await partagerFichier(file, "Stats", {})).toBe("echec");
    expect(share).not.toHaveBeenCalled();
  });

  it("menu fermé sans choisir : annulé ; partage refusé : échec", async () => {
    expect(await partagerFichier(file, "Stats", { canShare: () => true, share: async () => { throw abort(); } })).toBe("annule");
    expect(await partagerFichier(file, "Stats", { canShare: () => true, share: async () => { throw new Error("refus"); } })).toBe("echec");
  });
});
