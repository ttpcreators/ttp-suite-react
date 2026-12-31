import { describe, expect, it } from "vitest";
import { avecLien, derniersEnvois, etatEnvoi, jetonsDuMail, ligneLien, mailRelanceEnvoi, phraseRecu, titreEnvoi, type Envoi } from "./envois";
import { buildHtml } from "./mailSend";

const J = "0123456789abcdef01234567";
const T = Date.parse("2026-12-31T12:00:00Z");
const il_y_a = (j: number) => new Date(T - j * 86_400_000).toISOString();
const e = (x: Partial<Envoi> = {}): Envoi => ({
  id: "1", jeton: J, type: "facture", titre: "Facture 2026-014", ref: "2026-014", marque: "Halto", createur: "Léna Essai", objet_id: "f1", vers: "marque", destinataire: "julie@example.com",
  nom_attendu: "Julie Martin", langue: "fr", chemin: "argent/x.pdf", envoye_le: il_y_a(1), recu_le: null, recu_par: null, relance_le: null, ferme_le: null, expire_le: il_y_a(-50), ...x,
});

describe("état d'un envoi", () => {
  it("propose une relance après trois jours sans confirmation, puis recompte depuis la relance", () => {
    expect(etatEnvoi(e(), T)).toBe("envoye");
    expect(etatEnvoi(e({ envoye_le: il_y_a(4) }), T)).toBe("relancer");
    expect(etatEnvoi(e({ envoye_le: il_y_a(9), relance_le: il_y_a(1) }), T)).toBe("envoye");
  });
  it("ne relance ni un document confirmé, ni une facture payée, ni un lien fini", () => {
    const vieux = { envoye_le: il_y_a(20) };
    expect(etatEnvoi(e({ ...vieux, recu_le: il_y_a(1) }), T, true)).toBe("recu");
    expect(etatEnvoi(e(vieux), T, true)).toBe("fini");
    expect(etatEnvoi(e({ ...vieux, ferme_le: il_y_a(1) }), T)).toBe("ferme");
    expect(etatEnvoi(e({ ...vieux, expire_le: il_y_a(1) }), T)).toBe("expire");
  });
  it("garde la dernière version d'un document, et ignore un mail jamais parti", () => {
    const l = derniersEnvois([e({ id: "a", envoye_le: il_y_a(5) }), e({ id: "b", envoye_le: il_y_a(1) }), e({ id: "c", envoye_le: null }), e({ id: "d", type: "brief", vers: "createur", envoye_le: il_y_a(3) }), e({ id: "e", type: "brief", vers: "marque", envoye_le: il_y_a(2) })]);
    expect(l.map((x) => x.id)).toEqual(["b", "e", "d"]);
  });
});

describe("textes", () => {
  it("nomme le document et accorde « reçue »", () => {
    expect(titreEnvoi(e())).toBe("Facture 2026-014");
    expect(titreEnvoi(e({ type: "brief", ref: null }))).toBe("Brief · Léna Essai");
    expect(titreEnvoi(e({ type: "brief", ref: null, vers: "createur" }))).toBe("Brief · Halto");
    expect(phraseRecu(e({ recu_le: il_y_a(1), recu_par: "Julie Martin" }), () => "30 déc.")).toBe("Reçue par Julie Martin · 30 déc.");
    expect(phraseRecu(e())).toBe("");
  });
  it("pose le lien avant la formule de fin", () => {
    const c = avecLien("Bonjour,\n\nVoici la facture.\n\nMerci,\nTTP Creators", ligneLien(e()));
    expect(c).toBe(`Bonjour,\n\nVoici la facture.\n\nPour l'ouvrir et me confirmer que vous l'avez reçue :\nhttps://app.ttpcreators.pro/recu/?facture-2026-014-${J}\n\nMerci,\nTTP Creators`);
  });
  it("relance dans la langue et sur le ton de la personne, sans montant", () => {
    expect(mailRelanceEnvoi(e()).body).toMatch(/^Bonjour Julie,\n\nJe voulais m'assurer que la facture 2026-014 vous est bien arrivée\./);
    expect(mailRelanceEnvoi(e({ type: "brief", ref: null, vers: "createur", nom_attendu: "Léna" })).body).toContain("que le brief avec Halto t'est bien arrivé.");
    expect(mailRelanceEnvoi(e({ langue: "en" })).body).toContain("make sure invoice 2026-014 reached you");
  });
});

describe("le mail qui part", () => {
  const corps = avecLien("Bonjour,\n\nVoici.\n\nMerci,", ligneLien(e()));
  it("retrouve le lien, une seule fois", () => expect(jetonsDuMail(buildHtml(corps))).toEqual([J]));
  it("lien retiré à la main : rien à suivre", () => expect(jetonsDuMail(buildHtml("Bonjour,\n\nMerci,"))).toEqual([]));
  it("une réponse qui cite l'ancien mail n'est pas un envoi", () => expect(jetonsDuMail(buildHtml("Merci !", { quoted: corps }))).toEqual([]));
});
