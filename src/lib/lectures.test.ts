import { describe, expect, it, vi } from "vitest";
import { EN_MEME_TEMPS, aOublier, arrondirDepuis, creerLectures, tableLue, type Compteurs } from "./lectures";

const U = "https://x.supabase.co/rest/v1/";
const TODOS = `${U}todos?select=*&order=sort_order.asc`;

/** Un faux serveur : les lignes de chaque table, et le compteur qui bouge à chaque écriture. */
function banc(sansFonction = false) {
  let t = 1_000_000;
  const n: Record<string, number> = { "public.todos": 1, "public.briefs": 1, "public.nav_seen": 1, "public.profiles": 1, "public.collabs": 1, "public.collab_steps": 1 };
  const lus: string[] = [];
  const compteurs = vi.fn(async (): Promise<Compteurs | null> => (sansFonction ? null : Object.fromEntries(Object.entries(n).map(([k, v]) => [k, String(v)]))));
  const envoyer = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const table = `public.${/v1\/([a-z_]+)/.exec(url)?.[1]}`;
    if (init?.method && !["GET", "HEAD"].includes(init.method)) {
      n[table] = (n[table] ?? 0) + 1;
      return new Response(null, { status: 204 });
    }
    lus.push(url);
    return new Response(init?.method === "HEAD" ? null : JSON.stringify([{ v: n[table] }]), { status: 200, headers: { "content-type": "application/json", "content-range": "0-0/1" } });
  });
  const l = creerLectures({ envoyer: envoyer as typeof fetch, compteurs, maintenant: () => t });
  return {
    l, lus, compteurs, envoyer,
    avancer: (ms: number) => { t += ms; },
    ailleurs: (table: string) => { n[table] = (n[table] ?? 0) + 1; },
    lire: async (url = TODOS, init?: RequestInit) => (await (await l.fetch(url, init)).json()) as { v: number }[],
    /** Les compteurs sont connus (première seconde de l'app passée). */
    amorcer: async () => { await l.duNouveau(); },
  };
}

describe("ne relire que ce qui a changé", () => {
  it("ressert une liste dont la table n'a pas bougé, sans réseau", async () => {
    const b = banc();
    await b.amorcer();
    await b.lire();
    b.avancer(20_000);
    expect(await b.lire()).toEqual([{ v: 1 }]);
    expect(b.lus).toHaveLength(1);
  });

  it("relit dès que quelqu'un d'autre a écrit dans la table, et seulement elle", async () => {
    const b = banc();
    await b.amorcer();
    await b.lire();
    await b.lire(`${U}briefs?select=*`);
    b.ailleurs("public.todos");
    b.avancer(20_000);
    expect(await b.lire()).toEqual([{ v: 2 }]);
    await b.lire(`${U}briefs?select=*`);
    expect(b.lus.map((u) => /v1\/(\w+)/.exec(u)![1])).toEqual(["todos", "briefs", "todos"]);
  });

  it("relit quand le droit de voir a changé : la collab a changé de créateur, ou le compte de rôle", async () => {
    const b = banc();
    await b.amorcer();
    const etapes = `${U}collab_steps?select=*`;
    await b.lire(etapes);
    b.ailleurs("public.collabs");
    b.avancer(20_000);
    await b.lire(etapes);
    expect(b.lus).toHaveLength(2);
    b.ailleurs("public.profiles");
    b.avancer(20_000);
    await b.lire(etapes);
    expect(b.lus).toHaveLength(3);
  });

  it("ne ressert jamais une liste de plus de dix minutes : certaines règles suivent l'heure", async () => {
    const b = banc();
    await b.amorcer();
    await b.lire();
    b.avancer(9 * 60_000);
    await b.lire();
    expect(b.lus).toHaveLength(1);
    b.avancer(2 * 60_000);
    await b.lire();
    expect(b.lus).toHaveLength(2);
  });

  it("change de compte pendant la demande des compteurs : la vieille réponse ne compte pas", async () => {
    const b = banc();
    let rendre!: (c: null) => void;
    b.compteurs.mockImplementationOnce(() => new Promise((r) => { rendre = r; }));
    const vieille = b.l.duNouveau();
    b.l.repartir();
    rendre(null); // sans cela : cinq minutes sans compteurs pour le nouveau compte
    await vieille;
    await b.amorcer();
    await b.lire();
    b.avancer(20_000);
    await b.lire();
    expect(b.lus).toHaveLength(1);
  });

  it("montre tout de suite ce qu'on vient d'écrire, même si le compteur est en retard", async () => {
    const b = banc();
    await b.amorcer();
    await b.lire();
    await b.l.fetch(`${U}todos?id=eq.1`, { method: "PATCH", body: "{}" });
    expect(await b.lire()).toEqual([{ v: 2 }]);
  });

  it("oublie aussi après une fonction du serveur qui écrit, pas après une qui lit", async () => {
    const b = banc();
    await b.amorcer();
    await b.lire();
    await b.l.fetch("https://x.supabase.co/functions/v1/gmail-thread", { method: "POST" });
    await b.lire();
    expect(b.lus).toHaveLength(1);
    await b.l.fetch("https://x.supabase.co/functions/v1/google-sync", { method: "POST" });
    await b.lire();
    expect(b.lus).toHaveLength(2);
  });

  it("ne garde pas une lecture partie avant une écriture et revenue après", async () => {
    const b = banc();
    await b.amorcer();
    let rendre!: () => void;
    b.envoyer.mockImplementationOnce(() => new Promise((r) => { rendre = () => r(new Response('[{"v":1}]', { status: 200 })); }));
    const lente = b.lire();
    await Promise.resolve();
    await b.l.fetch(`${U}todos?id=eq.1`, { method: "PATCH", body: "{}" });
    rendre();
    await lente;
    expect(await b.lire()).toEqual([{ v: 2 }]);
  });

  it("sans les compteurs (fonction SQL absente), relit à chaque fois, comme avant", async () => {
    const b = banc(true);
    await b.lire();
    b.avancer(20_000);
    await b.lire();
    expect(b.lus).toHaveLength(2);
    expect(await b.l.duNouveau()).toBeNull();
    expect(b.compteurs).toHaveBeenCalledTimes(1); // pas redemandés à chaque tour
  });

  it("ne sert jamais la réponse d'un compte à un autre", async () => {
    const b = banc();
    await b.amorcer();
    await b.lire(TODOS, { headers: { Authorization: "Bearer a" } });
    await b.lire(TODOS, { headers: { Authorization: "Bearer b" } });
    expect(b.lus).toHaveLength(2);
  });

  it("deux pages qui demandent la même liste en même temps : une seule lecture", async () => {
    const b = banc();
    const [x, y] = await Promise.all([b.lire(), b.lire()]);
    expect(x).toEqual(y);
    expect(b.lus).toHaveLength(1);
  });

  it("jamais plus de lectures à la fois que prévu, et toutes finissent", async () => {
    const b = banc();
    let ici = 0, max = 0;
    b.envoyer.mockImplementation(async () => {
      max = Math.max(max, ++ici);
      await new Promise((r) => setTimeout(r, 1));
      ici--;
      return new Response("[]", { status: 200 });
    });
    await Promise.all(Array.from({ length: 40 }, (_, i) => b.lire(`${U}todos?id=eq.${i}`)));
    expect(max).toBe(EN_MEME_TEMPS);
    expect(b.envoyer).toHaveBeenCalledTimes(40);
  });

  it("une erreur n'est pas gardée et libère la place", async () => {
    const b = banc();
    await b.amorcer();
    for (let i = 0; i < EN_MEME_TEMPS + 1; i++) {
      b.envoyer.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      await expect(b.l.fetch(TODOS)).rejects.toThrow("Failed to fetch");
    }
    expect(await b.lire()).toEqual([{ v: 1 }]);
  });

  it("un décompte (HEAD) garde ses en-têtes", async () => {
    const b = banc();
    await b.amorcer();
    await b.l.fetch(TODOS, { method: "HEAD" });
    const r = await b.l.fetch(TODOS, { method: "HEAD" });
    expect(r.headers.get("content-range")).toBe("0-0/1");
    expect(b.lus).toHaveLength(1);
  });
});

describe("duNouveau", () => {
  it("dit non quand rien n'a bougé, oui quand une table lue a bougé, et ignore le bruit", async () => {
    const b = banc();
    await b.lire();
    await b.l.fetch(`${U}nav_seen?select=page`);
    expect(await b.l.duNouveau()).toBe(false); // l'ouverture vient de tout lire
    b.ailleurs("public.nav_seen");
    b.ailleurs("public.briefs"); // jamais lue par cet écran
    b.avancer(20_000);
    expect(await b.l.duNouveau()).toBe(false);
    b.ailleurs("public.todos");
    b.avancer(20_000);
    expect(await b.l.duNouveau()).toBe(true);
  });
});

describe("les adresses", () => {
  it("reconnaît la table et son schéma, jamais une liste jointe ni une fonction", () => {
    expect(tableLue(TODOS, null)).toBe("public.todos");
    expect(tableLue(`${U}actions?select=id`, "agent")).toBe("agent.actions");
    expect(tableLue(`${U}collabs?select=id,creators(name)`, null)).toBeNull();
    expect(tableLue(`${U}rpc/taches`, null)).toBeNull();
  });
  it("arrondit un vieux « depuis » à l'heure, laisse un « depuis » récent", () => {
    const m = Date.parse("2026-12-30T21:12:08Z");
    expect(arrondirDepuis("a=gte.2026-12-23T21%3A12%3A08.269Z&b=1", m)).toBe("a=gte.2026-12-23T21%3A00%3A00Z&b=1");
    expect(arrondirDepuis("a=gte.2026-12-30T20%3A12%3A08.269Z", m)).toBe("a=gte.2026-12-30T20%3A12%3A08.269Z");
    expect(arrondirDepuis("a=lte.2026-12-23T21%3A12%3A08.269Z", m)).toBe("a=lte.2026-12-23T21%3A12%3A08.269Z");
  });
  it("sait ce qu'une écriture fait oublier", () => {
    expect(aOublier(`${U}todos?id=eq.1`)).toBe("tout");
    expect(aOublier(`${U}nav_seen`)).toEqual({ table: "public.nav_seen" });
    expect(aOublier(`${U}rpc/facture_figer`)).toBe("tout");
    expect(aOublier(`${U}rpc/compteurs_tables`)).toBe("rien");
    expect(aOublier("https://x.supabase.co/auth/v1/token")).toBe("rien");
  });
});
