// @isole
import { beforeEach, describe, expect, it, vi } from "vitest";

const monde = vi.hoisted(() => ({ rangement: new Map<string, string>(), recharges: 0, reseau: [] as string[] }));
vi.mock("../appNative", () => ({ estAppNative: () => true }));
vi.mock("../supabase", () => ({ AUTH_STORAGE_KEY: "session", SUPABASE_URL: "https://exemple.supabase.co" }));
vi.mock("./serveur", () => ({ serveurDemo: () => async () => new Response("démo") }));

const neuf = async () => {
  vi.resetModules();
  const fenetre = {
    fetch: async (u: RequestInfo | URL) => (monde.reseau.push(String(u instanceof Request ? u.url : u)), new Response("vrai")),
    setTimeout: (f: () => void) => (f(), 0),
    location: { href: "capacitor://localhost/", reload: () => void monde.recharges++ },
    WebSocket: class {},
  };
  vi.stubGlobal("window", fenetre);
  const etat = await import("./etat");
  etat.initDemo();
  return { etat, fenetre };
};

beforeEach(() => {
  monde.rangement.clear();
  monde.recharges = 0;
  monde.reseau = [];
  vi.stubGlobal("localStorage", {
    getItem: (c: string) => monde.rangement.get(c) ?? null,
    setItem: (c: string, v: string) => void monde.rangement.set(c, v),
    clear: () => monde.rangement.clear(),
  });
});

const CONNEXION = "https://exemple.supabase.co/auth/v1/token?grant_type=password";

describe("sortir de la démonstration (Gianni, 31 déc. 2026)", () => {
  it("se déconnecter efface tout, tout de suite, et recharge", async () => {
    const { etat } = await neuf();
    etat.ouvrirDemo("agency");
    const { fenetre } = await neuf();
    expect(await (await fenetre.fetch(CONNEXION)).text()).toBe("démo");
    const r = await fenetre.fetch("https://exemple.supabase.co/auth/v1/logout");
    expect(r.status).toBe(204);
    expect(monde.rangement.size).toBe(0);
    expect(monde.recharges).toBe(2);
  });
  it("après la sortie, le mot de passe part vers le vrai serveur", async () => {
    const { fenetre } = await neuf();
    expect(await (await fenetre.fetch(CONNEXION)).text()).toBe("vrai");
    expect(monde.reseau).toEqual([CONNEXION]);
  });
  it("démonstration restée cochée sans sa session : on en sort au lieu d'y retomber", async () => {
    monde.rangement.set("ttp:demo", "agency");
    const { fenetre } = await neuf();
    expect(await (await fenetre.fetch(CONNEXION)).text()).toBe("vrai");
    expect(monde.rangement.size).toBe(0);
  });
});
