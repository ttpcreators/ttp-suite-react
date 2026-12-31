import { describe, expect, it, vi } from "vitest";
import { fichierAgence, nomEtType } from "./fichier.ts";

vi.mock("../_shared/google.ts", () => ({ getAccessToken: async () => "jeton" }));
const ID = "11111111-2222-4333-8444-555555555555";
type Tables = { copie?: unknown; doc?: unknown; blob?: Blob | null };
const base = (t: Tables) => {
  const lecture = (data: unknown) => { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: data ?? null }) }; return q; };
  return {
    from: (nom: string) => lecture(nom === "fichiers_copies" ? t.copie : t.doc),
    storage: { from: () => ({ download: async () => ({ data: t.blob ?? null, error: t.blob ? null : { message: "absent" } }) }) },
  } as unknown as Parameters<typeof fichierAgence>[0];
};

describe("alfred-pont : un fichier de l'agence pour l'iMac", () => {
  it("rend un fichier de la copie Drive", async () => {
    const f = await fichierAgence(base({ copie: { nom: "2026-12-29 · Nova · Contrat.pdf", octets: 3, drive_id: "d1" } }), ID, async (id) => (id === "d1" ? new Uint8Array([1, 2, 3]) : null));
    expect(f).toMatchObject({ type: "application/pdf" });
    expect("octets" in f && new Uint8Array(f.octets)).toEqual(new Uint8Array([1, 2, 3]));
  });
  it("sinon un document déposé aujourd'hui, avec son extension", async () => {
    const f = await fichierAgence(base({ doc: { name: "Contrat Nova", path: "contrats/nova-1.pdf" }, blob: new Blob(["abc"]) }), ID);
    expect(f).toMatchObject({ nom: "Contrat Nova.pdf", type: "application/pdf" });
  });
  it("dit pourquoi il refuse : inconnu, trop lourd, type non pris, effacé de Drive", async () => {
    const lire = async () => null;
    expect(await fichierAgence(base({}), ID, lire)).toHaveProperty("erreur", expect.stringContaining("inconnu"));
    expect(await fichierAgence(base({ copie: { nom: "a.pdf", octets: 30 * 1024 * 1024, drive_id: "d" } }), ID, lire)).toHaveProperty("erreur", expect.stringContaining("25 Mo"));
    expect(await fichierAgence(base({ copie: { nom: "a.html", octets: 3, drive_id: "d" } }), ID, lire)).toHaveProperty("erreur", expect.stringContaining("type"));
    expect(await fichierAgence(base({ copie: { nom: "a.pdf", octets: 3, drive_id: "d" } }), ID, lire)).toHaveProperty("erreur", expect.stringContaining("plus dans Drive"));
    expect(await fichierAgence(base({ doc: { name: "x", path: "y.pdf" }, blob: null }), ID)).toHaveProperty("erreur", expect.stringContaining("introuvable"));
  });
  it("un nom à point sans vraie extension garde celle du chemin", () => {
    expect(nomEtType("Contrat v1.2", "contrats/x.pdf")?.nom).toBe("Contrat v1.2.pdf");
    expect(nomEtType("page", "contrats/x.html")).toBeNull();
  });
});
