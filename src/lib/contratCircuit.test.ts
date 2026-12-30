import { describe, expect, it } from "vitest";
import { aRanger, aRefaire, aSignatureAuto, dateDeSignature, dejaParti, etapeDe, lireCircuit, mailEnvoi, mailRelance, manquesDuContrat, memeContrat, numeroSuivant, patchEtape, phraseContrat, refDe, sansSignatureAuto, signeParCreateur, teteRef, titreDuContrat, type Suivi } from "./contratCircuit";
import { buildRows } from "./contractRegistry";
import { agenceDe } from "../../supabase/functions/_shared/contractSettings.ts";
import { representationHTML } from "./representationContract";

const jour = (j: number, h = 10) => Date.UTC(2026, 9, j, h);
const marque = (x: Record<string, unknown> = {}) => buildRows([{ id: "b2", ts: jour(13), ctType: "marque", ctName: "johanna", brand: "Speedo", ref: "TTP-2026-121", title: "Contrat", html: "<p/>", ...x }], null)[0];
const repr = (x: Record<string, unknown> = {}) => buildRows(null, [{ id: "r1", creator: "Léa", title: "Contrat de représentation · Léa", config: { talentNom: "Léa Martin" }, createdAt: "2026-10-13T10:00:00.000Z", path: "contracts/lea.html", ...x }])[0];

describe("étapes d'un contrat", () => {
  it("suit ce qui est fait : signer, envoyer, attendre, classer", () => {
    expect(etapeDe("pending", {})).toBe("signer");
    expect(etapeDe("pending", { signeLe: 1 })).toBe("envoyer");
    expect(etapeDe("pending", { signeLe: 1, envoyeLe: 2 })).toBe("attente");
    expect(etapeDe("pending", { envoyeLe: 2 })).toBe("attente"); // envoyé sans être signé ici
    expect(etapeDe("changes", { envoyeLe: 2 })).toBe("modifs");
    expect(etapeDe("signed", {})).toBe("signe");
    expect(etapeDe("pending", { signeLe: "hier", envoyeLe: null })).toBe("signer"); // valeurs abîmées : ignorées
  });
  it("une étape choisie à la main donne bien cette étape", () => {
    const avant = { signeLe: 5, envoyeLe: 7 };
    for (const e of ["signer", "envoyer", "attente", "modifs", "signe"] as const) {
      const apres: Record<string, unknown> = { ...avant, ...patchEtape(e, avant, 100) };
      expect(etapeDe(String(apres.status), apres)).toBe(e);
    }
    expect(patchEtape("attente", avant, 100).envoyeLe).toBe(7); // l'heure d'origine reste
  });
  it("sans heure de signature, le PDF signé ne vaut plus mais sa ligne est gardée", () => {
    expect(lireCircuit({ signeLe: 3, docSigne: "d" }).docSigne).toBe("d");
    const apres = { signeLe: 3, docSigne: "d", ...patchEtape("signer", {}, 9) };
    expect(apres.docSigne).toBe("d");
    expect(lireCircuit(apres).docSigne).toBe("");
  });
});

describe("références : jamais deux fois la même", () => {
  it("suit le plus grand numéro de l'année et de la série", () => {
    const tete = teteRef("TTP", 2026);
    const refs = ["TTP-2026-004", "TTP-2025-090", "TTP-AA-2026-050", "TTP-2026-011", "x"];
    expect(refDe(tete, numeroSuivant(tete, refs, undefined))).toBe("TTP-2026-012");
    expect(refDe(teteRef("TTP-AA", 2026), numeroSuivant(teteRef("TTP-AA", 2026), refs, undefined))).toBe("TTP-AA-2026-051");
    expect(refDe(tete, numeroSuivant(tete, [], undefined))).toBe("TTP-2026-001");
  });
  it("ne redonne pas le numéro d'un contrat supprimé", () => {
    const tete = teteRef("TTP", 2026);
    expect(numeroSuivant(tete, ["TTP-2026-002"], 7)).toBe(8);
    expect(numeroSuivant(tete, ["TTP-2026-009"], 7)).toBe(10);
    expect(numeroSuivant(tete, ["TTP-2026-002"], "abîmé")).toBe(3);
  });
});

describe("ranger un contrat", () => {
  const s: Suivi = { id: "b", ref: "TTP-2026-003", ctType: "marque", ctName: "LÉNA ESSAI", brand: "Nova", modif: false };
  const n = { ctType: "marque", ctName: "Léna Essai", brand: "nova" };
  it("reconnaît le contrat en cours, pas celui d'un autre créateur ou d'une autre marque", () => {
    expect(memeContrat(s, n)).toBe(true);
    expect(memeContrat(null, n)).toBe(false);
    expect(memeContrat(s, { ...n, ctName: "Tom" })).toBe(false);
    expect(memeContrat(s, { ...n, brand: "Kora" })).toBe(false);
    expect(memeContrat(s, { ...n, ctType: "ugc" })).toBe(false);
    // Ouvert par « Modifier » : on peut y corriger le nom de la marque.
    expect(memeContrat({ ...s, modif: true }, { ...n, brand: "Nova Paris" })).toBe(true);
    expect(memeContrat({ ...s, modif: true }, { ...n, ctName: "Tom" })).toBe(false);
  });
  it("un apporteur se corrige par « Modifier » seulement", () => {
    const a: Suivi = { ...s, ctType: "apporteur", ctName: "Studio Test", brand: "" };
    expect(memeContrat(a, { ctType: "apporteur", ctName: "Autre Studio", brand: "" })).toBe(false);
    expect(memeContrat({ ...a, modif: true }, { ctType: "apporteur", ctName: "Studio Test SAS", brand: "" })).toBe(true);
  });
  it("garde, remplace ou crée", () => {
    const neuf = { status: "pending" };
    expect(aRanger(undefined, { memesReglages: false, memeTexte: false })).toBe("nouveau");
    expect(aRanger(neuf, { memesReglages: true, memeTexte: true })).toBe("garder");
    expect(aRanger(neuf, { memesReglages: false, memeTexte: false })).toBe("remplacer");
    // Seule la date du jour change : un contrat pas encore signé la suit, un contrat signé ou envoyé non.
    expect(aRanger(neuf, { memesReglages: true, memeTexte: false })).toBe("remplacer");
    expect(aRanger({ ...neuf, signeLe: 4 }, { memesReglages: true, memeTexte: false })).toBe("garder");
    expect(aRanger({ ...neuf, envoyeLe: 4 }, { memesReglages: true, memeTexte: false })).toBe("garder");
    expect(aRanger({ ...neuf, signeLe: 4 }, { memesReglages: false, memeTexte: false })).toBe("remplacer");
    // Signé par tous : on n'y touche plus.
    expect(aRanger({ status: "signed" }, { memesReglages: false, memeTexte: false })).toBe("nouveau");
    expect(aRanger({ status: "signed" }, { memesReglages: true, memeTexte: false })).toBe("garder");
  });
  it("un contrat modifié est à signer et à envoyer de nouveau", () => {
    const avant: Record<string, unknown> = { status: "changes", signeLe: 3, envoyeLe: 4, relanceLe: 5, docFinal: "x", docSigne: "d" };
    const e: Record<string, unknown> = { ...avant, ...aRefaire };
    expect(etapeDe(String(e.status), e)).toBe("signer");
    expect(e).toMatchObject({ docSigne: "d", docFinal: undefined });
    expect(dejaParti({ status: "pending", signeLe: 3 })).toBe(true);
    expect(dejaParti({ status: "pending" })).toBe(false);
    expect(dejaParti({ status: "signed", signeLe: 3 })).toBe(false);
  });
});

describe("le document", () => {
  it("retire la signature posée d'office, rien d'autre", () => {
    const h = '<div class="box"><img class="sig" src="data:image/svg+xml;utf8,a%3Eb" alt=""></div><img class="logo" src="x">';
    expect(aSignatureAuto(h)).toBe(true);
    expect(sansSignatureAuto(h)).toBe('<div class="box"></div><img class="logo" src="x">');
    expect(aSignatureAuto(sansSignatureAuto(h))).toBe(false);
  });
  it("nomme le contrat comme son PDF", () => {
    expect(titreDuContrat("<title>Contrat TTP-2026-003 - Dupont &amp; Fils x L&#39;Équipe</title>")).toBe("Contrat TTP-2026-003 - Dupont & Fils x L'Équipe");
    expect(titreDuContrat("<p>rien</p>")).toBe("Contrat");
  });
  it("reconnaît la version signée par le créateur, arrivée après la nôtre", () => {
    const r = marque({ signeLe: jour(14) });
    const nom = "Contrat TTP-2026-121 - Speedo x Johanna";
    const doc = (id: string, x: Record<string, unknown> = {}) => ({ id, name: `${nom} (signé)`, creator: "JOHANNA", created_at: new Date(jour(15)).toISOString(), ...x });
    expect(signeParCreateur(r, nom, [doc("a"), doc("b", { created_at: new Date(jour(16)).toISOString() })])?.id).toBe("b");
    expect(signeParCreateur(r, nom, [doc("avant", { created_at: new Date(jour(13, 12)).toISOString() })])).toBeNull();
    expect(signeParCreateur(r, nom, [doc("autre", { creator: "Léa" })])).toBeNull();
    expect(signeParCreateur(r, nom, [doc("nom", { name: "Contrat TTP-2026-120 - Speedo x Johanna (signé)" })])).toBeNull();
    expect(signeParCreateur(repr({ creator: null }), nom, [doc("a", { creator: "" })])).toBeNull();
  });
  it("deux contrats du même nom : la copie signée ne compte que pour celui d'où elle vient", () => {
    const [un, deux] = ["11111111-aaaa-4bbb-8ccc-000000000001", "22222222-aaaa-4bbb-8ccc-000000000002"];
    const nom = "Contrat de représentation · Léa";
    const copie = { id: "c", name: `${nom} (signé)`, creator: "Léa", created_at: new Date(jour(20)).toISOString(), path: `creator-uploads/u/1798656802928-de-${un}-contrat.pdf` };
    expect(signeParCreateur(repr({ id: un }), nom, [copie])?.id).toBe("c");
    expect(signeParCreateur(repr({ id: deux }), nom, [copie])).toBeNull();
    // Contrat de marque : c'est notre PDF signé, partagé avec lui, qu'il a signé à son tour.
    expect(signeParCreateur(marque({ ctName: "Léa", signeLe: jour(14), docSigne: un }), "Contrat", [copie])?.id).toBe("c");
  });
});

describe("les mails", () => {
  const tout = (m: { subject: string; body: string }) => `${m.subject}\n${m.body}`;
  it("envoi : vouvoie la marque, tutoie le créateur, anglais pour un créateur anglophone", () => {
    const b = mailEnvoi(marque({ signeLe: jour(14) }), "Paul");
    expect(b.subject).toBe("Contrat Speedo × Johanna à signer (réf. TTP-2026-121)");
    expect(b.body).toMatch(/^Bonjour Paul,/);
    expect(b.body).toContain("déjà signé de notre côté");
    expect(b.body).toContain("« Pour Speedo »");
    expect(mailEnvoi(marque(), "").body).toMatch(/^Bonjour,/);
    expect(mailEnvoi(marque(), "").body).not.toContain("déjà signé");
    expect(mailEnvoi(repr(), "Léa").body).toContain("page Documents, puis « Signer »");
    expect(mailEnvoi(repr({ creator: null }), "Léa").body).not.toContain("espace TTP");
    expect(mailEnvoi(repr(), "Léa", { anglais: true }).body).toMatch(/^Hi Léa,/);
    expect(mailEnvoi(marque({ status: "signed" }), "Paul").subject).toContain("signé");
  });
  it("relance : dit depuis quand, et attend la bonne signature", () => {
    const b = mailRelance(marque(), "Paul");
    expect(b.subject).toBe("Contrat Speedo × Johanna : signature en attente");
    expect(b.body).toMatch(/^Bonjour Paul,/);
    expect(b.body).toContain("réf. TTP-2026-121");
    expect(b.body).toContain("votre signature");
    expect(mailRelance(marque({ envoyeLe: jour(20) }), "Paul").body).toContain("envoyé le 20 oct.");
    const r = mailRelance(repr(), "Léa");
    expect(r.body).toMatch(/^Hello Léa,/);
    expect(r.body).toContain("ta signature");
  });
  it("jamais de tiret long", () => {
    for (const r of [marque(), repr(), marque({ status: "signed" }), repr({ status: "signed" })])
      for (const anglais of [false, true]) for (const m of [mailEnvoi(r, "Léa", { anglais }), mailRelance(r, "Léa", { anglais })]) expect(tout(m)).not.toMatch(/[\u2013\u2014]/);
  });
});

describe("phraseContrat", () => {
  const nom = "le contrat TTP-2026-001";
  it("dit où en est le contrat ouvert, et ce qu'un changement entraîne", () => {
    expect(phraseContrat(nom, { status: "pending" }, false)).toBe("Le contrat TTP-2026-001 est enregistré.");
    expect(phraseContrat(nom, { status: "pending", signeLe: 1 }, false)).toBe("Le contrat TTP-2026-001 est signé par l'agence.");
    expect(phraseContrat(nom, { status: "pending", signeLe: 1, envoyeLe: 2 }, false)).toBe("Le contrat TTP-2026-001 est envoyé.");
    expect(phraseContrat(nom, { status: "pending" }, true)).toBe("Tu modifies le contrat TTP-2026-001.");
    expect(phraseContrat(nom, { status: "pending", signeLe: 1 }, true)).toBe("Tu modifies le contrat TTP-2026-001 : il sera à signer de nouveau.");
    expect(phraseContrat("ce contrat", { status: "signed", signeLe: 1 }, true)).toBe("Ce contrat est signé : tes changements en font un nouveau.");
  });
});

it("dateDeSignature : une date laissée vide devient celle du jour, une date choisie reste", () => {
  expect(dateDeSignature("<p>Fait à Lyon, le ________________, en deux exemplaires.</p>", "30 décembre 2026")).toBe("<p>Fait à Lyon, le 30 décembre 2026, en deux exemplaires.</p>");
  const choisie = "<p>Fait à Lyon, le 2 janvier 2027, en deux exemplaires.</p><p>SIRET ________________</p>";
  expect(dateDeSignature(choisie, "30 décembre 2026")).toBe(choisie);
});

describe("ce qui manque avant de signer", () => {
  const agence = { ...agenceDe(null), adresse: "1 rue de la Démo, 69001 Lyon" };
  const de = (r: { type: "marque" | "ugc" | "repr" | "apporteur" }, raw: Record<string, unknown>, html = "") => manquesDuContrat({ r: { brand: "Maison Alba", creatorLabel: "Léna Essai", ...r }, raw, html, agence });
  it("contrat de marque : les coordonnées demandées par la loi", () => {
    expect(de({ type: "marque" }, { form: { coords: { marqueAdresse: "8 rue du Test", marqueMail: "a@b.test", marquePays: "France", ctAdresse: "3 rue des Lilas", ctMail: "l@b.test" } } })).toEqual(["Léna Essai : pays de résidence fiscale"]);
    expect(de({ type: "ugc" }, {})).toEqual(["Maison Alba : adresse, mail, pays de résidence fiscale", "Léna Essai : adresse, mail, pays de résidence fiscale"]);
  });
  it("représentation : les infos du créateur, écrites dans le contrat dès qu'elles y sont", () => {
    const config = { talentNom: "Léna Essai", talentDateNaissance: "2001-02-03", talentAdresse: "3 rue des Lilas", talentSiret: "987654321" };
    expect(de({ type: "repr" }, { config })).toEqual(["Léna Essai : mail, pays de résidence fiscale"]);
    expect(de({ type: "repr" }, { config: { ...config, talentMail: "l@b.test", talentPays: "Suisse" } })).toEqual([]);
    expect(representationHTML(config)).toMatch(/SIRET \/ statut : 987654321\./);
    expect(representationHTML({ ...config, talentMail: "l@b.test", talentPays: "Suisse" })).toContain("987654321, mail : l@b.test, résidence fiscale : Suisse.");
    expect(representationHTML({ talentNom: "Léna Essai" })).toContain("demeurant ……………, exerçant sous le SIRET / statut : …………….");
  });
  it("apporteur : son statut décide du SIRET, et un trou du texte se dit", () => {
    expect(de({ type: "apporteur" }, { form: { apporteurStatut: "particulier", apporteurEmail: "n@b.test" } })).toEqual(["Léna Essai : adresse"]);
    expect(de({ type: "apporteur" }, { form: { apporteurSiret: "1", apporteurAdresse: "2", apporteurEmail: "3" } }, "prime de [à compléter]")).toEqual(["Le texte dit encore « [à compléter] »"]);
    expect(de({ type: "apporteur" }, { form: { apporteurSiret: "1", apporteurAdresse: "2", apporteurEmail: "3" } }, "domicilié [à compléter]")).toEqual(["TTP Creators : fiche de l'agence (Contrats › Modèles)"]);
  });
});
