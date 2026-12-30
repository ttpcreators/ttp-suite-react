import { describe, expect, it } from "vitest";
import { parJourLe,
  ANCRE_REBOND_JOURS, REGLES, adresses, cleSociete, dansLaFenetre, etatPalier, journalDesAdresses, ligneFile, lignesVers, planifier, prochainCreneau, quandCourt, raisonDeBloquer, rebondAncre, rebondsAncres, rebondsDuJournal, rebondsQuiComptent,
  texteListe,
} from "./fileEnvoi.ts";

// Le mercredi 25 novembre 2026, Paris est à UTC+1.
const at = (iso: string) => new Date(iso);

describe("file d'envoi : heures d'envoi", () => {
  it("jours ouvrés, de 8 h 30 à 20 h 30 à Paris", () => {
    expect(dansLaFenetre(at("2026-11-25T07:29:00Z"))).toBe(false); // 8 h 29
    expect(dansLaFenetre(at("2026-11-25T07:30:00Z"))).toBe(true); // 8 h 30
    expect(dansLaFenetre(at("2026-11-25T19:29:00Z"))).toBe(true); // 20 h 29
    expect(dansLaFenetre(at("2026-11-25T19:30:00Z"))).toBe(false); // 20 h 30
    expect(dansLaFenetre(at("2026-11-28T10:00:00Z"))).toBe(false); // samedi
  });
  it("le prochain créneau : tout de suite, plus tard le jour même, ou lundi", () => {
    expect(prochainCreneau(at("2026-11-25T10:00:00Z")).toISOString()).toBe("2026-11-25T10:00:00.000Z");
    expect(prochainCreneau(at("2026-11-25T05:00:00Z")).toISOString()).toBe("2026-11-25T07:30:00.000Z");
    expect(prochainCreneau(at("2026-11-25T20:00:00Z")).toISOString()).toBe("2026-11-26T07:30:00.000Z");
    expect(prochainCreneau(at("2026-11-27T20:00:00Z")).toISOString()).toBe("2026-11-30T07:30:00.000Z"); // vendredi soir → lundi
  });
});

describe("file d'envoi : planification", () => {
  const fixe = () => 0.5; // écart de 5 minutes
  it("espace les mails de 3 à 7 minutes, à partir d'une minute après maintenant", () => {
    const t = planifier(3, at("2026-11-25T09:00:00Z"), [], REGLES, fixe).map((d) => d.toISOString());
    expect(t).toEqual(["2026-11-25T09:01:00.000Z", "2026-11-25T09:06:00.000Z", "2026-11-25T09:11:00.000Z"]);
  });
  it("part après les mails déjà prévus de la boîte", () => {
    const t = planifier(1, at("2026-11-25T09:00:00Z"), [at("2026-11-25T11:00:00Z")], REGLES, fixe);
    expect(t[0].toISOString()).toBe("2026-11-25T11:03:00.000Z");
  });
  it("la nuit : le lendemain à 8 h 30", () => {
    expect(planifier(1, at("2026-11-25T22:00:00Z"), [], REGLES, fixe)[0].toISOString()).toBe("2026-11-26T07:30:00.000Z");
  });
  it("au-delà du plafond du jour : le jour ouvré suivant", () => {
    const r = { ...REGLES, parJour: 2 };
    const t = planifier(3, at("2026-11-27T09:00:00Z"), [], r, fixe).map((d) => d.toISOString());
    expect(t).toEqual(["2026-11-27T09:01:00.000Z", "2026-11-27T09:06:00.000Z", "2026-11-30T07:30:00.000Z"]);
    const plein = planifier(1, at("2026-11-25T09:00:00Z"), [at("2026-11-25T08:00:00Z"), at("2026-11-25T08:10:00Z")], r, fixe);
    expect(plein[0].toISOString()).toBe("2026-11-26T07:30:00.000Z");
  });
  it("plafond par paliers datés : 50 par boîte, puis 80 à partir du 14/12/2026", () => {
    expect(parJourLe("2026-12-09")).toBe(50);
    expect(parJourLe("2026-12-13")).toBe(50);
    expect(parJourLe("2026-12-14")).toBe(80);
    expect(parJourLe("2026-12-20")).toBe(80);
    expect(parJourLe("2026-12-21")).toBe(80);
    expect(parJourLe("2027-01-05")).toBe(80);
    const r = { ...REGLES, parJour: 2, paliersParJour: [{ depuis: "2026-11-30", parJour: 3 }] };
    const deja = [at("2026-11-27T08:00:00Z"), at("2026-11-27T08:10:00Z"), at("2026-11-30T08:00:00Z"), at("2026-11-30T08:10:00Z")];
    const t = planifier(2, at("2026-11-27T09:00:00Z"), deja, r, fixe).map((d) => d.toISOString());
    expect(t[0].startsWith("2026-11-30")).toBe(true);
    expect(t[1].startsWith("2026-12-01")).toBe(true);
  });
  it("tous les envois restent dans la fenêtre", () => {
    const t = planifier(120, at("2026-11-25T16:50:00Z"), [], REGLES);
    expect(t.every((d) => dansLaFenetre(d))).toBe(true);
    expect(new Set(t.map((d) => d.toISOString())).size).toBe(120);
  });
  it("jamais un jour férié : Noël tombe un vendredi, la file reprend le lundi", () => {
    expect(dansLaFenetre(at("2026-12-24T10:00:00Z"))).toBe(true);
    expect(dansLaFenetre(at("2026-12-25T10:00:00Z"))).toBe(false);
    expect(prochainCreneau(at("2026-12-24T20:00:00Z")).toISOString()).toBe("2026-12-28T07:30:00.000Z");
    const jours = planifier(100, at("2026-12-24T15:00:00Z"), []).map((d) => d.toISOString().slice(0, 10));
    expect(new Set(jours)).toEqual(new Set(["2026-12-24", "2026-12-28"]));
  });
});

describe("file d'envoi : ce qui bloque un mail", () => {
  const base = { reponse: false, liste: [], enErreur: [], recents: [], maintenant: at("2026-11-25T10:00:00Z") };
  it("lit les adresses et la société", () => {
    expect(adresses("Julie <Julie@Nova.fr>, presse@nova.fr, julie@nova.fr")).toEqual(["julie@nova.fr", "presse@nova.fr"]);
    expect(cleSociete("Julie@Nova.fr")).toBe("nova.fr");
    expect(cleSociete("novaparis@gmail.com")).toBe("novaparis@gmail.com");
  });
  it("la liste « ne plus contacter », par adresse ou par domaine", () => {
    expect(raisonDeBloquer({ ...base, destinataires: ["julie@nova.fr"], liste: [{ email: "Julie@Nova.fr", domaine: null, raison: "refus" }] })).toBe("julie@nova.fr est dans la liste « ne plus contacter » (refus)");
    expect(raisonDeBloquer({ ...base, destinataires: ["presse@nova.fr"], liste: [{ email: null, domaine: "@nova.fr", raison: "arret" }] })).toContain("ne plus contacter");
    expect(raisonDeBloquer({ ...base, reponse: true, destinataires: ["presse@nova.fr"], liste: [{ email: null, domaine: "nova.fr", raison: "arret" }] })).toContain("ne plus contacter");
  });
  it("l'adresse en erreur", () => {
    expect(raisonDeBloquer({ ...base, destinataires: ["julie@nova.fr"], enErreur: ["JULIE@nova.fr"] })).toBe("julie@nova.fr est marquée « adresse en erreur » sur sa fiche");
  });
  it("un premier mail à la même société depuis moins de 30 jours, pas une réponse", () => {
    const recents = [{ email: "contact@nova.fr", at: "2026-11-10T09:00:00Z" }];
    expect(raisonDeBloquer({ ...base, destinataires: ["julie@nova.fr"], recents })).toBe("un premier mail est déjà parti chez nova.fr le 10 nov. (contact@nova.fr) : pas de nouveau premier mail à la même société avant 30 jours");
    expect(raisonDeBloquer({ ...base, reponse: true, destinataires: ["julie@nova.fr"], recents })).toBeNull();
    expect(raisonDeBloquer({ ...base, destinataires: ["julie@nova.fr"], recents: [{ email: "contact@nova.fr", at: "2026-10-20T09:00:00Z" }] })).toBeNull();
    expect(raisonDeBloquer({ ...base, destinataires: ["a@gmail.com"], recents: [{ email: "b@gmail.com", at: "2026-11-20T09:00:00Z" }] })).toBeNull();
  });
  it("les adresses de l'agence ne bloquent jamais", () => {
    expect(raisonDeBloquer({ ...base, destinataires: ["talent@ttpcreators.pro"], recents: [{ email: "partnerships@ttpcreators.pro", at: "2026-11-24T09:00:00Z" }] })).toBeNull();
  });
  it("sans règle des 30 jours (envoi direct, brouillon) : la liste et les erreurs comptent encore", () => {
    const recents = [{ email: "contact@nova.fr", at: "2026-11-10T09:00:00Z" }];
    expect(raisonDeBloquer({ ...base, doublon: false, destinataires: ["julie@nova.fr"], recents })).toBeNull();
    expect(raisonDeBloquer({ ...base, doublon: false, destinataires: ["julie@nova.fr"], liste: [{ email: "julie@nova.fr", domaine: null, raison: "refus" }] })).toContain("ne plus contacter");
  });
  it("la réponse dans un fil : la liste bloque tout tant que Marc n'a pas choisi la règle", () => {
    const liste = [{ email: "julie@nova.fr", domaine: null, raison: "refus" }, { email: "paul@nova.fr", domaine: null, raison: "arret" }];
    expect(REGLES.reponseMalgreListe).toEqual([]);
    expect(raisonDeBloquer({ ...base, reponse: true, destinataires: ["julie@nova.fr"], liste })).toContain("(refus)");
    // Une règle possible : « refus » et « autre » laissent passer une réponse, « arret » et « rebond » non.
    const r = { ...REGLES, reponseMalgreListe: ["refus", "autre"] };
    expect(raisonDeBloquer({ ...base, r, reponse: true, destinataires: ["julie@nova.fr"], liste })).toBeNull();
    expect(raisonDeBloquer({ ...base, r, reponse: true, destinataires: ["paul@nova.fr"], liste })).toContain("(arret)");
    expect(raisonDeBloquer({ ...base, r, reponse: false, destinataires: ["julie@nova.fr"], liste })).toContain("(refus)");
    expect(raisonDeBloquer({ ...base, r, doublon: false, destinataires: ["julie@nova.fr"], liste })).toContain("(refus)");
  });
  it("un rebond du journal bloque l'adresse, réponse comprise, et le refus dit comment en sortir", () => {
    const rebonds = [{ email: "Jean@Marque-Exemple.fr", at: "2026-11-24T07:35:00Z" }];
    const refus = raisonDeBloquer({ ...base, destinataires: ["jean@marque-exemple.fr"], rebonds });
    expect(refus).toContain("jean@marque-exemple.fr a renvoyé un rebond le 24 nov. (adresse refusée par son serveur, pas revérifiée depuis)");
    expect(refus).toContain("Si l'adresse est bonne : écris depuis Gmail");
    expect(refus).toContain("dès qu'un mail d'elle arrive");
    expect(raisonDeBloquer({ ...base, reponse: true, destinataires: ["jean@marque-exemple.fr"], rebonds })).toContain("rebond");
    expect(raisonDeBloquer({ ...base, destinataires: ["autre@marque-exemple.fr"], rebonds })).toBeNull();
    // Date illisible : le refus tient, sans date inventée.
    expect(raisonDeBloquer({ ...base, destinataires: ["jean@marque-exemple.fr"], rebonds: [{ email: "jean@marque-exemple.fr", at: "" }] })).toContain("a renvoyé un rebond (adresse refusée");
  });
  it("réponse dans un fil malgré un rebond du journal : réglage prêt, pas tranché", () => {
    const rebonds = [{ email: "jean@marque-exemple.fr", at: "2026-11-24T07:35:00Z" }];
    expect(REGLES.rebondBloqueReponse).toBe(true);
    const r = { ...REGLES, rebondBloqueReponse: false };
    expect(raisonDeBloquer({ ...base, r, reponse: true, destinataires: ["jean@marque-exemple.fr"], rebonds })).toBeNull();
    expect(raisonDeBloquer({ ...base, r, reponse: false, destinataires: ["jean@marque-exemple.fr"], rebonds })).toContain("rebond");
    // La fiche « adresse en erreur » bloque toujours, réponse comprise.
    expect(raisonDeBloquer({ ...base, r, reponse: true, destinataires: ["jean@marque-exemple.fr"], enErreur: ["jean@marque-exemple.fr"] })).toContain("adresse en erreur");
  });
  it("un rebond compte tant que la fiche n'a pas été revérifiée depuis", () => {
    const rebonds = [{ email: "jean@marque-exemple.fr", at: "2026-11-26T07:35:00Z" }];
    // Sans fiche, ou fiche créée ensuite sans vérification : le rebond compte.
    expect(rebondsQuiComptent(rebonds, [])).toEqual(rebonds);
    expect(rebondsQuiComptent(rebonds, [{ email: "Jean@Marque-Exemple.fr", le: null }])).toEqual(rebonds);
    // Vérifiée avant le rebond (mail parti à 8 h 30) : il compte encore.
    expect(rebondsQuiComptent(rebonds, [{ email: "jean@marque-exemple.fr", le: "2026-11-26T07:30:00Z" }])).toEqual(rebonds);
    // Revérifiée après le rebond : la fiche fait foi.
    expect(rebondsQuiComptent(rebonds, [{ email: "jean@marque-exemple.fr", le: "2026-11-27T09:00:00Z" }])).toEqual([]);
    expect(rebondsQuiComptent(rebonds, [{ email: "jean@marque-exemple.fr", le: "hier" }])).toEqual(rebonds);
  });
  it("un mail reçu de l'adresse après le rebond lève le blocage (elle marche)", () => {
    const rebonds = [{ email: "jean@marque-exemple.fr", at: "2026-11-26T07:35:00Z" }];
    expect(rebondsQuiComptent(rebonds, [], [{ email: "Jean@Marque-Exemple.fr", at: "2026-11-26T15:00:00Z" }])).toEqual([]);
    // Reçu avant le rebond, ou d'une autre adresse : le rebond compte encore.
    expect(rebondsQuiComptent(rebonds, [], [{ email: "jean@marque-exemple.fr", at: "2026-11-20T09:00:00Z" }])).toEqual(rebonds);
    expect(rebondsQuiComptent(rebonds, [], [{ email: "paul@marque-exemple.fr", at: "2026-11-26T15:00:00Z" }])).toEqual(rebonds);
  });
});

describe("file d'envoi : rebonds lus dans le journal des mails reçus", () => {
  const robot = { contact_email: "mailer-daemon@googlemail.com", contact_name: "Mail Delivery Subsystem", created_at: "2026-11-26T07:35:00Z" };
  it("un message de robot qui annonce un échec donne l'adresse refusée", () => {
    expect(rebondsDuJournal([
      { ...robot, subject: "Delivery Status Notification (Failure)", snippet: "Address not found Your message wasn't delivered to jean@marque-exemple.fr because the address couldn't be found" },
      { ...robot, subject: "Delivery Status Notification (Delay)", snippet: "temporary problem delivering your message to paul@marque-exemple.fr" },
      { contact_email: "julie@nova.fr", contact_name: "Julie", subject: "Undeliverable", snippet: "x@y.fr", created_at: "2026-11-26T08:00:00Z" },
      { ...robot, subject: "Delivery Status Notification (Failure)", snippet: "wasn't delivered to talent@ttpcreators.pro" },
    ], "ttpcreators.pro")).toEqual([{ email: "jean@marque-exemple.fr", at: "2026-11-26T07:35:00Z" }]);
  });
  it("une ligne incomplète ne casse rien", () => {
    expect(rebondsDuJournal([{}, { contact_email: null, subject: null }], "ttpcreators.pro")).toEqual([]);
    expect(journalDesAdresses([{}, { contact_email: null }], ["jean@marque-exemple.fr"], "ttpcreators.pro")).toEqual({ rebonds: [], recus: [] });
  });
  it("pour les adresses visées : leurs rebonds et les mails venus d'elles", () => {
    const lignes = [
      { ...robot, subject: "Delivery Status Notification (Failure)", snippet: "Your message wasn't delivered to jean@marque-exemple.fr" },
      { ...robot, subject: "Delivery Status Notification (Failure)", snippet: "Your message wasn't delivered to paul@nova.fr" },
      { contact_email: "jean@marque-exemple.fr", contact_name: "Jean", subject: "Re: Collab", snippet: "Avec plaisir", created_at: "2026-11-26T15:00:00Z" },
    ];
    expect(journalDesAdresses(lignes, ["Jean@Marque-Exemple.fr"], "ttpcreators.pro")).toEqual({
      rebonds: [{ email: "jean@marque-exemple.fr", at: "2026-11-26T07:35:00Z" }],
      recus: [{ email: "jean@marque-exemple.fr", at: "2026-11-26T15:00:00Z" }],
    });
  });
  it("le nom affiché d'un robot ne suffit jamais : il faut l'adresse d'un robot", () => {
    const echec = { subject: "Undeliverable: Collab", snippet: "Your message wasn't delivered to jean@marque-exemple.fr", created_at: "2026-11-26T09:00:00Z" };
    expect(rebondsDuJournal([
      { ...echec, contact_email: "jean@autre-exemple.fr", contact_name: "Mail Delivery Subsystem" },
      { ...echec, contact_email: "jean@postmaster.exemple.fr", contact_name: "Postmaster" },
    ], "ttpcreators.pro")).toEqual([]);
  });
  it("lignes triées par la relève : seul l'avis vérifié compte comme rebond", () => {
    const echec = { ...robot, subject: "Delivery Status Notification (Failure)", snippet: "Your message wasn't delivered to jean@marque-exemple.fr" };
    expect(rebondsDuJournal([{ ...echec, source: "inbox-rebond" }], "ttpcreators.pro")).toEqual([{ email: "jean@marque-exemple.fr", at: "2026-11-26T07:35:00Z" }]);
    // Ligne d'avant le tri (« inbox ») : lue comme avant, sur l'adresse du robot.
    expect(rebondsDuJournal([{ ...echec, source: "inbox" }], "ttpcreators.pro")).toHaveLength(1);
    // Mail ordinaire (pas au format des avis), même venu d'une adresse de robot : jamais un rebond.
    expect(rebondsDuJournal([{ ...echec, source: "inbox-verifie" }, { ...echec, source: "inbox-douteux" }], "ttpcreators.pro")).toEqual([]);
  });
  it("seul un expéditeur authentifié montre que l'adresse marche", () => {
    const lignes = [
      { ...robot, source: "inbox-rebond", subject: "Delivery Status Notification (Failure)", snippet: "Your message wasn't delivered to jean@marque-exemple.fr" },
      { contact_email: "jean@marque-exemple.fr", contact_name: "Jean", source: "inbox-douteux", subject: "Re: Collab", snippet: "Avec plaisir", created_at: "2026-11-26T15:00:00Z" },
    ];
    expect(journalDesAdresses(lignes, ["jean@marque-exemple.fr"], "ttpcreators.pro").recus).toEqual([]);
    const verifie = [lignes[0], { ...lignes[1], source: "inbox-verifie" }];
    expect(journalDesAdresses(verifie, ["jean@marque-exemple.fr"], "ttpcreators.pro").recus).toEqual([{ email: "jean@marque-exemple.fr", at: "2026-11-26T15:00:00Z" }]);
  });
});

describe("file d'envoi : un rebond suit un envoi réel", () => {
  const rebond = { email: "jean@marque-exemple.fr", at: "2026-11-26T09:00:00Z" };
  it("envoi à cette adresse exacte dans les 7 jours avant l'avis", () => {
    expect(ANCRE_REBOND_JOURS).toBe(7);
    expect(rebondAncre(rebond, [{ email: "Jean@Marque-Exemple.fr", at: "2026-11-26T08:59:00Z" }])).toBe(true);
    expect(rebondAncre(rebond, [{ email: "jean@marque-exemple.fr", at: "2026-11-19T09:00:00Z" }])).toBe(true);
    // Avis presque en même temps que l'envoi (horloges) : accepté à 10 minutes près.
    expect(rebondAncre(rebond, [{ email: "jean@marque-exemple.fr", at: "2026-11-26T09:05:00Z" }])).toBe(true);
  });
  it("aucun envoi, trop ancien, après l'avis, ou à une autre adresse : le rebond ne compte pas", () => {
    expect(rebondAncre(rebond, [])).toBe(false);
    expect(rebondAncre(rebond, [{ email: "jean@marque-exemple.fr", at: "2026-11-19T08:59:00Z" }])).toBe(false);
    expect(rebondAncre(rebond, [{ email: "jean@marque-exemple.fr", at: "2026-11-26T10:00:00Z" }])).toBe(false);
    expect(rebondAncre(rebond, [{ email: "anne@marque-exemple.fr", at: "2026-11-26T08:00:00Z" }])).toBe(false);
    expect(rebondAncre({ email: "jean@marque-exemple.fr", at: "" }, [{ email: "jean@marque-exemple.fr", at: "2026-11-26T08:00:00Z" }])).toBe(false);
    expect(rebondAncre(rebond, [{ email: "jean@marque-exemple.fr", at: "" }])).toBe(false);
  });
  it("rebondsAncres garde seulement les rebonds ancrés", () => {
    const autre = { email: "anne@marque-exemple.fr", at: "2026-11-26T09:00:00Z" };
    expect(rebondsAncres([rebond, autre], [{ email: "jean@marque-exemple.fr", at: "2026-11-25T09:00:00Z" }])).toEqual([rebond]);
  });
});

describe("file d'envoi : lignes vers une adresse ou un domaine", () => {
  const lignes = [
    { id: "1", destinataires: "Jean Martin <Jean@Marque-Exemple.fr>" },
    { id: "2", destinataires: "ajean@marque-exemple.fr" },
    { id: "3", destinataires: "paul@marque-exemple.fr, julie@nova-exemple.fr" },
    { id: "4", destinataires: "zoe@sous.marque-exemple.fr" },
    { id: "5", destinataires: null },
  ];
  it("adresse : comparaison exacte, jamais une partie d'adresse", () => {
    expect(lignesVers(lignes, { email: "jean@marque-exemple.fr" }).map((l) => l.id)).toEqual(["1"]);
    expect(lignesVers(lignes, { email: "JULIE@nova-exemple.fr " }).map((l) => l.id)).toEqual(["3"]);
  });
  it("domaine : le domaine exact de l'adresse, comme la liste « ne plus contacter »", () => {
    expect(lignesVers(lignes, { domaine: "marque-exemple.fr" }).map((l) => l.id)).toEqual(["1", "2", "3"]);
    expect(lignesVers(lignes, { domaine: "@nova-exemple.fr" }).map((l) => l.id)).toEqual(["3"]);
  });
  it("rien à chercher ou lignes absentes : rien", () => {
    expect(lignesVers(lignes, {})).toEqual([]);
    expect(lignesVers(null, { email: "jean@marque-exemple.fr" })).toEqual([]);
  });
});

describe("file d'envoi : description de la liste", () => {
  it("dit toujours ce que fait le code", () => {
    expect(texteListe()).toContain("réponses dans un fil existant comprises");
    expect(texteListe({ ...REGLES, reponseMalgreListe: ["refus", "autre"] })).toContain("passe seulement pour la raison refus ou autre");
  });
});

describe("file d'envoi : coupe-circuit et affichage", () => {
  it("avant le 30e mail du jour : pas de contrôle, mais jamais au-delà du palier", () => {
    expect(etatPalier(0, 0, 999)).toEqual({ etat: "libre", restant: 30, prochain: 30, message: null });
    expect(etatPalier(29, 5, 1)).toEqual({ etat: "libre", restant: 1, prochain: 30, message: null });
  });
  it("au 30e mail : au-delà de 5 % de rebonds, pause pour la journée", () => {
    const e = etatPalier(30, 9, 0); // 9 sur une base de 160 : 5,6 %
    expect(e.etat).toBe("pause");
    expect(e.restant).toBe(0);
    expect(e.message).toContain("9 rebond(s) aujourd'hui pour 30 mails partis (5,6 % calculé sur 160 mails");
    expect(etatPalier(30, 8, 120).etat).toBe("libre"); // 8 sur 160 : 5 % pile, on continue
    expect(etatPalier(200, 11, 0).etat).toBe("pause"); // au-delà de 160 mails, le vrai total compte (5,5 %)
  });
  it("moins de 3 rebonds dans la journée : jamais de pause, même au-delà de 5 % (décision du 22/12)", () => {
    expect(etatPalier(30, 2, 0).etat).toBe("observation"); // 6,7 %, mais seulement 2 rebonds
    expect(etatPalier(30, 2, 120)).toEqual({ etat: "libre", restant: 10, prochain: 40, message: null });
  });
  it("au 30e mail : 5 % ou moins, un quart d'heure d'observation puis 10 mails de plus", () => {
    expect(etatPalier(30, 1, 5).etat).toBe("observation"); // 3,3 %, trop tôt
    expect(etatPalier(30, 1, 5).message).toContain("dans 10 min");
    expect(etatPalier(30, 1, 15)).toEqual({ etat: "libre", restant: 10, prochain: 40, message: null });
    expect(etatPalier(40, 2, 20)).toEqual({ etat: "libre", restant: 10, prochain: 50, message: null }); // 5 % pile : on continue
  });
  it("entre deux paliers : la file va jusqu'au palier suivant sans contrôle", () => {
    expect(etatPalier(33, 3, 0)).toEqual({ etat: "libre", restant: 7, prochain: 40, message: null });
  });
  it("au palier suivant, le taux porte sur tous les mails du jour", () => {
    expect(etatPalier(40, 3, 30).etat).toBe("libre"); // 3 sur une base de 160 : 1,9 % (décision du 22/12)
    expect(etatPalier(50, 2, 30).etat).toBe("libre"); // 4 %
  });
  it("écrit une ligne lisible", () => {
    expect(quandCourt("2026-11-25T08:42:00Z")).toBe("mer. 25 nov. à 9 h 42");
    expect(ligneFile({ id: "0123456789abcdef", boite: "talent", destinataires: "julie@nova.fr", objet: "Nova × Léa", statut: "en_attente", prevu_a: "2026-11-25T08:42:00Z", envoye_at: null, erreur: null, lot: "25/11" }))
      .toBe("- prévu · mer. 25 nov. à 9 h 42 · talent@ → julie@nova.fr · « Nova × Léa » · lot 25/11 [01234567]");
  });
});

import { lignesCoupees, prevusParJour, type LigneFile } from "./fileEnvoi.ts";

describe("la file d'envoi compte juste (25 décembre 2026 : « 0 prévu » avec 100 mails en attente)", () => {
  const l = (i: number, prevu_a: string): LigneFile => ({ id: `0000000${i}-aaaa`, boite: "talent", destinataires: `c${i}@nova.example`, objet: "Nova", statut: "en_attente", prevu_a, envoye_at: null, erreur: null, lot: null });
  it("compte les mails prévus par jour, dans l'ordre, à l'heure de Paris", () => {
    // 23 h 30 UTC le 28 = le 29 à Paris.
    expect(prevusParJour([l(1, "2026-12-29T09:00:00Z"), l(2, "2026-12-28T08:00:00Z"), l(3, "2026-12-28T23:30:00Z")])).toBe("lun. 28 déc. : 1 · mar. 29 déc. : 2");
    expect(prevusParJour([])).toBe("");
  });
  it("dit combien de lignes ne sont pas montrées, d'après le total de la base", () => {
    const deux = [l(1, "2026-12-28T08:00:00Z"), l(2, "2026-12-28T08:05:00Z")];
    expect(lignesCoupees(deux, 2)).toHaveLength(2);
    expect(lignesCoupees(deux, 123, 1)).toEqual([expect.stringContaining("c1@nova.example"), "… et 122 autre(s), pas affiché(s) ici."]);
  });
});
