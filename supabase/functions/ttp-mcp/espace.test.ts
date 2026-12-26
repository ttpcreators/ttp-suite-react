import { beforeEach, describe, expect, it, vi } from "vitest";

// L'outil en entier, avec une fausse base et un faux Google : aucun compte ni alias réel.
const google = vi.hoisted(() => ({ reception: vi.fn(), envoi: vi.fn() }));
vi.mock("../_shared/google.ts", () => ({ getAccessToken: async () => "t", getServiceClient: () => null }));
vi.mock("../_shared/aliasGoogle.ts", async (orig) => ({ ...(await orig<object>()), assurerReception: google.reception, assurerEnvoi: google.envoi }));
vi.stubGlobal("Deno", { env: { get: (k: string) => (k === "AGENCY_MAIL_DOMAIN" ? "agence.test" : undefined) } });
const { ESPACE_TOOLS } = await import("./espace.ts");

type Ligne = Record<string, unknown>;
function base(o: { creators: Ligne[]; profiles?: Ligne[]; reglages?: Ligne[]; acces?: Ligne[]; profilRate?: boolean; emailPris?: boolean }) {
  const vu = { comptes: [] as Ligne[], retires: [] as string[], profils: [] as Ligne[], reglages: [] as Ligne[], liste: [] as Ligne[] };
  const profiles = o.profiles ?? [];
  const table = (nom: string) => {
    const filtres: [string, unknown][] = [];
    const lignes = () => (nom === "creators" ? o.creators : nom === "profiles" ? profiles : nom === "creator_mail_settings" ? o.reglages ?? [] : nom === "module_rows" ? [{ module: "__app_state__", a: JSON.stringify({ accessAccounts: o.acces ?? [] }) }] : [])
      .filter((l) => filtres.every(([c, v]) => nom === "module_rows" || l[c] === v));
    const q = {
      select: () => q, order: () => q, limit: () => q, in: () => q,
      eq: (c: string, v: unknown) => { filtres.push([c, v]); return q; },
      upsert: (l: Ligne) => {
        if (nom === "profiles" && o.profilRate) return Promise.resolve({ error: { message: "non" } });
        (nom === "profiles" ? vu.profils : vu.reglages).push(l);
        return Promise.resolve({ error: null });
      },
      then: (f: (r: unknown) => unknown) => Promise.resolve({ data: lignes(), count: lignes().length, error: null }).then(f),
    };
    return q;
  };
  const sb = {
    from: table,
    rpc: async (_n: string, a: { p_upsert: Ligne[] }) => { vu.liste.push(...a.p_upsert); return { error: null }; },
    auth: { admin: {
      createUser: async (c: Ligne) => { if (o.emailPris) return { data: null, error: { message: "A user with this email address has already been registered" } }; vu.comptes.push(c); return { data: { user: { id: "u1" } }, error: null }; },
      getUserById: async (id: string) => ({ data: { user: { id, email: id === "ancien" ? "ancien@exemple.com" : "lea@exemple.com" } } }),
      deleteUser: async (id: string) => { vu.retires.push(id); return { error: null }; },
    } },
  };
  return { sb: sb as never, vu };
}
const outil = (n: string) => ESPACE_TOOLS.find((t) => t.name === n)!;
const lance = (sb: never, a: Ligne) => outil("creer_espace_createur").run(sb, {} as never, a);
const LEA = { name: "LÉA EXEMPLE", status: "actif", email: "lea@exemple.com", handle: "@lea" };

beforeEach(() => {
  google.reception.mockReset().mockResolvedValue({ ok: true, neuf: true });
  google.envoi.mockReset().mockResolvedValue({ etat: "pret", detail: "" });
});

describe("creer_espace_createur", () => {
  it("crée l'accès et l'alias, sans jamais rendre le mot de passe", async () => {
    const { sb, vu } = base({ creators: [LEA] });
    const r = await lance(sb, { createur: "léa" });
    expect(r.isError).toBeFalsy();
    expect(vu.comptes).toHaveLength(1);
    expect(vu.comptes[0]).toMatchObject({ email: "lea@exemple.com", email_confirm: true });
    expect(r.text).not.toContain(String(vu.comptes[0].password));
    expect(JSON.stringify([vu.profils, vu.liste, vu.reglages])).not.toContain(String(vu.comptes[0].password));
    expect(vu.profils).toEqual([{ user_id: "u1", role: "creator", creator_name: "LÉA EXEMPLE", agency_role: "member" }]);
    expect(vu.liste).toEqual([{ email: "lea@exemple.com", role: "creator", creator: "LÉA EXEMPLE", cloud: "ok" }]);
    expect(vu.reglages[0]).toMatchObject({ creator: "LÉA EXEMPLE", alias: "leaexemple@agence.test", enabled: true });
    expect(google.envoi).toHaveBeenCalledWith("leaexemple@agence.test", "Léa Exemple");
    expect(r.text).toMatch(/Accès créé/);
    expect(r.text).toMatch(/Mot de passe oublié/);
  });

  it("relancé : ne touche ni au compte ni à l'alias existants", async () => {
    const { sb, vu } = base({ creators: [LEA], profiles: [{ user_id: "u0", role: "creator", creator_name: "LÉA EXEMPLE" }], reglages: [{ creator: "LÉA EXEMPLE", alias: "lea@agence.test", enabled: false }] });
    google.reception.mockResolvedValue({ ok: true, neuf: false });
    const r = await lance(sb, { createur: "Léa Exemple" });
    expect(vu).toEqual({ comptes: [], retires: [], profils: [], reglages: [], liste: [] });
    expect(google.reception).toHaveBeenCalledWith("lea@agence.test");
    expect(r.text).toMatch(/déjà créé avec lea@exemple\.com \(rien changé\)\.\n/);
  });

  it("le compte d'un ancien créateur du même nom : dit son adresse et prévient", async () => {
    const { sb, vu } = base({ creators: [LEA], profiles: [{ user_id: "ancien", role: "creator", creator_name: "LÉA EXEMPLE" }] });
    const r = await lance(sb, { createur: "Léa Exemple", faire: "acces" });
    expect(r.text).toMatch(/déjà créé avec ancien@exemple\.com \(rien changé\)\. ⚠ Ce n'est pas l'adresse de sa fiche/);
    expect(vu.comptes).toHaveLength(0);
  });

  it("un autre alias que celui qu'il a déjà : refusé, Google n'est pas appelé", async () => {
    const { sb } = base({ creators: [LEA], reglages: [{ creator: "LÉA EXEMPLE", alias: "lea@agence.test", enabled: true }] });
    const r = await lance(sb, { createur: "Léa Exemple", faire: "alias", alias: "leaexemple" });
    expect(r.isError).toBe(true);
    expect(google.reception).not.toHaveBeenCalled();
  });

  it("sans email : pas de compte, mais l'alias se crée", async () => {
    const { sb, vu } = base({ creators: [{ ...LEA, email: null }] });
    const r = await lance(sb, { createur: "Léa Exemple" });
    expect(vu.comptes).toHaveLength(0);
    expect(r.text).toMatch(/Accès PAS créé : sa fiche n'a pas d'email/);
    expect(r.text).toMatch(/✓ Alias/);
  });

  it("Google refuse : l'alias n'est pas rangé dans l'app (les mails rebondiraient)", async () => {
    google.reception.mockResolvedValue({ ok: false, raison: "droit", detail: "" });
    const { sb, vu } = base({ creators: [LEA] });
    const r = await lance(sb, { createur: "Léa Exemple", faire: "alias" });
    expect(r.isError).toBe(true);
    expect(vu.reglages).toHaveLength(0);
    expect(r.text).toMatch(/étape 2/);
  });

  it("profil refusé par la base : le compte à moitié créé est retiré", async () => {
    const { sb, vu } = base({ creators: [LEA], profilRate: true });
    const r = await lance(sb, { createur: "Léa Exemple", faire: "acces" });
    expect(r.isError).toBe(true);
    expect(vu.retires).toEqual(["u1"]);
    expect(vu.liste).toHaveLength(0);
  });

  it("email déjà utilisé, créateur inactif ou inconnu : rien n'est créé", async () => {
    const pris = base({ creators: [LEA], emailPris: true });
    expect((await lance(pris.sb, { createur: "Léa Exemple", faire: "acces" })).text).toMatch(/a déjà un compte/);
    const parti = base({ creators: [{ ...LEA, status: "inactif" }] });
    expect((await lance(parti.sb, { createur: "Léa Exemple" })).isError).toBe(true);
    expect((await lance(parti.sb, { createur: "Zoé Inconnue" })).isError).toBe(true);
    expect([...pris.vu.profils, ...parti.vu.comptes]).toHaveLength(0);
    expect(google.reception).not.toHaveBeenCalled();
  });

  it("espaces_createurs : ce qui manque, sans rien créer", async () => {
    const { sb, vu } = base({ creators: [LEA, { ...LEA, name: "Zoé Exemple", email: "" }, { ...LEA, name: "Parti", status: "inactif" }], profiles: [{ role: "creator", creator_name: "LÉA EXEMPLE" }], reglages: [{ creator: "LÉA EXEMPLE", alias: "lea@agence.test" }] });
    const r = await outil("espaces_createurs").run(sb, {} as never, {});
    expect(r.text).toContain("Zoé Exemple : il manque accès (email perso absent de sa fiche) et alias");
    expect(r.text).not.toMatch(/Léa|Parti/);
    expect(vu.comptes).toHaveLength(0);
  });
});
