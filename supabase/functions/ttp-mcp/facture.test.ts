// @vitest-environment node
// Factures préparées ou émises par Claude et Alfred : l'ordre des écritures, et ce qu'une facture émise refuse.
import { describe, expect, it, vi } from "vitest";

// Le client Supabase se charge par adresse web : hors sujet ici, et introuvable sous Node.
vi.mock("../_shared/google.ts", () => ({ getServiceClient: () => ({}), getAccessToken: async () => "", triggerSync: () => {} }));
vi.stubGlobal("Deno", { env: { get: () => undefined } });
const { ADMIN_TOOLS } = await import("./admin.ts");

type Ligne = Record<string, unknown>;
const outil = (nom: string) => ADMIN_TOOLS.find((t) => t.name === nom)!;
const jour = (n = 0) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date(Date.now() + n * 86_400_000));

/** Une base minuscule : factures (numéro donné à l'émission, comme le déclencheur) et détails du blob. */
function base(factures: Ligne[], details: Record<string, Ligne> = {}, panne = "") {
  const journal: string[] = [];
  const emettre = (f: Ligne) => { if (["attente", "payee", "retard"].includes(String(f.status)) && !f.ref) f.ref = "2026-015"; };
  const from = (table: string) => {
    let l: Ligne[] = table === "invoices" ? factures : [];
    if (table === "module_rows") l = [{ module: "__finance_state__", a: JSON.stringify({ invoiceDetails: details }) }];
    let maj: Ligne | null = null;
    const fin = () => {
      if (maj && table === "invoices") {
        for (const f of l) { Object.assign(f, maj); emettre(f); }
        journal.push(`facture ${JSON.stringify(maj)}`);
        maj = null;
      }
      return l;
    };
    const q: Ligne = {};
    for (const m of ["select", "order", "limit", "or", "ilike", "is", "in", "not"]) q[m] = () => q;
    return Object.assign(q, {
      eq: (k: string, v: unknown) => ((l = l.filter((x) => x[k] === v)), q),
      update: (v: Ligne) => ((maj = v), q),
      insert: (v: Ligne) => { const f = { id: "neuve", ref: null, ...v }; emettre(f); factures.push(f); l = [f]; journal.push(`créée ${f.status}`); return q; },
      maybeSingle: async () => ({ data: fin()[0] ? { ...fin()[0] } : null, error: null }),
      single: async () => ({ data: { ...fin()[0] }, error: null }),
      then: (g: (r: unknown) => unknown) => Promise.resolve({ data: fin(), error: null }).then(g),
    });
  };
  const rpc = async (nom: string, a: Ligne) => {
    journal.push(nom === "app_state_merge" ? `détails ${String(a.p_key)}` : nom);
    if (nom === panne) return { data: null, error: { message: "panne" } };
    if (a.p_key === "invoiceDetails") Object.assign(details, a.p_set);
    return { data: null, error: null };
  };
  const lance = (nom: string, a: Ligne) => outil(nom).run({ from, rpc } as never, {} as never, a);
  return { lance, journal, factures, details };
}
const LIGNES = [{ libelle: "Reel", prix_ht: 600 }];
const detail = (o: Ligne = {}): Ligne => ({ issueDate: "2026-01-05", dueDate: jour(10), items: [{ id: "a", label: "Reel", qty: 1, unit: 600 }], commissionRate: 20, acompteDevis: "q1", ...o });
const emise = (): Ligne => ({ id: "f1", ref: "2026-014", status: "attente", party: "Nova", creator: null, date: jour(10), amount: "600,00 €" });
const brouillon = (o: Ligne = {}): Ligne => ({ ...emise(), ref: null, status: "brouillon", ...o });

describe("facture émise", () => {
  it("ne change plus : seuls le statut et la collab passent, sans réécrire la ligne ni les détails", async () => {
    const b = base([emise()], { f1: detail() });
    for (const a of [{ lignes: LIGNES }, { echeance: jour(20) }, { notes: "x" }, { client: { nom: "Autre" } }, { createur: "Zoé" }, { commission: 10 }]) {
      const r = await b.lance("preparer_facture", { ref: "2026-014", ...a });
      expect(r.isError).toBe(true);
      expect(r.text).toContain("Corriger");
    }
    for (const champs of [{ date: jour(20) }, { creator: "Zoé" }]) expect((await b.lance("modifier_element", { table: "invoices", id: "f1", champs })).isError).toBe(true);
    expect(b.journal).toEqual([]);
    const ok = await b.lance("preparer_facture", { ref: "2026-014", statut: "retard" });
    expect(ok.isError).toBeUndefined();
    expect(ok.text).toContain("attente → retard");
    expect(b.journal).toEqual(['facture {"status":"retard"}']);
  });
});

describe("émission", () => {
  it("facture neuve : créée en brouillon, détails, émission, puis copie", async () => {
    const b = base([]);
    const r = await b.lance("preparer_facture", { marque: "Nova", lignes: LIGNES, statut: "attente", echeance: jour(30) });
    expect(r.text).toContain("numéro définitif 2026-015");
    expect(b.journal.slice(0, 4)).toEqual(["créée brouillon", "détails invoiceDetails", 'facture {"status":"attente"}', "facture_figer"]);
    expect(b.details.neuve).toMatchObject({ issueDate: jour(), dueDate: jour(30) });
  });
  it("brouillon émis par son statut : daté du jour, échéance de sa ligne, le reste intact", async () => {
    const b = base([brouillon({ date: jour(15) })], { f1: detail() });
    expect((await b.lance("modifier_element", { table: "invoices", id: "f1", champs: { status: "attente" } })).text).toContain("numéro 2026-015");
    expect(b.journal).toEqual(["détails invoiceDetails", 'facture {"status":"attente"}', "facture_figer"]);
    expect(b.details.f1).toMatchObject({ issueDate: jour(), dueDate: jour(15), acompteDevis: "q1" });
  });
  it("refusée sans lignes, ou avec une échéance passée : rien n'est écrit", async () => {
    for (const [f, d] of [[brouillon(), {}], [brouillon({ date: jour(-3) }), { f1: detail() }]] as const) {
      const b = base([f], d as Record<string, Ligne>);
      expect((await b.lance("modifier_element", { table: "invoices", id: "f1", champs: { status: "attente" } })).isError).toBe(true);
      expect(b.journal).toEqual([]);
    }
    const b = base([]);
    expect((await b.lance("preparer_facture", { marque: "Nova", lignes: LIGNES, statut: "attente", echeance: jour(-1) })).text).toContain("échéance");
    expect(b.journal).toEqual([]);
  });
  it("détails pas enregistrés : la facture reste en brouillon, sans numéro", async () => {
    const b = base([], {}, "app_state_merge");
    const r = await b.lance("preparer_facture", { marque: "Nova", lignes: LIGNES, statut: "attente", echeance: jour(30) });
    expect(r.isError).toBe(true);
    expect(b.factures[0]).toMatchObject({ status: "brouillon", ref: null });
  });
  it("sans la copie en base (SQL pas encore lancé), l'émission reste bonne", async () => {
    const b = base([brouillon()], { f1: detail() }, "facture_figer");
    expect((await b.lance("modifier_element", { table: "invoices", id: "f1", champs: { status: "attente" } })).isError).toBeUndefined();
  });
});
