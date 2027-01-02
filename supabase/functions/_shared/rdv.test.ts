import { describe, expect, it } from "vitest";
import { INVITATION_RDV, RDV_DEFAUT, RDV_KEY, RDV_LISTES, basculerHeure, basculerJour, compteInsta, comptesPossibles, creneauOk, creneauxLibres, heuresDuJour, instantParis, lireRdv, lireReservation, paris, mailRdv, occupeDepuisApp, occupeDepuisEvenements, quandFr, reglageRdv, tacheRdv, texteTelegramRdv, titreRdv } from "./rdv.ts";

const cfg = { ...RDV_DEFAUT, actif: true }; // mardi 14 h-18 h, jeudi 9 h-12 h 30, 1 h par appel, 20 h de délai
// Dimanche 22 novembre 2026, 16 h à Paris (15 h UTC).
const NOW = new Date("2026-11-22T15:00:00Z");

describe("heure de Paris", () => {
  it("instant d'une heure de Paris, hiver et été", () => {
    expect(new Date(instantParis("2026-11-24", "14:00")).toISOString()).toBe("2026-11-24T13:00:00.000Z");
    expect(new Date(instantParis("2027-06-15", "14:00")).toISOString()).toBe("2027-06-15T12:00:00.000Z");
  });
  it("jour de la semaine", () => {
    expect(paris(new Date("2026-11-24T13:00:00Z"))).toMatchObject({ jour: "2026-11-24", semaine: 2, heure: "14:00" });
  });
});

describe("creneauxLibres", () => {
  const c = creneauxLibres(cfg, NOW, []);
  it("mardi après-midi et jeudi matin, un créneau par heure, dans l'ordre", () => {
    expect(c[0]).toMatchObject({ jour: "2026-11-24", heure: "14:00" });
    expect(c.filter((x) => x.jour === "2026-11-24").map((x) => x.heure)).toEqual(["14:00", "15:00", "16:00", "17:00"]);
    expect(c.filter((x) => x.jour === "2026-11-26").map((x) => x.heure)).toEqual(["09:00", "10:00", "11:00"]);
    expect(c.every((x) => ["2026-11-24", "2026-11-26", "2026-12-01", "2026-12-03"].includes(x.jour))).toBe(true);
  });
  it("retire les rendez-vous déjà pris (même partiellement)", () => {
    const occupe = [{ debut: instantParis("2026-11-24", "14:15"), fin: instantParis("2026-11-24", "15:00") }];
    const mardi = creneauxLibres(cfg, NOW, occupe).filter((x) => x.jour === "2026-11-24").map((x) => x.heure);
    expect(mardi).not.toContain("14:00");
    expect(mardi[0]).toBe("16:00"); // 15 h commencerait 45 min après celui de 14 h 15
  });
  it("un rendez-vous par heure : jamais collé à un rendez-vous déjà pris", () => {
    const mardi = (debut: string, fin: string) => creneauxLibres(cfg, NOW, [{ debut: instantParis("2026-11-24", debut), fin: instantParis("2026-11-24", fin) }])
      .filter((x) => x.jour === "2026-11-24").map((x) => x.heure);
    expect(mardi("15:30", "16:00")).toEqual(["14:00", "17:00"]);
    expect(mardi("15:00", "15:30")).toEqual(["14:00", "16:00", "17:00"]);
  });
  it("respecte le délai minimum", () => {
    const lundiSoir = new Date("2026-11-23T19:00:00Z"); // 20 h à Paris : mardi 14 h est à 18 h, sous 20 h
    expect(creneauxLibres(cfg, lundiSoir, [])[0]).toMatchObject({ jour: "2026-11-24", heure: "16:00" });
  });
  it("creneauOk", () => {
    expect(creneauOk(cfg, NOW, [], "2026-11-24", "15:00")).toBe(true);
    expect(creneauOk(cfg, NOW, [], "2026-11-24", "14:30")).toBe(false);
    expect(creneauOk(cfg, NOW, [], "2026-11-25", "14:00")).toBe(false);
  });
  it("ne propose jamais un jour férié", () => {
    // Le vendredi 25 décembre 2026, avec une plage le vendredi.
    const vendredi = { ...cfg, plages: [...cfg.plages, { jour: 5, debut: "14:00", fin: "16:00" }], horizonJours: 14 };
    const jours = new Set(creneauxLibres(vendredi, new Date("2026-12-17T08:00:00Z"), []).map((x) => x.jour));
    expect(jours.has("2026-12-18")).toBe(true);
    expect(jours.has("2026-12-25")).toBe(false);
  });
});

describe("les règles de Marc (2 janvier 2027)", () => {
  // Le réglage d'avant : tous les jours de 10 h à 22 h, 30 minutes, sans moment bloqué.
  const ancien = lireRdv({ actif: true, duree: 30, delaiHeures: 20, horizonJours: 14, plages: [1, 2, 3, 4, 5, 6].map((jour) => ({ jour, debut: "10:00", fin: "22:00" })) });
  const heures = (c: typeof ancien, jour = "2026-11-24", occupe: Parameters<typeof creneauxLibres>[2] = []) =>
    creneauxLibres(c, NOW, occupe).filter((x) => x.jour === jour).map((x) => x.heure);
  const etat = (c: typeof ancien, heure: string, jour = "2026-11-24", occupe: Parameters<typeof creneauxLibres>[2] = []) => heuresDuJour(c, NOW, occupe, jour).find((h) => h.heure === heure)?.etat;

  it("un appel prend une heure, même avec l'ancien réglage de 30 minutes", () => {
    expect(ancien.duree).toBe(60);
  });
  it("jamais de 18 h à 20 h, aucun soir, sans rien avoir à régler", () => {
    expect(heures(ancien)).toEqual(["10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "20:00", "21:00"]);
    for (const x of creneauxLibres(ancien, NOW, [])) expect(["18:00", "19:00"]).not.toContain(x.heure);
    expect(heuresDuJour(ancien, NOW, [], "2026-11-24").find((h) => h.heure === "18:00")).toMatchObject({ etat: "indispo", nom: "Entraînement" });
    // Un appel de 17 h 30 mordrait sur l'entraînement.
    expect(creneauOk({ ...ancien, plages: [{ jour: 2, debut: "17:30", fin: "22:00" }] }, NOW, [], "2026-11-24", "17:30")).toBe(false);
    // Même une heure ouverte à la main.
    expect(heures(basculerHeure(ancien, NOW, "2026-11-24", "18:00", true))).not.toContain("18:00");
    expect(lireRdv({ indispos: [] }).indispos).toEqual([]); // le choix de ne rien bloquer
  });
  it("une visio déjà prise ferme son heure, côté Google comme côté Planning", () => {
    const google = occupeDepuisEvenements([{ start: { dateTime: "2026-11-24T14:00:00+01:00" }, end: { dateTime: "2026-11-24T14:30:00+01:00" } }]);
    expect(heures(ancien, "2026-11-24", google)).not.toContain("14:00");
    const app = occupeDepuisApp([{ date: "2026-11-24", time: "14:00", type: "call" }, { date: "2026-11-24", time: "11h", type: "call" }]);
    expect(heures(ancien, "2026-11-24", app)).toEqual(["10:00", "12:00", "13:00", "15:00", "16:00", "17:00", "20:00", "21:00"]);
    expect(etat(ancien, "14:00", "2026-11-24", app)).toBe("pris");
  });
  it("une simple échéance ne ferme plus la journée, un voyage oui", () => {
    const jour = (id: string) => ({ id, start: { date: "2026-11-24" }, end: { date: "2026-11-25" } });
    expect(occupeDepuisEvenements([jour("tache")], new Set(["tache"]))).toEqual([]);
    expect(occupeDepuisEvenements([jour("voyage")], new Set(["tache"]))).toHaveLength(1);
    expect(occupeDepuisApp([{ date: "2026-11-24", time: "—", type: "deadline" }, { date: "2026-11-24", time: "", type: "call", interne: true }])).toEqual([]);
    expect(heures(ancien, "2026-11-24", occupeDepuisApp([{ date: "2026-11-24", time: "—", type: "voyage" }]))).toEqual([]);
  });
  it("une journée de tournage rangée en échéance prend quand même la journée de Marc", () => {
    const le24 = (title: string) => occupeDepuisApp([{ date: "2026-11-24", time: "", type: "deadline", title }]).length;
    expect([le24("Tournage reel Nova à Lyon"), le24("Voyage presse Lumio"), le24("Relancer Lumio"), le24("Poster la story de Zoé"), le24("")]).toEqual([1, 1, 0, 0, 0]);
  });
  it("la journée d'un créateur n'est pas celle de Marc : son absence, sa publication, son voyage", () => {
    const jour = { date: "2026-11-24", time: "—" };
    expect(occupeDepuisApp([
      { ...jour, type: "event", source: "creator", who: "Zoé Testeuse" },
      { ...jour, type: "collab", source: "agency", who: "Zoé Testeuse" },
      { ...jour, type: "voyage", source: "agency", who: "Zoé Testeuse" },
    ])).toEqual([]);
    // Un évènement noté par l'agence, même avec un créateur : Marc y est peut-être, la journée reste prise.
    expect(occupeDepuisApp([{ ...jour, type: "event", source: "agency", who: "Zoé Testeuse" }])).toHaveLength(1);
    // Avec une heure, c'est un vrai rendez-vous de l'agenda.
    expect(occupeDepuisApp([{ date: "2026-11-24", time: "14:00", type: "shoot", source: "creator", who: "Zoé Testeuse" }])).toHaveLength(1);
  });
  it("fermer puis rouvrir une heure, en ouvrir une de plus", () => {
    const ferme = basculerHeure(ancien, NOW, "2026-11-24", "15:00", false);
    expect(heures(ferme)).not.toContain("15:00");
    expect(heures(ferme, "2026-11-25")).toContain("15:00"); // ce jour-là seulement
    expect(basculerHeure(ferme, NOW, "2026-11-24", "15:00", true)).toEqual(ancien);
    const tot = basculerHeure(ancien, NOW, "2026-11-24", "08:00", true);
    expect(heures(tot)[0]).toBe("08:00");
    expect(basculerHeure(tot, NOW, "2026-11-24", "08:00", false)).toEqual(ancien);
  });
  it("une heure fermée le reste quand la semaine glisse d'une demi-heure", () => {
    const a10 = { ...ancien, plages: [{ jour: 2, debut: "10:00", fin: "18:00" }], fermes: ["2026-11-24T15:00"] };
    const a1030 = { ...a10, plages: [{ jour: 2, debut: "10:30", fin: "18:00" }] };
    expect(heures(a10, "2026-11-24")).toEqual(["10:00", "11:00", "12:00", "13:00", "14:00", "16:00", "17:00"]);
    expect(heures(a1030, "2026-11-24")).toEqual(["10:30", "11:30", "12:30", "13:30", "16:30"]);
    // Chacune se rouvre d'un toucher.
    expect(heures(basculerHeure(a1030, NOW, "2026-11-24", "14:30", true), "2026-11-24")).toContain("14:30");
  });
  it("l'ancienne appli réécrit le réglage sans les listes : elles reviennent de leur copie", () => {
    const neuf = { ...ancien, fermes: ["2026-11-24"], ouverts: ["2026-11-25T20:00"], indispos: [{ nom: "Kiné", jours: [3], debut: "12:00", fin: "13:00" }] };
    const copie = { indispos: neuf.indispos, fermes: neuf.fermes, ouverts: neuf.ouverts };
    const vieux = { actif: false, plages: neuf.plages, duree: 30, delaiHeures: 20, horizonJours: 14 };
    expect(reglageRdv({ [RDV_KEY]: vieux, [RDV_LISTES]: copie })).toMatchObject({ actif: false, duree: 60, ...copie });
    // Une liste vidée exprès reste vide, et sans copie rien ne casse.
    expect(reglageRdv({ [RDV_KEY]: { ...neuf, indispos: [] }, [RDV_LISTES]: copie }).indispos).toEqual([]);
    expect(reglageRdv({ [RDV_KEY]: vieux }).indispos).toEqual(RDV_DEFAUT.indispos);
    expect(reglageRdv({})).toEqual(lireRdv(null));
  });
  it("fermer un jour, garder une heure, puis tout rendre", () => {
    const ferme = basculerJour(ancien, NOW, "2026-11-24", false);
    expect(heures(ferme)).toEqual([]);
    expect(heures(basculerHeure(ferme, NOW, "2026-11-24", "16:00", true))).toEqual(["16:00"]);
    expect(basculerJour(ferme, NOW, "2026-11-24", true)).toEqual(ancien);
  });
  it("le réglage relu est le même, et les jours passés s'effacent", () => {
    const c = basculerHeure({ ...ancien, fermes: ["2026-11-02", "2026-11-25"] }, NOW, "2026-11-24", "15:00", false);
    expect(c.fermes).toEqual(["2026-11-25", "2026-11-24T15:00"]);
    expect(lireRdv(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(lireRdv({ fermes: ["demain", 3, "2026-11-25"], ouverts: ["2026-11-25", "2026-11-25T25:00"] })).toMatchObject({ fermes: ["2026-11-25"], ouverts: [] });
  });
});

describe("lireRdv et lireReservation", () => {
  it("réglages tolérants, inactif par défaut", () => {
    expect(lireRdv(null)).toEqual(RDV_DEFAUT);
    expect(lireRdv({ actif: true, plages: [{ jour: 9, debut: "x", fin: "y" }], duree: 5 })).toMatchObject({ actif: true, plages: [], duree: 60 });
  });
  it("réservation nettoyée, robot ignoré", () => {
    expect(lireReservation({ jour: "2026-11-24", heure: "14:30", nom: "Julie", email: "Julie@Nakd.com", marque: "Nakd<b>", message: "Campagne janvier" }))
      .toEqual({ r: { jour: "2026-11-24", heure: "14:30", nom: "Julie", email: "julie@nakd.com", marque: "Nakd b", message: "Campagne janvier" } });
    expect(lireReservation({ site: "x" })).toEqual({ robot: true });
    expect(lireReservation({ jour: "2026-11-24", heure: "14:30", nom: "J", email: "pas-un-mail", marque: "N" })).toEqual({ erreur: "email" });
  });
  it("adresse avec « * » refusée (joker d'ilike que rien n'échappe)", () => {
    const base = { jour: "2026-11-24", heure: "14:30", nom: "Julie", marque: "Nova" };
    expect(lireReservation({ ...base, email: "a*@marque.fr" })).toEqual({ erreur: "email" });
    expect(lireReservation({ ...base, email: "*@marque.fr" })).toEqual({ erreur: "email" });
    expect(lireReservation({ ...base, email: "julie@*.fr" })).toEqual({ erreur: "email" });
    expect(lireReservation({ ...base, email: "julie_martin@marque.fr" })).toMatchObject({ r: { email: "julie_martin@marque.fr" } });
  });
  it("quandFr", () => {
    expect(quandFr("2026-11-24", "14:30")).toBe("mardi 24 novembre à 14 h 30");
    expect(quandFr("2026-11-24", "14:00")).toBe("mardi 24 novembre à 14 h");
  });
  it("occupeDepuisEvenements : ce qui occupe l'agenda, comme freeBusy", () => {
    const h = (iso: string) => Date.parse(iso);
    expect(occupeDepuisEvenements([
      { start: { dateTime: "2026-11-24T14:00:00+01:00" }, end: { dateTime: "2026-11-24T15:00:00+01:00" } },
      { status: "cancelled", start: { dateTime: "2026-11-24T16:00:00+01:00" }, end: { dateTime: "2026-11-24T17:00:00+01:00" } },
      { transparency: "transparent", start: { dateTime: "2026-11-24T16:00:00+01:00" }, end: { dateTime: "2026-11-24T17:00:00+01:00" } },
      { eventType: "workingLocation", start: { date: "2026-11-24" }, end: { date: "2026-11-25" } },
      { attendees: [{ self: true, responseStatus: "declined" }], start: { dateTime: "2026-11-24T18:00:00+01:00" }, end: { dateTime: "2026-11-24T19:00:00+01:00" } },
      { attendees: [{ self: true, responseStatus: "accepted" }, { responseStatus: "declined" }], start: { dateTime: "2026-11-24T20:00:00+01:00" }, end: { dateTime: "2026-11-24T20:30:00+01:00" } },
      { start: { date: "2026-11-26" }, end: { date: "2026-11-27" } },
      { start: { dateTime: "pas une date" }, end: { dateTime: "2026-11-24T15:00:00+01:00" } },
      { start: { dateTime: "2026-11-24T15:00:00+01:00" }, end: { dateTime: "2026-11-24T15:00:00+01:00" } },
    ])).toEqual([
      { debut: h("2026-11-24T13:00:00Z"), fin: h("2026-11-24T14:00:00Z") },
      { debut: h("2026-11-24T19:00:00Z"), fin: h("2026-11-24T19:30:00Z") },
      { debut: h("2026-11-25T23:00:00Z"), fin: h("2026-11-26T23:00:00Z") },
    ]);
    expect(occupeDepuisEvenements(null)).toEqual([]);
  });
  it("mailRdv : qui, quand, le lien, et le texte du visiteur échappé", () => {
    const m = mailRdv({ nom: "Julie Martin", email: "julie@nova.fr", marque: "Nova", message: "Campagne janvier\n<script>x</script>", jour: "2026-11-24", heure: "14:30", duree: 30, meet: "https://meet.google.com/abc-defg-hij" });
    expect(m.subject).toBe("Visio réservée : Nova, mardi 24 novembre à 14 h 30");
    expect(m.html).toContain("<b>Visio réservée : mardi 24 novembre à 14 h 30 (30 min)</b>");
    expect(m.html).toContain("Julie Martin, Nova<br>julie@nova.fr");
    expect(m.html).toContain('<a href="https://meet.google.com/abc-defg-hij">');
    expect(m.html).toContain("Campagne janvier<br>&#60;script&#62;x&#60;/script&#62;");
    expect(m.html).not.toContain("<script>");
  });
  it("mailRdv : objet sur une ligne, sans lien ni message si absents", () => {
    const m = mailRdv({ nom: "Zoé", email: "zoe@exemple.fr", marque: "Maison\r\nBcc: x@y.fr", jour: "2026-11-24", heure: "14:00", duree: 45 });
    expect(m.subject).toBe("Visio réservée : Maison Bcc: x@y.fr, mardi 24 novembre à 14 h");
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.html).not.toContain("Lien Meet");
    expect(m.html).not.toContain("Son message");
  });
  it("texteTelegramRdv : le créneau, sans texte du visiteur", () => {
    expect(texteTelegramRdv("2026-11-24", "14:30", 30)).toBe("Visio réservée : mardi 24 novembre à 14 h 30 (30 min). La fiche du contact est dans la to-do de l'app, avec les tâches terminées.");
  });
});

describe("réservation : invitation fixe, fiche et tâche jamais réécrites", () => {
  const r = { jour: "2026-11-24", heure: "14:30", nom: "Julie Martin", email: "julie@nova-exemple.fr", marque: "Nova", message: "Campagne janvier" };
  it("l'invitation Google a un titre et un texte fixes, sans rien du visiteur", () => {
    expect(INVITATION_RDV.titre).toBe("Visio TTP Creators");
    for (const t of [INVITATION_RDV.titre, INVITATION_RDV.texte]) {
      for (const v of [r.nom, r.email, r.marque, r.message]) expect(t).not.toContain(v);
    }
  });
  it("fiche existante : non modifiée, et la tâche dit quoi vérifier", () => {
    const t = tacheRdv({ r, duree: 30, meet: "https://meet.google.com/abc-defg-hij", carnet: { etat: "fiche", marque: "Nova", historique: "- 2026-11-10 · email · contact", sequenceEnCours: true }, visioOuverte: false });
    expect(t.text).toBe("Visio : Nova");
    expect(t.descr).toContain("Visio réservée par Julie Martin (julie@nova-exemple.fr) pour le mardi 24 novembre à 14 h 30 (30 min).");
    expect(t.descr).toContain("Lien Meet : https://meet.google.com/abc-defg-hij");
    expect(t.descr).toContain("Son besoin : Campagne janvier");
    expect(t.descr).toContain("fiche non modifiée, l'adresse n'a pas été confirmée par mail");
    expect(t.descr).toContain("Sa séquence de prospection continue : l'arrêter (sequence_contact) si c'est bien ce contact.");
    expect(t.descr).toContain("Historique :\n- 2026-11-10 · email · contact");
    const sansSequence = tacheRdv({ r, duree: 30, carnet: { etat: "fiche", marque: "", historique: "", sequenceEnCours: false }, visioOuverte: false });
    expect(sansSequence.descr).toContain("Déjà au carnet (sans marque)");
    expect(sansSequence.descr).not.toContain("séquence");
    expect(sansSequence.descr).not.toContain("Historique");
    expect(sansSequence.descr).not.toContain("Lien Meet");
  });
  it("nouveau contact, ou carnet raté", () => {
    expect(tacheRdv({ r, duree: 30, carnet: { etat: "nouveau" }, visioOuverte: false }).descr).toContain("Nouveau contact (ajouté au carnet, étiquette « Lead site »).");
    expect(tacheRdv({ r, duree: 30, carnet: { etat: "rate" }, visioOuverte: false }).descr).toContain("Contact pas ajouté au carnet");
  });
  it("une tâche « Visio : » déjà ouverte n'est pas réécrite : la réservation a sa propre tâche", () => {
    const t = tacheRdv({ r, duree: 45, carnet: { etat: "nouveau" }, visioOuverte: true });
    expect(t.text).toBe("Réservation : Nova");
    expect(t.descr).toContain("Une tâche « Visio : Nova » était déjà ouverte : elle n'a pas été modifiée.");
  });
});

describe("titre du rendez-vous : on voit tout de suite avec qui", () => {
  it("le compte Instagram d'abord, puis le nom", () => {
    expect(titreRdv({ nom: "Julie Martin", marque: "Les Secrets de Nova", compte: "@lessecretsdenova" })).toBe("Visio @lessecretsdenova (Julie Martin) · TTP Creators");
    expect(titreRdv({ nom: "Julie", marque: "@julie.nova" })).toBe("Visio @julie.nova (Julie) · TTP Creators");
  });
  it("sans compte connu : la marque et la personne, sans répéter", () => {
    expect(titreRdv({ nom: "Julie Martin", marque: "Maison Nova" })).toBe("Visio Maison Nova (Julie Martin) · TTP Creators");
    expect(titreRdv({ nom: "Julie Martin", marque: "julie martin" })).toBe("Visio julie martin · TTP Creators");
  });
  it("page publique : ni lien, ni adresse, ni texte long dans le titre", () => {
    const t = titreRdv({ nom: "Gagnez https://exemple.fr/x ".repeat(5), marque: "promo@exemple.fr <b>" });
    expect(t).not.toMatch(/https?:|[/@<>.]/);
    expect(t.length).toBeLessThan(110);
    expect(titreRdv({ nom: "!!!", marque: "..." })).toBe(INVITATION_RDV.titre);
  });
  it("compteInsta lit un @ ou un lien, et rien d'autre", () => {
    expect(compteInsta("https://www.instagram.com/Julie.Nova/?hl=fr")).toBe("julie.nova");
    expect(compteInsta("@julie_nova")).toBe("julie_nova");
    for (const v of ["", null, "Julie Martin", "julie@nova-exemple.fr"]) expect(compteInsta(v)).toBe("");
  });
  it("comptesPossibles : les écritures d'un nom, jamais un nom trop court", () => {
    expect(comptesPossibles("Les Secrets de Nova")).toEqual(["lessecretsdenova", "les.secrets.de.nova", "les_secrets_de_nova"]);
    expect(comptesPossibles("Zoé N")).toEqual([]);
    expect(comptesPossibles("@zoe")).toEqual(["zoe"]);
  });
});
