import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const demo = vi.hoisted(() => ({ role: null as null | "creator" }));
const demandes = vi.hoisted(() => [] as unknown[]);
vi.mock("./demo/role", () => ({ roleDemo: () => demo.role }));
vi.mock("./supabase", () => ({ supabase: {} }));
vi.mock("./natif", () => ({
  natif: (f: (p: unknown) => unknown) =>
    Promise.resolve(f({ etatNotifs: () => ({ etat: "default" }), demanderNotifs: (o: unknown) => (demandes.push(o), { etat: "default" }) })),
}));

describe("notifications de l'app iPhone", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_NOTIFS_IPHONE", "1");
    vi.stubGlobal("document", { documentElement: { lang: "fr" } });
    demandes.length = 0;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("en démonstration, rien n'est demandé à l'iPhone", async () => {
    demo.role = "creator";
    const { assurerPushNatif, etatPushNatif } = await import("./pushNatif");
    expect(await etatPushNatif()).toBe("unsupported");
    expect(await assurerPushNatif()).toBe("unsupported");
    expect(demandes).toEqual([]);
  });

  it("avec un vrai compte, la demande sans bruit part au démarrage", async () => {
    demo.role = null;
    const { assurerPushNatif } = await import("./pushNatif");
    expect(await assurerPushNatif()).toBe("default");
    expect(demandes).toEqual([{ lang: "fr", discret: true }]);
  });
});
