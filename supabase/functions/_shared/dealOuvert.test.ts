import { describe, expect, it } from "vitest";
import {
  avancerVers, avisPrix, devisDuDeal, devisQuiAttendent, etapeDe, euros, ligneDuDeal, marqueProche, questionPourMarque, reponsesSansSuite,
  type LignePipeline, type MailVu,
} from "./dealOuvert.ts";

const ligne = (o: Partial<LignePipeline>): LignePipeline => ({ id: "p1", brand: "Nova", creator: "LÉA EXEMPLE", stage: "Contact", updated_at: "2026-12-01T10:00:00Z", ...o });

describe("le pipeline", () => {
  it("lit une étape écrite en valeur ou en libellé, et ne recule jamais", () => {
    expect(["Repérée", "Contactée", "En négociation", "Signée", "Perdue", "?"].map(etapeDe)).toEqual(["Prospection", "Contact", "Négociation", "Signé", "Perdu", null]);
    expect(avancerVers("Repérée", "Contact")).toBe("Contact");
    expect(avancerVers("En négociation", "Contact")).toBe("Négociation");
    expect(avancerVers(undefined, "Négociation")).toBe("Négociation");
  });
  it("même marque et même créateur : la ligne ouverte la plus avancée, jamais une signée ou une perdue", () => {
    const l = [ligne({ id: "perdue", stage: "Perdu" }), ligne({ id: "signee", stage: "Signé" }), ligne({ id: "contact" }), ligne({ id: "nego", stage: "Négociation" }), ligne({ id: "collab", stage: "Négociation", collab_id: "c1" })];
    expect(ligneDuDeal(l, "nova", "Léa Exemple")?.id).toBe("nego");
    expect(ligneDuDeal(l.slice(0, 2), "Nova", "Léa Exemple")).toBeNull();
  });
  it("un autre créateur est un autre deal ; une ligne sans créateur est reprise", () => {
    expect(ligneDuDeal([ligne({})], "Nova", "Zoé Exemple")).toBeNull();
    expect(ligneDuDeal([ligne({}), ligne({ id: "vide", creator: null })], "Nova", "Zoé Exemple")?.id).toBe("vide");
    expect(ligneDuDeal([ligne({})], "Nova", "")?.id).toBe("p1");
  });
  it("« Nova » et « Nova France » sont le même client, « Nike » et « Nikecraft » non", () => {
    expect(marqueProche("Nova", "Nova France")).toBe(true);
    expect(marqueProche("Nike", "Nikecraft")).toBe(false);
    expect(ligneDuDeal([ligne({ id: "proche", brand: "Nova France", stage: "Négociation" }), ligne({ id: "exacte" })], "Nova", "Léa Exemple")?.id).toBe("exacte");
  });
});

describe("le devis", () => {
  const q = (o: object) => ({ ref: "D-2026-001", brand: "Nova", creator: "Léa Exemple", status: "brouillon", createdAt: "2026-12-20", items: [{ qty: 1, unit: 900 }], ...o });
  it("met à jour le brouillon, signale celui qui est parti, ignore les anciens", () => {
    expect(devisDuDeal([q({ status: "envoye", ref: "E" }), q({ ref: "B" })], "Nova", "LÉA EXEMPLE")).toMatchObject({ brouillon: { ref: "B" } });
    expect(devisDuDeal([q({ status: "envoye", ref: "E" })], "Nova", "Léa Exemple")).toMatchObject({ envoye: { ref: "E" } });
    expect(devisDuDeal([q({ status: "refuse" }), q({ status: "accepte" }), q({ creator: "Zoé" })], "Nova", "Léa Exemple")).toBeNull();
  });
  it("dit ce qui cloche dans un prix", () => {
    expect(avisPrix({ prix: 1500, plancher: 1100 })).toEqual([]);
    expect(avisPrix({ prix: 400, plancher: 300 }).join()).toMatch(/sous le minimum/);
    expect(avisPrix({ prix: 900, plancher: 1100 }).join()).toMatch(/sous le plancher/);
    expect(avisPrix({ prix: 1500, plancher: 1100, budget: 800 }).join()).toMatch(/trop bas : propose moins de contenus/);
    expect(avisPrix({ prix: 1500, plancher: 1100, budget: 3000 }).join()).toMatch(/offre plus complète/);
    expect(avisPrix({ prix: 1500, plancher: 1100, budget: 1200 })).toEqual([]);
  });
  it("les brouillons que Marc n'a pas envoyés depuis 2 jours", () => {
    expect(devisQuiAttendent([q({}), q({ ref: "neuf", createdAt: "2026-12-25" }), q({ ref: "parti", status: "envoye" })], "2026-12-26")).toEqual([
      { ref: "D-2026-001", marque: "Nova", createur: "Léa Exemple", total: 900, depuis: "2026-12-20" },
    ]);
  });
  it("les montants sont écrits avec des espaces simples", () => expect(euros(1500)).toBe("1 500 €"));
});

it("la question à la marque : ce qu'il manque, jamais son budget", () => {
  expect(questionPourMarque([])).toBe("");
  expect(questionPourMarque(["date"])).toBe("Pour vous faire la proposition la plus juste, pouvez-vous me préciser la date de publication souhaitée ?");
  const q = questionPourMarque(["droits", "date", "contenus"]);
  expect(q).toMatch(/contenus.*, la date de publication souhaitée et où vous voulez utiliser les vidéos/);
  expect(q).not.toMatch(/budget|enveloppe/);
});

describe("les réponses restées sans suite", () => {
  const mail = (o: Partial<MailVu>): MailVu => ({ contact_email: "julie@nova.test", contact_name: "Julie", subject: "Re: Léa et vos soins", snippet: "Avec plaisir, vos tarifs ?", thread_id: "f1", box: "partnerships", created_at: "2026-12-24T09:00:00Z", ...o });
  const base = { fiches: [{ email: "julie@nova.test", brand: "Nova", tag: "Marque" }], createurs: [], lignes: [], devis: [], collabs: [], traites: [], domaineAgence: "agence.test" };
  const lire = (mails: MailVu[], o: object = {}) => reponsesSansSuite({ ...base, mails, ...o });

  it("une marque intéressée, même si son dernier mot est « merci »", () => {
    const r = lire([mail({}), mail({ snippet: "Merci !", created_at: "2026-12-24T10:00:00Z" })]);
    expect(r.interessees).toEqual([{ marque: "Nova", email: "julie@nova.test", objet: "Re: Léa et vos soins", extrait: "Avec plaisir, vos tarifs ?", fil: "f1", boite: "partnerships", le: "2026-12-24T10:00:00Z" }]);
    expect(r.aLire).toEqual([]);
  });
  it("pas claire : à lire ; un non, un « plus tard » ou un répondeur : rien", () => {
    expect(lire([mail({ snippet: "J'ajoute Agathe dans la boucle" })])).toMatchObject({ interessees: [], aLire: [{ marque: "Nova" }] });
    for (const o of [{ snippet: "Cela ne nous intéresse pas." }, { snippet: "Pas pour le moment." }, { subject: "Automatisch antwoord: Collab" }]) {
      expect(lire([mail(o)])).toEqual({ interessees: [], aLire: [] });
    }
    expect(lire([mail({}), mail({ snippet: "Finalement non merci", created_at: "2026-12-25T09:00:00Z" })])).toEqual({ interessees: [], aLire: [] });
  });
  it("ni une invitation d'agenda, ni un cœur, ni un anti-spam, ni la promo d'une marque connue", () => {
    for (const o of [
      { subject: "Accepté: Visio Nova × Agence" }, { subject: "Refusé: Visio Nova", snippet: "peut-on décaler ?" }, { snippet: "Julie reacted to your message:" },
      { snippet: "Bonjour, Je suis protégé par Protect de Mailinblack, vos tarifs" }, { subject: "Jusqu'à 40 % de rabais", snippet: "Des prix fous" },
    ]) expect(lire([mail(o)]), JSON.stringify(o)).toEqual({ interessees: [], aLire: [] });
    expect(lire([mail({ subject: "Une idée pour mars", snippet: "Nous cherchons des créateurs, vos tarifs ?" })]).interessees).toHaveLength(1);
  });
  it("ni un créateur, ni un particulier inconnu, ni une newsletter, ni l'agence", () => {
    expect(lire([mail({})], { createurs: ["JULIE@nova.test"] }).interessees).toHaveLength(0);
    expect(lire([mail({ contact_email: "zoe@gmail.com" })]).interessees).toHaveLength(0);
    expect(lire([mail({ contact_email: "news@outil.test", subject: "Nos tarifs changent", snippet: "Découvrez nos prix" })], {}).interessees).toHaveLength(1); // parle de tarifs : lue, Alfred l'écarte
    expect(lire([mail({ contact_email: "news@outil.test", subject: "La lettre du mois", snippet: "Découvrez nos prix" })]).interessees).toHaveLength(0);
    expect(lire([mail({ contact_email: "marc@agence.test" })]).interessees).toHaveLength(0);
  });
  it("déjà traitée : négociation, devis, collab ou ouvrir_deal après le mail ; un nouveau mail la fait revenir", () => {
    const apres = "2026-12-24T12:00:00Z";
    expect(lire([mail({})], { lignes: [ligne({ stage: "Négociation", updated_at: apres })] }).interessees).toHaveLength(0);
    expect(lire([mail({})], { lignes: [ligne({ stage: "Contact", updated_at: apres })] }).interessees).toHaveLength(1);
    expect(lire([mail({})], { devis: [{ brand: "Nova", createdAt: "2026-12-24" }] }).interessees).toHaveLength(0);
    expect(lire([mail({})], { collabs: [{ brand: "Nova" }] }).interessees).toHaveLength(0);
    expect(lire([mail({})], { traites: [{ fil: "f1", le: apres }] }).interessees).toHaveLength(0);
    expect(lire([mail({}), mail({ snippet: "Notre budget est de 2 000 €, quels tarifs ?", created_at: "2026-12-25T08:00:00Z" })], { traites: [{ fil: "f1", le: apres }] }).interessees).toHaveLength(1);
  });
});
