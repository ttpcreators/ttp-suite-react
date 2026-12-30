import { describe, expect, it } from "vitest";
import { DEDUPE_MS, IOS_GAP_MS, PATTERNS, createHaptics, enSaisie, haptic, navTarget, type HapticEnv } from "./haptics";

function env(over: Partial<HapticEnv> = {}) {
  const log: unknown[] = [];
  let t = 1000;
  const later: [() => void, number][] = [];
  const e: HapticEnv = {
    touch: true,
    ios: false,
    vibrate: (p) => log.push(p),
    tick: () => log.push("tic"),
    enabled: () => true,
    now: () => t,
    later: (fn, ms) => later.push([fn, ms]),
    ...over,
  };
  return { e, log, later, avance: (ms: number) => (t += ms) };
}

describe("haptics", () => {
  it("Android : motif selon l'action", () => {
    const { e, log, avance } = env();
    const h = createHaptics(e);
    h("succes");
    avance(500);
    h("retrait");
    avance(500);
    h("erreur");
    expect(log).toEqual([PATTERNS.succes, PATTERNS.retrait, PATTERNS.erreur]);
    expect(PATTERNS.erreur).toEqual([14, 70, 14]);
  });

  it("iPhone : un tic, et un double tic pour une erreur", () => {
    const { e, log, later, avance } = env({ ios: true, vibrate: undefined });
    const h = createHaptics(e);
    expect(h("succes")).toBe(true);
    expect(log).toEqual(["tic"]);
    avance(500);
    h("erreur");
    expect(log).toEqual(["tic", "tic"]);
    expect(later).toHaveLength(1);
    expect(later[0][1]).toBe(IOS_GAP_MS);
    later[0][0]();
    expect(log).toEqual(["tic", "tic", "tic"]);
  });

  it("deux actions collées : un seul tic", () => {
    const { e, log, avance } = env();
    const h = createHaptics(e);
    h("succes");
    avance(DEDUPE_MS - 1);
    expect(h("succes")).toBe(false);
    avance(2);
    expect(h("succes")).toBe(true);
    expect(log).toHaveLength(2);
  });

  it("app iPhone : la vibration d'iOS par son nom ; le toucher ne cache pas le résultat", () => {
    const noms: string[] = [];
    const { e, log, avance } = env({ ios: true, natif: (k: string) => noms.push(k) });
    const h = createHaptics(e);
    expect(h("touche")).toBe(true);
    avance(60);
    expect(h("touche")).toBe(false);
    expect(h("erreur")).toBe(true);
    avance(60);
    expect(h("touche")).toBe(false);
    expect(noms).toEqual(["touche", "erreur"]);
    expect(log).toEqual([]);
  });

  it("site web : pas de tic pour chaque bouton", () => {
    const { e, log } = env();
    expect(createHaptics(e)("touche")).toBe(false);
    expect(log).toEqual([]);
  });

  it("rien à la souris, ni quand c'est coupé", () => {
    const a = env({ touch: false });
    createHaptics(a.e)("succes");
    expect(a.log).toEqual([]);
    const b = env({ enabled: () => false });
    createHaptics(b.e)("erreur");
    expect(b.log).toEqual([]);
  });

  it("une panne du téléphone ne casse pas l'action", () => {
    const { e } = env({ vibrate: () => { throw new Error("x"); } });
    expect(createHaptics(e)("succes")).toBe(false);
  });

  it("pendant la saisie : reconnu, pour ne pas fermer le clavier", () => {
    const faux = (oui: boolean) => ({ matches: () => oui }) as unknown as Element;
    expect(enSaisie(faux(true))).toBe(true);
    expect(enSaisie(faux(false))).toBe(false);
    expect(enSaisie(null)).toBe(false);
  });

  it("hors navigateur : sans effet", () => {
    expect(() => haptic("succes")).not.toThrow();
  });
});

describe("navTarget (changement de page ou d'onglet)", () => {
  // Faux élément : juste ce que navTarget lit.
  const el = (attrs: Record<string, string>, match = true) => {
    const node = {
      getAttribute: (k: string) => attrs[k] ?? null,
      hasAttribute: (k: string) => k in attrs,
      closest: () => (match ? node : null),
    };
    return node as unknown as Element;
  };
  it("un onglet ou un bouton du menu : oui", () => {
    expect(navTarget(el({ role: "tab", "aria-selected": "false" }))).not.toBeNull();
    expect(navTarget(el({}))).not.toBeNull();
  });
  it("déjà la page ou l'onglet affiché, ou désactivé : non", () => {
    expect(navTarget(el({ "aria-current": "page" }))).toBeNull();
    expect(navTarget(el({ "aria-selected": "true" }))).toBeNull();
    expect(navTarget(el({ disabled: "" }))).toBeNull();
    expect(navTarget(el({ "aria-disabled": "true" }))).toBeNull();
  });
  it("hors navigation : non", () => {
    expect(navTarget(el({}, false))).toBeNull();
    expect(navTarget(null)).toBeNull();
  });
  it("motif léger sur Android", () => {
    expect(PATTERNS.nav).toBe(8);
  });
});
