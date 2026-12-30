// @vitest-environment node
// Les relances de la file et les exclusivités : le parcours de kitGarde.ts, sans réseau ni base.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({ panne: false }));
vi.mock("../_shared/appState.ts", () => ({
  readAppState: async () => {
    if (etat.panne) throw new Error("panne");
    return { exclusivites: [{ id: "e", creator: "Zoé Exemple", brand: "Alpha", scope: "sport", competitors: ["Lumio"], start: "2026-12-01", end: "2026-12-31", points: [], source: "manuel", createdAt: 0 }] };
  },
}));

type Sb = Parameters<typeof import("./kitGarde.ts").verifierBrouillon>[0];
const reponse = (data: unknown[]) => {
  const q: Record<string, unknown> & PromiseLike<unknown> = { then: (ok, ko) => Promise.resolve({ data, error: null }).then(ok, ko) };
  for (const k of ["select", "or", "limit", "order"]) q[k] = () => q;
  return q;
};
const sb = { from: (t: string) => reponse(t === "creators" ? [{ name: "Zoé Exemple", handle: "@zoe.exemple", email: "zoe@perso.test" }] : []) } as unknown as Sb;
const relance = { from: "", to: "contact@lumio.fr", cc: "", bcc: "", subject: "Re: Reprise : Zoé et Lumio", text: "Une autre idée.", files: [], reponse: true, kit: "" };
const mail = { a: ["contact@lumio.fr"], copies: [], objet: relance.subject, texte: relance.text, reponse: true, pieces: [] };

describe("une relance qui casserait une exclusivité", () => {
  beforeEach(() => {
    vi.stubGlobal("Deno", { env: { get: () => undefined } });
    vi.useFakeTimers({ now: new Date("2026-12-28T09:00:00Z") });
    vi.spyOn(console, "error").mockImplementation(() => {});
    etat.panne = false;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("ne part pas de la file, même quand elle ne cite que le prénom", async () => {
    const { verifierBrouillon } = await import("./kitGarde.ts");
    expect(await verifierBrouillon(sb, undefined, true)(relance)).toContain("Rien n'est envoyé : exclusivité en cours");
    expect(await verifierBrouillon(sb, undefined, true)({ ...relance, to: "contact@autre-marque.fr" })).toBeNull();
  });
  it("hors de la file, une réponse passe avec une remarque ; un premier mail est refusé", async () => {
    const { verifierBrouillon, verifierKitsDuMail } = await import("./kitGarde.ts");
    expect(await verifierBrouillon(sb)(relance)).toBeNull();
    const v = await verifierKitsDuMail(sb, mail);
    expect(v.refus).toBeNull();
    expect(v.note).toContain("ne propose pas ce créateur");
    expect((await verifierKitsDuMail(sb, { ...mail, reponse: false })).refus).toContain("Rien n'est préparé");
  });
  it("registre illisible : la file réessaie plus tard, une réponse n'est jamais retenue", async () => {
    const { verifierBrouillon, verifierKitsDuMail } = await import("./kitGarde.ts");
    etat.panne = true;
    await expect(verifierBrouillon(sb, undefined, true)(relance)).rejects.toThrow("illisible");
    expect((await verifierKitsDuMail(sb, mail)).refus).toBeNull();
  });
});

describe("un créateur en copie d'un mail qui ne le concerne pas", () => {
  const ZOE = { name: "Zoé Exemple", handle: "@zoe.exemple", email: "zoe@perso.test" };
  const HUGO = { name: "Hugo Modèle", handle: "@hugo.modele", email: "hugo@perso.test", email_pro: null };
  const base = (alias: unknown[] | null) => ({
    from: (t: string) => t === "creator_mail_settings" && !alias
      ? { select: () => Promise.resolve({ data: null, error: { message: "panne" } }) }
      : reponse(t === "creators" ? [ZOE, HUGO] : t === "creator_mail_settings" ? alias! : []),
  }) as unknown as Sb;
  const alias = [{ creator: "Hugo Modèle", alias: "hugo@agence.test", aliases: ["hugo.pro@agence.test"], enabled: true }];
  const m = { a: ["contact@marque.test"], copies: ["hugo@agence.test"], objet: "Une idée pour vous", texte: "Je vous présente Zoé (@zoe.exemple).", reponse: true, pieces: [] };
  const brouillon = { from: "", to: "contact@marque.test", cc: "", bcc: "hugo@agence.test", subject: m.objet, text: m.texte, files: [], reponse: true, kit: "" };
  beforeEach(() => {
    vi.stubGlobal("Deno", { env: { get: () => undefined } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    etat.panne = false;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("refusé par son alias, à la préparation, à l'envoi à la main et dans la file, même en réponse", async () => {
    const { verifierBrouillon, verifierKitsDuMail } = await import("./kitGarde.ts");
    const sb2 = base(alias);
    expect((await verifierKitsDuMail(sb2, m)).refus).toContain("Hugo Modèle (hugo@agence.test) est en copie d'un mail qui concerne Zoé Exemple");
    expect((await verifierKitsDuMail(sb2, { ...m, copies: ["hugo.pro@agence.test"] })).refus).toContain("Hugo Modèle");
    expect(await verifierBrouillon(sb2)(brouillon)).toContain("Rien n'est envoyé : Hugo Modèle");
    expect(await verifierBrouillon(sb2, undefined, true)(brouillon)).toContain("Rien n'est envoyé : Hugo Modèle");
  });
  it("accepté quand le mail le concerne, le cite avec d'autres, ou quand la copie est la bonne", async () => {
    const { verifierBrouillon, verifierKitsDuMail } = await import("./kitGarde.ts");
    const sb2 = base(alias);
    expect((await verifierKitsDuMail(sb2, { ...m, texte: "Voici la vidéo finale.", concerne: "Hugo Modèle" })).refus).toBeNull();
    expect(await verifierBrouillon(sb2)({ ...brouillon, text: "Zoé et Hugo ensemble." })).toBeNull();
    expect(await verifierBrouillon(sb2)({ ...brouillon, bcc: "zoe@perso.test" })).toBeNull();
    expect(await verifierBrouillon(sb2)({ ...brouillon, bcc: "associe@exemple.test" })).toBeNull();
  });
  it("adresses illisibles : rien ne part, la file réessaie plus tard", async () => {
    const { verifierBrouillon } = await import("./kitGarde.ts");
    expect(await verifierBrouillon(base(null))(brouillon)).toContain("Vérification des copies impossible");
    await expect(verifierBrouillon(base(null), undefined, true)(brouillon)).rejects.toThrow("illisibles");
  });
});
