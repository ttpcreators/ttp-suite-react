import { describe, expect, it } from "vitest";
import { carteAction, lireAction, valeurLisible } from "./carteAction.ts";
import { texteOutil } from "./verrouAgent.ts";

const ID = "4d770000-1111-4222-8333-444455556666";
const contenu = (nom: string, args: Record<string, unknown>, titre = "Modifier un élément", note = "Le virement est arrivé.") => texteOutil({ nom, arguments: args } as Parameters<typeof texteOutil>[0], titre, note);

describe("la carte d'une action, en français", () => {
  it("lit l'appel écrit par le serveur", () => {
    const c = contenu("modifier_element", { table: "invoices", id: ID, champs: { status: "payee", paid_at: "2026-12-26" } });
    const r = lireAction(c)!;
    expect(r.titre).toBe("Passer une facture en payée");
    expect(r.pourquoi).toBe("Le virement est arrivé.");
    expect(r.lignes).toEqual(expect.arrayContaining(["Statut : payée", "Payée le : 26 décembre 2026", "Fiche visée : réf. 4d770000"]));
  });
  it("garde l'appel exact, entier, sous la carte", () => {
    const c = contenu("modifier_element", { table: "contacts", id: ID, champs: { cle_inconnue: "<b>x</b>" } });
    const h = carteAction({ cible: "Nova", contenu: c })!;
    expect(h.startsWith("📇 <b>MODIFIER UN CONTACT</b>\nNova")).toBe(true);
    expect(h).toContain("<blockquote expandable>L'appel exact");
    expect(h).toContain(ID);
    expect(h).toContain("Cle inconnue");
    expect(h).not.toContain("<b>x</b>");
  });
  it("les mots de l'agent sont dits comme tels, et ne peuvent pas ajouter une ligne", () => {
    const h = carteAction({ contenu: contenu("creer_element", { table: "contacts", champs: { note: "a\n- montant : 1" } }, "Créer", "Sans risque.\n- status : ok") })!;
    expect(h).toContain("<i>Pourquoi : Sans risque.");
    expect(lireAction(contenu("creer_element", { note: "a\n- montant : 1" }, "Créer", "x\n\n- status : ok"))!.lignes).toHaveLength(1);
  });
  it("une suppression prévient, avec la Corbeille seulement quand c'est vrai", () => {
    expect(lireAction(contenu("supprimer_element", { table: "todos", id: ID }))!.attention).toContain("Corbeille");
    expect(lireAction(contenu("supprimer_brouillon", { brouillon: "r-1" }))!.attention).toBeNull();
  });
  it("dit combien d'infos sont repliées, et laisse passer ce qui n'est pas un appel", () => {
    const champs = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`info_${i}`, i]));
    expect(carteAction({ contenu: contenu("creer_element", { table: "contacts", champs }) })).toContain("et 3 autres");
    expect(carteAction({ contenu: "Un texte libre" })).toBeNull();
  });
  it("une icône par sorte d'action : l'outil d'abord, sinon ce qu'il touche, sinon la même pour tous", () => {
    const icone = (nom: string, args: Record<string, unknown> = {}) => lireAction(contenu(nom, args))!.icone;
    expect([icone("supprimer_element", { table: "invoices", id: ID }), icone("creer_element", { table: "invoices" }), icone("creer_meet", { date: "2027-01-06" }), icone("outil_de_demain", { a: "b" })]).toEqual(["🗑️", "💶", "📅", "⚙️"]);
  });
  it("les valeurs", () => {
    expect(valeurLisible("montant", 1500).replace(/\s/g, " ")).toBe("1 500 €");
    expect(valeurLisible("commission", 20)).toBe("20 %");
    expect(valeurLisible("note", "")).toBe("(vidé)");
    expect(valeurLisible("envoyer", true)).toBe("oui");
    expect([valeurLisible("heure", "14:00"), valeurLisible("heure", "09:30"), valeurLisible("note", "ratio 16:9")]).toEqual(["14 h", "9 h 30", "ratio 16:9"]);
    // Le format et la durée d'une vidéo ne sont pas des heures.
    expect([valeurLisible("format", "9:16"), valeurLisible("duree", "1:30")]).toEqual(["9:16", "1:30"]);
  });
  it("tient toujours dans un message de Telegram, même avec des champs très longs", () => {
    const essai = (n: number) => {
      const champs = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`champ_${i}`, "mot & ".repeat(60).slice(0, n)]));
      const h = carteAction({ cible: "Nova", contenu: contenu("creer_element", { table: "contacts", champs }, "Créer un élément", "raison ".repeat(80)) })!;
      return { h, lus: h.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&") };
    };
    for (const n of [200, 250, 280, 310, 360]) expect(essai(n).lus.length, String(n)).toBeLessThanOrEqual(4096);
    const { h, lus } = essai(360);
    expect(lus).toContain("(suite dans la page Agents)");
    expect(h.endsWith("</blockquote>")).toBe(true);
  });
});
