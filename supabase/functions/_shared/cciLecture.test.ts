import { describe, expect, it } from "vitest";
import { adressesEntete, cciApresMaj, cciCarte, cciDetaille, cciManquants, contextePerime, etatCarte, indicesDuJournal, motifPerime, raisonSansCci, reperesDuFil } from "./cciLecture.ts";
import { messageDecide } from "./validationTelegram.ts";
import { propositionBrouillon } from "./verrouAgent.ts";
import { carteMail, lireEntete } from "./carteMail.ts";

const zoe = { name: "ZOÉ TEST", email: "zoe.createur@exemple.fr", email_pro: "zoe@agence.test" };
const leo = { name: "Léo Essai", email: "leo@exemple.fr" };
const roster = [zoe, leo];

describe("montrer le Cci", () => {
  it("adresse de la fiche, adresse pro, adresse inconnue, aucun", () => {
    expect(cciDetaille("Zoé <ZOE.createur@exemple.fr>", roster)).toBe("Cci : zoe.createur@exemple.fr (Zoé Test, adresse de sa fiche)");
    expect(cciDetaille("zoe@agence.test, x@y.fr", roster)).toBe("Cci : zoe@agence.test (Zoé Test, adresse pro de sa fiche), x@y.fr (adresse inconnue du roster)");
    expect(cciDetaille("", roster)).toBe("Cci : aucun");
    expect(cciDetaille("", roster, "créateur non indiqué")).toBe("Cci : aucun (créateur non indiqué)");
    expect(cciDetaille("zoe@agence.test", null)).toContain("roster illisible");
  });
  it("sur la carte : le prénom puis l'adresse, ou aucun et la raison", () => {
    expect(cciCarte("zoe.createur@exemple.fr", roster)).toBe("Zoé (zoe.createur@exemple.fr)");
    expect(cciCarte("x@y.fr", roster)).toBe("x@y.fr (inconnue du roster)");
    expect(cciCarte("", roster, "le mail annonce un refus")).toBe("aucun (le mail annonce un refus)");
  });
  it("les adresses d'un en-tête, même avec une virgule dans le nom", () => {
    expect(adressesEntete('"Test, Zoé" <zoe@x.fr>, ZOE@x.fr, b@y.fr')).toEqual(["zoe@x.fr", "b@y.fr"]);
  });
  it("une adresse demandée et absente de Gmail est signalée", () => {
    expect(cciManquants(["zoe@x.fr", "b@y.fr"], "Zoé <zoe@x.fr>")).toEqual(["b@y.fr"]);
  });
});

describe("raisonSansCci", () => {
  const base = { createurs: [zoe], objet: "Collab", texte: "Voici la vidéo.", boite: "talent" };
  it("chaque raison en clair", () => {
    expect(raisonSansCci({ ...base, texte: "Quel est votre budget ?" })).toBe("le mail parle d'argent ou de négociation");
    expect(raisonSansCci({ ...base, texte: "Malheureusement nous ne pourrons pas." })).toBe("le mail annonce un refus");
    expect(raisonSansCci({ ...base, sansCreateur: true })).toBe("sans_createur demandé");
    expect(raisonSansCci({ ...base, createurs: [{ name: "Sans Mail" }] })).toBe("adresse introuvable sur la fiche de Sans Mail");
    expect(raisonSansCci({ ...base, createurs: [] })).toBe("créateur non indiqué");
    expect(raisonSansCci({ ...base, createurs: [], introuvable: "Nina" })).toBe("créateur « Nina » introuvable dans le roster");
    expect(raisonSansCci({ ...base, boite: "zoe@exemple.fr" })).toContain("boîte du créateur");
  });
});

describe("cciApresMaj", () => {
  const base = { ancien: { bcc: "zoe.createur@exemple.fr", subject: "Collab", texte: "Voici la vidéo." }, cci: [] as string[], explicite: false, a: ["julie@nova.fr"], objet: "Collab", texte: "Voici la vidéo corrigée.", roster, createurs: [] };
  it("garde le Cci quand l'appel ne le redonne pas", () => {
    expect(cciApresMaj(base)).toEqual({ cci: ["zoe.createur@exemple.fr"], gardes: ["zoe.createur@exemple.fr"], retires: [] });
  });
  it("le créateur sort si le mail se met à parler d'argent, reste s'il avait été mis à la main", () => {
    const r = cciApresMaj({ ...base, texte: "Quel est votre budget ?" });
    expect(r.cci).toEqual([]);
    expect(r.retires[0].pourquoi).toContain("argent");
    expect(cciApresMaj({ ...base, ancien: { ...base.ancien, texte: "Parlons du budget." }, texte: "Quel est votre budget ?" }).cci).toEqual(["zoe.createur@exemple.fr"]);
  });
  it("sans_createur, autre créateur, liste explicite ; une autre personne reste", () => {
    expect(cciApresMaj({ ...base, sansCreateur: true }).cci).toEqual([]);
    expect(cciApresMaj({ ...base, createurs: [leo], cci: ["leo@exemple.fr"] }).cci).toEqual(["leo@exemple.fr"]);
    expect(cciApresMaj({ ...base, explicite: true, cci: ["b@y.fr"] }).cci).toEqual(["b@y.fr"]);
    expect(cciApresMaj({ ...base, ancien: { ...base.ancien, bcc: "b@y.fr" }, texte: "Quel est votre budget ?" }).cci).toEqual(["b@y.fr"]);
  });
});

describe("les cartes périmées", () => {
  it("l'état d'une carte", () => {
    expect(etatCarte("a", "a", null)).toBe("a_jour");
    expect(etatCarte("a", "b", null)).toBe("change");
    expect(etatCarte("a", null, "gmail_404")).toBe("absent");
    expect(etatCarte("a", null, "gmail_503")).toBe("inconnu");
  });
  it("le message du groupe dit pourquoi, sans « Refusé »", () => {
    const p = propositionBrouillon({ message: "m", from: "a@b.fr", to: "julie@nova.fr", cc: "", bcc: "", subject: "Collab", corps: [], texte: "Bonjour", pieces: [], claude: true }, "talent", "r-1", "", "aucun (créateur non indiqué)");
    if ("erreur" in p) throw new Error(p.erreur);
    expect(lireEntete(p.contexte)?.cci).toBe("aucun (créateur non indiqué)");
    expect(carteMail(p)).toContain("\nCci : aucun (créateur non indiqué)\n");
    const contexte = contextePerime(p.contexte, "change");
    expect(contextePerime(contexte, "change")).toBe(contexte);
    const html = messageDecide({ id: "00000000-0000-0000-0000-000000000001", type: "brouillon_mail", ...p, contexte, statut: "ecarte" })!.text;
    expect(html).toMatch(/^⌛ <b>PÉRIMÉE<\/b> · .+\nLe brouillon a changé\./);
    expect(html).not.toMatch(/refusé/i);
    expect(motifPerime("Périmée, remplacée")).toBeNull();
  });
});

it("lire_mail : un brouillon n'est jamais le dernier message", () => {
  expect(reperesDuFil([false, false, true])).toEqual(["", "DERNIER MESSAGE", "BROUILLON, PAS ENVOYÉ"]);
  expect(reperesDuFil([true])).toEqual(["BROUILLON, PAS ENVOYÉ"]);
});

it("ce que l'agent avait indiqué, même dans un résumé coupé", () => {
  const r = ['{"a":"julie@nova.fr","objet":"Autre","concerne":"Léo Essai"}', '{"sans_createur":true,"a":"Julie@nova.fr","objet":"Collab","concerne":"Zoé Test","message":"Bonj'];
  expect(indicesDuJournal(r, "Julie <julie@nova.fr>", "Collab")).toEqual({ noms: ["Zoé Test"], sansCreateur: true });
  expect(indicesDuJournal(r, "x@y.fr", "Collab")).toEqual({ noms: [], sansCreateur: false });
});
