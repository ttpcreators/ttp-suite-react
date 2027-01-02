import { beforeEach, describe, expect, it, vi } from "vitest";
import { creerRelais, ENTETE_RELAIS } from "./relais.ts";

const URL_FN = "https://base.test/functions/v1/ttp-mcp";
const CORS = { "Access-Control-Allow-Origin": "*" };
const appel = (nom: string, id: unknown = 7) => JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name: nom, arguments: {} } });
const requete = (entetes: Record<string, string> = {}) => new Request(URL_FN, { method: "POST", headers: { Authorization: "Bearer ttp_at_essai", "Content-Type": "application/json", "User-Agent": "client", ...entetes }, body: "{}" });
let heure = 0;
const monter = (reponse: () => Promise<Response>, region: string | undefined = "us-east-1") => {
  const aller = vi.fn((_u: unknown, _i?: RequestInit) => reponse());
  return { aller, relayer: creerRelais({ url: URL_FN, region, ecrit: (o) => o === "creer_brouillon_mail", entetes: CORS, aller: aller as unknown as typeof fetch, maintenant: () => heure }) };
};
const bon = async () => new Response(`{"ok":1}`, { status: 200, headers: { "Content-Type": "application/json", "Content-Length": "8", "sb-request-id": "x" } });
const panne = (status: number, code?: string) => async () => new Response("non", { status, headers: code ? { "sb-error-code": code } : {} });
/** Londres a répondu « 200 », puis la liaison casse au milieu de sa réponse. */
const coupeeAuMilieu = async () => new Response(new ReadableStream({
  start: (c) => c.enqueue(new TextEncoder().encode(`{"jsonrpc":`)),
  pull: (c) => c.error(new TypeError("error reading a body from connection")),
}), { status: 200 });
const casse = (message: string, name = "TypeError", cause?: unknown) => async () => { throw Object.assign(new Error(message), { name, cause }); };

beforeEach(() => {
  heure = 1_000;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("relais vers Londres (2 janvier 2027)", () => {
  it("depuis les États-Unis : le même appel, à la même fonction, près de la base", async () => {
    const { aller, relayer } = monter(bon);
    const r = await relayer(requete({ "mcp-protocol-version": "2025-06-18" }), appel("contacts"));
    expect(await r!.text()).toBe(`{"ok":1}`);
    const [url, init] = aller.mock.calls[0];
    expect(url).toBe(URL_FN);
    // En flux : le moteur ne peut pas renvoyer l'appel de lui-même.
    expect(init!.body).toBeInstanceOf(ReadableStream);
    expect(await new Response(init!.body).text()).toBe(appel("contacts"));
    expect(init!.headers).toEqual({ "x-region": "eu-west-2", [ENTETE_RELAIS]: "1", authorization: "Bearer ttp_at_essai", "content-type": "application/json", "mcp-protocol-version": "2025-06-18" });
    expect(Object.fromEntries(r!.headers)).toEqual({ "access-control-allow-origin": "*", "content-type": "application/json" });
  });
  it("depuis l'Europe, en local, ou déjà relayé : l'appel se fait sur place", async () => {
    for (const region of ["eu-central-2", "eu-west-2", undefined]) {
      const { aller, relayer } = monter(bon, region ?? "");
      expect(await relayer(requete(), appel("contacts"))).toBeNull();
      expect(aller).not.toHaveBeenCalled();
    }
    const { aller, relayer } = monter(bon);
    expect(await relayer(requete({ [ENTETE_RELAIS]: "1" }), appel("contacts"))).toBeNull();
    expect(aller).not.toHaveBeenCalled();
  });
  it("connexion refusée par Londres : Claude reçoit le 401 et l'adresse où se reconnecter", async () => {
    const { relayer } = monter(async () => new Response("{}", { status: 401, headers: { "WWW-Authenticate": "Bearer resource_metadata=x", "Content-Type": "application/json" } }));
    const r = await relayer(requete(), appel("contacts"));
    expect(r!.status).toBe(401);
    expect(r!.headers.get("WWW-Authenticate")).toBe("Bearer resource_metadata=x");
  });
  it("Londres n'a pas démarré : l'appel se fait sur place, même s'il écrit", async () => {
    for (const reponse of [panne(503, "BOOT_ERROR"), panne(404, "NOT_FOUND"), panne(411), panne(429), casse("trop d'appels", "RateLimitError"), casse("error sending request: client error (Connect): dns error"), casse("fetch failed", "TypeError", new Error("error sending request for url (…): client error (Connect): tcp connect error"))]) {
      const { relayer } = monter(reponse);
      expect(await relayer(requete(), appel("creer_brouillon_mail"))).toBeNull();
    }
  });
  it("coupé en route : une lecture se refait, une écriture jamais", async () => {
    for (const reponse of [casse("connection closed before message completed"), panne(502), panne(503, "AUTRE_CODE"), coupeeAuMilieu]) {
      expect(await monter(reponse).relayer(requete(), appel("contacts"))).toBeNull();
      const r = await monter(reponse).relayer(requete(), appel("creer_brouillon_mail"));
      const m = await r!.json();
      expect(r!.status).toBe(200);
      expect(m.id).toBe(7);
      expect(m.result.isError).toBe(true);
      expect(m.result.content[0].text).toMatch(/vérifie avant de le refaire/);
    }
  });
  it("un lot coupé qui écrit : une réponse par message, aucune pour une notification", async () => {
    const lot = `[${appel("contacts", 1)},${appel("creer_brouillon_mail", 2)},{"jsonrpc":"2.0","method":"notifications/x"}]`;
    const r = await monter(panne(502)).relayer(requete(), lot);
    expect((await r!.json()).map((m: { id: number }) => m.id)).toEqual([1, 2]);
  });
  it("la fonction a planté là-bas : sa réponse est rendue telle quelle, rien n'est refait", async () => {
    for (const code of ["EDGE_FUNCTION_ERROR", "WORKER_LIMIT", "IDLE_TIMEOUT"]) {
      const r = await monter(panne(546, code)).relayer(requete(), appel("contacts"));
      expect(r!.status).toBe(546);
    }
  });
  it("après une panne, une minute sur place, puis un nouvel essai", async () => {
    let ok = false;
    const { aller, relayer } = monter(async () => (ok ? bon() : panne(503, "BOOT_ERROR")()));
    await relayer(requete(), appel("contacts"));
    ok = true;
    heure += 59_000;
    expect(await relayer(requete(), appel("contacts"))).toBeNull();
    expect(aller).toHaveBeenCalledTimes(1);
    heure += 2_000;
    expect((await relayer(requete(), appel("contacts")))!.status).toBe(200);
  });
});
