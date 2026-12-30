import { describe, expect, it } from "vitest";
import { needsAction, sectionsOf } from "./aujourdhui";
import { cheminPaiement, mailsSansReponse, marquesDuJour, phraseCourte, phraseDuJour, type MarqueProspect } from "./marquesDuJour";

const TODAY = "2026-12-16";
const NOW = Date.parse("2026-12-16T09:00:00Z");
const p = (id: string, brand: string, stage: string, o: Partial<MarqueProspect> = {}): MarqueProspect => ({ id, brand, stage, value: "—", updated_at: "2026-11-20T10:00:00Z", ...o });
const base = { prospects: [], contacts: [], sequences: [], devis: [], snoozed: {}, today: TODAY, now: NOW };
const plat = (s: string) => s.replace(/[  ]/g, " ");
const devis = { id: "d1", ref: "D-1", brand: "Brumea", creator: "lina morel", status: "envoye", sentAt: "2026-12-11", items: [{ id: "l", label: "Reel", qty: 2, unit: 900 }], franchise: true };
const sequence = { statut: "en_cours", canal: "email", etape: "J+5", prochaine: "2026-12-14", createur: "lina morel", debut: "2026-12-09", maj: "2026-12-09T09:00:00Z" };

describe("marques à relancer", () => {
  it("un devis envoyé sans réponse : montant HT, jours, relance", () => {
    const [it0] = marquesDuJour({ ...base, devis: [devis] });
    expect(it0).toMatchObject({ id: "mq:devis:d1:J+5", kind: "marque", section: "marques", title: "Brumea", sub: "Devis envoyé il y a 5 j", amount: 1800, verb: "Relancer" });
    expect(marquesDuJour({ ...base, devis: [{ ...devis, relances: ["J+5"] }] })).toEqual([]);
  });

  it("immobile depuis 14 jours : contactée ou en négociation, jamais repérée, signée ou perdue", () => {
    const prospects = [p("1", "Ondine", "Contact"), p("2", "Alto Café", "En négociation", { value: "1 200 €" }), p("3", "Tempo", "Prospection"), p("4", "Volta", "Signé"), p("5", "Kelda", "Perdu"), p("6", "Rive", "Contact", { updated_at: "2026-12-10T10:00:00Z" })];
    const l = marquesDuJour({ ...base, prospects });
    expect(l.map((x) => x.title)).toEqual(["Alto Café", "Ondine"]);
    expect(l[0]).toMatchObject({ sub: "En négociation · rien depuis 25 j", amount: 1200 });
    expect(l[1].amount).toBeUndefined();
  });

  it("un échange noté sur la fiche compte ; fiches pas encore lues : aucune fausse alerte", () => {
    const prospects = [p("1", "Alto Café", "Négociation")];
    expect(marquesDuJour({ ...base, prospects, contacts: [{ id: "c", brand: "alto cafe", last_contacted: "2026-12-12" }] })).toEqual([]);
    expect(marquesDuJour({ ...base, prospects, contacts: null })).toEqual([]);
  });

  it("reprend le contact de la fiche liée pour écrire", () => {
    const contacts = [{ id: "a", brand: "Ondine", person: "Autre", email: "autre@example.com" }, { id: "b", brand: "Ondine", person: "Camille", email: "camille@example.com" }];
    expect(marquesDuJour({ ...base, prospects: [p("1", "Ondine", "Contact", { contact_id: "b" })], contacts })[0].marque).toMatchObject({ personne: "Camille", email: "camille@example.com" });
  });

  it("relance de prospection due, sauf si le mail est déjà parti", () => {
    const c = { id: "c1", brand: "Nordik", person: "—", email: "n@example.com", sequence };
    const l = marquesDuJour({ ...base, sequences: [c] });
    expect(l[0]).toMatchObject({ title: "Nordik", sub: "Relance J+5 · 2 j de retard" });
    expect(l[0].marque).toMatchObject({ raison: "sequence", personne: "", createur: "Lina Morel" });
  });

  it("une marque une seule fois, l'argent d'abord ; reportée, elle ne revient pas autrement", () => {
    const prospects = [p("1", "BRUMEA", "Négociation"), p("2", "Ondine", "Contact"), p("3", "Alto", "Négociation")];
    const sequences = [{ id: "c1", brand: "Nordik", sequence }, { id: "c2", brand: "Alto", sequence }];
    expect(marquesDuJour({ ...base, prospects, sequences, devis: [devis] }).map((x) => x.title)).toEqual(["Brumea", "Alto", "Nordik", "Ondine"]);
    expect(marquesDuJour({ ...base, prospects: [prospects[0]], devis: [devis], snoozed: { "mq:devis:d1:J+5": "2026-12-17" } })).toEqual([]);
  });

  it("en tête de page, et chaque marque demande un geste", () => {
    const l = marquesDuJour({ ...base, devis: [devis] });
    expect(sectionsOf(l, new Date(NOW)).map((s) => [s.id, s.right])).toEqual([["marques", "1"]]);
    expect(needsAction(l[0])).toBe(true);
  });
});

describe("du contact au paiement", () => {
  const prospects = [p("1", "A", "Contactée"), p("2", "B", "Négociation", { value: "1 200 €" }), p("3", "C", "Négociation", { value: "1 800 €" }), p("4", "D", "Prospection")];
  const collabs = [{ step: 2, status: "active" }, { step: 7, status: "gagnee", cachet: "900 €" }, { step: 8, status: "active" }, { step: 3, status: "perdue" }];
  const factures = [{ status: "attente", amount: "1 100 €" }, { status: "payee", amount: "500 €" }, { status: "brouillon", amount: "50 €" }];
  it("compte et additionne chaque palier", () => {
    expect(cheminPaiement({ prospects, collabs, factures }).map((x) => [x.id, x.nombre, x.montant])).toEqual([["contactees", 1, 0], ["negociation", 2, 3000], ["production", 1, 0], ["facturer", 1, 900], ["encaisser", 1, 1100]]);
  });
  it("sans accès à l'argent : ni factures, ni montant à facturer", () => {
    expect(cheminPaiement({ prospects: null, collabs, factures: null }).map((x) => [x.id, x.montant])).toEqual([["production", 0], ["facturer", 0]]);
  });
});

describe("phrase du haut", () => {
  const dit = (o: Parameters<typeof phraseDuJour>[0]) => plat(phraseDuJour(o).map((m) => m.texte).join(""));
  it("choses, marques et cible du mois", () => {
    expect(dit({ choses: 6, marques: 3, retard: 1, mois: { nom: "décembre", signe: 3400, cible: 8000 } })).toBe("Tu as 6 choses à faire, dont 3 marques à relancer. Décembre : 3 400 € signés sur 8 000 € visés.");
    expect(dit({ choses: 1, marques: 0, retard: 0, mois: { nom: "décembre", signe: 12000, cible: 8000 } })).toBe("Tu as 1 chose à faire. Objectif de décembre dépassé : 12 000 € signés pour 8 000 € visés.");
  });
  it("singulier, retard, rien à faire", () => {
    expect(dit({ choses: 1, marques: 1, retard: 0 })).toBe("Tu as 1 marque à relancer.");
    expect(dit({ choses: 4, marques: 0, retard: 2 })).toBe("Tu as 4 choses à faire, dont 2 en retard.");
    expect(dit({ choses: 1, marques: 0, retard: 0 })).toBe("Tu as 1 chose à faire.");
    expect(dit({ choses: 0, marques: 0, retard: 0 })).toBe("Rien à faire pour l'instant.");
  });
  it("app iPhone : la version courte, l'important d'abord", () => {
    const court = (choses: number, marques = 0, retard = 0, rdv = 0) => phraseCourte({ choses, marques, retard, rdv });
    const lu = (...a: Parameters<typeof court>) => plat(court(...a).map((m) => m.texte).join(""));
    expect(lu(6, 3, 1)).toBe("6 choses attendent ton action, dont 3 marques à relancer.");
    expect(lu(4, 0, 2)).toBe("4 choses attendent ton action, dont 2 en retard.");
    expect(lu(1)).toBe("1 chose attend ton action.");
    expect(lu(1, 1)).toBe("1 marque attend ta relance.");
    expect(lu(0)).toBe("Rien à faire pour l'instant.");
    expect(lu(0, 0, 0, 2)).toBe("Rien à faire, 2 rendez-vous dans la journée.");
    expect(court(6, 3).map((m) => !!m.fort)).toEqual([true, false]);
  });
});

describe("classer une marque qui ne répond pas", () => {
  const mail = (date: string, kind = "relance") => ({ date, kind, canal: "email" });
  it("compte les mails partis depuis la dernière réponse, un par jour", () => {
    const touches = [mail("2026-11-23", "contact"), mail("2026-11-23T16:42:12.000Z"), mail("2026-11-30"), mail("2026-11-30T07:50:04.000Z"), mail("2026-12-02")];
    expect(mailsSansReponse({ brand: "Ondine" }, [{ id: "c", brand: "Ondine", touches }])).toBe(3);
    // Le même journal rangé en texte se lit pareil.
    expect(mailsSansReponse({ brand: "Ondine" }, [{ id: "c", brand: "Ondine", touches: JSON.stringify(touches) }])).toBe(3);
    // Une réponse remet le compte à zéro ; un DM ne compte pas.
    const apres = [...touches, { date: "2026-12-02", kind: "reponse", canal: "email" }, mail("2026-12-04"), { date: "2026-12-05", kind: "relance", canal: "instagram" }];
    expect(mailsSansReponse({ brand: "Ondine" }, [{ id: "c", brand: "Ondine", touches: apres }])).toBe(1);
  });

  it("3 mails sans réponse : « Classer » au lieu de « Relancer »", () => {
    const touches = [mail("2026-11-10", "contact"), mail("2026-11-15"), mail("2026-11-20")];
    const l = marquesDuJour({ ...base, prospects: [p("1", "Ondine", "Contact", { contact_id: "c" })], contacts: [{ id: "c", brand: "Ondine", email: "o@example.com", touches }] });
    expect(l[0]).toMatchObject({ verb: "Classer", sub: "Contactée · 3 mails sans réponse", marque: { prospectId: "1", stage: "Contact", sansReponse: 3 } });
    const deux = marquesDuJour({ ...base, prospects: [p("1", "Ondine", "Contact", { contact_id: "c" })], contacts: [{ id: "c", brand: "Ondine", email: "o@example.com", touches: touches.slice(0, 2) }] });
    expect(deux[0]).toMatchObject({ verb: "Relancer", sub: "Contactée · rien depuis 25 j" });
  });
});
