import { beforeEach, describe, expect, it, vi } from "vitest";

// Les deux outils en entier, avec une fausse base, un faux Gmail et un faux registre : rien de réel.
const gmail = vi.hoisted(() => ({ searchThreads: vi.fn(), readThreadMessages: vi.fn() }));
vi.mock("../_shared/google.ts", () => ({ getAccessToken: async () => "t", getServiceClient: () => null }));
vi.mock("./gmail.ts", () => ({ PARTOUT: "partout", ...gmail }));
vi.stubGlobal("Deno", { env: { get: (k: string) => (k === "AGENCY_MAIL_DOMAIN" ? "agence.test" : undefined) } });
const registre = vi.fn();
vi.stubGlobal("fetch", registre);
const { FICHE_TOOLS } = await import("./fiche.ts");

type Ligne = Record<string, unknown>;
const SIREN = "100000009";
const AGENCE = "100000017";
const VIDE = { phone: "", email: "", address: "", siren: "", birth: "", ville: "", instagram: "", tiktok: "" };
const LEA = { id: "11111111-1111-4111-8111-111111111111", name: "LÉA EXEMPLE", status: "actif", handle: "@lea", ...VIDE, phone: "06 11 22 33 44", email: "lea@exemple.com", instagram: "@lea", tiktok: "@lea" };

function base(o: { creators?: Ligne[]; etat?: Ligne; memoire?: Ligne[]; pool?: Ligne[]; boites?: Ligne[]; refus?: string }) {
  const ecrits: { patch: Ligne; id: unknown }[] = [];
  const table = (nom: string) => {
    let patch: Ligne | null = null;
    const lignes = () => ({
      creators: o.creators ?? [LEA], memoire_createurs: o.memoire ?? [], creator_pool: o.pool ?? [], creator_mail_boxes: o.boites ?? [],
      module_rows: [{ module: "__app_state__", a: JSON.stringify(o.etat ?? {}) }],
    } as Record<string, Ligne[]>)[nom] ?? [];
    const q: Ligne = {
      update: (p: Ligne) => { patch = p; return q; },
      eq: (_c: string, v: unknown) => { if (patch) { if (!o.refus) ecrits.push({ patch, id: v }); return Promise.resolve({ error: o.refus ? { message: o.refus } : null }); } return q; },
      then: (f: (r: unknown) => unknown) => Promise.resolve({ data: lignes(), error: null }).then(f),
    };
    for (const m of ["select", "order", "limit", "in", "ilike"]) q[m] = () => q;
    return q;
  };
  return { sb: { from: table, schema: () => ({ from: table }) } as never, ecrits };
}
const lance = (nom: string, sb: never, a: Ligne) => FICHE_TOOLS.find((t) => t.name === nom)!.run(sb, {} as never, a);
const contrat = (cf: Ligne, creator = "LÉA EXEMPLE") => ({ id: "c1", creator, title: "Contrat", variante: "exclusif", createdAt: "2026-11-03T10:00:00Z", config: cf });
const mail = (from: string, text: string) => ({ id: "m", from, to: "", cc: "", date: "", ts: Date.parse("2026-12-12T10:00:00Z"), text, files: [], sent: false, auto: false });
const entreprise = (o: Ligne = {}) => ({ siren: SIREN, nom_complet: "LEA EXEMPLE", etat_administratif: "A", siege: { code_postal: "69003", adresse: "12 RUE DES LILAS 69003 LYON" }, dirigeants: [{ nom: "EXEMPLE", prenoms: "LEA", date_de_naissance: "1998-04" }], ...o });
const repond = (...results: Ligne[]) => registre.mockResolvedValue({ ok: true, json: async () => ({ results, total_pages: 1 }) });
const appelDe = (t: string) => JSON.parse(t.split("\n").find((l) => l.startsWith("{"))!);

beforeEach(() => {
  gmail.searchThreads.mockReset().mockResolvedValue({ threads: [], errors: [] });
  gmail.readThreadMessages.mockReset();
  registre.mockReset();
  repond();
});

describe("infos_createur", () => {
  it("contrat, mail et registre : une seule carte, prête, avec les sources", async () => {
    const { sb, ecrits } = base({ etat: { contractHistory: [contrat({ talentNom: "Léa Exemple", talentAdresse: "12 rue des Lilas, 69003 Lyon", talentDateNaissance: "1998-04-03", talentSiret: "" })] } });
    repond(entreprise());
    const r = await lance("infos_createur", sb, { createur: "léa" });
    expect(r.isError).toBeFalsy();
    expect(appelDe(r.text)).toEqual({ nom: "completer_fiche", arguments: {
      createur: "Léa Exemple", adresse: "12 rue des Lilas, 69003 Lyon", siren: SIREN, naissance: "1998-04-03", ville: "Lyon",
      sources: expect.stringMatching(/SIREN : registre officiel \(même nom, né\(e\) le même mois.*\)/),
    } });
    expect(r.text).toContain("contrat du 03/11/2026");
    expect(ecrits).toEqual([]);
  });

  it("le registre ne reçoit que le nom : ni naissance, ni adresse, ni téléphone", async () => {
    const { sb } = base({ creators: [{ ...LEA, birth: "1998-04-03", address: "12 rue des Lilas, 69003 Lyon" }] });
    await lance("infos_createur", sb, { createur: "Léa Exemple" });
    expect(registre).toHaveBeenCalled();
    for (const [url] of registre.mock.calls) expect(decodeURIComponent(String(url))).not.toMatch(/1998|69003|Lilas|22|exemple\.com/);
  });

  it("ses mails seulement : ce qu'écrit une marque dans le même fil ne compte pas", async () => {
    gmail.searchThreads.mockResolvedValue({ threads: [{ box: "talent", threadId: "f1" }], errors: [] });
    gmail.readThreadMessages.mockResolvedValue({ subject: "", messages: [
      mail("Marque <contact@marque.test>", "Mon adresse : 4 avenue de la Gare, 75012 Paris"),
      mail("Léa <Lea@exemple.com>", "Mon adresse : 12 rue des Lilas, 69003 Lyon"),
    ] });
    const r = await lance("infos_createur", base({}).sb, { createur: "Léa Exemple" });
    expect(r.text).toContain("adresse : 12 rue des Lilas, 69003 Lyon (son mail du 12/12/2026)");
    expect(r.text).not.toContain("75012");
    expect(gmail.searchThreads.mock.calls[0][2]).toContain('from:("lea@exemple.com")');
  });

  it("le SIREN d'une marque ou de l'agence n'est pas le sien", async () => {
    const etat = { contractSettings: { agence: { siret: `${AGENCE}00001` } } };
    const { sb } = base({ etat, memoire: [{ info: `SIRET ${AGENCE}`, cree_le: "2026-12-01" }, { info: `SIREN de la marque : ${SIREN}`, cree_le: "2026-12-01" }] });
    repond(entreprise({ nom_complet: "NOVA SAS", dirigeants: [] }));
    const r = await lance("infos_createur", sb, { createur: "Léa Exemple" });
    expect(r.text).not.toContain(AGENCE);
    expect(r.text).toContain("au nom de NOVA SAS : sûrement pas le sien");
    expect(r.text).not.toContain("completer_fiche");
  });

  it("l'email trouvé n'est jamais retenu d'office", async () => {
    const { sb } = base({ creators: [{ ...LEA, email: "" }], pool: [{ name: "Léa Exemple", handle: "@lea", email: "autre@exemple.com" }] });
    const r = await lance("infos_createur", sb, { createur: "Léa Exemple" });
    expect(r.text).toMatch(/À vérifier avec Marc[\s\S]*email perso : autre@exemple\.com \(scouting\)/);
    expect(gmail.searchThreads).not.toHaveBeenCalled(); // pas prouvée : ses mails ne sont pas lus
    expect(r.text).toContain("pas ses mails (aucune adresse connue)");
  });

  it("pas encore au roster : la carte crée la fiche", async () => {
    const { sb } = base({ creators: [], etat: { contractDrafts: [{ id: "d1", ts: 1, by: "Alfred", ctType: "repr", ctName: "Zoé Test", brand: "", note: "", externe: true, config: { talentNom: "Zoé Test", talentAdresse: "3 rue Neuve, 13001 Marseille" } }] } });
    const r = await lance("infos_createur", sb, { createur: "Zoé Test", arobase: "@zoe" });
    expect(r.text).toContain("pas encore au roster");
    expect(appelDe(r.text)).toEqual({ nom: "creer_element", arguments: { table: "creators", champs: { name: "Zoé Test", address: "3 rue Neuve, 13001 Marseille", ville: "Marseille" } } });
  });

  it("Gmail et le registre en panne : dit ce qui n'a pas été cherché", async () => {
    gmail.searchThreads.mockRejectedValue(new Error("x"));
    registre.mockRejectedValue(new Error("x"));
    const r = await lance("infos_createur", base({ creators: [{ ...LEA, birth: "1998-04-03" }] }).sb, { createur: "Léa Exemple" });
    expect(r.isError).toBeFalsy();
    expect(r.text).toContain("Gmail ne répond pas");
    expect(r.text).toContain("il ne répond pas, à relancer");
  });

  it("sans nom : la liste des fiches incomplètes, sans mail ni registre", async () => {
    const plein = { ...LEA, name: "NORA PLEINE", address: "x", siren: "x", birth: "x", ville: "x" };
    const r = await lance("infos_createur", base({ creators: [LEA, plein, { ...LEA, name: "ANCIEN", status: "inactif" }] }).sb, {});
    expect(r.text).toContain("- Léa Exemple : adresse, SIREN, date de naissance, ville");
    expect(r.text).not.toMatch(/Nora|Ancien/);
    expect(registre).not.toHaveBeenCalled();
    expect(gmail.searchThreads).not.toHaveBeenCalled();
  });
});

describe("completer_fiche", () => {
  const S = { createur: "Léa Exemple", sources: "WhatsApp du 12/12/2026" };
  it("remplit les vides, garde ce qui est déjà là", async () => {
    repond(entreprise());
    const { sb, ecrits } = base({});
    const r = await lance("completer_fiche", sb, { ...S, siren: "100 000 009", naissance: "3/4/1998", telephone: "06 99 99 99 99" });
    expect(ecrits).toEqual([{ id: LEA.id, patch: { siren: SIREN, birth: "1998-04-03" } }]);
    expect(r.text).toContain("SIREN (au registre, à son nom)");
    expect(r.text).toContain("✗ téléphone : déjà rempli, pas changé");
    expect(r.text).toContain("Il manque encore : adresse, ville.");
  });
  it.each([
    ["fermé", entreprise({ etat_administratif: "C" }), /FERMÉ/],
    ["d'un autre", entreprise({ nom_complet: "NOVA SAS", dirigeants: [] }), /au nom de NOVA SAS/],
  ])("un SIREN %s : refusé, rien n'est écrit", async (_n, ent, motif) => {
    repond(ent);
    const { sb, ecrits } = base({});
    const r = await lance("completer_fiche", sb, { ...S, siren: SIREN });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(motif);
    expect(ecrits).toEqual([]);
  });
  it("registre muet : rangé, mais dit pas vérifié", async () => {
    registre.mockRejectedValue(new Error("x"));
    const r = await lance("completer_fiche", base({}).sb, { ...S, siren: SIREN });
    expect(r.text).toContain("registre muet : pas vérifié");
  });
  it("email de l'agence ou d'un autre créateur, source absente, base en refus : rien", async () => {
    const sans = { ...LEA, email: "" };
    const deux = base({ creators: [sans, { ...LEA, name: "NORA", email: "nora@exemple.com" }] });
    expect((await lance("completer_fiche", deux.sb, { ...S, email: "nora@exemple.com" })).text).toContain("déjà l'adresse d'un autre créateur");
    expect((await lance("completer_fiche", deux.sb, { ...S, email: "lea@agence.test" })).isError).toBe(true);
    expect((await lance("completer_fiche", deux.sb, { createur: "Léa Exemple", sources: " ", ville: "Lyon" })).isError).toBe(true);
    expect(deux.ecrits).toEqual([]);
    expect((await lance("completer_fiche", base({ refus: "non" }).sb, { ...S, ville: "Lyon" })).isError).toBe(true);
  });
});
