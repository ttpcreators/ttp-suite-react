import { describe, expect, it } from "vitest";
import { actionDeLaNouvelle, BAIL_MS, contextePasParti, dejaTente, demandeCorriger, demandeRefaire, enCours, estProspection, GRACE_MS, lireEchec, misDeCote, nouvellesALivrer, parLeServeur, pourquoiAttendre, prochainMatin, quandPart, raisonPasParti, sansSuite, SECOURS_MS, sortDeLaNouvelle, texteAccord, traceEssai, type MailValide } from "./envoisValides.ts";
import { OUTIL_BROUILLON } from "./verrouAgent.ts";

const ID = "00000000-0000-4000-8000-0000000000a1";
const T = Date.parse("2027-01-04T10:00:00Z");
const iso = (d: number) => new Date(T + d).toISOString();
const outilMail = { nom: OUTIL_BROUILLON, arguments: { boite: "partnerships", brouillon: "r-123" }, empreinte: "e" };
const mail = (o: Partial<MailValide> = {}): MailValide => ({ id: ID, type: "brouillon_mail", statut: "valide", contexte: "De : x · Objet : y", outil: outilMail, valide_par: "marc", valide_le: iso(-60_000), traite_le: iso(-60_000), reporte_jusqu: null, grant_id: "g", ...o });
const action = (o: Partial<MailValide> = {}): MailValide => mail({ type: "alerte", outil: { nom: "creer_element", arguments: { table: "collabs" } }, ...o });

describe("ce que le serveur fait lui même", () => {
  it("un mail relevé par lui, une action exacte ; jamais la prospection ni un message à copier", () => {
    expect(parLeServeur(mail())).toBe(true);
    expect(parLeServeur(action())).toBe(true);
    expect(parLeServeur(mail({ contexte: "Prospection · relance" }))).toBe(false);
    expect(parLeServeur(mail({ outil: null }))).toBe(false);
    expect(parLeServeur(mail({ type: "whatsapp", outil: null }))).toBe(false);
    expect(parLeServeur(mail({ grant_id: null }))).toBe(false);
    // Un brouillon glissé dans une action ne passe pas par le chemin des actions.
    expect(parLeServeur(action({ outil: outilMail }))).toBe(false);
    expect(estProspection("prospection ·  x")).toBe(true);
    expect(estProspection("Relance de prospection · x")).toBe(false);
  });

  it("rien ne part avant 20 secondes, ni sans validation de quelqu'un, ni après 7 jours", () => {
    expect(pourquoiAttendre(mail(), T)).toBeNull();
    expect(pourquoiAttendre(mail({ valide_le: iso(-GRACE_MS + 1000), traite_le: null }), T)).toBe("delai");
    expect(pourquoiAttendre(mail({ statut: "a_valider" }), T)).toBe("pas_valide");
    expect(pourquoiAttendre(mail({ valide_par: null }), T)).toBe("pas_valide");
    expect(pourquoiAttendre(mail({ statut: "envoye" }), T)).toBe("pas_valide");
    expect(pourquoiAttendre(mail({ valide_le: iso(-8 * 86_400_000) }), T)).toBe("perimee");
  });

  it("« Envoyer demain 9 h » attend son heure, puis part", () => {
    expect(pourquoiAttendre(mail({ reporte_jusqu: iso(3_600_000) }), T)).toBe("programme");
    expect(pourquoiAttendre(mail({ reporte_jusqu: iso(-30_000), valide_le: iso(-50_000_000) }), T)).toBeNull();
  });

  it("Gmail s'est tu : la ligne garde la trace de l'essai sans être prise, et le passage suivant recommence", () => {
    // Validé il y a 25 secondes : la trace tombe dans le futur, et ne bloque pourtant rien.
    const a = mail({ valide_le: iso(-25_000), traite_le: iso(-25_000) });
    const trace = { ...a, traite_le: traceEssai(a, T) };
    expect(dejaTente(a)).toBe(false);
    expect(dejaTente(trace)).toBe(true);
    expect(enCours(trace, T)).toBe(false);
    expect(pourquoiAttendre(trace, T)).toBeNull();
    // Validé il y a longtemps : l'essai est daté de maintenant.
    expect(traceEssai(mail({ valide_le: iso(-3_600_000) }), T)).toBe(iso(0));
    // Sans validation, rien n'est « en cours ».
    expect(enCours({ traite_le: null, valide_le: null }, T)).toBe(false);
  });

  it("remis à plus tard par Marc : de côté jusqu'à son heure, ou tant qu'il n'en a pas dit", () => {
    expect(misDeCote({ statut: "reporte", reporte_jusqu: iso(3_600_000) }, T)).toBe(true);
    expect(misDeCote({ statut: "reporte", reporte_jusqu: null }, T)).toBe(true);
    expect(misDeCote({ statut: "reporte", reporte_jusqu: iso(-1000) }, T)).toBe(false);
    expect(misDeCote({ statut: "a_valider", reporte_jusqu: iso(3_600_000) }, T)).toBe(false);
  });

  it("validé par Gianni : une ligne, les noms jusqu'à trois", () => {
    expect(texteAccord("Gianni", ["Réponse à Julie (Nova)"])).toBe("Gianni est d'accord : Réponse à Julie (Nova). Il manque ton oui.");
    expect(texteAccord("Gianni", ["a", "b", "c", "d"])).toBe("Gianni est d'accord : 4 envois. Il manque ton oui.");
  });

  it("un envoi en cours n'est pas repris avant 5 minutes ; coupé, il l'est", () => {
    const pris = mail({ traite_le: iso(BAIL_MS) });
    expect(enCours(pris, T)).toBe(true);
    expect(pourquoiAttendre(pris, T)).toBe("en_cours");
    expect(pourquoiAttendre(pris, T + BAIL_MS)).toBeNull();
    expect(dejaTente(pris)).toBe(true);
    expect(dejaTente(mail())).toBe(false);
  });

  it("après dix minutes d'échecs, un essai toutes les 5 minutes", () => {
    const vieux = mail({ valide_le: iso(-20 * 60_000), traite_le: iso(-20 * 60_000) });
    const minutes = Array.from({ length: 10 }, (_, i) => pourquoiAttendre(vieux, T + i * 60_000));
    expect(minutes.filter((x) => x === null)).toHaveLength(2);
    expect(minutes.filter((x) => x === "espace")).toHaveLength(8);
  });
});

describe("ce qu'Alfred apprend", () => {
  const nouvelle = (id: number, a: string) => ({ id, type: "valide_dans_app", detail: `Relance [action ${a}]` });
  it("gardée pendant que le serveur s'en occupe, puis « mail parti », ou à lui si rien n'est fait", () => {
    expect(actionDeLaNouvelle(`x [action ${ID.toUpperCase()}]`)).toBe(ID);
    expect(actionDeLaNouvelle("x")).toBeNull();
    expect(sortDeLaNouvelle(mail(), T)).toBe("garder");
    expect(sortDeLaNouvelle(mail({ valide_le: iso(-SECOURS_MS) }), T)).toBe("donner");
    expect(sortDeLaNouvelle(mail({ statut: "envoye" }), T)).toBe("parti");
    expect(sortDeLaNouvelle(action({ statut: "envoye" }), T)).toBe("jeter"); // « action faite » le dit déjà
    expect(sortDeLaNouvelle(mail({ statut: "a_valider" }), T)).toBe("jeter"); // annulé
    expect(sortDeLaNouvelle(mail({ statut: "ecarte" }), T)).toBe("jeter");
    expect(sortDeLaNouvelle(mail({ contexte: "Prospection · x" }), T)).toBe("donner");
    expect(sortDeLaNouvelle(undefined, T)).toBe("donner");
    // Programmé pour demain : rien avant l'heure, ni dans les 5 minutes qui suivent.
    expect(sortDeLaNouvelle(mail({ valide_le: iso(-60 * 60_000), reporte_jusqu: iso(3_600_000) }), T)).toBe("garder");
  });
  it("les autres nouvelles passent toujours ; un mail parti ne réveille pas Alfred", () => {
    const B = ID.replace("0a", "1b"), C = ID.replace("0a", "2c");
    const actions = new Map([[ID, mail()], [B, mail({ id: B, statut: "envoye" })], [C, mail({ id: C, statut: "a_valider" })]]);
    const r = nouvellesALivrer([nouvelle(1, ID), nouvelle(2, B), { id: 3, type: "mail_recu", detail: `[action ${ID}]` }, nouvelle(4, C)], actions, T);
    expect(r.livres).toEqual([2, 3, 4]);
    expect(r.donner).toEqual([{ ...nouvelle(2, B), type: "mail_envoye", silencieux: true }, { id: 3, type: "mail_recu", detail: `[action ${ID}]` }]);
  });
  it("cinquante à la fois, le reste au pouls suivant", () => {
    const r = nouvellesALivrer(Array.from({ length: 80 }, (_, i) => ({ id: i, type: "mail_recu" })), new Map(), T);
    expect(r.donner).toHaveLength(50);
    expect(r.livres).toHaveLength(50);
  });
  it("les actions sans suite n'ont pas besoin de le réveiller", () => {
    expect(sansSuite("noter_lecon")).toBe(true);
    expect(sansSuite("creer_element")).toBe(false);
    expect(sansSuite("preparer_facture")).toBe(false);
  });
});

describe("un échec, en clair", () => {
  it("dans le doute on recommence, jamais un faux « parti »", () => {
    expect(lireEchec("draft_changed")).toEqual({ etat: "change" });
    expect(lireEchec("gmail_404 : not found")).toEqual({ etat: "absent" });
    expect(lireEchec("kit_refuse: Rien n'est envoyé : une place est restée vide")).toEqual({ etat: "refuse", raison: "une place est restée vide" });
    expect(lireEchec("gmail_400 invalid")).toMatchObject({ etat: "refuse" });
    // La base de l'app se tait : ni la connexion ni l'équipe n'ont changé, on recommence.
    for (const m of ["connexion illisible : timeout", "comptes illisibles : timeout"]) expect(lireEchec(m), m).toEqual({ etat: "reessai", raison: "l'app ne répond pas" });
    for (const m of ["gmail_503", "TimeoutError", "gmail_429", "", "invalid_grant"]) expect(lireEchec(m), m).toMatchObject({ etat: "reessai" });
  });
  it("la raison se range et se relit, sans s'empiler ni couper la carte", () => {
    const un = contextePasParti("De : x · Objet : y", "adresse · refusée");
    expect(raisonPasParti(un)).toBe("adresse , refusée");
    expect(un.endsWith("· De : x · Objet : y")).toBe(true);
    const deux = contextePasParti(un, "Gmail refuse");
    expect(deux).toBe("Pas parti : Gmail refuse · De : x · Objet : y");
    expect(raisonPasParti("De : x · Objet : y")).toBeNull();
  });
  it("Alfred corrige et repropose, Marc n'a rien à faire", () => {
    const d = demandeCorriger({ id: ID, cible: "Nova" }, "adresse refusée", "r-123", "talent");
    expect(d.texte).toContain("Règle le problème toi même (boite talent, brouillon r-123)");
    expect(d.contexte).toContain(ID);
    expect(demandeRefaire({ id: ID }, "creer_meet", "Google ne répond pas").texte).toContain("repropose l'action corrigée");
  });
});

describe("le prochain matin", () => {
  const le = (s: string) => prochainMatin(new Date(s));
  it("demain, ou le premier jour ouvré", () => {
    expect(le("2027-01-04T17:00:00Z")).toEqual({ iso: "2027-01-05T08:00:00.000Z", quand: "demain" });
    expect(le("2027-01-08T17:00:00Z")).toEqual({ iso: "2027-01-11T08:00:00.000Z", quand: "lundi" }); // vendredi
    expect(le("2026-12-31T17:00:00Z")).toEqual({ iso: "2027-01-04T08:00:00.000Z", quand: "lundi" }); // jour de l'an, puis week-end
    expect(le("2027-07-05T17:00:00Z").iso).toBe("2027-07-06T07:00:00.000Z"); // heure d'été
    expect(le("2027-01-04T23:30:00Z")).toEqual({ iso: "2027-01-06T08:00:00.000Z", quand: "demain" }); // déjà mardi à Paris
  });
  it("le jour et l'heure, en clair", () => {
    const m = new Date("2027-01-04T10:00:00Z");
    expect(quandPart("2027-01-05T08:00:00Z", m)).toBe("demain à 9 h");
    expect(quandPart("2027-01-04T13:30:00Z", m)).toBe("aujourd'hui à 14 h 30");
    expect(quandPart("2027-01-07T08:00:00Z", m)).toBe("jeudi à 9 h");
    expect(quandPart("2027-01-20T08:00:00Z", m)).toBe("le 20 janvier à 9 h");
    expect(quandPart(null, m)).toBe("");
  });
});
