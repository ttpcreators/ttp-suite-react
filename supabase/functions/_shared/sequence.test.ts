import { describe, expect, it } from "vitest";
import { aRelancer, adresseEnRebond, apresMail, apresMailVu, arreter, avancerParJournal, demarrerSequence, estReponseAuto, etapeFaite, etapesPour, jourParis, lireSequence, mailCompte, mailsDuJournal, tacheVisio } from "./sequence.ts";

const NOW = new Date("2026-11-20T10:00:00Z");
const tout = { linkedin: "https://linkedin.com/in/x", instagram: "@marque", phone: "+33600000000" };

describe("etapesPour", () => {
  it("100 % mail, même avec LinkedIn, Instagram et numéro", () => {
    expect(etapesPour(tout).map((e) => e.etape)).toEqual(["J0", "J+5", "J+12"]);
    expect(etapesPour({}).map((e) => e.etape)).toEqual(["J0", "J+5", "J+12"]);
    expect(etapesPour(tout).every((e) => e.canal === "email")).toBe(true);
  });
});

describe("séquence", () => {
  it("démarre au J0 fait, prochaine relance mail à J+5", () => {
    const s = demarrerSequence(tout, "2026-11-20", NOW, "Léna");
    expect(s).toMatchObject({ debut: "2026-11-20", faites: ["J0"], etape: "J+5", canal: "email", prochaine: "2026-11-25", statut: "en_cours", reponse: "aucune", createur: "Léna" });
  });
  it("J+5 puis J+12, puis finie", () => {
    const s = demarrerSequence({}, "2026-11-20", NOW);
    const s2 = apresMail(s, {}, NOW)!;
    expect(s2).toMatchObject({ faites: ["J0", "J+5"], etape: "J+12", prochaine: "2026-12-02" });
    const s3 = apresMail(s2, {}, NOW)!;
    expect(s3).toMatchObject({ statut: "finie", etape: null, prochaine: null });
  });
  it("une ancienne séquence arrêtée sur J+3 Instagram passe au J+5 mail", () => {
    const vieille = { ...demarrerSequence({}, "2026-11-25", NOW), etape: "J+3", canal: "instagram" as const, prochaine: "2026-11-28" };
    expect(etapeFaite(vieille, tout, NOW)).toMatchObject({ faites: ["J0", "J+3"], etape: "J+5", canal: "email", prochaine: "2026-11-30" });
  });
  it("arrêtée : plus rien n'avance", () => {
    const s = arreter(demarrerSequence({}, "2026-11-20", NOW), "réponse", NOW, "a_repondu");
    expect(s).toMatchObject({ statut: "arretee", reponse: "a_repondu", prochaine: null });
    expect(etapeFaite(s, {}, NOW)).toBeNull();
  });
  it("relit une séquence en base, refuse une valeur abîmée", () => {
    const s = demarrerSequence({}, "2026-11-20", NOW);
    expect(lireSequence(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(lireSequence({ debut: "hier" })).toBeNull();
    expect(lireSequence(null)).toBeNull();
  });
});

describe("aRelancer", () => {
  const a = { id: "a", sequence: demarrerSequence({}, "2026-11-10", NOW) }; // J+5 le 15
  const b = { id: "b", sequence: demarrerSequence(tout, "2026-11-16", NOW) }; // J+5 le 21
  const c = { id: "c", sequence: demarrerSequence({}, "2026-11-12", NOW), email_check: { statut: "erreur", raison: "rebond", le: "x" } };
  const d = { id: "d", sequence: arreter(demarrerSequence({}, "2026-11-01", NOW), "réponse", NOW) };
  it("date passée, en cours, adresse valable ; tri par date", () => {
    expect(aRelancer([b, a, c, d], "2026-11-20").map((r) => r.id)).toEqual(["a"]);
    expect(aRelancer([b, a], "2026-11-21").map((r) => r.id)).toEqual(["a", "b"]);
  });
  it("filtre par canal et par étape", () => {
    expect(aRelancer([b, a], "2026-11-21", { canal: "email" }).map((r) => r.id)).toEqual(["a", "b"]);
    expect(aRelancer([b, a], "2026-11-21", { etape: "J+5" }).map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("mail vu après coup (gmail-reconcile)", () => {
  const ms = (iso: string) => Date.parse(iso);
  const s = demarrerSequence({}, "2026-11-20", NOW); // J+5 le 25, maj = NOW
  it("le premier mail lui-même et un mail sans rapport juste après ne comptent pas", () => {
    expect(mailCompte(s, ms("2026-11-20T09:59:00Z"))).toBe(false);
    expect(mailCompte(s, ms("2026-11-21T15:00:00Z"))).toBe(false);
  });
  it("une relance partie jusqu'à 2 jours avant sa date compte, en jour de Paris", () => {
    expect(mailCompte(s, ms("2026-11-22T22:30:00Z"))).toBe(false); // 22 nov. à Paris
    expect(mailCompte(s, ms("2026-11-22T23:30:00Z"))).toBe(true); // déjà le 23 à Paris
    expect(jourParis(ms("2026-11-22T23:30:00Z"))).toBe("2026-11-23");
  });
  it("avance une seule fois : rejouer le même mail, ou un deuxième mail le même jour, ne fait rien", () => {
    const mail = ms("2026-11-25T10:00:00Z");
    const s2 = apresMailVu(s, {}, mail)!;
    expect(s2).toMatchObject({ faites: ["J0", "J+5"], etape: "J+12", prochaine: "2026-12-02", maj: "2026-11-25T10:00:00.000Z" });
    expect(apresMailVu(s2, {}, mail)).toBeNull();
    expect(apresMailVu(s2, {}, ms("2026-11-25T16:00:00Z"))).toBeNull();
  });
  it("déjà avancée par Alfred juste après l'envoi : pas de double avance, même en retard ou avec une horloge décalée", () => {
    const alfred = apresMail(s, {}, new Date("2026-11-25T10:00:02Z"))!;
    expect(apresMailVu(alfred, {}, ms("2026-11-25T10:00:00Z"))).toBeNull();
    expect(apresMailVu(alfred, {}, ms("2026-11-25T10:00:30Z"))).toBeNull();
    const tard = apresMail(s, {}, new Date("2026-11-30T09:00:05Z"))!; // J+5 parti le 30, J+12 prévu le 2
    expect(apresMailVu(tard, {}, ms("2026-11-30T09:00:00Z"))).toBeNull();
  });
  it("rattrapage : J+5 puis J+12 relus dans le même passage, la séquence finit", () => {
    const s2 = apresMailVu(s, {}, ms("2026-11-25T10:00:00Z"))!;
    expect(apresMailVu(s2, {}, ms("2026-12-02T09:00:00Z"))).toMatchObject({ statut: "finie", faites: ["J0", "J+5", "J+12"] });
  });
  it("arrêtée, ou étape qui n'est pas un mail : rien", () => {
    expect(apresMailVu(arreter(s, "réponse", NOW), {}, ms("2026-11-26T10:00:00Z"))).toBeNull();
    expect(mailCompte({ ...s, canal: "linkedin" }, ms("2026-11-26T10:00:00Z"))).toBe(false);
  });
  it("sans date de mise à jour, seule la date prévue décide", () => {
    expect(mailCompte({ ...s, maj: "" }, ms("2026-11-24T10:00:00Z"))).toBe(true);
    expect(mailCompte({ ...s, maj: "" }, ms("2026-11-20T10:00:00Z"))).toBe(false);
  });
  it("J+5 parti en retard le 30/11, puis un second mail le même jour ou le lendemain : reste sur J+12, en cours", () => {
    // Relève : la J+5 vue après coup (maj = l'heure du mail).
    const j5 = apresMailVu(s, {}, ms("2026-11-30T09:00:00Z"))!;
    expect(j5).toMatchObject({ faites: ["J0", "J+5"], etape: "J+12", prochaine: "2026-12-02", statut: "en_cours" });
    for (const second of ["2026-11-30T09:30:00Z", "2026-11-30T17:00:00Z", "2026-12-01T10:00:00Z", "2026-12-01T22:30:00Z"]) {
      expect(apresMailVu(j5, {}, ms(second))).toBeNull();
    }
    // Alfred : la J+5 envoyée en retard (maj posé juste après l'envoi), un autre mail part ensuite.
    const alfred = apresMail(s, {}, new Date("2026-11-30T09:00:05Z"))!;
    expect(apresMailVu(alfred, {}, ms("2026-11-30T09:30:00Z"))).toBeNull();
    expect(apresMailVu(alfred, {}, ms("2026-12-01T10:00:00Z"))).toBeNull();
    // La vraie J+12, deux jours plus tard, compte.
    expect(apresMailVu(j5, {}, ms("2026-12-02T09:00:00Z"))).toMatchObject({ statut: "finie", faites: ["J0", "J+5", "J+12"] });
  });
  it("J+5 partie après la date de la J+12 : un second mail le même jour ne coche pas la J+12", () => {
    const j5 = apresMailVu(s, {}, ms("2026-12-03T09:00:00Z"))!;
    expect(j5).toMatchObject({ etape: "J+12", prochaine: "2026-12-02" });
    expect(apresMailVu(j5, {}, ms("2026-12-03T10:00:00Z"))).toBeNull();
    expect(apresMailVu(j5, {}, ms("2026-12-05T09:00:00Z"))).toMatchObject({ statut: "finie" });
  });
  it("après une ancienne étape LinkedIn notée à la main, la relance mail du lendemain compte (l'écart ne vaut qu'après une relance mail)", () => {
    const vieille = { ...demarrerSequence({}, "2026-11-20", NOW), etape: "J+1", canal: "linkedin" as const, prochaine: "2026-11-21" };
    const apresLinkedin = etapeFaite(vieille, {}, new Date("2026-11-24T16:00:00Z"))!; // J+5 mail le 25
    expect(apresLinkedin).toMatchObject({ faites: ["J0", "J+1"], etape: "J+5" });
    expect(mailCompte(apresLinkedin, ms("2026-11-25T09:00:00Z"))).toBe(true);
  });
});

describe("journal de la fiche (relève et app, même règle)", () => {
  const ms = (iso: string) => Date.parse(iso);
  const s = demarrerSequence({}, "2026-11-20", NOW); // J+5 le 25, maj = NOW
  const t = (id: string, date: string, extra: Record<string, unknown> = {}) => ({ id, date, canal: "email", kind: "relance", ...extra });

  it("mails envoyés seulement, du plus ancien au plus récent : ni réponse reçue, ni autre canal, ni contact en copie", () => {
    const journal = [
      t("gm3", "2026-11-26T08:00:00Z"),
      t("r1", "2026-11-25T12:00:00Z", { kind: "reponse" }),
      t("w1", "2026-11-25T12:00:00Z", { canal: "whatsapp" }),
      t("gm2", "2026-11-25T11:00:00Z", { cc: true }),
      t("cl1", "2026-11-24"),
      { id: "x", canal: "email", kind: "relance" },
      null,
    ];
    expect(mailsDuJournal(journal)).toEqual([ms("2026-11-24"), ms("2026-11-26T08:00:00Z")]);
    expect(mailsDuJournal(null)).toEqual([]);
    expect(mailsDuJournal("abîmé")).toEqual([]);
  });

  it("une relance déjà notée (ancienne relève, app avant le déploiement, à la main) fait avancer au passage suivant", () => {
    const journal = [t("gm0", "2026-11-20T09:59:00Z", { kind: "contact" }), t("gm1", "2026-11-25T10:00:00Z")];
    expect(avancerParJournal(s, journal)).toMatchObject({ faites: ["J0", "J+5"], etape: "J+12", maj: "2026-11-25T10:00:00.000Z" });
    expect(avancerParJournal(s, [t("cl1", "2026-11-25")])).toMatchObject({ faites: ["J0", "J+5"], etape: "J+12" });
  });

  it("rejouable : le passage suivant ne fait plus rien ; le premier mail seul ou un mail en copie non plus", () => {
    const journal = [t("gm1", "2026-11-25T10:00:00Z")];
    const s2 = avancerParJournal(s, journal)!;
    expect(avancerParJournal(s2, journal)).toBeNull();
    expect(avancerParJournal(s, [t("gm0", "2026-11-20T09:59:00Z", { kind: "contact" })])).toBeNull();
    expect(avancerParJournal(s, [t("gm2", "2026-11-25T10:00:00Z", { cc: true })])).toBeNull();
  });

  it("J+5 et J+12 notées pendant que la relève ne suivait pas les séquences : les deux étapes, une fois chacune", () => {
    const journal = [t("gm2", "2026-12-02T09:00:00Z"), t("gm1", "2026-11-25T10:00:00Z"), t("gm1b", "2026-11-25T10:20:00Z")];
    expect(avancerParJournal(s, journal)).toMatchObject({ statut: "finie", faites: ["J0", "J+5", "J+12"] });
  });

  it("la même relance notée deux fois (relève et à la main) n'avance qu'une étape", () => {
    const journal = [t("gm1", "2026-11-30T09:00:00Z"), t("cl1", "2026-11-30")];
    expect(avancerParJournal(s, journal)).toMatchObject({ faites: ["J0", "J+5"], etape: "J+12", statut: "en_cours" });
  });

  it("« Fait » cliqué en retard (maj = l'heure du clic) : l'écart part du mail noté, la J+12 du lendemain du clic compte", () => {
    // J+5 partie en retard le 30/11 à 9 h, la relève ne suivait pas ; « Fait » (ou etape_faite d'Alfred) le 1/12 à 9 h.
    const fait = etapeFaite(s, {}, new Date("2026-12-01T09:00:00Z"))!;
    expect(fait).toMatchObject({ faites: ["J0", "J+5"], etape: "J+12", prochaine: "2026-12-02", maj: "2026-12-01T09:00:00.000Z" });
    const j5 = t("gm1", "2026-11-30T09:00:00Z");
    expect(avancerParJournal(fait, [j5])).toBeNull(); // pas de double avance
    expect(avancerParJournal(fait, [j5, t("ps", "2026-12-01T10:00:00Z")])).toBeNull(); // moins de 2 jours après la J+5
    expect(avancerParJournal(fait, [j5, t("gm2", "2026-12-02T10:00:00Z")])).toMatchObject({ statut: "finie", faites: ["J0", "J+5", "J+12"] });
    // Sans le mail noté au journal, l'écart se mesure depuis `maj` (règle d'avant).
    expect(mailCompte(fait, ms("2026-12-02T10:00:00Z"))).toBe(false);
    expect(mailCompte(fait, ms("2026-12-02T10:00:00Z"), [ms("2026-11-30T09:00:00Z")])).toBe(true);
  });

  it("avancée par Alfred juste après l'envoi : l'écart part toujours de cet envoi, touches d'Alfred et de la relève comprises", () => {
    const alfred = apresMail(s, {}, new Date("2026-11-30T09:00:05Z"))!; // J+5 en retard, J+12 le 2/12
    const journal = [t("seq1", "2026-11-30"), t("gm1", "2026-11-30T09:00:07Z"), t("ps", "2026-12-01T10:00:00Z")];
    expect(avancerParJournal(alfred, journal)).toBeNull();
    expect(avancerParJournal(alfred, [...journal, t("gm2", "2026-12-02T09:00:00Z")])).toMatchObject({ statut: "finie" });
  });

  it("déjà avancée par Alfred ou par « Fait » : rien", () => {
    const alfred = apresMail(s, {}, new Date("2026-11-25T10:00:05Z"))!;
    expect(avancerParJournal(alfred, [t("gm1", "2026-11-25T10:00:00Z"), t("seq1", "2026-11-25")])).toBeNull();
    const fait = etapeFaite(s, {}, new Date("2026-11-27T08:00:00Z"))!;
    expect(avancerParJournal(fait, [t("cl1", "2026-11-26")])).toBeNull();
  });
});

describe("mails reçus", () => {
  it("réponse automatique", () => {
    expect(estReponseAuto("Réponse automatique : absente jusqu'au 25")).toBe(true);
    expect(estReponseAuto("Out of Office")).toBe(true);
    for (const o of ["Automatisch antwoord: Collab", "Automatische Antwort: Collab", "Respuesta automática: Collab", "Risposta automatica: Collab"]) expect(estReponseAuto(o), o).toBe(true);
    expect(estReponseAuto("Re: Collab", "info@marque.fr", "Votre message a bien été enregistré, nous revenons vers vous.")).toBe(true);
    for (const x of ["Votre demande Re: Collab a été reçue et est en cours de révision", "Nous vous confirmons la bonne réception de votre courriel.", "Currently ooo, back on the 28th", "Le Service Communication de Nova a bien reçu votre message", "Votre précédente demande", "Veuillez saisir votre réponse au-dessus de cette ligne"]) {
      expect(estReponseAuto("Re: Collab", "info@marque.fr", x), x).toBe(x !== "Votre précédente demande");
    }
    expect(estReponseAuto("Auto: Re: Collab", "info@marque.fr", "Bonjour")).toBe(true);
    expect(estReponseAuto("Re: Collab", "julie@marque.fr", "J'ai bien reçu votre message, vos tarifs ?")).toBe(false);
    expect(estReponseAuto("Merci pour votre message ! Re: Ana et votre matcha", "contact@marque.fr", "Bonjour, Merci pour votre message ! Nous avons bien pris en compte votre demande")).toBe(true);
    expect(estReponseAuto("Re: Ana et votre matcha", "camille@marque.fr", "Merci pour votre message, on adore Ana, vous avez ses tarifs ?")).toBe(false);
    expect(estReponseAuto("Re: Collab Léna x Nakd")).toBe(false);
    expect(estReponseAuto("Re: x", "noreply@marque.fr")).toBe(true);
  });
  it("rebond : l'adresse en échec", () => {
    expect(adresseEnRebond({ from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>", subject: "Delivery Status Notification (Failure)", snippet: "Address not found Your message wasn't delivered to jean@marque-fausse.fr because", failed: "" }, "ttpcreators.pro")).toBe("jean@marque-fausse.fr");
    expect(adresseEnRebond({ from: "mailer-daemon@googlemail.com", subject: "Delivery Status Notification (Failure)", snippet: "", failed: "Anne@Marque.fr" }, "ttpcreators.pro")).toBe("anne@marque.fr");
    expect(adresseEnRebond({ from: "jean@marque.fr", subject: "Delivery Status Notification", snippet: "x@y.fr" }, "ttpcreators.pro")).toBeNull();
    expect(adresseEnRebond({ from: "mailer-daemon@googlemail.com", subject: "Delivery Status Notification (Failure)", snippet: "partnerships@ttpcreators.pro" }, "ttpcreators.pro")).toBeNull();
  });
  it("rebond : le robot se reconnaît à l'adresse réelle, jamais au nom affiché", () => {
    const avis = { subject: "Delivery Status Notification (Failure)", snippet: "Your message wasn't delivered to jean@marque-exemple.fr" };
    expect(adresseEnRebond({ ...avis, from: "Mail Delivery Subsystem <jean@autre-exemple.fr>" }, "ttpcreators.pro")).toBeNull();
    expect(adresseEnRebond({ ...avis, from: "\"<mailer-daemon@googlemail.com>\" <jean@autre-exemple.fr>" }, "ttpcreators.pro")).toBeNull();
    expect(adresseEnRebond({ ...avis, from: "Postmaster <jean@postmaster.exemple.fr>" }, "ttpcreators.pro")).toBeNull();
    expect(adresseEnRebond({ ...avis, from: "Mail Delivery System <MAILER-DAEMON@mx.exemple.fr>" }, "ttpcreators.pro")).toBe("jean@marque-exemple.fr");
  });
  it("un simple retard n'est pas un rebond (le serveur réessaie)", () => {
    const snippet = "Delivery incomplete There was a temporary problem delivering your message to jean@marque-exemple.fr";
    expect(adresseEnRebond({ from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>", subject: "Delivery Status Notification (Delay)", snippet }, "ttpcreators.pro")).toBeNull();
    expect(adresseEnRebond({ from: "MAILER-DAEMON@mx.exemple.fr", subject: "Undelivered Mail Returned to Sender", snippet }, "ttpcreators.pro")).toBe("jean@marque-exemple.fr");
    expect(adresseEnRebond({ from: "postmaster@mx.exemple.fr", subject: "Delivery delayed: Collab de janvier", snippet }, "ttpcreators.pro")).toBeNull();
  });
  it("un vrai rebond dont l'objet d'origine parle de retard (Outlook, Exchange recopient l'objet)", () => {
    const snippet = "Votre message à jean@marque-exemple.fr n'a pas pu être remis.";
    expect(adresseEnRebond({ from: "postmaster@outlook.com", subject: "Non remis : Retard de livraison du colis", snippet }, "ttpcreators.pro")).toBe("jean@marque-exemple.fr");
    expect(adresseEnRebond({ from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>", subject: "Undeliverable: Re: Sorry for the delay", snippet }, "ttpcreators.pro")).toBe("jean@marque-exemple.fr");
  });
  it("tâche Visio avec la fiche", () => {
    const s = demarrerSequence({}, "2026-11-10", NOW, "Ana");
    const t = tacheVisio({ brand: "Nakd", person: "Julie", email: "julie@nakd.com", touches: [{ date: "2026-11-10", canal: "email", kind: "contact" }] }, s, { subject: "Re: Ana x Nakd", snippet: "Avec plaisir, quel budget ?" });
    expect(t.text).toBe("Visio : Nakd");
    expect(t.descr).toMatch(/Créateur proposé : Ana/);
    expect(t.descr).toMatch(/2026-11-10 · email · contact/);
    expect(t.descr).toMatch(/Avec plaisir/);
    expect(t.descr).toMatch(/ouvrir_deal\), puis sa page de vente/);
    expect(t.descr).not.toMatch(/demander le budget/);
  });
});
