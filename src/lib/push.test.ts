import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLE_RELAIS, uaAppIphone } from "./ancienneIcone";

/** Une base et un téléphone en mémoire : ce que l'ancienne icône écrit et retire pour de vrai. */
const base = vi.hoisted(() => ({ lignes: [] as { endpoint: string; ua: string | null; user_id: string }[], panne: false, lectures: 0, deconnexions: [] as unknown[] }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "moi" } } } }),
      getUser: async () => ({ data: { user: { id: "moi" } } }),
      signOut: async (o: unknown) => void base.deconnexions.push(o),
    },
    from: () => ({
      select: () => ({
        eq: (_c: string, uid: string) => ({
          like: () => ({
            limit: async () => {
              base.lectures++;
              return base.panne ? { data: null, error: { message: "réseau" } } : { data: base.lignes.filter((l) => l.user_id === uid && l.endpoint.startsWith("apns:")), error: null };
            },
          }),
        }),
      }),
      upsert: async (l: { endpoint: string; ua: string; user_id: string }) => {
        base.lignes = [...base.lignes.filter((x) => x.endpoint !== l.endpoint), l];
        return { error: null };
      },
      delete: () => ({ eq: async (_c: string, endpoint: string) => ((base.lignes = base.lignes.filter((x) => x.endpoint !== endpoint)), { error: null }) }),
    }),
  },
}));
vi.mock("@/lib/pushNatif", () => ({ activerPushNatif: vi.fn(), assurerPushNatif: vi.fn(), couperPushNatif: vi.fn(async () => {}), etatPushNatif: vi.fn() }));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)";
const ICI = "https://web.push.apple.com/ancienne-icone";
const app = (affiche: boolean) => ({ endpoint: "apns:prod:abc", ua: uaAppIphone(affiche), user_id: "moi" });
const ici = { endpoint: ICI, ua: IPHONE, user_id: "moi" };

let abonne = false;
let stockage = new Map<string, string>();
const abonnement = { endpoint: ICI, toJSON: () => ({ endpoint: ICI, keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => ((abonne = false), true) };

function telephone(ua: string, autonome = true) {
  const reg = { active: {}, pushManager: { getSubscription: async () => (abonne ? abonnement : null), subscribe: async () => ((abonne = true), abonnement) } };
  const Notif = { permission: "granted" };
  vi.stubGlobal("navigator", { userAgent: ua, standalone: autonome, serviceWorker: { getRegistration: async () => reg, ready: Promise.resolve(reg) } });
  vi.stubGlobal("Notification", Notif);
  vi.stubGlobal("window", { PushManager: {}, Notification: Notif, matchMedia: () => ({ matches: false }) });
  vi.stubGlobal("localStorage", { getItem: (k: string) => stockage.get(k) ?? null, setItem: (k: string, v: string) => void stockage.set(k, v), removeItem: (k: string) => void stockage.delete(k) });
}

const adresses = () => base.lignes.map((l) => l.endpoint).sort();

describe("ancienne icône et app iPhone du même compte", () => {
  beforeEach(() => {
    vi.resetModules();
    Object.assign(base, { lignes: [], panne: false, lectures: 0, deconnexions: [] });
    abonne = true;
    stockage = new Map();
    telephone(IPHONE);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("se tait quand l'app affiche les notifications : une seule adresse reste", async () => {
    base.lignes = [app(true), ici];
    const { accorderAvecApp } = await import("./push");
    expect(await accorderAvecApp()).toBe("affiche");
    expect(adresses()).toEqual(["apns:prod:abc"]);
    expect(abonne).toBe(false);
    expect(stockage.get(CLE_RELAIS)).toBe("1");
  });

  it("demandé deux fois en même temps à l'ouverture : un seul passage, rien ne se réabonne", async () => {
    base.lignes = [app(true), ici];
    const { accorderAvecApp } = await import("./push");
    expect(await Promise.all([accorderAvecApp(), accorderAvecApp()])).toEqual(["affiche", "affiche"]);
    expect(base.lectures).toBe(1);
    expect(adresses()).toEqual(["apns:prod:abc"]);
    // Au passage suivant, elle reste muette.
    expect(await accorderAvecApp()).toBe("affiche");
    expect(abonne).toBe(false);
  });

  it("garde les siennes tant que l'app ne dit pas qu'elle les affiche (version 1.0)", async () => {
    base.lignes = [app(false), ici];
    const { accorderAvecApp } = await import("./push");
    expect(await accorderAvecApp()).toBe("inscrite");
    expect(adresses()).toEqual(["apns:prod:abc", ICI]);
    expect(abonne).toBe(true);
  });

  it("reprend quand l'app a été supprimée", async () => {
    abonne = false;
    stockage.set(CLE_RELAIS, "1");
    const { accorderAvecApp } = await import("./push");
    expect(await accorderAvecApp()).toBe("absente");
    expect(adresses()).toEqual([ICI]);
    expect(stockage.has(CLE_RELAIS)).toBe(false);
  });

  it("hors connexion : rien ne change", async () => {
    base.panne = true;
    base.lignes = [app(true), ici];
    const { accorderAvecApp } = await import("./push");
    expect(await accorderAvecApp()).toBeNull();
    expect(abonne).toBe(true);
  });

  it("ne lit rien sur un ordinateur, un Android ou dans Safari", async () => {
    base.lignes = [app(true), ici];
    for (const [ua, autonome] of [["Mozilla/5.0 (Macintosh)", true], ["Mozilla/5.0 (Linux; Android 16)", true], [IPHONE, false]] as const) {
      telephone(ua, autonome);
      const { accorderAvecApp } = await import("./push");
      expect(await accorderAvecApp()).toBeNull();
    }
    expect(base.lectures).toBe(0);
    expect(adresses()).toEqual(["apns:prod:abc", ICI]);
  });
});

describe("se déconnecter", () => {
  beforeEach(() => {
    vi.resetModules();
    base.deconnexions = [];
    telephone(IPHONE);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("ne ferme que la session de cet appareil", async () => {
    const { seDeconnecter } = await import("./push");
    await seDeconnecter();
    expect(base.deconnexions).toEqual([{ scope: "local" }]);
  });
});
