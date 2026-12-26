import { describe, expect, it } from "vitest";
import { etatSiren, infosDansTexte, infosManquantes, nomsAChercher, normaliserInfo, numeroJuste, parNom, phraseSiren, trier, villeDe } from "./infosCreateur.ts";

const DOM = "agence.test";
const lit = (t: string) => infosDansTexte(t, "son mail", DOM);
const val = (t: string, cle: string) => lit(t).filter((x) => x.cle === cle).map((x) => [x.valeur, x.sure]);
const norme = (cle: Parameters<typeof normaliserInfo>[0], v: unknown) => { const n = normaliserInfo(cle, v, DOM, "2026-12-26"); return "valeur" in n ? n.valeur : null; };
// Numéros inventés, dont la clé de contrôle est juste.
const SIREN = "100000009";
const SIRET = "10000000900009";

describe("les formats", () => {
  it("les numéros d'essai sont justes, un chiffre changé ne l'est plus", () => {
    expect(numeroJuste(SIREN)).toBe(true);
    expect(numeroJuste(SIRET)).toBe(true);
    expect(numeroJuste("100000008")).toBe(false);
    expect(numeroJuste("000000000")).toBe(false);
  });
  it.each([
    ["telephone", "0611223344", "06 11 22 33 44"], ["telephone", "+33 (0)6.11.22.33.44", "+33 6 11 22 33 44"], ["telephone", "0041 79 123 45 67", "+41791234567"],
    ["telephone", "06 11 22 33", null], ["telephone", "+33 06 11 22 33 44", null],
    ["email", " Lea@Exemple.com ", "lea@exemple.com"], ["email", "lea@agence.test", null], ["email", "lea@exemple", null],
    ["siren", "100 000 009", SIREN], ["siren", "100000008", null], ["siren", "12345", null],
    ["naissance", "3/4/1998", "1998-04-03"], ["naissance", "1998-02-30", null], ["naissance", "2020-01-01", null], ["naissance", "12 mars", null],
    ["adresse", "12 rue des Lilas\n69003 Lyon", "12 rue des Lilas, 69003 Lyon"], ["adresse", "Lyon", null],
    ["instagram", "https://www.instagram.com/lea.exemple/?hl=fr", "@lea.exemple"], ["tiktok", "https://www.tiktok.com/@lea_ex", "@lea_ex"], ["tiktok", "pas de compte", null],
    ["ville", "Saint-Étienne", "Saint-Étienne"], ["ville", "<b>", null],
  ] as const)("%s « %s » → %s", (cle, brut, attendu) => expect(norme(cle, brut)).toBe(attendu));
  it("un tiret ou un blanc compte comme vide", () => {
    expect(infosManquantes({ phone: "0611223344", email: "a@b.fr", address: "—", siren: " ", birth: "1998-01-01", ville: "Lyon", instagram: "@a", tiktok: null })).toEqual(["adresse", "siren", "tiktok"]);
  });
});

describe("lire un mail du créateur", () => {
  it("ses coordonnées, quand il dit que ce sont les siennes", () => {
    const t = "Hello ! Mon numéro c'est le 06 11 22 33 44, et mon adresse : 12 bis rue des Lilas, 69003 Lyon merci beaucoup.\nJe suis née le 3 avril 1998. Mon SIRET est le 100 000 009 00009.";
    expect(val(t, "telephone")).toEqual([["06 11 22 33 44", true]]);
    expect(val(t, "adresse")).toEqual([["12 bis rue des Lilas, 69003 Lyon", true]]);
    expect(val(t, "naissance")).toEqual([["1998-04-03", true]]);
    expect(val(t, "siren")).toEqual([[SIRET, false]]);
  });
  it("le lieu d'un tournage et le numéro d'un autre restent à vérifier", () => {
    const t = "Le tournage est au 4 avenue de la Gare, 75012 Paris. Demande Paul au 06 99 88 77 66.";
    expect(val(t, "adresse")).toEqual([["4 avenue de la Gare, 75012 Paris", false]]);
    expect(val(t, "telephone")).toEqual([["06 99 88 77 66", false]]);
  });
  it("ce qui est cité ou transféré n'est pas à lui", () => {
    expect(lit("Voir dessous\n> Mon numéro : 06 11 22 33 44\n\n---------- Forwarded message ---------\nMon adresse : 12 rue des Lilas, 69003 Lyon")).toEqual([]);
  });
  it("un numéro de commande, une date d'enfant ou un faux SIREN : rien", () => {
    expect(lit("Commande 100000009, colis 0611223344556. Mon fils est né le 03/04/2019. SIRET 12345678901234")).toEqual([]);
  });
  it("la ville d'une adresse", () => {
    expect(villeDe("12 rue des Lilas, 42000 Saint-Étienne")).toBe("Saint-Étienne");
    expect(villeDe("4 rue X, 45560 Saint Denis en Val, France")).toBe("Saint Denis en Val");
    expect(villeDe("12 rue des Lilas")).toBe("");
  });
});

describe("le registre officiel", () => {
  const ent = (o: object = {}, d: object = {}) => ({ siren: SIREN, nom_complet: "LEA EXEMPLE", etat_administratif: "A", siege: { code_postal: "69003", adresse: "12 RUE DES LILAS 69003 LYON" }, dirigeants: [{ nom: "EXEMPLE", prenoms: "LEA MARIE", date_de_naissance: "1998-04", ...d }], ...o });
  const lea = { prenom: "Léa", nom: "Exemple" };
  it("même nom et même mois de naissance : c'est elle", () => {
    const r = parNom([ent()], { ...lea, naissance: "1998-04-03", adresse: "" });
    expect(r.trouves).toEqual([{ siren: SIREN, siege: "12 RUE DES LILAS 69003 LYON", preuve: "même nom, né(e) le même mois" }]);
  });
  it("un homonyme n'est jamais pris pour elle", () => {
    expect(parNom([ent()], { ...lea, naissance: "1997-01-03", adresse: "1 rue A, 69003 Lyon" })).toEqual({ trouves: [], homonymes: 0 });
    expect(parNom([ent({}, { date_de_naissance: null })], { ...lea, naissance: "1998-04-03", adresse: "1 rue A, 75011 Paris" })).toEqual({ trouves: [], homonymes: 1 });
    expect(parNom([ent({}, { nom: "AUTRE" })], { ...lea, naissance: "1998-04-03" })).toEqual({ trouves: [], homonymes: 0 });
    expect(parNom([ent({ etat_administratif: "C" })], { ...lea, naissance: "1998-04-03" }).trouves).toEqual([]);
  });
  it("sans date au registre, le code postal prouve", () => {
    expect(parNom([ent({}, { date_de_naissance: null })], { ...lea, adresse: "9 rue B, 69003 Lyon" }).trouves[0].preuve).toBe("même nom, même code postal");
  });
  it("un SIREN relu : le sien, fermé, à un autre, caché, absent", () => {
    const e = (r: unknown[], noms = ["Léa Exemple"]) => etatSiren(r, SIRET, noms).etat;
    expect(e([ent()])).toBe("ok");
    expect(e([ent({ etat_administratif: "C" })])).toBe("ferme");
    expect(e([ent()], ["Léa Autrement"])).toBe("autre_nom");
    expect(e([ent()], ["Pseudo", "Léa Exemple"])).toBe("ok");
    expect(e([ent()], ["Pseudo"])).toBe("pseudo");
    expect(e([ent({ nom_complet: "[NON-DIFFUSIBLE]", dirigeants: [], statut_diffusion: "P" })])).toBe("cache");
    expect(e([])).toBe("absent");
    expect(phraseSiren({ etat: "autre_nom", nom: "NOVA SAS" })).toContain("NOVA SAS");
  });
  it("les noms à chercher : un pseudo seul ne se cherche pas", () => {
    expect(nomsAChercher(["Pseudo"])).toEqual([]);
    expect(nomsAChercher(["Léa Exemple", "LEA EXEMPLE"])).toEqual([{ prenom: "Léa", nom: "Exemple" }]);
    expect(nomsAChercher(["Léa De Test"])).toEqual([{ prenom: "Léa De", nom: "Test" }, { prenom: "Léa", nom: "De Test" }]);
  });
});

describe("trier", () => {
  const t = (valeur: string, source: string, sure: boolean, cle = "adresse" as const) => ({ cle, valeur, source, sure });
  it("une valeur sûre est retenue, avec toutes ses sources", () => {
    const r = trier(["adresse"], [t("12 rue A, 69003 Lyon", "contrat", true), t("12 RUE A 69003 LYON", "registre", false)]);
    expect(r.retenues).toMatchObject([{ valeur: "12 rue A, 69003 Lyon", source: "contrat + registre" }]);
    expect(r.aVerifier).toEqual([]);
  });
  it("deux valeurs sûres : aucune retenue, Marc choisit", () => {
    const r = trier(["adresse"], [t("12 rue A, 69003 Lyon", "contrat", true), t("4 rue B, 75011 Paris", "mail", true)]);
    expect(r).toMatchObject({ retenues: [], conflits: ["adresse"] });
    expect(r.aVerifier).toHaveLength(2);
  });
  it("rien de sûr, ou rien du tout ; un champ déjà rempli n'est pas trié", () => {
    const r = trier(["siren", "adresse"], [t("12 rue A, 69003 Lyon", "mail", false), { cle: "ville", valeur: "Lyon", source: "mail", sure: true }]);
    expect(r).toMatchObject({ retenues: [], conflits: [], absentes: ["siren"] });
    expect(r.aVerifier).toHaveLength(1);
  });
});
