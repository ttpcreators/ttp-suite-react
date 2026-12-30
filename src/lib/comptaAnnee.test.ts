import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { comptaLines, comptePro, DEFAULT_SETTINGS, readTvaReglees, tvaRegleeKey, type ComptaDetail, type ComptaInvoice, type ComptaSettings } from "./compta";
import { anneeEnClair, anneesConnues, createursDeLAnnee, jourIso, livreDesRecettes, pointsAVerifier, seuilsDeLAnnee, tvaAVerifier } from "./comptaAnnee";
import { feuillesDossier } from "./comptaDossier";
import { fichierDossier } from "./comptaDossierFichier";

const S: ComptaSettings = { ...DEFAULT_SETTINGS }; // BNC 25,8 %, franchise, facture au nom de l'agence
const detail = (unit: number, extra: Record<string, unknown> = {}) =>
  ({ items: [{ id: "x", label: "Reel", qty: 1, unit }], franchise: true, vatRate: 20, commissionRate: 20, clientName: "Marque Test", clientAddress: "1 rue Test", clientSiret: "000", ...extra }) as ComptaDetail;
const inv = (id: string, ref: string, paid_at: string | null, extra: Partial<ComptaInvoice> = {}): ComptaInvoice =>
  ({ id, ref, amount: "0", status: paid_at ? "payee" : "attente", creator: "Léa Test", date: "2026-01-05", party: "Marque Test", paid_at, ...extra });
const lignes = (invoices: ComptaInvoice[], details: Record<string, ComptaDetail>, settings = S, modes: Record<string, string> = {}) =>
  comptaLines({ invoices, collabs: [], details, modes, mandates: {}, rateOf: () => 20, settings });

describe("l'année en clair", () => {
  const invoices = [
    inv("a", "2026-001", "2026-01-10T09:00:00Z"),
    inv("b", "2026-002", "2026-03-31T21:30:00Z"), // 31 mars 23 h 30 à Paris
    inv("c", "2026-003", "2026-12-31T23:30:00Z"), // 1er janvier 2027 à Paris
    inv("d", "2026-004", null),
    inv("e", "2026-005", "2026-02-02T09:00:00Z", { status: "annulee" }),
    inv("f", "2026-006", "2026-03-05T09:00:00Z", { creator: null }),
  ];
  const details = { a: detail(1000), b: detail(333.33, { franchise: false }), c: detail(500), d: detail(900), e: detail(700), f: detail(200, { kind: "commission" }) };
  const payouts = { "Léa Test": [{ amount: 300, date: "2026-02-01" }, { amount: 100, date: "15/03/2026" }, { amount: 50, date: "" }] };
  const L = lignes(invoices, details);
  const a = anneeEnClair(L, payouts, "2026");

  it("range chaque encaissement au mois du paiement, à l'heure de Paris", () => {
    expect(a.mois.map((m) => m.encaisse)).toEqual([1000, 0, 600, 0, 0, 0, 0, 0, 0, 0, 0, 0]); // 333,33 + 66,67 de TVA + 200 de commission
    expect(anneeEnClair(L, payouts, "2027").mois[0].encaisse).toBe(500);
  });
  it("encaissé = TVA + créateurs + agence, au centime, chaque mois et au total", () => {
    for (const m of [...a.mois, ...a.trimestres, a.total]) expect(Math.round((m.tva + m.createurs + m.agence) * 100)).toBe(Math.round(m.encaisse * 100));
    expect(a.mois[2]).toMatchObject({ tva: 66.67, createurs: 266.66, agence: 266.67, ca: 533.33 });
  });
  it("URSSAF sur le chiffre d'affaires, reste après URSSAF", () => {
    expect(a.mois[0]).toMatchObject({ ca: 1000, urssaf: 258, agence: 200, reste: -58 });
  });
  it("trimestres et total = somme des mois", () => {
    expect(a.trimestres[0].encaisse).toBe(1600);
    expect(a.total.encaisse).toBe(1600);
    expect(a.total.verse).toBe(400); // le versement sans date n'est dans aucun mois
  });
  it("même encaissé que le compte pro, toutes années réunies", () => {
    const box = comptePro(L, payouts, S, "2027-01-15");
    expect(anneeEnClair(L, payouts, "2026").total.encaisse + anneeEnClair(L, payouts, "2027").total.encaisse).toBe(box.encaisse);
  });
  it("mandat et créateur qui encaisse", () => {
    const list = [inv("m", "2026-001", "2026-01-10", { collab_id: "cm" }), inv("n", "2026-002", "2026-01-10", { collab_id: "cn" })];
    const r = anneeEnClair(lignes(list, { m: detail(1000, { franchise: false }), n: detail(1000) }, S, { cm: "mandat", cn: "createur" }), {}, "2026").total;
    expect(r).toMatchObject({ encaisse: 1200, tva: 0, createurs: 1000, agence: 200, ca: 200 }); // la TVA du mandat est au créateur
  });
  it("assujettie : la TVA à déclarer, rien à vérifier", () => {
    const s = { ...S, vatRegime: "assujetti" as const };
    const l = lignes([inv("a", "2026-001", "2026-01-10")], { a: detail(1000, { franchise: false }) }, s);
    expect(anneeEnClair(l, {}, "2026").total).toMatchObject({ encaisse: 1200, tva: 200, createurs: 800, agence: 200 });
    expect(l[0].tvaHorsRegime).toBe(0);
  });
  it("années proposées", () => {
    expect(anneesConnues(L, { X: [{ amount: 1, date: "2025-05-01" }] }, "2026-12-16")).toEqual(["2027", "2026", "2025"]);
    expect(anneesConnues([], {}, "2026-12-16")).toEqual(["2026"]);
  });
  it("livre des recettes : encaissements de l'année, par date", () => {
    expect(livreDesRecettes(L, invoices, details, "2026").map((r) => [r.jour, r.numero, r.encaisse])).toEqual([["2026-01-10", "2026-001", 1000], ["2026-03-05", "2026-006", 200], ["2026-03-31", "2026-002", 400]]);
  });
  it("par créateur : nom reconnu malgré la casse", () => {
    expect(createursDeLAnnee(L, { "LÉA TEST": [{ amount: 300, date: "2026-02-01" }] }, "2026")).toEqual([{ createur: "Léa Test", part: 1066.66, verse: 300 }]);
  });
  it("classeur : mêmes totaux que l'écran, fichier lisible", async () => {
    const x = { annee: "2026", jour: "2026-12-16", settings: S, lines: L, invoices, details, payouts, tvaReglees: new Set<string>(), emetteur: { name: "Agence Test EI" } };
    const f = feuillesDossier(x);
    expect(f.map((s) => s.nom)).toEqual(["Lisez-moi", "Année", "Livre des recettes", "Factures émises", "Avoirs", "Versements créateurs", "Total par créateur", "À vérifier"]);
    expect(f[1].lignes.at(-1)?.slice(0, 2)).toEqual(["Total 2026", 1600]);
    expect(f[2].lignes.at(-1)?.[7]).toBe(1600);
    expect(f[3].lignes.find((l) => l[0] === "2026-005")?.slice(6, 10)).toEqual([undefined, undefined, undefined, "Annulée"]);
    for (const s of f) for (const l of s.lignes) expect(l).toHaveLength(s.colonnes.length);
    const zip = unzipSync(new Uint8Array(await fichierDossier(x).arrayBuffer()));
    expect(strFromU8(zip["xl/workbook.xml"])).toContain("Livre des recettes");
  });
});

describe("TVA facturée en franchise", () => {
  const invoices = [inv("a", "2026-001", "2026-11-10"), inv("b", "2026-002", null)];
  const details = { a: detail(1000, { franchise: false }), b: detail(500, { franchise: false }) };
  const L = lignes(invoices, details);
  it("sort du disponible quand elle est encaissée, jusqu'à « Réglée »", () => {
    const avant = comptePro(L, {}, S, "2026-12-16");
    expect(avant.aside).toMatchObject({ tva: 0, tvaHorsRegime: 200 });
    expect(avant.dispo).toBe(1200 - 800 - 258 - 200);
    const reglees = readTvaReglees({ [tvaRegleeKey("a")]: { at: "2026-12-16" }, "declared:urssaf:2026-T4": { at: "x" } });
    expect([...reglees]).toEqual(["a"]);
    expect(comptePro(L, {}, S, "2026-12-16", {}, reglees).aside.tvaHorsRegime).toBe(0);
  });
  it("liste aussi les factures pas encore payées", () => {
    expect(tvaAVerifier(L, invoices, details, new Set(["a"])).map((t) => [t.numero, t.tva, t.encaissee, t.reglee])).toEqual([["2026-002", 100, false, false], ["2026-001", 200, true, true]]);
  });
});

describe("seuils", () => {
  it("jour du dépassement du seuil majoré, et année d'avant", () => {
    const list = [inv("a", "2026-001", "2026-02-01"), inv("b", "2026-002", "2026-06-01"), inv("c", "2026-003", "2026-09-01")];
    const L = lignes(list, { a: detail(30000), b: detail(11250), c: detail(1) });
    expect(seuilsDeLAnnee(L, "2026")).toMatchObject({ ca: 41251, majoreLe: "2026-09-01", anneeAvantDepassee: false }); // 41 250 pile : pas dépassé
    expect(seuilsDeLAnnee(L, "2027")).toMatchObject({ ca: 0, majoreLe: null, anneeAvantDepassee: true });
  });
});

describe("à vérifier", () => {
  it("trous, brouillons, champs manquants ; une annulée garde sa place dans la suite", () => {
    const invoices = [
      inv("a", "2026-181", "2026-02-01"),
      inv("b", "2026-182", null, { status: "annulee" }),
      inv("c", "2026-184", null, { status: "brouillon" }),
      inv("d", "2026-185", null, { status: "payee" }),
      inv("z", "2025-010", "2025-02-01"),
    ];
    const details = { a: detail(100), d: detail(100, { clientAddress: "", clientSiret: " ", currency: "USD" }) };
    const p = pointsAVerifier({ annee: "2026", invoices, details, lines: lignes(invoices, details), payouts: { X: [{ amount: 5 }] }, emetteur: { name: "Agence", siret: "1", address: "x" } });
    const par = Object.fromEntries(p.map((x) => [x.cle, x.items]));
    expect(par).toEqual({ trous: ["2026-183", "2026-184 (brouillon)"], date: ["2026-185"], adresse: ["2026-185"], siret: ["2026-185"], devise: ["2026-185"], versements: ["X"], emetteur: ["Mention « EI »"] });
  });
  it("dates lues en ISO ou en français", () => {
    expect([jourIso("2026-12-31T23:30:00Z"), jourIso("5/3/2026"), jourIso("bientôt"), jourIso(null)]).toEqual(["2026-12-31", "2026-03-05", null, null]);
  });

  it("annulées sans avoir : signalées seulement si les avoirs ont été lus", () => {
    const invoices = [1, 2].map((n) => ({ id: `a${n}`, ref: `2026-00${n}`, amount: "100", status: "annulee", creator: null, date: "2026-02-01" }));
    const base = { annee: "2026", invoices: invoices as never, details: {}, lines: [], payouts: {}, emetteur: { name: "Agence Essai", legalForm: "Micro-entreprise", address: "Lyon", siret: "12345678900014" } };
    expect(pointsAVerifier({ ...base, avoirs: [{ invoice_id: "a1" }] }).find((p) => p.cle === "avoir")?.items).toEqual(["2026-002"]);
    expect(pointsAVerifier(base).some((p) => p.cle === "avoir" || p.cle === "emetteur")).toBe(false);
  });
});
