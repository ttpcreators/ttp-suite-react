// @isole
import { beforeEach, describe, expect, it, vi } from "vitest";

const monde = vi.hoisted(() => ({ rangement: new Map<string, string>(), recharges: 0, reseau: [] as string[] }));
vi.mock("../appNative", () => ({ estAppNative: () => true }));
vi.mock("../supabase", () => ({ AUTH_STORAGE_KEY: "session", SUPABASE_URL: "https://exemple.supabase.co", setRemember: () => {}, storedSessionRaw: () => localStorage.getItem("session") }));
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
  // Comme le vrai : chaque clé rangée est aussi une propriété (`Object.entries(localStorage)`).
  const actions: Record<string, unknown> = {
    getItem: (c: string) => monde.rangement.get(c) ?? null,
    setItem: (c: string, v: string) => void monde.rangement.set(c, v),
    removeItem: (c: string) => void monde.rangement.delete(c),
    clear: () => monde.rangement.clear(),
  };
  vi.stubGlobal("localStorage", new Proxy(actions, {
    ownKeys: () => [...monde.rangement.keys()],
    getOwnPropertyDescriptor: (_, c) => (monde.rangement.has(String(c)) ? { value: monde.rangement.get(String(c)), enumerable: true, configurable: true } : undefined),
    get: (o, c) => o[String(c)] ?? monde.rangement.get(String(c)),
  }));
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
  it("le travail pas encore parti du vrai compte est caché pendant la démonstration, puis rendu", async () => {
    const vrai = { "ttp:attente:x": "1", "ttp:mail-draft:y": "2", "ttp:mail-failed": "3" };
    for (const [c, v] of Object.entries(vrai)) monde.rangement.set(c, v);
    const { etat } = await neuf();
    etat.ouvrirDemo("agency");
    etat.ouvrirDemo("agency"); // double toucher
    expect(monde.rangement.has("ttp:mail-failed")).toBe(false);
    const { fenetre } = await neuf();
    await fenetre.fetch("https://exemple.supabase.co/auth/v1/logout");
    await fenetre.fetch("https://exemple.supabase.co/auth/v1/logout");
    expect(Object.fromEntries(monde.rangement)).toEqual(vrai);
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
