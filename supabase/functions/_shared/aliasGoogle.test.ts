import { describe, expect, it, vi } from "vitest";

// google.ts charge Supabase par une adresse https, que Node refuse : rien n'en sert ici.
vi.mock("./google.ts", () => ({ getAccessToken: async () => "t", getServiceClient: () => null }));
const { DROIT_ALIAS, DROIT_ENVOI, assurerEnvoi, assurerReception, phraseReception, raisonGoogle } = await import("./aliasGoogle.ts");

type Rep = [number, unknown];
/** Un faux Google : rend les réponses dans l'ordre et garde les appels. */
function google(reponses: Rep[], jeton: (droit: string, sujet?: string) => Promise<string> = async () => "t") {
  const appels: { url: string; methode: string; corps: unknown }[] = [];
  return {
    appels,
    jetons: vi.fn(jeton),
    deps() {
      return {
        boite: "talent@agence.test", admin: "admin@agence.test", jeton: this.jetons,
        appel: async (url: string, init?: RequestInit) => {
          appels.push({ url, methode: init?.method ?? "GET", corps: init?.body ? JSON.parse(String(init.body)) : null });
          const [status, corps] = reponses.shift() ?? [500, {}];
          return new Response(JSON.stringify(corps), { status });
        },
      };
    },
  };
}
const refus = (code: number, message: string, reason = "forbidden"): Rep => [code, { error: { code, message, errors: [{ reason }] } }];
const LEA = "leaexemple@agence.test";

describe("aliasGoogle : recevoir", () => {
  it("crée l'alias sur talent@, au nom de l'administrateur, avec le seul droit des alias", async () => {
    const g = google([[200, { aliases: [{ alias: "autre@agence.test" }] }], [201, { alias: LEA }]]);
    expect(await assurerReception(LEA, g.deps())).toEqual({ ok: true, neuf: true });
    expect(g.jetons.mock.calls).toEqual([[DROIT_ALIAS, "admin@agence.test"]]);
    expect(g.appels[1]).toEqual({ url: "https://admin.googleapis.com/admin/directory/v1/users/talent%40agence.test/aliases", methode: "POST", corps: { alias: LEA } });
  });
  it("déjà là : rien n'est créé", async () => {
    const g = google([[200, { aliases: [{ alias: "LeaExemple@agence.test" }] }]]);
    expect(await assurerReception(LEA, g.deps())).toEqual({ ok: true, neuf: false });
    expect(g.appels).toHaveLength(1);
  });
  it("30 alias : s'arrête avant de demander", async () => {
    const g = google([[200, { aliases: Array.from({ length: 30 }, (_, i) => ({ alias: `a${i}@agence.test` })) }]]);
    expect(await assurerReception(LEA, g.deps())).toMatchObject({ ok: false, raison: "plein" });
    expect(g.appels).toHaveLength(1);
  });
  it("adresse prise ailleurs, droit absent, administrateur absent, API éteinte : chacun son nom", async () => {
    expect(await assurerReception(LEA, google([[200, {}], refus(409, "Entity already exists.", "duplicate")]).deps())).toMatchObject({ raison: "pris" });
    expect(await assurerReception(LEA, google([], async () => { throw new Error("talent_droit_manquant"); }).deps())).toMatchObject({ raison: "droit" });
    expect(await assurerReception(LEA, google([refus(403, "Not Authorized to access this resource/api")]).deps())).toMatchObject({ raison: "admin" });
    expect(await assurerReception(LEA, google([refus(403, "Admin SDK API has not been used in project 1 before or it is disabled.", "accessNotConfigured")]).deps())).toMatchObject({ raison: "api" });
  });
  it("chaque refus dit le geste à faire", () => {
    for (const [r, mot] of [["droit", "étape 2"], ["admin", "étape 3"], ["api", "étape 1"], ["pris", "déjà utilisé"], ["plein", "30"], ["erreur", "réessaie"]] as const) expect(phraseReception(r, LEA, "")).toContain(mot);
    expect(raisonGoogle(429, { error: { message: "Quota exceeded" } })).toBe("erreur");
    expect(raisonGoogle(500, null)).toBe("erreur");
  });
});

describe("aliasGoogle : écrire en son nom", () => {
  it("déjà réglé : rien n'est créé, et le droit de partage n'est pas demandé", async () => {
    const g = google([[200, { sendAs: [{ sendAsEmail: LEA, verificationStatus: "accepted" }] }]]);
    expect((await assurerEnvoi(LEA, "Léa Exemple", g.deps())).etat).toBe("pret");
    expect(g.jetons.mock.calls.flat()).not.toContain(DROIT_ENVOI);
  });
  it("absent : ajouté dans talent@ avec son nom", async () => {
    const g = google([[200, { sendAs: [{ sendAsEmail: "talent@agence.test", isPrimary: true }] }], [200, { sendAsEmail: LEA, verificationStatus: "accepted" }]]);
    expect((await assurerEnvoi(LEA, "Léa Exemple", g.deps())).etat).toBe("pret");
    expect(g.appels[1].corps).toEqual({ sendAsEmail: LEA, displayName: "Léa Exemple", treatAsAlias: true });
  });
  it("en attente chez Google, droit absent, alias trop neuf", async () => {
    expect((await assurerEnvoi(LEA, "L", google([[200, {}], [200, { sendAsEmail: LEA, verificationStatus: "pending" }]]).deps())).etat).toBe("attente");
    const sansDroit = google([[200, {}]], async (d) => { if (d === DROIT_ENVOI) throw new Error("talent_droit_manquant"); return "t"; });
    expect((await assurerEnvoi(LEA, "L", sansDroit.deps())).etat).toBe("droit");
    expect((await assurerEnvoi(LEA, "L", google([[200, {}], refus(400, "Invalid sendAs", "invalidArgument"), [200, {}]]).deps())).etat).toBe("a_finir");
  });
});
