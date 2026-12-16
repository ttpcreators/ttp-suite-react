import { describe, expect, it } from "vitest";
import { actionCollab, briefPret, contenusDeLaCollab, depuis, factureDeLaCollab, mailContenu, messageRelance, phraseCollabs, rangerCollabs, type FaitsCollab } from "./collabAction";

const now = new Date(2026, 0, 20, 12);
const c = (step: number, x = {}) => ({ id: "c1", brand: "Brumea", creator: "lina morel", deliverables: "2 Reels", step, status: "active", ...x });
const f = (x: Partial<FaitsCollab> = {}): FaitsCollab => ({ brief: { id: "b", consignes: "Montrer le produit" }, contenu: false, facture: null, fondateur: true, gifting: false, payeeAuCreateur: false, ...x });
const iv = (x = {}) => ({ id: "f1", ref: "F-1", status: "attente", date: "2026-02-05", ...x });
const a = (step: number, x: Partial<FaitsCollab> = {}, cx = {}) => actionCollab(c(step, cx), f(x), now);

describe("actionCollab", () => {
  it("signature : envoyer, compléter ou créer le brief", () => {
    expect(a(1)?.geste).toBe("envoyer-brief");
    expect(a(1, { brief: { id: "b", consignes: "—" } })?.geste).toBe("completer-brief");
    expect(a(1, { brief: null })?.geste).toBe("creer-brief");
  });
  it("brief pas lu par l'app : ne prétend pas qu'il manque", () => {
    expect(a(1, { brief: undefined })?.geste).toBe("ouvrir-briefs");
  });
  it("concept proposé : à valider ; sinon relance du créateur", () => {
    expect(a(2, { brief: { id: "b", concept: "Idée", concept_status: "propose" } })).toMatchObject({ chez: "toi", geste: "valider-concept" });
    expect(a(2)).toMatchObject({ chez: "createur", geste: { relancer: "concept" }, bouton: "Relancer Lina" });
  });
  it("contenu reçu : mail à la marque, même si le tournage n'est pas coché", () => {
    expect(a(3, { contenu: true })?.geste).toBe("envoyer-contenu");
    expect(a(4, { contenu: true })).toMatchObject({ chez: "toi", geste: "envoyer-contenu" });
    expect(a(4)).toMatchObject({ chez: "createur", geste: { relancer: "contenu" } });
  });
  it("publication et stats : chez le créateur", () => {
    expect(a(5)?.geste).toEqual({ relancer: "publication" });
    expect(a(6)?.geste).toEqual({ relancer: "stats" });
  });
  it("facture : créée une seule fois", () => {
    expect(a(7)?.geste).toBe("creer-facture");
    expect(a(7, { facture: iv({ status: "brouillon" }) })?.geste).toBe("ouvrir-facture");
    expect(a(7, { facture: iv() })?.geste).toBe("ouvrir-facture");
  });
  it("paiement : attendu avant l'échéance, relance après", () => {
    const attendu = a(8, { facture: iv() });
    expect(attendu).toMatchObject({ chez: "marque" });
    expect(attendu?.geste).toBeUndefined();
    expect(a(8, { facture: iv({ date: "2026-01-10" }) })).toMatchObject({ chez: "toi", geste: "relancer-paiement" });
    expect(a(8, { facture: iv({ status: "payee" }) })?.geste).toBe("passer");
    expect(a(8, { facture: iv({ status: "brouillon" }) })?.geste).toBe("ouvrir-facture");
    expect(a(8, { facture: undefined })?.geste).toBeUndefined();
  });
  it("un membre n'a jamais de bouton facture ni versement", () => {
    for (const step of [7, 8, 9]) expect(a(step, { fondateur: false, facture: iv({ date: "2026-01-10" }) })?.geste).toBeUndefined();
    expect(a(7, { fondateur: false })?.chez).toBe("fondateur");
    expect(a(8, { fondateur: false, facture: iv() })?.detail).not.toContain("F-1");
  });
  it("versement, sauf si la marque paie le créateur ou en produits offerts", () => {
    expect(a(9)?.geste).toBe("verser");
    for (const step of [7, 8, 9]) expect(a(step, { gifting: true })?.geste).toBe("passer");
  });
  it("créateur encaisse : la commission attend que le créateur soit payé", () => {
    const x = (step: number, facture: FaitsCollab["facture"], fondateur = true) => a(step, { payeeAuCreateur: true, facture, fondateur });
    const brouillon = iv({ status: "brouillon" });
    expect(x(7, null)?.geste).toBe("creer-facture");
    // Avant le paiement : jamais de bouton qui pousse à envoyer le brouillon.
    expect(x(7, brouillon)?.geste).toBe("passer");
    expect(x(8, brouillon)).toMatchObject({ chez: "marque" });
    expect(x(8, brouillon)?.geste).toBeUndefined();
    expect(x(8, null)?.geste).toBeUndefined();
    // Une fois payé : c'est le moment.
    expect(x(9, brouillon)?.geste).toBe("ouvrir-facture");
    expect(x(9, null)?.geste).toBe("creer-facture");
    expect(x(9, iv())).toMatchObject({ chez: "createur" });
    expect(x(9, iv({ date: "2026-01-10" }))?.geste).toBe("relancer-paiement");
    expect(x(9, iv({ status: "payee" }))?.geste).toBe("passer");
    for (const step of [7, 8, 9]) expect(x(step, brouillon, false)?.geste).toBeUndefined();
    for (const step of [7, 8, 9]) expect(x(step, brouillon)?.geste).not.toBe("verser");
  });
  it("créateur encaisse, avec sa facture à la marque", () => {
    const fc = { ref: "TTP-LIN-2026-001", echeance: "2099-01-10", envoyee_at: "2026-01-01", payee_le: null };
    const x = (step: number, factureCreateur: FaitsCollab["factureCreateur"], facture: FaitsCollab["facture"] = iv({ status: "brouillon" })) => a(step, { payeeAuCreateur: true, facture, factureCreateur });
    expect(x(7, null, null)).toMatchObject({ titre: "Prépare les deux factures", geste: "creer-facture" });
    // Il fait sa facture lui-même : la commission suffit.
    expect(x(7, null)?.geste).toBe("passer");
    expect(x(7, { ...fc, envoyee_at: null })?.geste).toBe("ouvrir-facture-createur");
    expect(x(7, fc)?.geste).toBe("passer");
    expect(x(8, fc)).toMatchObject({ chez: "marque" });
    expect(x(8, { ...fc, echeance: "2020-01-10" })?.court).toBe("Relancer");
    expect(x(8, { ...fc, payee_le: "2026-01-05" })?.geste).toBe("passer");
    // Pas lue : l'ancien comportement.
    expect(x(7, undefined, null)?.titre).toBe("Prépare ta commission");
  });
  it("un seul point après un mois abrégé", () => {
    const fc = { ref: "TTP-LIN-2026-001", envoyee_at: "x", payee_le: null };
    const an = new Date().getFullYear();
    const phrases = [`${an}-12-31`, `${an}-01-01`, "2099-05-10"].flatMap((d) => [
      a(8, { facture: iv({ status: "attente", date: d }) })?.detail,
      a(8, { payeeAuCreateur: true, facture: iv({ status: "attente", date: d }) })?.detail,
      a(8, { payeeAuCreateur: true, facture: iv({ status: "brouillon" }), factureCreateur: { ...fc, echeance: d } })?.detail,
    ]);
    for (const p of phrases) {
      expect(p).toBeTruthy();
      expect(p).not.toContain("..");
    }
    expect(phrases.some((p) => /mai 2099\./.test(p ?? ""))).toBe(true);
  });
  it("bilan, puis plus rien", () => {
    expect(a(10)?.geste).toBe("bilan");
    expect(a(11)).toBeNull();
    expect(a(4, {}, { status: "perdue" })).toBeNull();
    expect(a(4, {}, { status: "gagnee" })).not.toBeNull();
  });
  it("sans créateur : le choisir avant tout", () => {
    expect(a(1, {}, { creator: null })?.geste).toBe("choisir-createur");
    expect(a(10, {}, { creator: null })?.geste).toBe("bilan");
  });
});

it("briefPret : consignes, objectif, résumé ou PDF", () => {
  expect(briefPret({ id: "b" })).toBe(false);
  expect(briefPret({ id: "b", resume: { faire: [], eviter: [] } })).toBe(false);
  expect(briefPret({ id: "b", resume: { faire: ["x"] } })).toBe(true);
  expect(briefPret({ id: "b", pdf: { docId: "d" } })).toBe(true);
});

it("factureDeLaCollab : retard d'abord, jamais une annulée", () => {
  expect(factureDeLaCollab([iv({ status: "annulee" })], now)).toBeNull();
  expect(factureDeLaCollab([iv({ id: "p", status: "payee" }), iv({ id: "r", date: "2026-01-02" }), iv({ id: "a" })], now)?.id).toBe("r");
});

it("contenusDeLaCollab : seulement les dépôts de ce créateur pour cette collab", () => {
  const d = (x = {}) => ({ id: "d", type: "contenu", path: "creator-uploads/u/contenu-lien-1.txt", name: "Contenu Brumea · lien", creator: "Lina Morel", collab_id: null as string | null, created_at: "2026-01-18T10:00:00Z", ...x });
  const garde = (x = {}) => contenusDeLaCollab([d(x)], c(4), now).length;
  expect(garde()).toBe(1);
  expect(garde({ collab_id: "c1", name: "x" })).toBe(1);
  expect(garde({ collab_id: "c2" })).toBe(0);
  expect(garde({ creator: "Noé Blanc" })).toBe(0);
  expect(garde({ path: "agence/x.mp4" })).toBe(0);
  expect(garde({ created_at: "2025-11-01T10:00:00Z" })).toBe(0);
});

it("rangerCollabs : par « chez qui », le retard en tête", () => {
  const rows = [c(1, { id: "a" }), c(4, { id: "b" }), c(7, { id: "d" }), c(11, { id: "z" })];
  const j: Record<string, number> = { a: 1, b: 2, d: 6 };
  const g = rangerCollabs(rows, (r) => actionCollab(r, f(), now), (r) => j[r.id] ?? null);
  expect(g.map((x) => [x.chez, x.lignes.map((l) => l.row.id)])).toEqual([["toi", ["d", "a"]], ["createur", ["b"]]]);
  expect(g[0].lignes[0]).toMatchObject({ retard: true, texte: "Stats à 7 jours · depuis 6 j" });
  expect(g[0].lignes[1].texte).toBe("Signature · hier");
});

it("phraseCollabs s'accorde", () => {
  const t = (x: number, y: number) => { const p = phraseCollabs(x, y); return p.fort + p.suite; };
  expect(t(2, 2)).toBe("2 collabs attendent ton action, 2 avancent sans toi.");
  expect(t(1, 1)).toBe("1 collab attend ton action, 1 avance sans toi.");
  expect(t(1, 0)).toBe("1 collab attend ton action.");
  expect(t(0, 3)).toBe("Rien à faire, 3 collabs avancent sans toi.");
  expect(t(0, 0)).toBe("Aucune collab en cours.");
  expect(depuis(0)).toBe("aujourd'hui");
});

it("messages prêts : prénom et marque, dans la langue du créateur", () => {
  expect(messageRelance("contenu", c(4))).toBe("Hello Lina, tu en es où du contenu pour Brumea ? Dès qu'il est prêt, envoie-le depuis ton espace.");
  expect(messageRelance("stats", c(6), "en")).toMatch(/^Hi Lina, .*Brumea/);
  const m = mailContenu(c(4), ["https://example.com/v"], "Ana");
  expect(m.subject).toBe("Brumea × Lina : contenu à valider");
  expect(m.body).toContain("Bonjour Ana,");
  expect(m.body).toContain("https://example.com/v");
  expect(mailContenu(c(4), []).body).toContain("en pièce jointe");
});
