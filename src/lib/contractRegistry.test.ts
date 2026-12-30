import { describe, it, expect } from "vitest";
import { buildCategories, buildRows, contratsSansPdf, countByStatus, filterRows, findBrandContact, normStatus, rowName, sortRows } from "./contractRegistry";

const brandHist = [
  { id: "b1", ts: Date.UTC(2026, 9, 10), ctType: "marque", ctName: "ROMANE", brand: "Saucony", ref: "TTP-2026-118", title: "Contrat de partenariat commercial", html: "<p>1</p>", status: "signed" },
  { id: "b2", ts: Date.UTC(2026, 9, 13), ctType: "ugc", ctName: "johanna", brand: "Speedo", ref: "TTP-2026-121", title: "Cession de droits UGC", html: "<p>2</p>" },
  { id: "b3", ts: Date.UTC(2026, 9, 14), ctType: "marque", ctName: "[Créateur]", brand: "Nutripure", ref: "TTP-2026-122", title: "x", html: "<p>3</p>", status: "changes" },
  { id: "bad", ts: 1, ctType: "marque" }, // sans HTML : ignorée
];
const reprHist = [
  { id: "r1", creator: "Léa", title: "Contrat de représentation : Léa", variante: "exclusif", config: { talentNom: "Léa Martin" }, createdAt: "2026-09-22T10:00:00.000Z", path: "contracts/lea.html" },
  { id: "r2", creator: null, title: "Contrat", variante: "nonexclusif", config: { talentNom: "Margaux Petit" }, createdAt: "2026-09-01T10:00:00.000Z", path: "contracts/m.html", status: "Signé" },
  { id: "brandlike", ctType: "marque", html: "<p/>" }, // autre format dans contractHistory : ignorée
];

describe("registre des contrats", () => {
  const rows = buildRows(brandHist, reprHist);

  it("lit les deux historiques et ignore les entrées mal formées", () => {
    expect(rows.map((r) => r.id).sort()).toEqual(["b1", "b2", "b3", "r1", "r2"]);
    const r2 = rows.find((r) => r.id === "r2")!;
    expect(r2).toMatchObject({ key: "contractHistory", type: "repr", creator: null, creatorLabel: "Margaux Petit", status: "signed", ref: "Formule non exclusive" });
  });

  it("lit l'étape du circuit ; un contrat d'avant le circuit est à signer", () => {
    expect(Object.fromEntries(rows.map((r) => [r.id, r.etape]))).toEqual({ b1: "signe", b2: "signer", b3: "modifs", r1: "signer", r2: "signe" });
    const [r] = buildRows([{ ...brandHist[1], signeLe: 5, envoyeLe: 9, docSigne: "d1" }], null);
    expect(r).toMatchObject({ etape: "attente", signeLe: 5, envoyeLe: 9, docSigne: "d1", docFinal: "" });
  });

  it("statut absent = en attente ; libellés français tolérés", () => {
    expect(rows.find((r) => r.id === "b2")!.status).toBe("pending");
    expect(normStatus(undefined)).toBe("pending");
    expect(normStatus("Modifs demandées")).toBe("changes");
    expect(normStatus("signed")).toBe("signed");
  });

  it("nomme la ligne « Marque × Créateur » (représentation : agence × créateur)", () => {
    expect(rowName(rows.find((r) => r.id === "b1")!)).toBe("Saucony × Romane");
    expect(rowName(rows.find((r) => r.id === "r1")!)).toBe("TTP Creators × Léa");
    expect(rows.find((r) => r.id === "b3")!.creator).toBeNull();
  });

  it("onglets, recherche (marque, créateur, référence) et filtres", () => {
    const base = { tab: "all" as const, q: "", creator: "", type: "" as const };
    expect(filterRows(rows, { ...base, tab: "pending" }).map((r) => r.id).sort()).toEqual(["b2", "r1"]);
    expect(filterRows(rows, { ...base, q: "speedo" }).map((r) => r.id)).toEqual(["b2"]);
    expect(filterRows(rows, { ...base, q: "romane" }).map((r) => r.id)).toEqual(["b1"]);
    expect(filterRows(rows, { ...base, q: "2026-122" }).map((r) => r.id)).toEqual(["b3"]);
    expect(filterRows(rows, { ...base, q: "lea" }).map((r) => r.id)).toEqual(["r1"]); // sans accent
    expect(filterRows(rows, { ...base, type: "repr" }).length).toBe(2);
    expect(filterRows(rows, { ...base, creator: "Romane" }).map((r) => r.id)).toEqual(["b1"]);
  });

  it("tri : plus récents d'abord, ou par nom", () => {
    expect(sortRows(rows, "recent").map((r) => r.id)).toEqual(["b3", "b2", "b1", "r1", "r2"]);
    expect(sortRows(rows, "name")[0].id).toBe("b3"); // « Nutripure × … » avant « Saucony », « Speedo », « TTP »
  });

  it("compte par statut et regroupe par type", () => {
    expect(countByStatus(rows)).toEqual({ signed: 2, pending: 2, changes: 1 });
    const cats = buildCategories(rows);
    expect(cats.map((c) => [c.type, c.count])).toEqual([["marque", 2], ["repr", 2], ["ugc", 1], ["apporteur", 0]]);
    expect(cats[0].brands).toEqual(["Nutripure", "Saucony"]);
    expect(cats[1].brands).toEqual([]);
    expect(cats[1].creators).toEqual(["Léa", "Margaux Petit"]);
  });

  it("trouve le contact e-mail de la marque (contact agence d'abord)", () => {
    const contacts = [
      { brand: "speedo ", email: "c@crea.fr", creator: "johanna" },
      { brand: "Speedo", email: "", creator: null },
      { brand: "Speedo", email: "pr@speedo.com", creator: null, first_name: "Paul" },
    ];
    expect(findBrandContact(contacts, "SPEEDO")?.email).toBe("pr@speedo.com");
    expect(findBrandContact(contacts, "Saucony")).toBeNull();
    expect(findBrandContact(contacts, "")).toBeNull();
  });
});

describe("registre des contrats : rien de signé ne disparaît (audit 2026-11-11)", () => {
  it("seuls les plus anciens « en attente » sortent, au-delà de la limite", async () => {
    const { historyOverflow, PENDING_HISTORY_MAX } = await import("./contractRegistry");
    const pending = Array.from({ length: PENDING_HISTORY_MAX + 2 }, (_, i) => ({ id: `p${i}`, status: "pending" }));
    const signed = Array.from({ length: 150 }, (_, i) => ({ id: `s${i}`, status: "signed" }));
    expect(historyOverflow(signed)).toEqual([]);
    const out = historyOverflow([...pending, ...signed]);
    expect(out).toEqual([`p${PENDING_HISTORY_MAX - 1}`, `p${PENDING_HISTORY_MAX}`, `p${PENDING_HISTORY_MAX + 1}`]);
    expect(out.some((id) => id.startsWith("s"))).toBe(false);
    // Signé par l'agence ou envoyé : il compte autant qu'un contrat signé.
    expect(historyOverflow(pending.map((p, i) => ({ ...p, [i % 2 ? "signeLe" : "envoyeLe"]: 1 })))).toEqual([]);
  });
});

describe("contratsSansPdf : les contrats signés hors de l'app, pour Drive", () => {
  const marque = (o: Record<string, unknown>) => ({ id: "c1", ctType: "marque", ctName: "Léa", brand: "Nova", ref: "TTP-2026-001", ts: 1, html: "<p>contrat</p>", status: "signed", ...o });
  const repr = (o: Record<string, unknown>) => ({ id: "r1", creator: "Léa", title: "Contrat de représentation · Léa", createdAt: "2026-06-30T10:00:00Z", path: "contracts/lea.html", config: {}, status: "signed", ...o });
  it("prend un contrat signé sans PDF, et lui seul", () => {
    expect(contratsSansPdf([marque({})], [repr({})]).sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: "c1", html: "<p>contrat</p>", path: "" },
      { id: "r1", html: "", path: "contracts/lea.html" },
    ]);
  });
  it("laisse un contrat qui a déjà son PDF signé, qui n'est pas signé, ou dont il ne reste rien", () => {
    expect(contratsSansPdf([marque({ docFinal: "d1" }), marque({ id: "c2", docSigne: "d2", signeLe: 5 }), marque({ id: "c3", status: "pending" }), marque({ id: "c4", html: "" }), marque({ id: "../c5" })], [repr({ path: "contracts/lea.pdf" })])).toEqual([]);
    expect(contratsSansPdf(undefined, null)).toEqual([]);
  });
});
