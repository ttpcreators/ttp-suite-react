import { describe, expect, it } from "vitest";
import { docMailText } from "./docMail";
import { asPrefillText, figures, rebasePrefillDraft, type PrefillText } from "./prefillDraft";

const devis = (amount: string, date: string, to = "julie@marque-test.fr"): PrefillText => ({
  to,
  ...docMailText({ kind: "devis", ref: "D-2026-004", issuerName: "TTP Creators", amount, date }),
});

describe("figures", () => {
  it("garde montants, dates et numéros, sans la ponctuation autour", () => {
    expect(figures("d'un montant de 900,00 € HT, valable jusqu'au 15/12/2026.")).toEqual(["900,00", "15/12/2026"]);
    expect(figures("Bonjour Julie,")).toEqual([]);
    expect(figures("(1 273,00 € TTC)")).toEqual(["273,00"]);
  });
});

describe("asPrefillText", () => {
  it("lit le texte proposé d'un brouillon stocké, rien s'il est abîmé", () => {
    expect(asPrefillText({ to: "", subject: "Objet", body: "Texte", extra: 1 })).toEqual({ to: "", subject: "Objet", body: "Texte" });
    expect(asPrefillText({ to: "", subject: "Objet" })).toBeNull();
    expect(asPrefillText("texte")).toBeNull();
    expect(asPrefillText(undefined)).toBeNull();
  });
});

describe("rebasePrefillDraft", () => {
  const old = devis("900,00 € HT", "15/12/2026");
  const next = devis("750,00 € HT", "31/12/2026");

  it("brouillon d'avant le mécanisme (sans texte proposé gardé) : tel quel", () => {
    const draft = { ...old, body: `Bonjour Julie,${old.body.slice("Bonjour,".length)}` };
    expect(rebasePrefillDraft(draft, null, next)).toEqual({ text: draft, clean: true });
  });

  it("rien retouché : le nouveau texte", () => {
    expect(rebasePrefillDraft(old, old, next)).toEqual({ text: next, clean: true });
  });

  it("texte proposé inchangé : le brouillon de Marc tel quel", () => {
    const draft = { ...old, body: old.body.replace("Bonjour,", "Bonjour Julie,") };
    expect(rebasePrefillDraft(draft, old, old)).toEqual({ text: draft, clean: true });
  });

  it("« Bonjour Julie » ajouté puis devis corrigé : la ligne du montant suit, la salutation reste", () => {
    const draft = { ...old, body: old.body.replace("Bonjour,", "Bonjour Julie,") };
    const r = rebasePrefillDraft(draft, old, next);
    expect(r.clean).toBe(true);
    expect(r.text.body).toContain("Bonjour Julie,");
    expect(r.text.body).toContain("d'un montant de 750,00 € HT, valable jusqu'au 31/12/2026.");
    expect(r.text.body).not.toContain("900,00");
  });

  it("ligne du montant retouchée par Marc : gardée, mais à relire", () => {
    const draft = { ...old, body: old.body.replace("valable jusqu'au 15/12/2026.", "valable jusqu'au 15/12/2026, remise comprise.") };
    const r = rebasePrefillDraft(draft, old, next);
    expect(r.clean).toBe(false);
    expect(r.text.body).toBe(draft.body);
  });

  it("ancien montant repris dans une phrase écrite par Marc : à relire", () => {
    const draft = { ...old, body: `${old.body}\n\nPS : les 900,00 € HT comprennent deux stories.` };
    const r = rebasePrefillDraft(draft, old, next);
    expect(r.clean).toBe(false);
    expect(r.text.body).toContain("d'un montant de 750,00 € HT");
  });

  it("destinataire : suit le document s'il n'a pas été retouché", () => {
    const o = devis("900,00 € HT", "15/12/2026", "");
    const n = devis("900,00 € HT", "15/12/2026", "compta@marque-test.fr");
    expect(rebasePrefillDraft(o, o, n).text.to).toBe("compta@marque-test.fr");
  });

  it("destinataire saisi par Marc : gardé, à relire si le document en indique un autre", () => {
    const o = devis("900,00 € HT", "15/12/2026", "");
    const draft = { ...o, to: "julie@marque-test.fr" };
    expect(rebasePrefillDraft(draft, o, devis("900,00 € HT", "15/12/2026", "julie@marque-test.fr"))).toMatchObject({ text: { to: "julie@marque-test.fr" }, clean: true });
    expect(rebasePrefillDraft(draft, o, devis("900,00 € HT", "15/12/2026", "compta@marque-test.fr"))).toMatchObject({ text: { to: "julie@marque-test.fr" }, clean: false });
    expect(rebasePrefillDraft(draft, o, o)).toMatchObject({ text: { to: "julie@marque-test.fr" }, clean: true });
  });

  it("objet retouché et objet proposé changé : gardé, à relire", () => {
    const n = { ...next, subject: "Devis D-2026-004 · TTP Creators Studio" };
    const draft = { ...old, subject: "Devis D-2026-004 (campagne de Noël)" };
    expect(rebasePrefillDraft(draft, old, n)).toMatchObject({ text: { subject: draft.subject }, clean: false });
  });

  it("modèle de texte de longueur différente : brouillon gardé, à relire", () => {
    const draft = { ...old, body: old.body.replace("Bonjour,", "Bonjour Julie,") };
    const n = { ...next, body: `${next.body}\nLigne en plus` };
    expect(rebasePrefillDraft(draft, old, n)).toEqual({ text: draft, clean: false });
  });
});
