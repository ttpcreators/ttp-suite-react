import { describe, expect, it, vi } from "vitest";
import { estAnnulation, partagerLien, peutPartager } from "./partage";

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
