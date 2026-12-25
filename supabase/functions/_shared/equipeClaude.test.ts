import { describe, expect, it } from "vitest";
import { brouillonCompteEncore, ligneActionEquipe, OUTILS_EQUIPE } from "./equipeClaude.ts";

describe("ce que l'équipe fait par son Claude", () => {
  it("résume un brouillon de mail", () => {
    const s = JSON.stringify({ a: "adele@exemple.fr", boite: "partnerships", message: "Hello Adèle,\n\nJ'espère que tu vas bien." });
    expect(ligneActionEquipe("creer_brouillon_mail", s)).toBe("brouillon (partnerships) à adele@exemple.fr · Hello Adèle, J'espère que tu vas bien.…");
  });
  it("lit un résumé coupé en plein milieu", () => {
    const s = '{"a":"mandy@exemple.fr","boite":"talent","message":"Hello Mandy, C\'est Marc, de TTP Cre';
    expect(ligneActionEquipe("creer_brouillon_mail", s)).toContain("brouillon (talent) à mandy@exemple.fr");
  });
  it("résume un contact et une tâche", () => {
    expect(ligneActionEquipe("ajouter_contact", JSON.stringify({ nom: "Louna Test", marque: "Agence Test" }))).toBe("contact ajouté : Louna Test, Agence Test");
    expect(ligneActionEquipe("creer_tache", JSON.stringify({ texte: "Relancer Nova" }))).toBe("tâche créée : Relancer Nova");
  });
  it("compte la prospection et le recrutement de l'équipe", () => {
    for (const t of ["programmer_envoi", "ajouter_contacts", "ne_plus_contacter", "noter_contact_createur"]) expect(OUTILS_EQUIPE).toContain(t);
  });
  it("résume un envoi programmé : boîte, nombre de mails, lot", () => {
    const s = JSON.stringify({ boite: "partnerships", brouillons: ["r1", "r2", "r3"], demarrer_sequence: true, lot: "prospection 25/11" });
    expect(ligneActionEquipe("programmer_envoi", s)).toBe("envoi programmé (partnerships) : 3 mails · lot « prospection 25/11 »");
    expect(ligneActionEquipe("programmer_envoi", '{"boite":"talent","brouillons":["r1","r2","r3')).toBe("envoi programmé (talent) : 2 mails ou plus");
  });
  it("résume un lot de contacts : nombre de fiches et premières marques", () => {
    const s = JSON.stringify({ contacts: [{ marque: "Nova", email: "a@nova.example" }, { marque: "Kora" }, { marque: "Solvi" }, { marque: "Lumo" }] });
    expect(ligneActionEquipe("ajouter_contacts", s)).toBe("contacts ajoutés en lot : 4 fiches (Nova, Kora, Solvi…)");
    expect(ligneActionEquipe("ajouter_contacts", '{"contacts":[{"marque":"Nova","email":"a@nova.example"},{"marque":"Kora","nom":"Mar')).toBe("contacts ajoutés en lot : 2 fiches ou plus (Nova, Kora…)");
  });
  it("résume la liste « ne plus contacter » : adresse ou domaine", () => {
    expect(ligneActionEquipe("ne_plus_contacter", JSON.stringify({ action: "ajouter", email: "contact@exemple.fr", raison: "refus" }))).toBe("ne plus contacter : contact@exemple.fr (refus)");
    expect(ligneActionEquipe("ne_plus_contacter", JSON.stringify({ action: "ajouter", domaine: "exemple.fr", raison: "arret" }))).toBe("ne plus contacter : @exemple.fr (demande d'arrêt)");
    expect(ligneActionEquipe("ne_plus_contacter", JSON.stringify({ action: "retirer", domaine: "exemple.fr" }))).toBe("retiré de « ne plus contacter » : @exemple.fr");
    expect(ligneActionEquipe("ne_plus_contacter", JSON.stringify({ action: "lister" }))).toBe("liste « ne plus contacter » consultée");
  });
  it("résume un contact créateur noté : nom, canal", () => {
    expect(ligneActionEquipe("noter_contact_createur", JSON.stringify({ profil: "Zoé Martin", canal: "dm" }))).toBe("contact créateur noté (DM) : Zoé Martin");
    const id = "0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0";
    expect(ligneActionEquipe("noter_contact_createur", JSON.stringify({ profil: id, canal: "email" }))).toBe(`contact créateur noté (mail) : fiche Scouting ${id}`);
  });
});

import { doublonEquipe } from "./equipeClaude.ts";

describe("pas de doublon de message dans l'équipe", () => {
  const l = (summary: object | string, qui = "Gianni") => ({ tool: "creer_brouillon_mail", summary: typeof summary === "string" ? summary : JSON.stringify(summary), at: "2026-11-25T20:00:00Z", qui });
  it("trouve un nouveau mail au même destinataire", () => {
    expect(doublonEquipe([l({ a: "Adele@Exemple.fr", boite: "partnerships" })], ["adele@exemple.fr"], "")?.qui).toBe("Gianni");
  });
  it("lit un résumé coupé", () => {
    expect(doublonEquipe([l('{"a":"mandy@exemple.fr","boite":"talent","message":"Hello Ma')], ["mandy@exemple.fr"], "")).not.toBeNull();
  });
  it("ne confond pas une réponse dans un fil avec un premier mail", () => {
    expect(doublonEquipe([l({ a: "adele@exemple.fr", fil: "abc123" })], ["adele@exemple.fr"], "")).toBeNull();
    expect(doublonEquipe([l({ a: "adele@exemple.fr", fil: "abc123" })], ["adele@exemple.fr"], "abc123")).not.toBeNull();
    expect(doublonEquipe([l({ a: "autre@exemple.fr" })], ["adele@exemple.fr"], "")).toBeNull();
  });
});

import { doublonSoiMeme } from "./equipeClaude.ts";

describe("pas deux mails différents à la même personne dans la journée", () => {
  const l = (o: object) => ({ tool: "creer_brouillon_mail", summary: JSON.stringify(o), at: "2026-11-27T07:47:00Z", qui: "Gianni" });
  it("repère une réponse dans un vieux fil puis un nouveau mail", () => {
    expect(doublonSoiMeme([l({ a: "collab@exemple.fr", fil: "vieux1", objet: "Re: Candice" })], ["collab@exemple.fr"], "", "Candice pour janvier")).not.toBeNull();
  });
  it("laisse passer la mise à jour du même brouillon", () => {
    expect(doublonSoiMeme([l({ a: "collab@exemple.fr", objet: "Candice pour janvier" })], ["collab@exemple.fr"], "", "Candice pour janvier")).toBeNull();
    expect(doublonSoiMeme([l({ a: "autre@exemple.fr", objet: "x" })], ["collab@exemple.fr"], "", "y")).toBeNull();
  });
});

import { OUTILS_MAILS } from "./equipeClaude.ts";
import { envoiHorsConnecteur } from "./alfredPont.ts";

describe("envois hors connecteur notés par alfred-pont (lot 4)", () => {
  // La ligne telle qu'alfred-pont l'écrit : mêmes clés que le connecteur, JSON des arguments.
  const ligne = (v: object, qui = "Alfred") => {
    const e = envoiHorsConnecteur(v)!;
    return { tool: e.tool, summary: JSON.stringify(e.args), at: "2026-12-06T09:00:00Z", qui };
  };
  it("comptent pour l'équipe et se lisent en une ligne", () => {
    expect(OUTILS_EQUIPE).toContain("envoi_whatsapp");
    expect(OUTILS_EQUIPE).toContain("brouillon_spark");
    const wa = ligne({ canal: "whatsapp", nom: "Léa Exemple" });
    expect(ligneActionEquipe(wa.tool, wa.summary)).toBe("WhatsApp envoyé à Léa Exemple");
    const sp = ligne({ canal: "spark", boite: "nova.pro@exemple.fr", a: "paul@marque.fr", objet: "Tournage du 12" });
    expect(ligneActionEquipe(sp.tool, sp.summary)).toBe("brouillon Spark (nova.pro@exemple.fr) à paul@marque.fr · « Tournage du 12 »");
    const rep = ligne({ canal: "spark", boite: "nova.pro@exemple.fr", reponse_a: "998" });
    expect(ligneActionEquipe(rep.tool, rep.summary)).toBe("brouillon Spark (nova.pro@exemple.fr) en réponse à un mail");
  });
  it("un brouillon Spark bloque un mail de l'équipe au même destinataire", () => {
    expect(OUTILS_MAILS).toContain("brouillon_spark");
    const sp = ligne({ canal: "spark", boite: "nova.pro@exemple.fr", a: "Paul@Marque.fr", objet: "Tournage" });
    expect(doublonEquipe([sp], ["paul@marque.fr"], "")?.qui).toBe("Alfred");
    expect(doublonEquipe([sp], ["autre@marque.fr"], "")).toBeNull();
    // Une réponse Spark n'a pas de fil Gmail : elle ne bloque pas une réponse dans un fil.
    expect(doublonEquipe([sp], ["paul@marque.fr"], "fil123")).toBeNull();
  });
});

describe("un brouillon jeté ne bloque plus l'équipe", () => {
  const ligne = (o: object, tool = "creer_brouillon_mail") => ({ tool, summary: JSON.stringify(o), at: "2026-12-07T18:00:00Z", qui: "Gianni" });
  it("brouillon supprimé sans envoi : ne compte plus", () => {
    expect(brouillonCompteEncore(ligne({ a: "julie@marque.fr", fil: "f1", boite: "partnerships" }), [{ to: "autre@x.fr", threadId: "f9" }], 0)).toBe(false);
  });
  it("brouillon encore dans la boîte (même fil ou même destinataire) : compte", () => {
    expect(brouillonCompteEncore(ligne({ a: "julie@marque.fr", fil: "f1" }), [{ to: "", threadId: "f1" }], 0)).toBe(true);
    expect(brouillonCompteEncore(ligne({ a: "julie@marque.fr" }), [{ to: "Julie <JULIE@marque.fr>", threadId: "f2" }], 0)).toBe(true);
  });
  it("brouillon parti depuis : compte", () => {
    expect(brouillonCompteEncore(ligne({ a: "julie@marque.fr", fil: "f1" }), [], 1)).toBe(true);
  });
  it("un mail envoyé compte toujours", () => {
    expect(brouillonCompteEncore(ligne({ a: "julie@marque.fr" }, "envoyer_mail"), [], 0)).toBe(true);
  });
});

import { etatFil, texteDoublon } from "./equipeClaude.ts";

describe("un mail parti ne bloque plus quand la personne a répondu (25 décembre 2026)", () => {
  const ligne = (o: object, tool = "creer_brouillon_mail") => ({ tool, summary: JSON.stringify(o), at: "2026-12-22T19:00:00Z", qui: "Gianni" });
  const m = (from: string, ts: number, sent = false, auto = false) => ({ from, ts, sent, auto });
  const NOUS = "Agence <talent@agence.fr>";
  const ELLE = "Zoé <zoe@exemple.fr>";
  it("mail parti, puis une réponse : la conversation a avancé", () => {
    expect(etatFil([m(ELLE, 5), m(NOUS, 20, true), m(ELLE, 30)], 10, "agence.fr")).toEqual({ parti: 20, repondu: true });
    expect(brouillonCompteEncore(ligne({ a: "zoe@exemple.fr", fil: "f1" }), [{ to: "", threadId: "f1" }], 1, true)).toBe(false);
    expect(brouillonCompteEncore(ligne({ a: "zoe@exemple.fr", fil: "f1" }, "envoyer_mail"), [], 1, true)).toBe(false);
  });
  it("mail parti sans réponse, ou l'agence a déjà répondu ensuite : bloque toujours", () => {
    expect(etatFil([m(ELLE, 5), m(NOUS, 20, true)], 10, "agence.fr")).toEqual({ parti: 20, repondu: false });
    expect(etatFil([m(NOUS, 20, true), m(ELLE, 30), m(NOUS, 40, true)], 10, "agence.fr")).toEqual({ parti: 40, repondu: false });
    // Répondu depuis une autre boîte de l'agence, reçu en copie dans celle-ci.
    expect(etatFil([m(NOUS, 20, true), m(ELLE, 30), m("Marc <Partnerships@Agence.fr>", 40)], 10, "agence.fr")).toEqual({ parti: 40, repondu: false });
  });
  it("une réponse automatique n'est pas une réponse", () => {
    expect(etatFil([m(NOUS, 20, true), m(ELLE, 21, false, true)], 10, "agence.fr").repondu).toBe(false);
  });
  it("rien n'est parti depuis le brouillon : un message reçu ne le débloque pas", () => {
    expect(etatFil([m(NOUS, 5, true), m(ELLE, 30)], 10, "agence.fr")).toEqual({ parti: null, repondu: false });
    expect(brouillonCompteEncore(ligne({ a: "zoe@exemple.fr", fil: "f1" }), [{ to: "", threadId: "f1" }], 0, false)).toBe(true);
  });
  it("un brouillon Spark compte toujours (boîte illisible d'ici)", () => {
    expect(brouillonCompteEncore(ligne({ a: "zoe@exemple.fr" }, "brouillon_spark"), [], 0, true)).toBe(true);
  });
  it("le refus dit si le mail est parti ou s'il attend encore", () => {
    const l = ligne({ a: "zoe@exemple.fr", fil: "f1", boite: "talent" });
    const parti = texteDoublon({ ...l, parti: Date.parse("2026-12-23T12:39:00Z") }, ["zoe@exemple.fr"], "f1");
    expect(parti).toContain("PARTI : dernier envoi le 23 décembre à 13:39");
    expect(parti).toContain("une réponse dans ce fil");
    const attend = texteDoublon({ ...l, parti: null }, ["zoe@exemple.fr"], "");
    expect(attend).toContain("attend encore dans la boîte, pas envoyé");
    expect(attend).toContain("un mail à zoe@exemple.fr");
    const inconnu = texteDoublon(l, ["zoe@exemple.fr"], "f1");
    expect(inconnu).not.toMatch(/PARTI|pas envoyé/);
    for (const t of [parti, attend, inconnu]) expect(t).toMatch(/^Brouillon non créé : doublon\. Gianni a déjà préparé/);
  });
});
