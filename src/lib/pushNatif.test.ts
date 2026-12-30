import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const demo = vi.hoisted(() => ({ role: null as null | "creator" }));
const demandes = vi.hoisted(() => [] as unknown[]);
const iphone = vi.hoisted(() => ({ etat: "default", rangees: [] as { endpoint: string; ua: string }[] }));
vi.mock("./demo/role", () => ({ roleDemo: () => demo.role }));
vi.mock("./supabase", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "moi" } } }) },
    from: () => ({ upsert: async (l: { endpoint: string; ua: string }) => (iphone.rangees.push(l), { error: null }) }),
  },
}));
vi.mock("./natif", () => ({
  natif: (f: (p: unknown) => unknown) =>
    Promise.resolve(
      f({
        etatNotifs: () => ({ etat: iphone.etat }),
        demanderNotifs: (o: unknown) => (demandes.push(o), { etat: iphone.etat }),
        jetonNotifs: () => ({ jeton: "abc", milieu: "prod", simulateur: false }),
      }),
    ),
}));

describe("notifications de l'app iPhone", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_NOTIFS_IPHONE", "1");
    vi.stubGlobal("document", { documentElement: { lang: "fr" } });
    demandes.length = 0;
    iphone.etat = "default";
    iphone.rangees = [];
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

  it("dit si elle affiche vraiment ses notifications : l'ancienne icône se tait alors", async () => {
    demo.role = null;
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    const { assurerPushNatif } = await import("./pushNatif");
    iphone.etat = "provisional";
    await assurerPushNatif();
    iphone.etat = "granted";
    await assurerPushNatif();
    expect(iphone.rangees.map((l) => l.ua)).toEqual(["TTP Suite iPhone", "TTP Suite iPhone, notifications affichées"]);
  });
});
