import { describe, expect, it } from "vitest";
import { HORS_MAIL_DU_SOIR, LIGNES_MAX, lignesDuMail, mailDuSoir, type Nouvelle } from "./mailDuSoir.ts";

const ID = "11111111-1111-4111-8111-111111111111";
const AUTRE = "22222222-2222-4222-8222-222222222222";
const onglet = (tab: string, item?: string) => `/?open=cs-tab&tab=${tab}${item ? `&item=${item}` : ""}`;
let minute = 0;
const nouvelle = (p: Partial<Nouvelle>): Nouvelle => ({
  genre: "message", titre: "Un mot de l'agence", texte: "Pense à tes stats", url: onglet("accueil"),
  quand: `2026-12-29T10:${String(minute++).padStart(2, "0")}:00Z`, ...p,
});

describe("lignesDuMail", () => {
  it("met la plus récente d'abord, avec l'icône et l'adresse de sa page", () => {
    const l = lignesDuMail([
      nouvelle({ genre: "brief", titre: "Nouveau brief", texte: "Maison Alba", url: onglet("missions", ID) }),
      nouvelle({ genre: "gift", titre: "Nouveau cadeau", texte: "Lueur", url: onglet("gifting", AUTRE) }),
    ], "fr");
    expect(l.map((x) => [x.icone, x.titre, x.texte])).toEqual([["cadeaux", "Nouveau cadeau", "Lueur"], ["collabs", "Nouveau brief", "Maison Alba"]]);
    expect(l[1].url).toBe(`https://app.ttpcreators.pro/?open=cs-tab&tab=missions&item=${ID}`);
  });

  it("fait une seule ligne par objet, et garde « nouveau » s'il a été modifié le même jour", () => {
    const l = lignesDuMail([
      nouvelle({ genre: "task", titre: "Nouvelle tâche", texte: "Ancien titre", url: onglet("todo", ID), nom: "Envoyer tes stats" }),
      nouvelle({ genre: "task-update", titre: "Du nouveau sur une tâche", texte: "Texte modifié · « Envoyer tes stats »", url: onglet("todo", ID), nom: "Envoyer tes stats" }),
      nouvelle({ genre: "task-update", titre: "Du nouveau sur une tâche", texte: "Nouvelle sous-tâche · « Envoyer tes stats »", url: onglet("todo", ID), nom: "Envoyer tes stats" }),
    ], "fr");
    expect(l.map((x) => [x.titre, x.texte])).toEqual([["Nouvelle tâche", "Envoyer tes stats"]]);
  });

  it("dit la dernière nouvelle d'un objet qu'il connaissait déjà, ou qui est terminé", () => {
    const l = lignesDuMail([
      nouvelle({ genre: "task", titre: "Nouvelle tâche", texte: "Lire le contrat", url: onglet("todo", ID), nom: "Lire le contrat" }),
      nouvelle({ genre: "task-closed", titre: "Tâche terminée", texte: "« Lire le contrat »", url: onglet("todo", ID), nom: "Lire le contrat" }),
      nouvelle({ genre: "idea-update", titre: "Du nouveau sur une idée", texte: "Texte modifié · « Un Reel »", url: onglet("ideas", AUTRE), nom: "Un Reel" }),
    ], "fr");
    expect(l.map((x) => [x.titre, x.texte])).toEqual([["Du nouveau sur une idée", "Texte modifié · « Un Reel »"], ["Tâche terminée", "« Lire le contrat »"]]);
  });

  it("garde chaque mot écrit pour lui, même sur la même collab, sauf s'il est identique", () => {
    const l = lignesDuMail([
      nouvelle({ titre: "Nova", texte: "La marque a validé ta vidéo", url: onglet("missions", ID) }),
      nouvelle({ titre: "Nova", texte: "Publie jeudi à 18 h", url: onglet("missions", ID) }),
      nouvelle({ titre: "Nova", texte: "Publie jeudi à 18 h !", url: onglet("missions", ID) }),
    ], "fr");
    expect(l.map((x) => x.texte)).toEqual(["Publie jeudi à 18 h !", "La marque a validé ta vidéo"]);
  });

  it("réunit les mails reçus : combien et de qui, jamais leur objet", () => {
    const l = lignesDuMail([
      nouvelle({ genre: "creator-mail", titre: "", texte: "", url: "/?open=cs-mails&thread=a1", nombre: 2, qui: "Orizon" }),
      nouvelle({ genre: "creator-mail", titre: "", texte: "", url: "/?open=cs-mails&thread=b2", nombre: 1, qui: "Alpa Outdoor" }),
      nouvelle({ genre: "creator-mail", titre: "", texte: "", url: "/?open=cs-mails&thread=a1", nombre: 1, qui: "Orizon" }),
    ], "fr");
    expect(l).toEqual([{ icone: "mails", titre: "4 nouveaux mails", texte: "Orizon, Alpa Outdoor", url: "https://app.ttpcreators.pro/?open=cs-mails" }]);
  });

  it("ne compte pas un avis de l'agence sur un échange comme un mail reçu", () => {
    const l = lignesDuMail([nouvelle({ genre: "mail", titre: "Un échange a changé de statut", texte: "Statut de l'agence · Nova : Validé", url: "/?open=cs-mails&thread=a1" })], "fr");
    expect(l[0]).toMatchObject({ icone: "mails", titre: "Un échange a changé de statut" });
  });

  it("ne montre jamais un montant", () => {
    const l = lignesDuMail([
      nouvelle({ titre: "Nova", texte: "Tu vas toucher 500 €", url: onglet("gains", ID) }),
      nouvelle({ titre: "1 200€ pour toi", texte: "Nova", url: onglet("gains", AUTRE) }),
      nouvelle({ genre: "task", titre: "Nouvelle tâche", texte: "Facture", url: onglet("todo", ID), nom: "Facture de 300 euros" }),
    ], "fr");
    expect(l.map((x) => [x.titre, x.texte])).toEqual([["Nouvelle tâche", ""], ["Du nouveau dans ton espace", "Nova"], ["Nova", ""]]);
  });

  it("n'ouvre jamais autre chose que l'app", () => {
    expect(lignesDuMail([nouvelle({ url: "https://ailleurs.example/x" })], "fr")[0].url).toBe("https://app.ttpcreators.pro/");
    expect(lignesDuMail([nouvelle({ url: "//ailleurs.example/x" })], "fr")[0].url).toBe("https://app.ttpcreators.pro/");
  });
});

describe("mailDuSoir", () => {
  it("rien à dire : pas de mail", () => {
    expect(mailDuSoir({ prenom: "Nina", lang: "fr", nouvelles: [] })).toBeNull();
  });

  it("une seule nouvelle : elle est dans l'objet du mail", () => {
    const m = mailDuSoir({ prenom: "Nina", lang: "fr", nouvelles: [nouvelle({ genre: "brief", titre: "Nouveau brief", texte: "Maison Alba", url: onglet("missions", ID) })] })!;
    expect(m.sujet).toBe("Nouveau brief : Maison Alba");
    expect(m.html).toContain("Salut Nina,");
  });

  it("plusieurs nouvelles : l'objet les compte, le mail en montre six et dit combien il en reste", () => {
    const nouvelles = Array.from({ length: LIGNES_MAX + 2 }, (_, i) => nouvelle({ texte: `Message ${i}` }));
    const m = mailDuSoir({ prenom: "Nina", lang: "fr", nouvelles })!;
    expect(m.sujet).toBe("8 nouveautés dans ton espace TTP");
    expect(m.html.match(/\/mail\/mot\.png/g)).toHaveLength(LIGNES_MAX);
    expect(m.html).toContain("Et 2 autres nouveautés");
  });

  it("un contenu à rendre demain passe en premier et donne l'objet du mail, dans les deux langues", () => {
    const o = { prenom: "Nina", nouvelles: [nouvelle({})], demain: [{ marque: "Maison Alba", brief: ID }] };
    const [fr, en] = (["fr", "en"] as const).map((lang) => mailDuSoir({ ...o, lang })!);
    expect([fr.sujet, en.sujet]).toEqual(["À rendre demain : ton contenu Maison Alba", "Due tomorrow: your Maison Alba content"]);
    expect(fr.html).toContain("Voici ce qu&#39;il y a de nouveau pour toi.");
    expect(fr.html.lastIndexOf("Ton contenu Maison Alba")).toBeLessThan(fr.html.lastIndexOf("Pense à tes stats"));
    expect(fr.html).toContain(`tab=missions&#38;item=${ID}`);
    expect(en.html).toContain("Your Maison Alba content");
  });

  it("un rappel seul n'annonce aucune nouveauté", () => {
    const [fr, en] = (["fr", "en"] as const).map((lang) => mailDuSoir({ prenom: "Nina", lang, nouvelles: [], demain: [{ marque: "Maison Alba", brief: ID }] })!.html);
    expect(fr).toContain("Un petit rappel pour demain.");
    expect(en).toContain("A quick reminder for tomorrow.");
    expect(fr + en).not.toMatch(/de nouveau|what&#39;s new/);
  });

  it("deux contenus pour demain : l'objet les compte, chacun garde sa ligne et son brief", () => {
    const demain = [{ marque: "Maison Alba", brief: ID }, { marque: "Nova", brief: AUTRE }];
    const [fr, en] = (["fr", "en"] as const).map((lang) => mailDuSoir({ prenom: "Nina", lang, nouvelles: [], demain })!);
    expect([fr.sujet, en.sujet]).toEqual(["À rendre demain : 2 contenus", "Due tomorrow: 2 pieces of content"]);
    for (const x of ["Ton contenu Maison Alba", "Ton contenu Nova", ID, AUTRE]) expect(fr.html).toContain(x);
  });

  it("sans marque, ou si elle contient un montant, il dit seulement « Ton contenu »", () => {
    for (const marque of ["", " ", "Nova 500 €"]) {
      const m = mailDuSoir({ prenom: "Nina", lang: "fr", nouvelles: [], demain: [{ marque, brief: ID }] })!;
      expect(m.sujet).toBe("À rendre demain : ton contenu");
      expect(m.html).not.toContain("500");
    }
  });

  it("garde le rappel quand le mail a trop de lignes", () => {
    const nouvelles = Array.from({ length: LIGNES_MAX + 1 }, (_, i) => nouvelle({ texte: `Message ${i}` }));
    const m = mailDuSoir({ prenom: "Nina", lang: "fr", nouvelles, demain: [{ marque: "Nova", brief: ID }] })!;
    expect(m.html.match(/\/mail\/(mot|collabs)\.png/g)).toHaveLength(LIGNES_MAX);
    expect(m.html).toContain("Ton contenu Nova");
    expect(m.html).toContain("Et 2 autres nouveautés");
  });

  it("est entièrement en anglais pour un créateur en anglais", () => {
    const m = mailDuSoir({ prenom: "Nina", lang: "en", nouvelles: [nouvelle({ titre: "A note", texte: "Send your stats" }), nouvelle({ titre: "New gift", texte: "Lueur" })] })!;
    expect(m.sujet).toBe("2 updates in your TTP space");
    expect(m.html).toContain("Hi Nina,");
    expect(m.html).toContain("Stop these emails");
    expect(m.html).not.toMatch(/Salut|nouveau|Ouvrir|recevoir/);
  });

  it("écrit un titre venu de l'agence sans jamais l'exécuter", () => {
    const m = mailDuSoir({ prenom: "Nina", lang: "fr", nouvelles: [nouvelle({ titre: "<img src=x onerror=alert(1)>", texte: "\"' & <b>" })] })!;
    expect(m.html).not.toContain("<img src=x");
    expect(m.html).not.toContain("<b>");
  });

  it("porte, dans chaque langue, la phrase qui le laisse hors de la boîte mail de son espace", () => {
    const phrases = [...HORS_MAIL_DU_SOIR.matchAll(/-"([^"]+)"/g)].map((m) => m[1]);
    expect(phrases).toEqual(["Un seul mail par jour, seulement quand", "One email a day at most, only when"]);
    (["fr", "en"] as const).forEach((lang, i) => expect(mailDuSoir({ prenom: "Nina", lang, nouvelles: [nouvelle({})] })!.html).toContain(phrases[i]));
  });

  it("mène aux réglages pour activer les notifications et pour ne plus le recevoir", () => {
    const m = mailDuSoir({ prenom: "", lang: "fr", nouvelles: [nouvelle({})] })!;
    expect(m.html).toContain("Salut,");
    expect(m.html.match(/tab&#61;parametres|tab=parametres/g)?.length).toBe(2);
    expect(m.html).toContain("Ne plus recevoir ce mail");
  });
});
