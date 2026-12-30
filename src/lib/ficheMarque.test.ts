import { describe, expect, it } from "vitest";
import { facturesDeLaMarque, ficheMarque, mailSansReponse, rechercheMails, type FicheCollab, type FicheDevis, type FicheFacture, type FicheMail } from "./ficheMarque";
import type { FaitsCollab } from "./collabAction";
import type { ContractRow } from "./contractRegistry";

const now = new Date(2026, 11, 16, 12);
const today = "2026-12-16";
const c = (x: Partial<FicheCollab> = {}): FicheCollab => ({ id: "c1", brand: "Rive Sport", creator: "LINA MOREL", step: 8, status: "active", cachet: "650 € HT", deliverables: "2 Reels", created_at: "2026-11-01", ...x });
const f = (x: Partial<FicheFacture> = {}): FicheFacture => ({ id: "f1", ref: "2026-001", party: "Rive Sport x Lina", amount: "650", ht: 650, status: "attente", date: "2026-12-10", collab_id: "c1", ...x });
const d = (x: Partial<FicheDevis> = {}): FicheDevis => ({ id: "q1", ref: "D-2026-001", brand: "RIVE SPORT", creator: "Noé Blanc", status: "envoye", sentAt: "2026-12-11", createdAt: "2026-12-11", items: [{ id: "i", label: "1 Reel", qty: 1, unit: 500 }], franchise: true, ...x });
const m = (x: Partial<FicheMail> = {}): FicheMail => ({ threadId: "t1", box: "partnerships", subject: "Janvier", name: "Claire Dumas", email: "claire@example.com", ts: now.getTime() - 86_400_000, direction: "in", ...x });
const ct = (x: Partial<ContractRow> = {}): ContractRow => ({ id: "k1", key: "brandContractHistory", type: "marque", brand: "Rive Sport", creator: "LINA MOREL", creatorLabel: "Lina Morel", ref: "C-1", ts: now.getTime(), status: "signed", title: "Contrat", etape: "signe", signeLe: 0, envoyeLe: 0, relanceLe: 0, signeAuto: false, docSigne: "", docFinal: "", ...x });
const faits: FaitsCollab = { brief: null, contenu: false, facture: null, fondateur: true, gifting: false, payeeAuCreateur: false };
const base = { brand: "Rive Sport", collabs: [], faits: () => faits, factures: [], devis: [], contrats: [], mails: [], contacts: [], today, now };
const texte = (p: { texte: string }[]) => p.map((x) => x.texte).join("").replace(/[  ]/g, " ");
const net = (s: string | undefined) => (s ?? "").replace(/[  ]/g, " ");

describe("ficheMarque : la phrase", () => {
  it("dit ce que la marque doit, puis une seule autre chose", () => {
    const x = ficheMarque({ ...base, collabs: [c()], factures: [f()], devis: [d()] });
    expect(texte(x.phrase)).toBe("Rive Sport te doit 650 €, et un devis attend sa réponse.");
    expect(x.phrase[0].fort).toBe(true);
    expect(texte(ficheMarque({ ...base, factures: [f()], mails: [m()] }).phrase)).toBe("Rive Sport te doit 650 € et attend ta réponse.");
  });
  it("sans argent dû : mail, devis, collabs, puis rien", () => {
    expect(texte(ficheMarque({ ...base, mails: [m()] }).phrase)).toBe("Rive Sport attend ta réponse.");
    expect(texte(ficheMarque({ ...base, devis: [d(), d({ id: "q2", ref: "D-2" })] }).phrase)).toBe("2 devis attendent sa réponse.");
    expect(texte(ficheMarque({ ...base, collabs: [c({ step: 4 })] }).phrase)).toBe("1 collab en cours avec Rive Sport.");
    expect(texte(ficheMarque({ ...base, collabs: [c({ step: 11, status: "gagnee" })] }).phrase)).toBe("1 collab avec Rive Sport, rien en cours.");
    const vide = ficheMarque(base);
    expect(texte(vide.phrase)).toBe("Aucune collab avec Rive Sport pour l'instant.");
    expect(vide.resume).toBe("Nouvelle marque");
    expect(vide.action).toBeNull();
  });
  it("une commission, un brouillon ou une facture annulée ne sont pas dus par la marque", () => {
    const x = ficheMarque({ ...base, collabs: [c()], factures: [f({ commission: true }), f({ id: "f2", status: "brouillon" }), f({ id: "f3", status: "annulee" })] });
    expect(texte(x.phrase)).not.toContain("doit");
    expect(x.action?.titre).not.toBe("Relance la facture");
    expect(x.argent?.[0].titre).toBe("Commission · Lina");
  });
});

describe("ficheMarque : une seule action, la plus proche de l'argent", () => {
  const tout = { ...base, collabs: [c({ step: 10 })], factures: [f()], devis: [d()], mails: [m()], contacts: [{ id: "p1", nom: "Claire Dumas", role: "", email: "claire@example.com", aRelancer: true }] };
  it("facture en retard, mail, devis, collab, contact", () => {
    expect(ficheMarque(tout).action).toMatchObject({ titre: "Relance la facture", cible: { genre: "facture", id: "f1" }, relance: true });
    expect(net(ficheMarque(tout).action?.detail)).toContain("650 € HT, à payer depuis 6 jours");
    const sansRetard = { ...tout, factures: [f({ date: "2027-01-05" })] };
    expect(ficheMarque(sansRetard).action).toMatchObject({ titre: "Réponds à Claire", detail: "« Janvier », reçu hier.", cible: { genre: "mail", threadId: "t1" } });
    expect(ficheMarque({ ...sansRetard, mails: [] }).action).toMatchObject({ titre: "Relance le devis", cible: { genre: "devis", ref: "D-2026-001" } });
    expect(ficheMarque({ ...sansRetard, mails: [], devis: [] }).action).toMatchObject({ titre: "Prépare le bilan", cible: { genre: "collab", id: "c1" } });
    expect(ficheMarque({ ...sansRetard, mails: [], devis: [], collabs: [] }).action).toMatchObject({ titre: "Relance Claire", cible: { genre: "contact", id: "p1" } });
  });
  it("collab chez le créateur ou faits pas encore lus : pas d'action", () => {
    expect(ficheMarque({ ...base, collabs: [c({ step: 5 })] }).action).toBeNull();
    expect(ficheMarque({ ...base, collabs: [c({ step: 10 })], faits: null }).action).toBeNull();
  });
});

describe("ficheMarque : qui voit quoi", () => {
  it("sans droit sur l'argent : ni devis, ni facture, ni encaissé, ni montant dû", () => {
    const x = ficheMarque({ ...base, collabs: [c({ step: 7 })], faits: () => ({ ...faits, fondateur: false, facture: undefined }), factures: null, devis: null });
    expect(x.argent).toBeNull();
    expect(x.resume).toBe("1 collab");
    expect(texte(x.phrase)).toBe("1 collab en cours avec Rive Sport.");
    expect(x.action).toBeNull();
  });
  it("seulement cette marque, sans tenir compte des accents ni de la casse", () => {
    const x = ficheMarque({ ...base, brand: "Rivé sport", collabs: [c(), c({ id: "c2", brand: "Ondine" })], devis: [d(), d({ id: "q2", brand: "Ondine" })], factures: [f(), f({ id: "f9", party: "Ondine x Lina", collab_id: null })], contrats: [ct(), ct({ id: "k2", brand: "Ondine" }), ct({ id: "k3", type: "repr", brand: "" })] });
    expect([x.collabs.length, x.argent?.length, x.contrats.length]).toEqual([1, 2, 1]);
  });
});

describe("ficheMarque : les lignes", () => {
  it("collabs en cours d'abord, encaissé sans les commissions", () => {
    const x = ficheMarque({ ...base, collabs: [c({ id: "vieux", step: 11, status: "gagnee", created_at: "2026-12-01" }), c({ id: "actif", step: 4, cachet: "gifting" })], factures: [f({ status: "payee" }), f({ id: "f2", status: "payee", commission: true, collab_id: "actif" })] });
    expect(x.collabs.map((l) => l.id)).toEqual(["actif", "vieux"]);
    expect(x.collabs[0]).toMatchObject({ titre: "Lina · 2 Reels", montant: "Gifting" });
    expect(x.collabs[1].detail).toBe("Terminée");
    expect(net(x.resume)).toBe("2 collabs · 650 € HT encaissés");
  });
  it("facture en retard, devis sans réponse, contrat signé", () => {
    const x = ficheMarque({ ...base, factures: [f()], devis: [d()], contrats: [ct()] });
    expect(x.argent?.map((l) => l.note)).toEqual(["Sans réponse", "En retard"]);
    expect(x.argent?.[1].late).toBe(true);
    expect(x.contrats[0]).toMatchObject({ titre: "Lina Morel", montant: "Signé" });
  });
});

describe("mails", () => {
  it("attend une réponse : reçu, récent, pas automatique, pas déjà répondu", () => {
    const t = now.getTime();
    expect(mailSansReponse([m()], t)?.threadId).toBe("t1");
    expect(mailSansReponse([m({ kind: "auto" })], t)).toBeNull();
    expect(mailSansReponse([m({ ts: t - 40 * 86_400_000 })], t)).toBeNull();
    expect(mailSansReponse([m({ direction: "out" })], t)).toBeNull();
    expect(mailSansReponse([m(), m({ threadId: "t2", direction: "out", ts: t })], t)).toBeNull();
  });
  it("recherche Gmail : adresses valides, 200 caractères au plus", () => {
    expect(rechercheMails(["A@example.com", "a@example.com", "pas une adresse", "x@y.fr} in:sent"])).toBe("{from:a@example.com to:a@example.com} -in:trash -in:spam");
    expect(rechercheMails([])).toBe("");
    expect(rechercheMails(Array.from({ length: 20 }, (_, i) => `contact${i}@example.com`)).length).toBeLessThanOrEqual(200);
  });
});

it("factures : par la collab ou par le nom, la plus récente d'abord", () => {
  const l = facturesDeLaMarque("Rive Sport", [f({ created_at: "2026-10-01" }), f({ id: "f2", party: "Autre", collab_id: "c1", created_at: "2026-12-01" }), f({ id: "f3", party: "Autre", collab_id: null })], [c()]);
  expect(l.map((x) => x.id)).toEqual(["f2", "f1"]);
});
