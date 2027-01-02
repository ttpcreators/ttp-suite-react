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
  it("un contenu rendu par un lien donne le lien, déposé aujourd'hui ou déjà copié dans Drive", async () => {
    const texte = "Léa dit avoir envoyé son contenu pour Nova (30 nov.).\nLien : https://we.tl/t-Abc12?x=1\n";
    const doc = { name: "Contenu Nova · lien WeTransfer · 30 nov.", path: "creator-uploads/u1/contenu-lien-1732950000000.txt" };
    expect(await fichierAgence(base({ doc, blob: new Blob([texte]) }), ID)).toHaveProperty("erreur", expect.stringMatching(/rendu par ce lien.* : https:\/\/we\.tl\/t-Abc12\?x=1$/));
    const copie = { nom: "2026-11-30 · Nova · Contenu.txt", octets: 90, drive_id: "d" };
    expect(await fichierAgence(base({ copie }), ID, async () => new TextEncoder().encode(texte))).toHaveProperty("erreur", expect.stringContaining("https://we.tl/t-Abc12"));
    // Envoyé par mail, ou un autre texte : pas de lien, le refus habituel.
    expect(await fichierAgence(base({ doc: { ...doc, path: "creator-uploads/u1/contenu-mail-1.txt" }, blob: new Blob(["x"]) }), ID)).toHaveProperty("erreur", expect.stringContaining("type"));
    expect(await fichierAgence(base({ doc, blob: new Blob(["rien ici"]) }), ID)).toHaveProperty("erreur", expect.stringContaining("type"));
  });
  it("un nom à point sans vraie extension garde celle du chemin", () => {
    expect(nomEtType("Contrat v1.2", "contrats/x.pdf")?.nom).toBe("Contrat v1.2.pdf");
    expect(nomEtType("page", "contrats/x.html")).toBeNull();
  });
});
