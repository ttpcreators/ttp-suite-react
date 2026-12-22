import { describe, expect, it } from "vitest";
import { autoTaskFor, cachetAmount, cachetCurrency, collabChoices, collabIdMissing, collabLabel, concernsCreator, guessCollabId, hasAutoTask, linkGroups, mentionsBrand, type CollabLite, cachetText } from "./collabLinks";
import { parseAmountStrict } from "./money";
import { dealKind } from "./dealKind";
import { ecrireCachet } from "../../supabase/functions/_shared/cachet.ts";

const nutri: CollabLite = { id: "c1", brand: "Nutripure", creator: "LÉNA TEST", step: 2, status: "active" };

describe("collab au centre", () => {
  it("libellé et colonne absente", () => {
    expect(collabLabel(nutri)).toBe("Nutripure × Léna");
    expect(collabIdMissing({ code: "42703" })).toBe(true);
    expect(collabIdMissing({ message: "column collab_id does not exist" })).toBe(true);
    expect(collabIdMissing({ code: "23505" })).toBe(false);
  });
  it("suggestions : marque citée et bon créateur", () => {
    expect(mentionsBrand("Envoyer le script pour le brief Nutripure de Novembre", "Nutripure")).toBe(true);
    expect(mentionsBrand("Nutripurex promo", "Nutripure")).toBe(false);
    expect(mentionsBrand("Call Opéra Air", "Opera Air")).toBe(true);
    expect(concernsCreator("Ana Test, Léna Test", "LÉNA TEST")).toBe(true);
    expect(concernsCreator(["Ana Test"], "Léna Test")).toBe(false);
  });
  it("champ Collab : collabs du créateur choisi, en cours ou gagnées", () => {
    const list: CollabLite[] = [nutri, { ...nutri, id: "c2", creator: "Ana Test" }, { ...nutri, id: "c3", status: "perdue" }];
    expect(collabChoices(list, "léna test").map((c) => c.id)).toEqual(["c1"]);
    expect(collabChoices(list, "").map((c) => c.id)).toEqual(["c1", "c2"]);
  });
  it("tâche de l'étape atteinte, sans doublon", () => {
    const now = new Date(2026, 9, 23, 10).getTime();
    expect(autoTaskFor(2, nutri, now)).toEqual({ text: "Résumer le brief pour Léna", due: "2026-10-24" });
    expect(autoTaskFor(8, nutri, now)).toEqual({ text: "Relancer Nutripure pour le paiement", due: "2026-11-22" });
    expect(autoTaskFor(3, nutri, now)).toBeNull();
    expect(hasAutoTask([{ text: "résumer le brief pour Léna", collab_id: "c1" }], "c1", "Résumer le brief pour Léna")).toBe(true);
    expect(hasAutoTask([{ text: "Résumer le brief pour Léna", collab_id: "c9" }], "c1", "Résumer le brief pour Léna")).toBe(false);
    // Sans collab : bloque seulement si elle est encore à faire (une vieille tâche finie ne bloque pas la nouvelle collab).
    expect(hasAutoTask([{ text: "Résumer le brief pour Léna", collab_id: null, done: false }], "c1", "Résumer le brief pour Léna")).toBe(true);
    expect(hasAutoTask([{ text: "Résumer le brief pour Léna", collab_id: null, done: true }], "c1", "Résumer le brief pour Léna")).toBe(false);
    expect(hasAutoTask([{ text: "Résumer le brief pour Léna", collab_id: "c1", done: true }], "c1", "Résumer le brief pour Léna")).toBe(true);
  });
  it("montant du cachet", () => {
    expect(cachetAmount("1 500 €")).toBe(1500);
    expect(cachetAmount("1500€ HT")).toBe(1500);
    expect(cachetAmount("950,50 €")).toBe(950.5);
    expect(cachetAmount("")).toBe(0);
    // Point des milliers à la française et suffixe k : jamais une facture à 1,50 €.
    expect(cachetAmount("1.500 €")).toBe(1500);
    expect(cachetAmount("1,5k€")).toBe(1500);
    expect(cachetAmount("1 500 € / 3 mois")).toBe(1500);
    expect(cachetAmount("à définir")).toBe(0);
  });
});

describe("fiche collab : reliés et suggérés", () => {
  it("relie par collab_id, suggère par marque + créateur, signale la facture en retard", () => {
    const data = {
      briefs: [{ id: "b1", brand: "Nutripure", creator: "LÉNA TEST", due: "2026-11-01", status: "cours" }],
      todos: [{ id: "t1", text: "Envoyer le script Nutripure", creators: ["Léna Test"], collab_id: "c1" }, { id: "t2", text: "Nutripure stats", creator: "Ana Test" }],
      events: [{ id: "e1", title: "Call Nutripure", who: "Léna Test, Ana Test", date: "2026-10-30", time: "10:00" }],
      invoices: [{ id: "i1", ref: "TTP-1", party: "Nutripure × Léna", creator: "Léna Test", status: "attente", date: "01/10/2026", amount: "1 500 €", collab_id: "c1" }],
      gifting: [{ id: "g1", brand: "Autre", creator: "Léna Test" }],
    };
    const g = linkGroups(nutri, data, (v) => String(v ?? ""), new Date(2026, 9, 23));
    expect(g.todos.linked.map((i) => i.id)).toEqual(["t1"]);
    expect(g.todos.suggested).toEqual([]);
    expect(g.briefs.suggested.map((i) => i.id)).toEqual(["b1"]);
    expect(g.events.suggested.map((i) => i.id)).toEqual(["e1"]);
    expect(g.invoices.linked[0].late).toBe(true);
    expect(g.gifting.suggested).toEqual([]);
  });
  it("facture en retard : même règle que Facturation et la cloche, échéance « jj/mm » sans année comprise (constat W23)", () => {
    const inv = (date: string, status = "attente") => ({
      briefs: [],
      todos: [],
      events: [],
      invoices: [{ id: "i1", ref: "TTP-1", party: "Marque X × Créatrice", creator: "Créatrice A", status, date, collab_id: "c1" }],
      gifting: [],
    });
    const late = (date: string, status?: string) => linkGroups(nutri, inv(date, status), (v) => String(v ?? ""), new Date(2026, 9, 23)).invoices.linked[0].late;
    expect(late("01/10")).toBe(true);
    expect(late("2026-10-22")).toBe(true);
    expect(late("2026-10-23")).toBe(false); // le jour même ne compte pas
    expect(late("30/10")).toBe(false);
    expect(late("2026-01-01", "payee")).toBe(false);
  });
});

describe("collab d'une ancienne facture (sans lien enregistré)", () => {
  const collabs = [nutri, { id: "c2", brand: "Opera Air", creator: "ZOÉ TEST" }, { id: "c3", brand: "Opera Air", creator: "Mia Test" }];
  it("une seule collab de même marque et même créateur : reliée", () => {
    expect(guessCollabId("invoices", { party: "NUTRIPURE ( sept, oct ) × Léna", creator: "LÉNA TEST" }, collabs)).toBe("c1");
    expect(guessCollabId("invoices", { party: "Opera Air × Zoé", creator: "Zoé Test" }, collabs)).toBe("c2");
    expect(guessCollabId("briefs", { brand: "Nutripure", creator: "Léna" }, collabs)).toBe("c1");
  });
  it("lien enregistré gardé, aucune ou plusieurs candidates : rien deviné", () => {
    expect(guessCollabId("invoices", { party: "Autre × Léna", creator: "LÉNA TEST", collab_id: "c9" }, collabs)).toBe("c9");
    expect(guessCollabId("invoices", { party: "JNPR × Léna", creator: "LÉNA TEST" }, collabs)).toBeNull();
    expect(guessCollabId("invoices", { party: "Opera Air", creator: null }, collabs)).toBeNull();
  });
  it("le prénom seul désigne le créateur", () => {
    expect(concernsCreator("Léna", "LÉNA TEST")).toBe(true);
    expect(concernsCreator("Zoé", "LÉNA TEST")).toBe(false);
  });
});

describe("cachetCurrency", () => {
  it("repère la devise écrite dans le cachet", () => {
    expect(cachetCurrency("550 usd")).toBe("USD");
    expect(cachetCurrency("$1 200")).toBe("USD");
    expect(cachetCurrency("300 £")).toBe("GBP");
    expect(cachetCurrency("1500€")).toBe("EUR");
    expect(cachetCurrency(null)).toBe("EUR");
  });
});

describe("cachet saisi dans l'app (forme de _shared/cachet.ts)", () => {
  it("se relit sans ambiguïté : montant, devise, gifting", () => {
    const eur = ecrireCachet({ montant: 1500, devise: "EUR", affiliation: false });
    expect(parseAmountStrict(eur)).toBe(1500);
    expect(cachetCurrency(eur)).toBe("EUR");
    expect(cachetAmount(eur)).toBe(1500);
    const usd = ecrireCachet({ montant: 550, devise: "USD", affiliation: false });
    expect(parseAmountStrict(usd)).toBeNull(); // dollars : jamais lus comme des euros
    expect(cachetCurrency(usd)).toBe("USD");
    expect(cachetAmount(usd)).toBe(550);
    expect(cachetCurrency(ecrireCachet({ montant: 300, devise: "GBP", affiliation: false }))).toBe("GBP");
    expect(cachetCurrency(ecrireCachet({ montant: 800, devise: "CHF", affiliation: false }))).toBe("CHF");
    const mix = ecrireCachet({ montant: 550, devise: "EUR", affiliation: true });
    expect(parseAmountStrict(mix)).toBe(550);
    expect(dealKind(mix)).toBe("paid");
    expect(parseAmountStrict(ecrireCachet({ montant: 1250.5, devise: "EUR", affiliation: false }))).toBe(1250.5);
    expect(parseAmountStrict(ecrireCachet({ montant: null, devise: "EUR", affiliation: true }))).toBeNull();
    expect(dealKind(ecrireCachet({ montant: 0, devise: "EUR", affiliation: false }))).toBe("gifting");
    const gift = ecrireCachet({ montant: null, devise: "EUR", affiliation: false, gifting: true });
    expect(dealKind(gift)).toBe("gifting");
    expect(cachetAmount(gift)).toBe(0);
  });
});

describe("cachet à l'écran", () => {
  it("un montant seul devient « 1 500 € », un texte libre reste tel quel", () => {
    expect(cachetText("1500")).toBe("1\u202f500 €");
    expect(cachetText("1 500 €")).toBe(cachetText("1500"));
    expect(cachetText("500 € + produits")).toBe("500 € + produits");
    expect(cachetText("300 USD")).toBe("300 USD");
    expect(cachetText(null)).toBe("");
  });
});
