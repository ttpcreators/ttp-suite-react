import { describe, expect, it } from "vitest";
import { buildMonthlyReport, type ReportData } from "./monthlyReport";
import { courbeSvg, deMois, rapportPdf } from "./rapportPdf";
import { translate } from "./i18n";

// Créatrice, marques et montants inventés.
const fr = (s: string, v?: Record<string, string | number>) => translate("fr", s, v);
const facture = (n: number, status = "payee", party = "Halto") => ({ id: `f${n}`, ref: `TTP-${n}`, party, amount: "1 200,00 €", date: "2026-11-20", status });
const detail = { items: [{ id: "1", label: "Reel", qty: 1, unit: 1000 }], franchise: false, commissionRate: 20, issueDate: "2026-11-05", paidDate: "2026-11-20" };
const donnees = (n: number, plus: Partial<ReportData> = {}): ReportData => {
  const invoices = Array.from({ length: n }, (_, i) => facture(i + 1));
  return {
    creator: { name: "Nina Valois", commission: "20 %" },
    invoices,
    details: Object.fromEntries(invoices.map((i) => [i.id, detail])),
    collabs: [], payouts: [], steps: [], gifting: [], engagement: [],
    ...plus,
  };
};
const page = (d: ReportData, o: Parameters<typeof rapportPdf>[4] = { argent: true }) =>
  rapportPdf(buildMonthlyReport(d, "2026-11", new Date("2026-12-02T12:00:00Z")), "Nina Valois", fr, "fr", o);
const pages = (html: string) => html.match(/<section class="pg/g)?.length ?? 0;

describe("PDF du rapport mensuel", () => {
  it("rien d'inventé : aucun « undefined » ni « NaN », une page vide n'existe pas", () => {
    const vide = page(donnees(0));
    expect(vide).not.toMatch(/undefined|NaN|null/);
    expect(pages(vide)).toBe(1);
    const html = page(donnees(2));
    expect(html).not.toMatch(/undefined|NaN|null/);
    expect(html).toContain("Ta part de novembre");
  });

  it("les factures en trop tiennent dans une dernière ligne, le total reste juste", () => {
    const html = page(donnees(12));
    expect(html.match(/class="case oui"/g)).toHaveLength(6);
    expect(html).toContain("Et 6 autres");
    expect(html.replace(/\s/g, " ")).toMatch(/Ta part<\/span><span>9 600 €/);
  });

  it("sans accès à l'argent, aucun montant de facture ne sort", () => {
    const html = page(donnees(2), { argent: false });
    expect(html).not.toContain("Ta part");
    expect(html).not.toContain("class=\"devis\"");
  });

  it("un nom de marque ou de créateur ne peut rien exécuter", () => {
    const d = donnees(1);
    d.invoices = [facture(1, "payee", '<img src=x onerror="alert(1)">')] as ReportData["invoices"];
    const html = rapportPdf(buildMonthlyReport(d, "2026-11"), "<b>Nina</b>", fr, "fr", { argent: true, photo: "x');}</style><script>" });
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>Nina");
    expect(html).not.toContain("<script>");
  });

  it("la charte de la page de vente : bordeaux ou blanc, coins droits", () => {
    const corps = page(donnees(2)).split("font-family:\"Bricolage Grotesque\"")[1];
    expect(corps).not.toMatch(/gradient|border-radius:[1-9]/);
  });

  it("« d'octobre », « de novembre » ; pas de courbe avec deux points", () => {
    expect([deMois("octobre"), deMois("août"), deMois("novembre")]).toEqual(["d'octobre", "d'août", "de novembre"]);
    expect(courbeSvg([{ d: "2026-11-01", f: 1 }, { d: "2026-11-30", f: 2 }] as never)).toBe("");
  });
});
