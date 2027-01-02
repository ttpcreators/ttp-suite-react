import { describe, expect, it } from "vitest";
import { ECARTS, LECTURE_MAX, candDeLaNote, choisirCand, etatCand, jourPlusTard, ligneCand, lireCand, montree, nomEtCompte, rouvrirCand, type Candidat, type SuiviCand } from "./candidature.ts";
import { ligneAutreReseau, ligneCandidature, ligneScouting } from "./siteLead.ts";

const suivi = (o: Partial<SuiviCand> = {}): SuiviCand => ({ recue: "2026-12-28", canal: "mail", montrees: 0, dernier: null, prochain: null, ...o });
const fiche = (id: string, cand: Partial<SuiviCand> = {}, o: Partial<Candidat> = {}): Candidat => ({ id, nom: `Zoé ${id}`, compte: `@zoe.${id}`, lien: "", email: "", niche: "Fitness", note: "", status: "observation", abonnes: null, cand: suivi(cand), ...o });
const ids = (l: Candidat[]) => l.map((x) => x.id);

describe("reconnaître une candidature", () => {
  it("dans la note écrite par le formulaire du site, telle quelle", () => {
    const c = { email: "zoe@exemple.test", nom: "Zoé", compte: "@zoe.test", reseau: "instagram" as const, niche: "Fitness", message: "Bonjour" };
    const le = new Date("2026-12-20T22:30:00Z");
    expect(candDeLaNote(ligneScouting(c, le).note, "2026-12-20T22:30:01Z", "2027-01-02")).toMatchObject({ recue: "2026-12-20", canal: "site", montrees: 0 });
    // Sur une fiche repérée bien avant : le jour de sa candidature, pas celui de la fiche.
    expect(candDeLaNote(`Repérée au salon.\n${ligneCandidature(c, le)}`, "2026-09-01", "2027-01-02")).toMatchObject({ recue: "2026-12-20", canal: "site" });
    // Le profil de l'autre réseau cite la candidature, il n'en est pas une deuxième.
    expect(candDeLaNote(ligneAutreReseau({ ...c, reseau: "tiktok" }, le), "2026-09-01", "2027-01-02")).toBeNull();
  });

  it("dans les notes d'Alfred, avec la date qu'il a écrite", () => {
    for (const [note, recue] of [
      ["Candidature par mail à partnerships@ le 1er janvier 2027 à 14 h", "2027-01-01"],
      ["Candidature spontanée reçue le 31/12/2026 à 9 h 22", "2026-12-31"],
      ["Candidature reçue par mail le 22 décembre 2026 (partnerships@)", "2026-12-22"],
      ["Candidature reçue le 29/12 par mail. Lyon", "2026-12-29"],
      ["Lyon. Candidature spontanée du 8/11/2026 sur partnerships@.", "2026-11-08"],
      ["SUITE DE L'APPEL : rien d'acté.\nCandidature via le site le 2026-12-07 (Instagram)", "2026-12-07"],
      ["Candidature reçue sur partnerships@, sans date", "2027-01-02"],
    ]) expect(candDeLaNote(note, "2027-01-02", "2027-01-02")?.recue, note).toBe(recue);
    expect(candDeLaNote("Candidature reçue en DM le 29/12/2026", "2027-01-02", "2027-01-02")?.canal).toBe("dm");
    expect(candDeLaNote("Candidature reçue sur WhatsApp le 29/12/2026", "2027-01-02", "2027-01-02")?.canal).toBe("whatsapp");
  });

  it("sur une fiche plus ancienne : la dernière fois qu'il nous a écrit, sans se tromper d'année", () => {
    for (const [note, cree, recue] of [
      ["Candidature reçue le 29/12 par mail", "2026-12-01", "2026-12-29"],
      ["Candidature reçue le 29/12 par mail", "2026-06-10", "2026-12-29"],
      ["Candidature reçue le 15 octobre par mail", "2027-01-02", "2026-10-15"],
      ["Candidature reçue par mail le 8/11/2026\nCandidature via le site le 2026-12-30 : Zoé", "2026-11-08", "2026-12-30"],
      ["Candidature via le site le 2026-12-30 : Zoé\nCandidature reçue par mail le 8/11/2026", "2026-11-08", "2026-12-30"],
    ]) expect(candDeLaNote(note, cree, "2027-01-02")?.recue, note).toBe(recue);
  });

  it("pas une créatrice démarchée, ni une date impossible ou à venir", () => {
    expect(candDeLaNote("Vivier 08/12 ; la candidature « Nova » de septembre est une autre personne", "2026-12-08", "2027-01-02")).toBeNull();
    expect(candDeLaNote(null, "2026-12-08", "2027-01-02")).toBeNull();
    expect(candDeLaNote("Candidature reçue le 31/02/2026", "2026-12-08", "2027-01-02")?.recue).toBe("2026-12-08");
    expect(candDeLaNote("Candidature reçue le 5 mars 2027", "2026-12-08", "2027-01-02")?.recue).toBe("2026-12-08");
  });
});

describe("le suivi enregistré", () => {
  it("se relit tel quel, et ignore ce qui est abîmé", () => {
    const c = suivi({ abonnes: 12400, lecture: "Lyon, fitness.", avis: "oui", raison: "personne sur ce créneau", montrees: 2, dernier: "2027-01-04", prochain: "2027-01-07", suite: { quoi: "caler l'appel", le: "2027-01-08" } });
    expect(lireCand(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(lireCand({ recue: "hier" })).toBeNull();
    expect(lireCand(null)).toBeNull();
    expect(lireCand({ recue: "2026-12-28", avis: "super", montrees: -3, prochain: "bientôt", suite: { quoi: "x" }, lecture: "a".repeat(5000) })).toEqual(suivi({ lecture: "a".repeat(LECTURE_MAX) }));
  });
});

describe("elle revient jusqu'à la réponse de Marc", () => {
  it("jamais deux jours de suite, puis une fois par semaine, sans fin", () => {
    let c = suivi();
    const jours: string[] = [];
    for (let j = "2027-01-04", i = 0; i < 7; i++) {
      c = montree(c, j);
      jours.push(j);
      j = c.prochain!;
    }
    expect(jours).toEqual(["2027-01-04", "2027-01-06", "2027-01-11", "2027-01-15", "2027-01-22", "2027-01-29", "2027-02-05"]);
    expect(Math.min(...ECARTS)).toBeGreaterThan(1);
    expect(montree(c, "2027-02-05")).toBe(c); // le même jour : une seule fois comptée
  });

  it("s'arrête à sa décision, ou quand le statut change dans l'app", () => {
    expect(etatCand("observation", suivi())).toBe("a_decider");
    expect(etatCand("contacter", suivi())).toBe("interesse"); // le bouton principal de la fiche, dans l'app
    expect(etatCand("observation", suivi({ decision: "non" }))).toBe("refusee");
    expect(etatCand("discussion", suivi({ decision: "non" }))).toBe("interesse"); // l'app passe devant
    expect(etatCand("ecarte", suivi({ decision: "oui" }))).toBe("refusee");
    const l = [fiche("a", { lecture: "x", decision: "oui" }), fiche("b", { lecture: "x" }, { status: "ecarte" }), fiche("c", { lecture: "x" })];
    expect(ids(choisirCand(l, "2027-01-04").aMontrer)).toEqual(["c"]);
  });

  it("il réécrit après un refus : à trancher de nouveau, avec ce qu'on lui avait répondu, un mois après au plus tôt", () => {
    const non = suivi({ decision: "non", decideLe: "2026-11-20", pourquoi: "trop tôt", lecture: "x", montrees: 2 });
    expect(rouvrirCand(non, "ecarte", "2027-01-05", "site")).toEqual({ recue: "2027-01-05", canal: "site", montrees: 0, dernier: null, prochain: null, avant: "refusée le 20 novembre 2026 : trop tôt" });
    expect(rouvrirCand(non, "ecarte", "2026-12-19", "site")).toBeNull();
    expect(rouvrirCand(null, "ecarte", "2027-01-05", "mail")?.avant).toBe("écartée du Scouting"); // jamais candidate avant
    // Écartée dans l'app peu après sa demande : pas de date de refus, mais il est forcément récent.
    expect(rouvrirCand(suivi({ recue: "2026-12-28" }), "ecarte", "2027-01-05", "site")).toBeNull();
    for (const [c, statut] of [[null, "observation"], [suivi(), "observation"], [suivi({ decision: "oui", decideLe: "2026-11-01" }), "discussion"], [non, "signe"]] as const) expect(rouvrirCand(c, statut, "2027-01-05", "site")).toBeNull();
  });

  it("« Plus tard » : son jour, sinon celui de l'avis, sinon dans une semaine, toujours un jour ouvré", () => {
    expect(jourPlusTard(suivi(), "2027-01-04")).toBe("2027-01-11");
    expect(jourPlusTard(suivi({ revoir: "2027-03-01" }), "2027-01-04")).toBe("2027-03-01");
    expect(jourPlusTard(suivi({ revoir: "2027-03-01" }), "2027-01-04", "2027-02-06")).toBe("2027-02-08"); // un samedi
    expect(jourPlusTard(suivi({ revoir: "2026-12-01" }), "2027-01-04", "2020-01-01")).toBe("2027-01-11"); // dates passées
  });
});

describe("ce qu'on montre aujourd'hui", () => {
  const LUNDI = "2027-01-04";
  it("trois au plus : les nouvelles d'abord, les plus prometteuses, puis les plus anciennes", () => {
    const l = [
      fiche("vue", { lecture: "x", avis: "oui", montrees: 1, dernier: "2026-12-30", prochain: LUNDI }),
      fiche("non", { lecture: "x", avis: "non" }),
      fiche("revoir", { lecture: "x", avis: "a_revoir" }),
      fiche("oui", { lecture: "x", avis: "oui", recue: "2026-12-30" }),
      fiche("ouiAncien", { lecture: "x", avis: "oui", recue: "2026-12-20" }),
    ];
    expect(ids(choisirCand(l, LUNDI).aMontrer)).toEqual(["ouiAncien", "oui", "revoir"]);
  });

  it("sans la lecture d'Alfred : il la fait d'abord ; sans nouvelles de lui, on la montre quand même", () => {
    const l = [fiche("lue", { lecture: "x" }), fiche("pasLue"), fiche("pasLue2", { recue: "2026-12-18" })];
    expect(ids(choisirCand(l, LUNDI).aMontrer)).toEqual(["lue"]);
    expect(ids(choisirCand(l, LUNDI).aLire)).toEqual(["pasLue2", "pasLue"]);
    expect(ids(choisirCand(l, LUNDI, true).aMontrer)).toEqual(["pasLue2", "lue", "pasLue"]);
    expect(choisirCand(l, LUNDI, true).aLire).toEqual([]);
  });

  it("rien le week-end, un jour férié, avant sa date, ni deux fois le même jour", () => {
    const l = [fiche("a", { lecture: "x" })];
    for (const j of ["2027-01-01", "2027-01-02", "2027-01-03"]) expect(choisirCand(l, j)).toEqual({ aMontrer: [], aLire: [] });
    expect(choisirCand([fiche("a", { lecture: "x", prochain: "2027-01-06" })], LUNDI).aMontrer).toEqual([]);
    expect(choisirCand([fiche("a", { lecture: "x", dernier: LUNDI })], LUNDI).aMontrer).toEqual([]);
  });
});

it("la ligne d'Alfred dit qui, depuis quand, son avis et la suite", () => {
  expect(ligneCand(fiche("1", { avis: "oui", lecture: "x", montrees: 2, dernier: "2027-01-06", prochain: "2027-01-11" }, { abonnes: 12400 })))
    .toBe(`Zoé 1 (@zoe.1) · ${(12400).toLocaleString("fr-FR")} abonnés · Fitness · reçue le 28 décembre par mail · avis oui · montrée 2 fois, revient le 11 janvier [scouting 1]`);
  expect(ligneCand(fiche("5", { avant: "refusée le 20 novembre : trop tôt" }))).toContain("reçue le 28 décembre par mail (déjà refusée le 20 novembre : trop tôt)");
  expect(ligneCand(fiche("2", { recue: "2027-01-01" }))).toContain("reçue le 1er janvier par mail · pas encore lue · pas encore montrée");
  expect(ligneCand(fiche("3", { decision: "oui" }, { status: "discussion" }))).toContain("aucune prochaine étape notée");
  expect(ligneCand(fiche("4", { decision: "non", decideLe: "2027-01-05", pourquoi: "trop tôt" }, { status: "ecarte" }))).toContain("refusée le 5 janvier : trop tôt");
});

it("le nom et son @, pour ouvrir le profil d'un toucher ; sans @, la ligne le dit tant que Marc n'a pas tranché", () => {
  expect(nomEtCompte({ nom: "Zoé Test", compte: "@zoe.test", lien: "https://www.instagram.com/zoe.test/" })).toBe("Zoé Test (@zoe.test)");
  expect(nomEtCompte({ nom: "Zoé Test", compte: "@zoe.test", lien: "https://www.tiktok.com/@zoe.test" })).toBe("Zoé Test (@zoe.test, TikTok)");
  expect(nomEtCompte({ nom: "Zoé Test", compte: "", lien: "" })).toBe("Zoé Test");
  expect(ligneCand(fiche("6", {}, { compte: "" }))).toContain("Zoé 6 (son @ manque) · Fitness");
  expect(ligneCand(fiche("7", { decision: "non", decideLe: "2027-01-05" }, { compte: "", status: "ecarte" }))).not.toContain("son @ manque");
});
