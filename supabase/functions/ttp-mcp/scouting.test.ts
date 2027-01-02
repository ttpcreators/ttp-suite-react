// Le Scouting en entier pour Alfred : la base rend 1 000 lignes au plus par requête, et les 572 derniers
// profils ajoutés (sur 1 572) n'étaient jamais trouvés (2 janvier 2027).
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { filtrer } from "../../../src/lib/demo/serveur.ts";

vi.stubGlobal("Deno", { env: { get: (k: string) => (/^(SUPABASE_|GOOGLE_|CRON_)/.test(k) ? "https://base.test" : undefined) } });
vi.mock("https://esm.sh/@supabase/supabase-js@2.45.4", () => ({ createClient: () => ({}) }));
vi.mock("npm:web-push@3.6.7", () => ({ default: { setVapidDetails: () => {} } }));

type L = Record<string, any>;
const N = 1_572;
const profils: L[] = Array.from({ length: N }, (_, i) => ({ id: `p${String(i + 1).padStart(4, "0")}`, name: `Profil ${i + 1}`, handle: `@profil${i + 1}`, tag: i % 2 ? "Sport" : "Mode", note: null, sort_order: i + 1 }));
/** La base de démonstration derrière le vrai client, avec le plafond de la vraie : 1 000 lignes par requête. */
const reseau = async (u: unknown, i?: RequestInit) => {
  const url = new URL(String(u));
  const r = filtrer(url.pathname.endsWith("/creator_pool") ? profils : [], url.searchParams).slice(0, 1000);
  const un = String(new Headers(i?.headers).get("accept")).includes("pgrst.object");
  return new Response(JSON.stringify(un ? (r[0] ?? null) : r), { status: un && !r.length ? 406 : 200, headers: { "content-type": "application/json" } });
};
const sb = createClient("https://base.test", "cle", { global: { fetch: reseau as typeof fetch } }) as any;
let scouting: (a: L) => Promise<string>;

beforeAll(async () => {
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 404 }));
  const outil = (await import("./tools.ts")).TOOLS.find((t: L) => t.name === "scouting") as L;
  scouting = async (a) => String((await outil.run(sb, { userId: "u", grantId: "g", founder: true, agent: true, name: "Alfred" }, a)).text);
}, 60_000);
afterAll(() => vi.unstubAllGlobals());

describe("scouting", () => {
  it("trouve le dernier profil ajouté", async () => {
    expect(await scouting({ recherche: `@profil${N}` })).toMatch(new RegExp(`^# Scouting créateurs · 1 profil\\(s\\)\\n- Profil ${N} · `));
  });

  it("montre les derniers ajoutés d'abord, 150 à la fois, et dit comment lire la suite", async () => {
    const un = await scouting({});
    expect(un).toContain(`# Scouting créateurs · ${N} profil(s) (en voici 150, les derniers ajoutés d'abord ; les suivants : suite 150)\n- Profil ${N} · `);
    expect(un.match(/^- Profil /gm)).toHaveLength(150);
    const suite = await scouting({ suite: 150 });
    expect(suite).toContain(`\n- Profil ${N - 150} · `);
    expect(suite).toContain("suite 300");
  });

  it("les derniers : plus de suite annoncée", async () => {
    const fin = await scouting({ suite: 1_500 });
    expect(fin.match(/^- Profil /gm)).toHaveLength(72);
    expect(fin).not.toContain("suite 1");
    expect(await scouting({ categorie: "mode", recherche: "profil 1571" })).toContain("1 profil(s)\n");
  });
});
