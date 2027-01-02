import { describe, expect, it } from "vitest";
import { choisirTaches, detailMontrees, donneeExpres, estSuivi, joursVus, peutRevenir, poids, quiBouge, raison, type Tache } from "./aFaire.ts";

const LUNDI = "2027-01-04";
let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const t = (texte: string, o: Partial<Tache> = {}): Tache => ({ id: id(), texte, jour: LUNDI, priorite: "moyenne", creee: "2026-12-20", createurs: [], libre: false, externe: false, qui: quiBouge(texte), ...o });

describe("quiBouge : lui seul, ou Alfred le prépare", () => {
  it.each([
    "Appeler Léa : point sur Nova (samedi 2 janvier à 11 h)",
    "Nova × Léa : décider si on fait la vidéo, puis répondre à Julie",
    "Nom de domaine : régler le renouvellement",
    "Marc : écrire la carte de vœux",
    "Émergent à appeler : Zoé",
    "Lumio × Léa : négocier la durée des droits",
    "Léa : on garde l'exclusivité Nova ?",
    "Hakim : appeler mardi 12 janvier à 18 h",
    "Agenda : donner à l'app le droit de le lire",
    "Promis à Léa : l'appeler jeudi",
    "Halto × Zoé : lui payer le solde",
    "Faire le virement à Léa",
    "Faire la déclaration URSSAF",
    "Faire la vidéo de présentation",
    "Faire un vocal à Léa",
    "Relire et signer le contrat Nova",
    "Nova × Léa : relire le contrat, puis signer",
    "Vérifier puis valider le brief Nova",
    "Envoyer le contrat et appeler Julie",
    "Faire signer le contrat à Léa puis payer l'acompte",
    "Décider si pas de réponse vendredi",
    "Nova : décider si on continue sans réponse",
    "Candidature : Maé, décider",
    "Candidature : dire oui ou non à Maé",
    "Regarder la vidéo de Léa et lui dire ce que j'en pense",
    "Donner mon avis à Léa sur le contrat",
    "Dire à Gianni qu'on change le tarif",
    "Mettre à jour la carte bancaire de l'agenda",
    "Récupérer le colis chez Léa",
    "Halto : renvoyer le colis avec l'étiquette",
    "Mettre Léa en pause ?",
    "Appeler Julie si pas de réponse",
    "Promis à Julie : se reparler en début d'année",
    "Faire signer le contrat à Léa",
    "Léa : avoir son accord pour trois mois de plus, puis préparer le contrat",
    "Nova × Léa : obtenir leur accord sur le prix",
    "Maé : répondre à ses conditions et joindre le contrat type",
  ])("à Marc : %s", (x) => expect(quiBouge(x)).toBe("marc"));
  it.each([
    "Nova × Léa : relancer Julie si pas de réponse",
    "Relancer Julie (Nova) : prise de nouvelles",
    "Nova × Léa : attendre le contrat corrigé, puis le faire signer",
    "Recontacter : Kora",
    "Conformité : Léa · Nova · mention manquante",
    "Halto × Zoé : répondre à Nadia (tarifs demandés)",
    "Halto × Zoé : lui confirmer la date",
    "Attendre la réponse de Nadia : WhatsApp ou mail ?",
    "Alfred : vérifier les liens des media kits",
    "Refus : Nora",
    "Lumio × Zoé : caler l'appel de présentation",
    "Faire le media kit de Léa",
    "Faire un récap de la collab Nova",
    "Demander à Léa de relire et signer le contrat",
    "Rappeler à Léa d'envoyer ses statistiques",
    "Vérifier si le virement de Nova est arrivé",
    "Prévenir Léa que son virement est parti",
    "Attendre la réponse de Nova, puis décider",
    "Relancer Nova pour valider le brief",
    "Préparer le contrat et l'envoyer",
  ])("à Alfred : %s", (x) => expect(quiBouge(x)).toBe("alfred"));
  it("un doute reste à Marc : rien n'est caché", () => expect(quiBouge("Améliorer la page du site")).toBe("marc"));
  it("n'enlève de sa liste que l'attente et la relance : le reste, il le prépare", () => {
    const oui = ["Recontacter : Kora", "Nova × Léa : relancer si pas de réponse sur le budget", "Kora : attendre le budget et les dates (relancer sinon)", "Halto × Zoé : avoir le budget de Nadia"];
    const non = [
      "Halto × Zoé : répondre à Nadia", "Envoyer à Nadia les statistiques de Zoé", "Lumio × Zoé : caler la visio de lundi", // à préparer
      "Nova × Léa : attendre le contrat corrigé, puis le faire signer avant le 6 janvier", "Relancer Kora pour le paiement", "Zoé : recevoir son contrat signé", // engage
      "Halto : recevoir l'aperçu et l'envoyer à Nadia 48 h avant la publication", "Appeler Léa", "Léa : avoir son accord pour trois mois",
    ];
    expect([...oui, ...non].filter(estSuivi)).toEqual(oui);
  });
  it("rendue exprès à quelqu'un : ce choix passe avant le titre, sauf la mise à son nom d'un bloc du 20 décembre", () => {
    const o = (created_at: string, assigned_at: string | null, assignee: string | null = "u") => donneeExpres({ assignee, created_at, assigned_at });
    expect(o("2027-01-04T09:00:00Z", "2027-01-05T19:00:00Z")).toBe(true);
    expect(o("2027-01-04T09:00:00Z", "2027-01-04T09:00:01Z")).toBe(false); // à son nom dès sa création
    expect(o("2026-12-01T09:00:00Z", "2026-12-20T20:15:00Z")).toBe(false);
    expect(o("2027-01-04T09:00:00Z", "2027-01-05T19:00:00Z", null)).toBe(false);
    expect(o("2027-01-04T09:00:00Z", null)).toBe(false);
  });
});

describe("poids et raison", () => {
  it("l'échéance d'abord, puis la priorité, l'argent et ce qui est promis", () => {
    const liste = [
      t("Ranger les photos", { jour: "2027-01-20" }),
      t("Choisir la photo", { jour: LUNDI }),
      t("Régler le nom de domaine, paiement en attente", { jour: LUNDI }),
      t("Décider de la suite", { jour: LUNDI, priorite: "haute" }),
      t("Choisir un logo", { jour: LUNDI, priorite: "basse" }),
      t("Filmer la présentation", { jour: "2027-01-05" }),
      t("Réfléchir au site", { jour: "" }),
    ];
    expect([...liste].sort((a, b) => poids(b, LUNDI) - poids(a, LUNDI)).map((x) => x.texte)).toEqual([
      "Décider de la suite", "Régler le nom de domaine, paiement en attente", "Choisir la photo", "Choisir un logo", "Filmer la présentation", "Réfléchir au site", "Ranger les photos",
    ]);
  });
  it("le vendredi, le prochain jour de travail est lundi", () => {
    expect(poids(t("Choisir la photo", { jour: LUNDI }), "2026-12-31")).toBe(60);
  });
  it("dit pourquoi, sans jargon", () => {
    expect(raison(t("Payer le nom de domaine", { jour: "2027-01-01" }), LUNDI)).toBe("prévue il y a 3 jours, argent");
    expect(raison(t("Appeler Léa", { jour: LUNDI, priorite: "haute" }), LUNDI)).toBe("pour aujourd'hui, urgent");
    expect(raison(t("Appeler Julie, promis", { jour: "2027-01-05" }), LUNDI)).toBe("pour demain, promis");
    expect(raison(t("Choisir la photo", { jour: "2027-01-08" }), LUNDI)).toBe("pour vendredi 8 janvier");
    expect(raison(t("Choisir la photo", { jour: "" }), LUNDI)).toBe("sans date, notée il y a 15 jours");
  });
});

describe("le rythme", () => {
  it("relit les jours où Marc a vu chaque tâche", () => {
    const [a, b] = [id(), id()];
    const vus = joursVus([{ detail: detailMontrees("2026-12-30", [a, b]) }, { detail: detailMontrees("2026-12-28", [a]) }, { detail: detailMontrees("2026-12-30", [a]) }, { detail: "n'importe quoi" }, { detail: null }]);
    expect(vus.get(a)).toEqual(["2026-12-28", "2026-12-30"]);
    expect(vus.get(b)).toEqual(["2026-12-30"]);
  });
  it("revient 2, 3 puis 5 jours de travail après, jamais deux fois le même jour", () => {
    expect(peutRevenir([], LUNDI)).toBe(true);
    expect(peutRevenir([LUNDI], LUNDI, LUNDI)).toBe(false);
    expect(peutRevenir([LUNDI], "2027-01-05")).toBe(false);
    expect(peutRevenir([LUNDI], "2027-01-06")).toBe(true);
    expect(peutRevenir(["2027-01-04", "2027-01-06"], "2027-01-08")).toBe(false);
    expect(peutRevenir(["2027-01-04", "2027-01-06"], "2027-01-11")).toBe(true);
    expect(peutRevenir(["2027-01-04", "2027-01-06", "2027-01-11"], "2027-01-15")).toBe(false);
    expect(peutRevenir(["2027-01-04", "2027-01-06", "2027-01-11"], "2027-01-18")).toBe(true);
  });
  it("revient le jour prévu, même vue la veille", () => expect(peutRevenir([LUNDI], "2027-01-05", "2027-01-05")).toBe(true));
});

describe("choisirTaches", () => {
  const vide = new Map<string, string[]>();
  it("dans un point : trois au plus, seulement ce qui est dû et qui dépend de lui", () => {
    const taches = [
      ...["Appeler Léa", "Choisir la photo", "Décider de la suite", "Signer le devis"].map((x) => t(x)),
      t("Nova × Léa : relancer Julie si pas de réponse"),
      t("Payer le nom de domaine", { jour: "2027-01-12" }),
      t("Nova : répondre à Julie", { jour: "2027-01-20" }),
    ];
    const r = choisirTaches({ taches, vus: vide, jour: LUNDI, moment: "matin" });
    expect(r.lui.map((l) => l.texte)).toEqual(["Signer le devis", "Appeler Léa", "Choisir la photo"]);
    expect(r.reste).toBe(1);
    expect(r.alfred.map((x) => x.texte)).toEqual(["Nova × Léa : relancer Julie si pas de réponse"]);
    expect(r.suivis).toHaveLength(1);
  });
  it("le soir ne redit pas le matin, et montre le prochain jour de travail", () => {
    const [a, b] = [t("Appeler Léa"), t("Choisir la photo", { jour: "2027-01-05" })];
    const r = choisirTaches({ taches: [a, b], vus: new Map([[a.id, [LUNDI]]]), jour: LUNDI, moment: "soir" });
    expect(r.lui.map((l) => l.texte)).toEqual(["Choisir la photo"]);
  });
  it("lui laisse le temps : pas le jour où il l'a notée, sauf si c'est pour aujourd'hui", () => {
    const taches = [t("Réfléchir au site", { jour: "2027-01-03", creee: LUNDI }), t("Appeler Léa", { creee: LUNDI })];
    expect(choisirTaches({ taches, vus: vide, jour: LUNDI, moment: "matin" }).lui.map((l) => l.texte)).toEqual(["Appeler Léa"]);
  });
  it("à sa demande : les cinq premières, sans rythme, puis la suite", () => {
    const taches = Array.from({ length: 7 }, (_, i) => t(`Appeler le contact ${i + 1}`, { creee: `2026-12-${10 + i}` }));
    const vus = new Map(taches.map((x) => [x.id, [LUNDI]]));
    const r = choisirTaches({ taches, vus, jour: LUNDI, moment: "demande" });
    expect(r.lui).toHaveLength(5);
    expect(r.reste).toBe(2);
    expect(choisirTaches({ taches, vus, jour: LUNDI, moment: "demande", saut: 5 }).lui.map((l) => l.texte)).toEqual(["Appeler le contact 6", "Appeler le contact 7"]);
  });
  it("« Alfred s'en charge » dans l'app passe avant le titre", () => {
    const r = choisirTaches({ taches: [t("Appeler la banque", { qui: "alfred" })], vus: vide, jour: LUNDI, moment: "demande" });
    expect([r.lui.length, r.alfred.length]).toEqual([0, 1]);
  });
  it("le même geste répété tient sur une ligne", () => {
    const taches = [...["Zoé", "Nora", "Hakim"].map((x) => t(`Émergent à appeler : ${x}`)), t("Appeler Léa", { priorite: "haute" })];
    const r = choisirTaches({ taches, vus: vide, jour: LUNDI, moment: "matin" });
    expect(r.lui.map((l) => l.texte)).toEqual(["Appeler Léa", "Émergent à appeler : 3"]);
    expect(r.lui[1].ids).toHaveLength(3);
  });
  it("vue quatre fois sans suite : une question, au même rythme, plus jamais dans la liste", () => {
    const a = t("Choisir la photo", { jour: "2026-12-10" });
    const vus = new Map([[a.id, ["2026-12-10", "2026-12-14", "2026-12-17", "2026-12-28"]]]);
    // Cinq jours de travail après le 28 décembre, sans le 1er janvier : le mardi 5.
    expect(choisirTaches({ taches: [a], vus, jour: LUNDI, moment: "matin" })).toMatchObject({ lui: [], traine: [] });
    const r = choisirTaches({ taches: [a], vus, jour: "2027-01-05", moment: "matin" });
    expect(r.lui).toEqual([]);
    expect(r.traine.map((x) => x.texte)).toEqual(["Choisir la photo"]);
    expect(choisirTaches({ taches: [a], vus: new Map([[a.id, [...vus.get(a.id)!, "2027-01-05"]]]), jour: "2027-01-06", moment: "matin" }).traine).toEqual([]);
  });
});
