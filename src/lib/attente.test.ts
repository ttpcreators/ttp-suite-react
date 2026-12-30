import { beforeEach, describe, expect, it } from "vitest";
import { colonnesEnConflit, compter, empiler, lireEcriture, memeValeur, superposer, verdict, type Operation } from "./attente";
import { abandonner, brancherAttente, etatAttente, fetchAttente, fileAttente, remettreAZero, reprendre, vider } from "./attenteDb";

const S = "https://base.test";
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const NEUF = "99999999-9999-4999-8999-999999999999";
const op = (x: Partial<Operation>): Operation => ({ id: "1", uid: "u", table: "todos", genre: "modif", chemin: `/rest/v1/todos?id=eq.${A}`, corps: {}, cibles: [A], avant: {}, titre: "", at: 0, ...x });
const demande = (methode: string, url: string, corps: unknown, prefer = "return=representation") => ({ url: S + url, methode, corps, prefer, accept: "application/json" });

describe("ce qu'on garde", () => {
  it("un ajout reçoit son identifiant dès le premier essai", () => {
    const e = lireEcriture(demande("POST", "/rest/v1/todos?select=*", { text: "Appeler Nina" }), () => NEUF)!;
    expect(e).toMatchObject({ table: "todos", genre: "ajout", cibles: [NEUF], corps: { text: "Appeler Nina", id: NEUF } });
    const lot = lireEcriture(demande("POST", '/rest/v1/contacts?columns="brand"', [{ brand: "Velta" }]), () => NEUF)!;
    expect(new URL(S + lot.chemin).searchParams.get("columns")).toBe('"brand","id"');
  });
  it("jamais l'argent, les accès, un envoi ou une fonction", () => {
    for (const [m, u, c] of [
      ["POST", "/rest/v1/invoices", { amount: 1 }],
      ["PATCH", `/rest/v1/creators?id=eq.${A}`, { commission: "20" }],
      ["PATCH", `/rest/v1/creators?id=eq.${A}`, { siren: "x" }],
      ["POST", "/rest/v1/creators", { name: "Nina" }],
      ["POST", "/rest/v1/rpc/app_state_set_si", {}],
      ["POST", "/rest/v1/signatures", {}],
      ["PATCH", "/rest/v1/todos?creator=eq.Nina", { done: true }],
    ] as const) expect(lireEcriture(demande(m, u, c), () => NEUF), u).toBeNull();
    expect(lireEcriture(demande("POST", "/rest/v1/todos", { text: "x" }, "resolution=merge-duplicates"), () => NEUF)).toBeNull();
  });
});

describe("la file", () => {
  it("deux changements de suite n'en font qu'un, en gardant l'état de départ", () => {
    const un = op({ id: "1", corps: { done: true }, avant: { [A]: { done: false } } });
    const { ajouter } = empiler([un], op({ id: "2", corps: { done: false, text: "b" }, avant: { [A]: { done: true, text: "a" } } }));
    expect(ajouter).toMatchObject({ id: "1", corps: { done: false, text: "b" }, avant: { [A]: { done: false, text: "a" } } });
  });
  it("effacer ce qu'on vient d'ajouter n'envoie rien", () => {
    expect(empiler([op({ genre: "ajout" }), op({ id: "2" })], op({ id: "3", genre: "retrait" }))).toEqual({ ajouter: null, retirer: ["1", "2"] });
  });
  it("s'affiche par-dessus la liste, et compte les choses, pas les gestes", () => {
    const file = [op({ corps: { done: true } }), op({ id: "2", corps: { text: "z" } }), op({ id: "3", genre: "ajout", cibles: [NEUF], corps: { id: NEUF, text: "neuf", creator: "Nina" } })];
    const l = [{ id: A, text: "a", done: false, creator: "Nina" }, { id: B, text: "b", done: false, creator: "Nina" }];
    expect(superposer("todos", l, file).map((x) => [x.text, x.done])).toEqual([["z", true], ["b", false], ["neuf", null]]);
    expect(superposer("todos", l, file, new URLSearchParams("creator=eq.Hugo"))).toHaveLength(2);
    expect(compter(file)).toEqual({ attente: 2, soucis: 0 });
  });
});

describe("ne pas écraser le travail d'un autre", () => {
  const o = op({ corps: { step: 5, done_at: "x" }, avant: { [A]: { step: 3, done_at: null } } });
  it("demande seulement si un autre a changé la même chose autrement", () => {
    expect(colonnesEnConflit(o, A, { id: A, step: 8, done_at: "y" })).toEqual(["step"]);
    expect(colonnesEnConflit(o, A, { id: A, step: 3 })).toEqual([]);
    expect(colonnesEnConflit(o, A, { id: A, step: 5 })).toEqual([]);
    expect(colonnesEnConflit({ ...o, avant: {} }, A, { id: A, step: 8 })).toEqual([]);
  });
  it("une même valeur écrite autrement n'est pas un changement", () => {
    expect(memeValeur("2026-12-30T10:00:00.000Z", "2026-12-30T10:00:00+00:00")).toBe(true);
    expect(memeValeur({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(memeValeur("", null)).toBe(true);
    expect(memeValeur("a", "b")).toBe(false);
  });
  it("lit la réponse de la base", () => {
    expect(verdict(409, { code: "23505", message: 'duplicate key value violates unique constraint "todos_pkey"' }, "ajout")).toBe("fait");
    expect(verdict(409, { code: "23505", message: 'violates "contacts_email_key"' }, "ajout")).toBe("refus");
    expect(verdict(503, null, "modif")).toBe("coupure");
    expect(verdict(400, { code: "PGRST204", message: "Could not find the 'visible' column of 'todos'" }, "ajout")).toEqual({ sansColonne: "visible" });
    expect(verdict(403, { code: "42501", message: "row-level security" }, "modif")).toBe("refus");
  });
});

/** Une petite base en mémoire, avec un réseau qu'on coupe. */
function monde() {
  const base = new Map<string, Record<string, unknown>>([[A, { id: A, text: "Brief", done: false, step: 1 }]]);
  const stock = new Map<string, string>();
  const m = { base, stock, ligne: true, uid: "u" as string | null, appels: [] as string[], avalee: false };
  const envoyer = (async (input: string, init: RequestInit = {}) => {
    if (!m.ligne) throw new TypeError("Failed to fetch");
    const u = new URL(input);
    const methode = init.method ?? "GET";
    m.appels.push(methode);
    const rep = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
    const ids = (/^(?:eq\.|in\.\()([^)]*)/.exec(u.searchParams.get("id") ?? "")?.[1] ?? "").split(",").filter(Boolean);
    const corps = init.body ? JSON.parse(String(init.body)) : null;
    if (methode === "GET") return rep([...base.values()].filter((l) => !ids.length || ids.includes(String(l.id))));
    if (methode === "POST") {
      if (base.has(corps.id)) return rep({ code: "23505", message: 'violates unique constraint "todos_pkey"' }, 409);
      base.set(corps.id, corps);
      // Écrit, mais la réponse se perd en route.
      if (m.avalee) throw new TypeError("Failed to fetch");
      return rep([corps], 201);
    }
    const vises = ids.filter((i) => base.has(i));
    for (const i of vises) if (methode === "PATCH") base.set(i, { ...base.get(i), ...corps }); else base.delete(i);
    return rep(vises.map((id) => ({ id })));
  }) as typeof fetch;
  remettreAZero();
  brancherAttente({
    envoyer, serveur: S, uid: () => m.uid, pret: async (u) => u === m.uid, horsReseau: () => !m.ligne,
    stock: () => ({ getItem: (k) => stock.get(k) ?? null, setItem: (k, v) => void stock.set(k, v), removeItem: (k) => void stock.delete(k), key: (i) => [...stock.keys()][i] ?? null, get length() { return stock.size; } }),
  });
  return m;
}
const H = { prefer: "return=representation", accept: "application/json" };
const lireTout = async () => JSON.parse(await (await fetchAttente(`${S}/rest/v1/todos?select=*`)).text()) as Record<string, unknown>[];
const patch = (id: string, corps: object) => fetchAttente(`${S}/rest/v1/todos?id=eq.${id}&select=id`, { method: "PATCH", headers: H, body: JSON.stringify(corps) });
const post = (corps: object) => fetchAttente(`${S}/rest/v1/todos?select=*`, { method: "POST", headers: H, body: JSON.stringify(corps) });

describe("couper le réseau, travailler, le retrouver", () => {
  let m: ReturnType<typeof monde>;
  beforeEach(() => { m = monde(); });

  it("rien ne se perd : ajouté, coché, relu sans réseau, puis envoyé une seule fois", async () => {
    await lireTout();
    m.ligne = false;
    expect(await (await patch(A, { done: true })).json()).toEqual([{ id: A }]);
    const [cree] = (await (await post({ text: "Appeler Nina" })).json()) as { id: string; text: string }[];
    expect(cree.text).toBe("Appeler Nina");
    expect((await lireTout()).map((l) => [l.text, l.done])).toEqual([["Brief", true], ["Appeler Nina", null]]);
    expect(etatAttente()).toMatchObject({ attente: 2, soucis: 0 });
    expect(m.base.get(A)!.done).toBe(false);

    m.ligne = true;
    // La page relit : la file part d'abord, la liste est juste du premier coup.
    expect((await lireTout()).map((l) => [l.text, l.done])).toEqual([["Brief", true], ["Appeler Nina", undefined]]);
    expect(m.base.size).toBe(2);
    expect(fileAttente()).toHaveLength(0);
  });

  it("la réponse perdue en route ne crée pas de doublon", async () => {
    m.avalee = true;
    await post({ text: "Une seule fois" });
    expect(etatAttente().attente).toBe(1);
    m.avalee = false;
    await vider();
    expect([...m.base.values()].filter((l) => l.text === "Une seule fois")).toHaveLength(1);
    expect(fileAttente()).toHaveLength(0);
  });

  it("l'autre a avancé la même chose : on demande, puis on fait ce qui est choisi", async () => {
    await lireTout();
    m.ligne = false;
    await patch(A, { step: 5 });
    m.base.set(A, { ...m.base.get(A), step: 8 });
    m.ligne = true;
    await vider();
    expect(m.base.get(A)!.step).toBe(8);
    const [o] = fileAttente();
    expect(o).toMatchObject({ souci: "conflit", maintenant: { step: 8 }, titre: "Brief" });
    await reprendre(o.id);
    expect(m.base.get(A)!.step).toBe(5);
    expect(fileAttente()).toHaveLength(0);
  });

  it("supprimée entre-temps : gardée, montrée, jamais perdue en silence", async () => {
    await lireTout();
    m.ligne = false;
    await patch(A, { text: "Mon texte" });
    m.base.delete(A);
    m.ligne = true;
    await vider();
    expect(fileAttente()[0]).toMatchObject({ souci: "disparu", corps: { text: "Mon texte" } });
    await abandonner(fileAttente()[0].id);
    expect(fileAttente()).toHaveLength(0);
  });

  it("un autre compte sur le même téléphone n'envoie rien à sa place", async () => {
    m.ligne = false;
    await post({ text: "À moi" });
    m.uid = "autre";
    m.ligne = true;
    await vider();
    expect(m.base.size).toBe(1);
    m.uid = "u";
    remettreAZero();
    await vider();
    expect(m.base.size).toBe(2);
  });

  it("plus de place sur l'appareil : l'écriture échoue, elle ne fait pas semblant", async () => {
    m.ligne = false;
    m.stock.set = () => { throw new Error("QuotaExceeded"); };
    const res = await post({ text: "x" });
    expect(res.ok).toBe(false);
    expect((await res.json()).message).toMatch(/Failed to fetch/);
  });

  it("ce qui ne se garde pas échoue tout de suite, comme une coupure", async () => {
    m.ligne = false;
    for (const [u, init] of [["/rest/v1/invoices", { method: "POST", headers: H, body: "{}" }], ["/rest/v1/profiles?select=*", undefined], ["/rest/v1/contacts?select=*", undefined]] as const) {
      const res = await fetchAttente(S + u, init as RequestInit | undefined);
      expect(res.status, u).toBe(599);
    }
    expect(fileAttente()).toHaveLength(0);
  });

  it("relire une ligne avant de la modifier marche aussi sans réseau", async () => {
    await lireTout();
    m.ligne = false;
    const res = await fetchAttente(`${S}/rest/v1/todos?id=eq.${A}&select=text,done`);
    expect(await res.json()).toEqual([{ text: "Brief", done: false }]);
  });
});
