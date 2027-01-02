// @isole
import { beforeEach, expect, it, vi } from "vitest";

const monde = vi.hoisted(() => ({ ranges: [] as string[], recherches: [] as string[], deposes: [] as string[], fabriques: 0 }));
vi.mock("./supabase", () => ({
  supabase: {
    storage: {
      from: () => ({
        // Comme Supabase : `search` est le début du nom.
        list: async (_: string, o: { search: string }) => (monde.recherches.push(o.search), { data: monde.ranges.filter((n) => n.startsWith(o.search)).map((name) => ({ name })) }),
        upload: async (chemin: string) => (monde.deposes.push(chemin), { error: null }),
      }),
    },
    functions: { invoke: async () => ({ data: { ok: true } }) },
    rpc: async () => ({ data: {}, error: null }),
  },
}));
vi.mock("./appState", () => ({ getAppState: async () => ({ copieFichiers: { dossier: "dossier-exemple" } }) }));
vi.mock("./contractRegistry", () => ({ contratsSansPdf: () => [{ id: "c1", html: "<p>un</p>" }, { id: "c10", html: "<p>dix</p>" }] }));
vi.mock("./useFounder", () => ({ readIsFounder: async () => true }));
vi.mock("./useLive", () => ({ useLiveKey: () => 0 }));
vi.mock("./fichierNavigateur", () => ({ base64EnFichier: () => "fichier" }));
vi.mock("./htmlPdf", () => ({ htmlToPdfAttachment: async () => (monde.fabriques++, { contentBase64: "", filename: "", mimeType: "" }) }));

beforeEach(() => Object.assign(monde, { ranges: [], recherches: [], deposes: [], fabriques: 0 }));

it("un contrat déjà rangé n'est ni refabriqué ni redéposé", async () => {
  const { rattraperContrats } = await import("./driveDb");
  monde.ranges = ["c10.pdf"];
  await rattraperContrats();
  expect(monde.deposes).toEqual(["contracts/c1.pdf"]); // « c10 » ne passe pas pour « c1 »
  monde.ranges = ["c1.pdf", "c10.pdf"];
  await rattraperContrats();
  expect(monde.fabriques).toBe(1);
});
