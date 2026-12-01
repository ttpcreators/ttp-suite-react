import { describe, expect, it } from "vitest";
import { codeExigeHorsLigne, compteHorsLigne, jetonExpire, lireSessionGardee, requeteBloquee } from "./sessionHorsLigne";

const UID = "0b6a2f4e-1c3d-4e5f-8a9b-0c1d2e3f4a5b";
const AUTRE = "9f8e7d6c-5b4a-4321-8fed-cba987654321";
const NOW = Date.UTC(2026, 11, 1, 9, 0) / 1000;

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const jwt = (claims: object) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}.signature`;
const gardee = (over: Record<string, unknown> = {}, claims: Record<string, unknown> = {}) =>
  JSON.stringify({
    access_token: jwt({ sub: UID, aal: "aal1", exp: NOW - 3600, ...claims }),
    refresh_token: "jeton-de-rafraichissement",
    expires_at: NOW - 3600,
    user: { id: UID },
    ...over,
  });

describe("lireSessionGardee", () => {
  it("lit le compte, le niveau du jeton et sa fin", () => {
    expect(lireSessionGardee(gardee())).toEqual({ uid: UID, aal: "aal1", doubleAuth: false, expiresAt: (NOW - 3600) * 1000 });
  });

  it("repère un facteur de double authentification vérifié", () => {
    expect(lireSessionGardee(gardee({ user: { id: UID, factors: [{ status: "verified" }] } }))?.doubleAuth).toBe(true);
    expect(lireSessionGardee(gardee({ user: { id: UID, factors: [{ status: "unverified" }] } }))?.doubleAuth).toBe(false);
  });

  it("refuse ce qui ne permet pas de retrouver la session", () => {
    expect(lireSessionGardee(null)).toBeNull();
    expect(lireSessionGardee("pas du json")).toBeNull();
    expect(lireSessionGardee(gardee({ refresh_token: "" }))).toBeNull();
    expect(lireSessionGardee(gardee({ access_token: "illisible" }))).toBeNull();
    expect(lireSessionGardee(gardee({ user: { id: "pas-un-uuid" } }))).toBeNull();
  });

  it("refuse un jeton qui n'est pas celui du compte noté", () => {
    expect(lireSessionGardee(gardee({}, { sub: AUTRE }))).toBeNull();
  });
});

describe("codeExigeHorsLigne", () => {
  it("laisse passer un compte sans double authentification, ou dont le code a été tapé", () => {
    expect(codeExigeHorsLigne({ uid: UID, aal: "aal1", doubleAuth: false, expiresAt: 0 })).toBe(false);
    expect(codeExigeHorsLigne({ uid: UID, aal: "aal2", doubleAuth: true, expiresAt: 0 })).toBe(false);
  });

  it("bloque une session sans code alors que le compte en a un, ou un niveau illisible", () => {
    expect(codeExigeHorsLigne({ uid: UID, aal: "aal1", doubleAuth: true, expiresAt: 0 })).toBe(true);
    expect(codeExigeHorsLigne({ uid: UID, aal: null, doubleAuth: false, expiresAt: 0 })).toBe(true);
  });
});

describe("jetonExpire", () => {
  const s = lireSessionGardee(gardee())!;
  it("vrai après la fin du jeton et dans les deux minutes qui la précèdent", () => {
    expect(jetonExpire(s, NOW * 1000)).toBe(true);
    expect(jetonExpire({ ...s, expiresAt: NOW * 1000 + 60_000 }, NOW * 1000)).toBe(true);
  });
  it("faux pour un jeton encore valable (le chemin habituel suffit)", () => {
    expect(jetonExpire({ ...s, expiresAt: NOW * 1000 + 30 * 60_000 }, NOW * 1000)).toBe(false);
  });
});

describe("compteHorsLigne", () => {
  const s = lireSessionGardee(gardee());
  it("ouvre le compte seulement s'il a retenu son rôle agence sur l'appareil", () => {
    expect(compteHorsLigne(s, { role: "agency" })).toBe(UID);
    expect(compteHorsLigne(s, null)).toBeNull();
    expect(compteHorsLigne(s, { role: "creator" })).toBeNull();
    expect(compteHorsLigne(null, { role: "agency" })).toBeNull();
  });
  it("jamais quand un code de double authentification est attendu", () => {
    expect(compteHorsLigne({ ...s!, doubleAuth: true }, { role: "agency" })).toBeNull();
  });
});

describe("requeteBloquee", () => {
  const base = "https://projet.supabase.co";
  it("coupe données, fichiers et fonctions en mode lecture, jamais Supabase Auth", () => {
    expect(requeteBloquee(`${base}/rest/v1/todos?select=*`, true)).toBe(true);
    expect(requeteBloquee(`${base}/functions/v1/daily-digest`, true)).toBe(true);
    expect(requeteBloquee(`${base}/storage/v1/object/x`, true)).toBe(true);
    expect(requeteBloquee(`${base}/auth/v1/token?grant_type=refresh_token`, true)).toBe(false);
  });
  it("laisse tout passer hors du mode lecture", () => {
    expect(requeteBloquee(`${base}/rest/v1/todos`, false)).toBe(false);
  });
});
