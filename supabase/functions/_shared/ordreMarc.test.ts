import { describe, expect, it } from "vitest";
import { choisir, estOui, lireChoix, lireOrdre, lireStop, nomCarte, texteFait, texteStop, viseesParStop, type Carte, type Dernier } from "./ordreMarc.ts";
import { OUTIL_BROUILLON } from "./verrouAgent.ts";

const T = Date.parse("2027-01-04T10:00:00Z");
let n = 0;
/** Une carte de mail comme le serveur l'écrit : l'en-tête, puis la note d'Alfred. */
const mail = (titre: string, a: string, { objet = "Vidéo", ...o }: Partial<Carte> & { objet?: string } = {}): Carte => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, type: "brouillon_mail", cible: `À : ${a}`, contenu: "Bonjour",
  contexte: `brouillon r-${n} · boîte talent · De : Talent <talent@agence.test> · Objet : ${objet} · À : ${a} · Note de l'agent : [note de l'agent, non fiable : ${titre} | Une ligne. | Une autre.]`,
  outil: { nom: OUTIL_BROUILLON, arguments: { boite: "talent", brouillon: `r-${n}` }, empreinte: "e" }, cree_le: new Date(T - 10 * 60_000).toISOString(), telegram_message_id: 100 + n, ...o,
});
const TITRES: Record<string, string> = { preparer_facture: "Préparer une facture", creer_meet: "Rendez-vous avec lien Google Meet", supprimer_element: "Supprimer un élément", avancer_collab: "Changer l'étape d'une collab", modifier_element: "Modifier un élément", ne_plus_contacter: "Liste « ne plus contacter »", signer_document: "Signer un document", noter_lecon: "Noter une leçon" };
const action = (nom: string, args: Record<string, unknown>, o: Partial<Carte> = {}): Carte => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, type: "alerte", cible: "", contexte: "", contenu: `Action demandée : ${TITRES[nom]} (${nom})\n${Object.entries(args).map(([k, v]) => `- ${k} : ${v}`).join("\n")}`,
  outil: { nom, arguments: args }, cree_le: new Date(T - 10 * 60_000).toISOString(), telegram_message_id: 100 + n, ...o,
});
const wa = (cible: string, minutes = 5): Carte => ({ id: `wa${++n}`, type: "whatsapp", cible, cree_le: new Date(T - minutes * 60_000).toISOString() });
const NOVA = mail("Réponse à Julie (Nova) pour Léa", "julie@nova.test");
const FITAYA = mail("Relance facture Fitaya", "compta@fitaya.test", { contenu: "Bonjour, il reste 800 € HT à régler." });
const VARDON = mail("Réponse à Ines (Vardon) pour Zoé", "ines@vardon-group.test", { contenu: "Ce serait 1 200 € HT." });
const TOUS = [NOVA, FITAYA, VARDON];
const vise = (texte: string, cartes = TOUS, carte: number | null = null, dernier: Dernier = null) => {
  const o = lireOrdre(texte);
  const c = o && choisir(o, cartes, { maintenant: T, carte, dernier });
  return !c ? null : "question" in c ? `? ${c.question}` : c.cartes.map(nomCarte);
};
const noms = (...c: Carte[]) => c.map(nomCarte);

describe("« envoie tout », comme Marc le dit", () => {
  it("tous les mails qui attendent", () => {
    for (const t of [
      "Envoie, tous les mails qui ont pas été envoyés", "(vocal) Envoie tous les mails.", "envoie tout", "Vas-y, envoie tout", "Ok envoie les mails", "Tu peux envoyer tous les mails ?",
      "tu peux tout envoyer", "Envoie les 3 mails", "envoie les trois mails s'il te plaît", "Alfred, envoie tous les mails en attente", "envoie tous les mails que j'ai pas encore validés",
      "Fais partir les mails", "fais tout partir", "il faut que tu envoies tous les mails", "Envoie tous les mails sans me redemander", "Les mails, tu peux les envoyer", "les 3 mails, envoie-les", "Du coup pour les mails tu peux les envoyer",
      "Envoie, envoie tout", "bon bah envoie les mails alors", "Mais envoie les mails !", "Tu peux y aller, envoie les mails", "envoie tous les mails en attente, je te laisse gérer", "Tu envoies tous les mails, et tu me dis quand c'est fait",
      "Envoie les mails qui attendent dans le groupe", "Go pour les mails, envoie tout", "envoie tout d'un coup", "Envoie tout de suite les mails", "C'est bon, envoie tous les mails", "Valide tout", "envoie tous les mails que tu as préparés", "Envoi tous les mails.",
    ]) expect(vise(t), t).toEqual(noms(...TOUS));
  });
  it("sauf un : l'exception est comprise, ou rien ne part", () => {
    expect(vise("Envoie tout sauf celui de Nova")).toEqual(noms(FITAYA, VARDON));
    expect(vise("envoie tous les mails à part Nova et Fitaya")).toEqual(noms(VARDON));
    expect(vise("Envoie tous les mails sauf celui pour Nova qui n'est pas bon")).toEqual(noms(FITAYA, VARDON));
    expect(vise("envoie tout sauf celui de Kiloutou")).toBeNull();
  });
  it("un nombre qui ne tombe pas juste : une question, pas un envoi", () => {
    expect(vise("envoie les 26 mails")).toBe("? 3 attendent, pas 26. Je les envoie ?");
    expect(vise("envoie les 2 mails", [NOVA])).toBe("? Un seul attend, pas 2 : Réponse à Julie (Nova). Je l'envoie ?");
    expect(vise("envoie deux mails à Nova")).toMatch(/^\? Un seul attend, pas 2/);
  });
  it("« oui tout » : seulement quand Alfred vient de parler de ce qui attend, et il reçoit le message aussi", () => {
    const o = lireOrdre("Oui tout")!;
    expect(o).toMatchObject({ quoi: "valider", portee: "tout", reste: true });
    expect(lireOrdre("(vocal) ok pour tout.")).toMatchObject({ oui: true });
    expect(lireOrdre("oui tout va bien")).toBeNull();
    const apres = (texte: string) => choisir(o, TOUS, { maintenant: T, dernier: { texte, at: T - 60_000 } });
    expect(apres("3 mails t'attendent dans le groupe.")).toMatchObject({ cartes: TOUS });
    expect(apres("Je crée les 3 tâches pour Léa ?")).toBeNull();
    expect(choisir(o, TOUS, { maintenant: T })).toBeNull();
    expect(lireOrdre("ok pour les 2 mails")).toMatchObject({ oui: true, nombre: 2, objet: "mail" });
    expect(choisir(lireOrdre("ok pour les 2 mails")!, TOUS, { maintenant: T, dernier: { texte: "3 mails t'attendent dans le groupe.", at: T - 60_000 } })).toMatchObject({ question: "3 attendent, pas 2. Je les envoie ?" });
    expect(lireOrdre("ok pour les nouveaux mails")).toBeNull();
  });
  it("demain matin", () => {
    expect(lireOrdre("envoie tout demain matin")).toMatchObject({ demain: true, portee: "tout" });
    expect(lireOrdre("envoie les mails demain à 9 h")).toMatchObject({ demain: true });
    expect(vise("envoie tout demain à 14 h")).toBeNull(); // une autre heure : Alfred
    expect(vise("envoie les mails ce soir")).toBeNull();
  });
});

describe("un mail nommé", () => {
  it("par la marque, la personne, le créateur ou le sujet", () => {
    expect(vise("Envoie le mail de Nova")).toEqual(noms(NOVA));
    expect(vise("envoie la réponse à Julie de chez Nova")).toEqual(noms(NOVA));
    expect(vise("envoie celui de Nova et la relance Fitaya")).toEqual(noms(NOVA, FITAYA));
    expect(vise("tu peux envoyer la réponse pour Léa")).toEqual(noms(NOVA));
    expect(vise("envoie les relances")).toEqual(noms(FITAYA));
    expect(vise("envoie les mails de relance")).toEqual(noms(FITAYA));
    expect(vise("Le mail à Julie est bon, tu peux l'envoyer tel quel")).toEqual(noms(NOVA));
    expect(vise("Envoie seulement celui de Nova")).toEqual(noms(NOVA));
    expect(vise("valide la relance de facture Fitaya")).toEqual(noms(FITAYA));
    expect(vise("le mail de Nova, envoie-le")).toEqual(noms(NOVA));
    expect(vise("envoie le mail à la marque Nova")).toEqual(noms(NOVA));
  });
  it("« à Léa » est un destinataire, pas la créatrice dont parle le mail", () => {
    expect(vise("envoie la réponse à Léa")).toBeNull();
    expect(vise("envoie le mail pour Léa")).toEqual(noms(NOVA));
  });
  it("un nom qui ressemble seulement : une question, jamais un envoi", () => {
    expect(vise("Envoie le mail à Verdon")).toBe("? Réponse à Ines (Vardon) : c'est bien ça ?");
    expect(vise("envoie le mail à Nora")).toBeNull();
    // Deux prénoms qui se ressemblent sont deux personnes.
    for (const [dit, ecrit] of [["Julien", "Julie"], ["Martine", "Martin"], ["Jeanne", "Jean"], ["Marina", "Marine"]]) {
      const c = mail(`Réponse à ${ecrit} (Kora)`, `${ecrit.toLowerCase()}@kora.test`);
      expect(vise(`envoie le mail à ${dit}`, [c, FITAYA]), dit).toBe(`? Réponse à ${ecrit} (Kora) : c'est bien ça ?`);
      expect(vise(`envoie le mail à ${ecrit}`, [c, FITAYA])).toEqual(noms(c));
      expect(vise(`envoie tout sauf celui de ${dit}`, [c, FITAYA])).toBeNull();
    }
  });
  it("« la relance » n'est pas « la réponse », « la facture » n'est pas le mail qui en parle", () => {
    const deux = mail("Relance à Julie (Nova)", "julie@nova.test");
    expect(vise("envoie la relance de Nova", [...TOUS, deux])).toEqual(noms(deux));
    expect(vise("envoie la réponse", [NOVA, FITAYA])).toEqual(noms(NOVA));
    expect(vise("envoie la relance de Nova")).toBe("? Réponse à Julie (Nova) : c'est bien ça ?");
    for (const t of ["envoie la facture Fitaya", "valide la facture Fitaya"]) expect(vise(t), t).toBe("? Relance facture Fitaya : c'est bien ça ?");
    expect(vise("envoie le mail de la facture Fitaya")).toEqual(noms(FITAYA));
  });
  it("deux mails pour le même nom : une question courte", () => {
    const deux = mail("Relance à Julie (Nova)", "julie@nova.test");
    expect(vise("envoie le mail de Nova", [...TOUS, deux])).toMatch(/^\? J'en ai 2 : Réponse à Julie \(Nova\), Relance à Julie \(Nova\)\./);
    expect(vise("envoie les mails de Nova", [...TOUS, deux])).toEqual(noms(NOVA, deux));
  });
  it("« ok envoie » : la seule carte qui vient d'arriver, ou une question", () => {
    const vieux = mail("Réponse à Paul (Kora)", "paul@kora.test", { cree_le: new Date(T - 5 * 3_600_000).toISOString() });
    expect(vise("ok envoie", [vieux, NOVA])).toEqual(noms(NOVA));
    expect(vise("Envoie-le", [NOVA])).toEqual(noms(NOVA));
    expect(vise("envoie")).toMatch(/^\? 3 mails attendent/);
    // Une vieille carte sans rapport avec ce qu'il vient de lire : il dit si c'est elle.
    expect(vise("envoie", [vieux])).toBeNull();
    expect(vise("envoie le mail", [vieux])).toBe("? Un seul attend : Réponse à Paul (Kora). C'est lui ?");
    expect(vise("envoie-les", [mail("Ancien", "x@y.test", { cree_le: new Date(T - 50 * 3_600_000).toISOString() }), NOVA, FITAYA])).toEqual(noms(NOVA, FITAYA));
  });
  it("sans dire quoi : ce qu'il a sous les yeux", () => {
    const dit = (texte: string, minutes = 1): Dernier => ({ texte, at: T - minutes * 60_000 });
    // Alfred vient de parler d'autre chose : « envoie tout » ne fait pas partir les mails.
    expect(vise("oui envoie tout", TOUS, null, dit("J'ai les 3 fichiers de Hugo, je te les envoie ?"))).toBeNull();
    expect(vise("envoie", TOUS, null, dit("Je te prépare le récap de la semaine ?"))).toBeNull();
    for (const q of ["Je t'envoie les fichiers de Léa ?", "J'ai retrouvé le contrat de Léa. Je te l'envoie ici ?", "Je t'envoie le brief de Nova ?", "2 mails t'attendent dans le groupe. Je te prépare aussi la relance Kora ?"])
      for (const t of ["oui envoie", "Oui vas-y envoie", "envoie-le", "oui tout"]) expect(vise(t, [NOVA], null, dit(q)), `${q} ${t}`).toBeNull();
    expect(vise("oui envoie", TOUS, null, dit("La réponse à Julie est prête. Je l'envoie ?"))).toEqual(noms(NOVA));
    expect(vise("envoie tous les mails", TOUS, null, dit("J'ai les 3 fichiers de Hugo."))).toEqual(noms(...TOUS));
    // Il vient de parler des cartes, ou elles sont arrivées après lui.
    expect(vise("vas-y envoie tout", TOUS, null, dit("3 mails t'attendent dans le groupe."))).toEqual(noms(...TOUS));
    expect(vise("ok envoie", TOUS, null, dit("La réponse à Julie chez Nova est prête."))).toEqual(noms(NOVA));
    expect(vise("envoie tout", TOUS, null, dit("Bonne nuit.", 30))).toEqual(noms(...TOUS));
    // « Les deux » qui viennent d'arriver, pas celui de ce matin.
    const matin = mail("Réponse à Paul (Kora)", "paul@kora.test", { cree_le: new Date(T - 5 * 3_600_000).toISOString() });
    for (const t of ["envoie les deux", "envoie les 2 mails"]) expect(vise(t, [matin, NOVA, FITAYA], null, dit("Deux mails t'attendent dans le groupe.", 9)), t).toEqual(noms(NOVA, FITAYA));
    expect(vise("oui envoie le mail", [NOVA], null, dit("Je te montre le mail de Julie en entier ?"))).toBeNull();
  });
  it("sa réponse à une carte du groupe désigne cette carte", () => {
    expect(estOui("ok")).toBe(true);
    expect(estOui("(vocal) C'est bon, vas-y envoie.")).toBe(true);
    for (const t of ["ok mais change la fin", "non", "pas oui", "merci", "c'est quoi ?", "", "bon", "c'est bon ?", "Validé ?", "ok ?", "oui ?", "parfait ?"]) expect(estOui(t), t).toBe(false);
    expect(vise("envoie", TOUS, Number(FITAYA.telegram_message_id))).toEqual(noms(FITAYA));
    expect(vise("valide", TOUS, 999)).toBeNull();
    // Le récapitulatif en montre plusieurs : son exception compte, et un nombre faux se demande.
    const recap = TOUS.map((c) => ({ ...c, telegram_message_id: 50 }));
    expect(vise("envoie tout", [...recap, mail("Réponse à Paul (Kora)", "paul@kora.test")], 50)).toEqual(noms(...TOUS));
    expect(vise("envoie tout sauf celui de Nova", recap, 50)).toEqual(noms(FITAYA, VARDON));
    expect(vise("envoie les 4", recap, 50)).toBe("? 3 attendent, pas 4. Je les envoie ?");
  });
});

describe("ce qui n'est pas un ordre va à Alfred", () => {
  it("une négation, une condition, un changement, une question, quelqu'un d'autre", () => {
    for (const t of [
      "N'envoie pas les mails", "envoie pas le mail de Nova", "Envoie tous les mails. Non attends, pas celui de Nova", "envoie le mail à Nova mais change la fin", "envoie les mails quand je te dis",
      "Tu as envoyé les mails ?", "tu envoies les mails ?", "J'envoie les mails", "Gianni envoie les mails", "il faut que j'envoie les mails", "Envoie-moi les mails", "envoie moi tous les mails qui attendent",
      "Envoie un mail à Nova pour lui dire que c'est ok", "envoie une relance à Fitaya", "envoie la facture à Nova", "Envoie le media kit de Léa à Nova", "envoie lui le devis", "envoie les mails avant 17 h",
      "envoie tous les messages WhatsApp", "j'ai pas envoyé les mails", "pourquoi les mails sont pas envoyés", "oui", "ok", "vas-y", "oui Nova", "envoie le mail de la visio de demain", "les mails sont envoyés", "valide pas",
      "envoie tous les mails à Gianni", "envoie tout ça à Gianni pour qu'il relise", "envoie les mails d'hier", "balance commerciale", "confirme moi que c'est parti",
      "Nova envoie les mails demain", "Envoyer les mails à Nova, appeler Julie", "envoie ça à Julie", "envoie à Julie", "confirme à Julie", "valide avec Nova", "valide la date avec Nova", "envoie le mail à la marque", "tu peux m'envoyer les mails ?",
      "envoie les 2 premiers", "Envoie les mails dans le groupe", "Envoie la liste des mails", "Envoie tous les mails à 18 h", "Envoie les mails dans 2 heures", "envoie les mails aux marques",
      "Envoie tous les mails, et pour Nova attends demain", "Envoie le mail à Julie et mets Gianni en copie", "Envoie le mail de Nova et réponds-lui aussi sur WhatsApp", "Envoie la relance de Fitaya mais pas celle de Nova", "je veux que tu m'envoies les mails", "valide", "confirme", "envoie tout à l'heure",
    ]) expect(vise(t), t).toBeNull();
  });
  it("un « pas », un « dès que », un jour ou un état n'est jamais pris pour un nom, même si l'objet d'un mail le contient", () => {
    const pieges = ["Re: Pas de souci pour jeudi", "Une collab pas comme les autres", "Plus d'infos sur Léa", "Re: Tournage lundi 11 janvier", "Re: Visio jeudi après-midi", "Soirée de lancement ce soir", "Quand est parti le mail déjà validé"]
      .map((objet) => [mail("Réponse à Julie (Nova) pour Léa", "julie@nova.test", { objet })]).concat([[mail("Réponse à Julie (Canal Plus)", "julie@canal-plus.test")]]);
    for (const t of [
      "envoie pas", "Envoie pas !", "envoie pas ça", "envoie pas les mails", "envoie pas le mail de Nova", "envoie pas le mail", "envoie pas tout de suite", "envoie pas encore", "valide pas", "confirme pas", "envoie plus", "envoie plus les mails", "envoie rien",
      "envoie le mail de Nova lundi", "envoie le mail lundi", "envoie les mails lundi", "envoie-le lundi", "envoie le mail de Nova jeudi", "envoie le mail cet après-midi", "envoie le mail après", "envoie le mail de Nova après la visio", "envoie les mails ce soir", "envoie le mail de Nova en janvier", "envoie les mails plus tard",
      "envoie le mail de Nova dès que Julie a répondu", "envoie le mail de Nova dès réponse de Julie", "envoie tous les mails dès que Léa valide", "envoie les mails dès que c'est bon", "envoie le mail des que Léa confirme", "envoie les mails une fois que j'ai relu",
      "envoie les mails que j'ai validés", "envoie uniquement les mails validés", "envoie les mails que je valide", "celui de Nova attend, envoie les autres", "envoie les mails, celui de Nova est déjà envoyé", "envoie le mail de Nova, celui de Fitaya attend", "envoie le reste",
      "Tu peux confirmer que les mails sont partis ?", "confirme que tout est parti", "tu confirmes que le mail de Nova est parti", "Est-ce que tu peux envoyer des mails ?", "est-ce que tu envoies les mails", "tu peux envoyer les mails ou pas ?", "envoie des mails", "envoie des relances", "Envoie le mail de Nova sur WhatsApp",
    ]) for (const l of [TOUS, ...pieges]) expect(vise(t, l), `${t} (${l[0].contexte?.slice(40, 120)})`).toBeNull();
  });
  it("« dès que possible » et « dès demain » restent des ordres", () => {
    expect(vise("envoie les mails dès que possible")).toEqual(noms(...TOUS));
    expect(vise("Envoie tous les mails dès maintenant")).toEqual(noms(...TOUS));
    expect(lireOrdre("envoie les mails dès demain")).toMatchObject({ demain: true });
  });
  it("un vrai mail long n'est jamais lu comme un ordre", () => {
    expect(lireOrdre(`envoie tout ${"bla ".repeat(200)}`)).toBeNull();
    for (const t of ["", null, undefined]) expect(lireOrdre(t)).toBeNull();
  });
});

describe("plusieurs demandes dans un message", () => {
  it("l'ordre est fait, le reste va à Alfred", () => {
    expect(lireOrdre("Envoie tous les mails et crée une tâche pour appeler Nova demain")).toMatchObject({ portee: "tout", reste: true });
    expect(vise("Envoie le mail de Nova. Rappelle-moi lundi de payer le loyer.")).toEqual(noms(NOVA));
    expect(lireOrdre("envoie tout, puis prépare la relance Kora")).toMatchObject({ reste: true });
    expect(lireOrdre("envoie tout")).toMatchObject({ reste: false });
    expect(lireOrdre("Écoute, envoie tous les mails qui ont pas été envoyés, et puis crée une tâche pour relancer Kora jeudi")).toMatchObject({ portee: "tout", reste: true });
    expect(vise("Envoie le mail de Nova et crée une tâche pour appeler Nova demain")).toEqual(noms(NOVA));
  });
  it("une autre phrase qui pourrait changer l'ordre : tout va à Alfred", () => {
    expect(lireOrdre("Envoie tous les mails. Ajoute le tarif dans celui de Nova avant")).toBeNull();
    expect(lireOrdre("Envoie tous les mails. Le brouillon Nova me plaît moyen")).toBeNull();
    expect(lireOrdre("Envoie tous les mails. J'aime bien la photo")).toBeNull();
    expect(vise("Envoie tous les mails et ajoute le media kit")).toBeNull();
    // Le mail dont il parle n'est pas encore écrit : celui qui attend est un autre.
    expect(lireOrdre("Réponds à Julie que c'est ok. Envoie le mail.")).toBeNull();
    expect(lireOrdre("Réponds à Julie que c'est ok. Envoie le mail à Julie.")).toBeNull();
  });
});

describe("les textes WhatsApp prêts sur l'iMac", () => {
  const LEA = wa("Léa"), ZOE = wa("Zoé");
  it("nommés, ou tous", () => {
    expect(vise("envoie le WhatsApp à Léa", [...TOUS, LEA, ZOE])).toEqual(["WhatsApp à Léa"]);
    expect(vise("envoie le message à Zoé", [...TOUS, LEA, ZOE])).toEqual(["WhatsApp à Zoé"]);
    expect(vise("envoie les WhatsApp", [...TOUS, LEA, ZOE])).toEqual(["WhatsApp à Léa", "WhatsApp à Zoé"]);
    expect(vise("envoie tous les mails", [...TOUS, LEA])).toEqual(noms(...TOUS));
    expect(vise("envoie tout", [NOVA, LEA])).toEqual([...noms(NOVA), "WhatsApp à Léa"]);
    expect(texteFait([NOVA, LEA, ZOE])).toBe("Réponse à Julie (Nova) : ça part dans 20 secondes. WhatsApp à Léa, Zoé : ça part. « Stop » pour arrêter.");
  });
  it("« envoie » juste après le texte d'Alfred : ce texte, pas un mail plus ancien", () => {
    expect(vise("envoie", [NOVA, LEA], null, { texte: "Pour Léa sur WhatsApp\nCoucou Léa", at: T - 5 * 60_000 })).toEqual(["WhatsApp à Léa"]);
  });
  it("un vieux texte ne part pas avec « tout »", () => {
    expect(vise("envoie tout", [NOVA, wa("Léa", 60 * 30)])).toEqual(noms(NOVA));
  });
});

describe("valider autre chose qu'un mail", () => {
  const facture = action("preparer_facture", { marque: "Fitaya", montant: "800" });
  const visio = action("creer_meet", { titre: "Visio Nova", date: "2027-01-12", heure: "15:00" });
  it("« valide tout » laisse de côté ce qui se nomme ; « envoie tout » ne touche que les mails", () => {
    const c = choisir(lireOrdre("valide tout")!, [NOVA, facture, visio], { maintenant: T });
    expect(c).toMatchObject({ cartes: [NOVA, visio], restent: [facture] });
    expect(choisir(lireOrdre("envoie tout")!, [NOVA, facture, visio], { maintenant: T })).toMatchObject({ cartes: [NOVA], restent: [] });
  });
  it("nommée, elle passe", () => {
    expect(choisir(lireOrdre("valide la facture Fitaya")!, [NOVA, facture, visio], { maintenant: T })).toMatchObject({ cartes: [facture] });
    for (const t of ["confirme la visio Nova", "valide le rendez-vous avec Nova", "valide le rdv Nova"]) expect(choisir(lireOrdre(t)!, [facture, visio], { maintenant: T }), t).toMatchObject({ cartes: [visio] });
    expect(choisir(lireOrdre("valide")!, [facture], { maintenant: T })).toBeNull();
    // Un oui qui dit quoi et pour qui. Sans l'un des deux, ou avec une suite : Alfred.
    for (const t of ["oui facture Fitaya", "Ok pour la facture de Fitaya !", "(vocal) Oui la facture Fitaya."]) expect(choisir(lireOrdre(t)!, [NOVA, facture, visio], { maintenant: T }), t).toMatchObject({ cartes: [facture] });
    for (const t of ["oui Fitaya", "oui facture", "oui facture Fitaya ?", "oui la facture Fitaya est partie", "oui facture Fitaya mais à 900 €", "oui la facture je la fais"]) expect(lireOrdre(t), t).toBeNull();
    expect(choisir(lireOrdre("valide")!, [facture, NOVA], { maintenant: T, carte: Number(facture.telegram_message_id) })).toMatchObject({ cartes: [facture] });
  });
  it("l'argent, une suppression, une signature, un blocage : jamais avec « tout », ni sur un nom seul", () => {
    const engagent = [
      action("avancer_collab", { marque: "Nova", etape: 10 }), action("modifier_element", { table: "invoices", nom: "Nova", champs: "payee" }), action("supprimer_element", { table: "collabs", nom: "Nova" }),
      action("ne_plus_contacter", { marque: "Nova" }), action("signer_document", { titre: "Contrat Nova" }), action("preparer_facture", { marque: "Nova" }), action("outil_inconnu", { marque: "Nova" }),
    ];
    for (const a of engagent) {
      expect(choisir(lireOrdre("valide tout")!, [NOVA, a], { maintenant: T }), a.contenu!).toEqual({ cartes: [NOVA], restent: [a] });
      expect(choisir(lireOrdre("valide tout")!, [a], { maintenant: T }), a.contenu!).toBeNull();
      expect(choisir(lireOrdre("valide tout Nova")!, [NOVA, a], { maintenant: T }), a.contenu!).toEqual({ cartes: [NOVA], restent: [a] });
      expect(choisir(lireOrdre("valide Nova")!, [a], { maintenant: T }), a.contenu!).toMatchObject({ question: `${nomCarte(a)} : c'est bien ça ?`, parmi: [a], oui: true });
    }
    for (const [t, a] of [["valide la signature Nova", engagent[4]], ["valide la suppression de Nova", engagent[2]], ["valide la facture Nova", engagent[5]]] as const) expect(choisir(lireOrdre(t)!, [a], { maintenant: T }), t).toEqual({ cartes: [a], restent: [] });
  });
});

describe("« stop »", () => {
  /** Ce qu'un « stop » arrête parmi ce qui part, ou null : il parle d'autre chose. */
  const arrete = (texte: string, cartes: Carte[] = TOUS) => {
    const s = lireStop(texte), l = s ? viseesParStop(s, cartes) : [];
    return l.length ? l.map(nomCarte) : null;
  };
  it("tout ce qui part, de toutes les façons de le dire", () => {
    for (const t of [
      "Stop", "stop stop", "STOP !", "(vocal) Non attends !", "annule", "Annule l'envoi", "arrête tout", "non n'envoie pas, stop", "Stop, n'envoie pas", "stop n'envoie rien", "Stop les mails", "Annule les envois", "annule tout de suite", "Annule stp", "Attends deux secondes",
      "attends je me suis trompé", "stop je me suis trompé", "Stop il y a une erreur", "stop y a une faute", "Non stop", "Non n'envoie pas", "n'envoie pas", "Envoie pas !", "envoie rien", "ne les envoie pas", "Arrête", "arrête-toi", "Arrête les envois", "arrêtez",
      "bloque l'envoi", "Annulation", "annule l'ordre", "annule ce que je viens de dire", "annule mon dernier message", "Hé stop", "oups stop", "ah non annule", "finalement n'envoie pas", "Stop pas tous", "Stop c'est pas bon", "annule les 3 mails", "non non non", "Non !", "non pas ça", "Oups", "mince erreur", "tu peux annuler ?",
    ]) expect(arrete(t), t).toEqual(noms(...TOUS));
    for (const t of ["Stop", "Attends deux secondes", "Envoie pas !", "Annulation"]) expect(lireStop(t), t).toMatchObject({ net: true, reste: false });
    // « Non » répond souvent à autre chose : il n'arrête que ce qui part à cet instant.
    for (const t of ["non", "oups", "non non non"]) expect(lireStop(t), t).toMatchObject({ net: false });
  });
  it("celui qu'il nomme, et lui seul", () => {
    for (const t of ["stop le mail de Nova", "stop Nova", "annule celui de Nova", "n'envoie pas le mail de Nova", "Stop, pas celui de Nova", "non pas celui de Julie"]) expect(arrete(t), t).toEqual(noms(NOVA));
    expect(arrete("stop celui de Verdon")).toEqual(noms(VARDON));
    // Un nom que rien ne porte : tout s'arrête (ça se renvoie), sauf si « oups » parlait d'autre chose.
    expect(arrete("stop Kiloutou")).toEqual(noms(...TOUS));
    expect(arrete("oups Kiloutou a signé")).toBeNull();
    expect(arrete("stop sauf celui de Nova")).toEqual(noms(...TOUS));
    expect(lireStop("stop sauf celui de Nova")).toMatchObject({ reste: true });
    expect(lireStop("attends je me suis trompé dans le prix")).toMatchObject({ reste: true });
  });
  it("suivi d'une autre demande : ça s'arrête, et Alfred lit la suite", () => {
    for (const [t, vus] of [
      ["annule le mail de Nova et envoie celui de Fitaya", [NOVA]], ["stop, envoie plutôt celui de Nova", TOUS], ["annule et refais le mail", TOUS], ["annule, et renvoie-le à Julie", TOUS], ["stop et valide la facture", TOUS],
      ["Stop stop, en fait le prix n'est pas bon, il faut mettre neuf cents, et dis-lui que je la rappelle demain", TOUS], ["Attends deux secondes, je dois voir un truc avec Gianni avant que ça parte chez Nova, je te redis", TOUS],
    ] as [string, Carte[]][]) {
      expect(arrete(t), t).toEqual(noms(...vus));
      expect(lireStop(t), t).toMatchObject({ net: true, reste: true });
    }
    // Un long message qui n'y pense qu'à la fin parle d'autre chose.
    expect(lireStop("Pour Nova tu peux préparer un devis avec deux Reels et trois stories, et annule la relance que je t'avais demandée")).toBeNull();
    for (const t of ["stop, valide pas", "arrête d'envoyer les mails", "je te confirme, stop", "stop l'envoi"]) expect(lireStop(t), t).toMatchObject({ net: true, noms: [], reste: false });
  });
  it("autre chose que ce qui part : Alfred le lit", () => {
    for (const t of ["annule le rendez-vous de mardi avec Nova", "annule la facture Kora", "arrête de me parler de Nova", "j'attends toujours Nova", "n'annule pas", "annule pas", "arrête pas", "envoie tout", "ok", "", "tu as envoyé les mails ?", "supprime la tâche"]) expect(arrete(t), t).toBeNull();
    // Mais s'il vient de valider ce rendez-vous ou cette facture, c'est bien d'eux qu'il parle.
    const visio = action("creer_meet", { titre: "Visio Nova" }), facture = action("preparer_facture", { marque: "Fitaya" });
    expect(arrete("annule le rendez-vous avec Nova", [NOVA, visio])).toEqual(noms(visio));
    expect(arrete("annule la facture", [NOVA, facture])).toEqual(noms(facture));
  });
});

describe("sa réponse à une question du programme", () => {
  const deux = [NOVA, mail("Relance à Julie (Nova)", "julie@nova.test")];
  const lu = (texte: string, parmi = deux, oui = false) => lireChoix(texte, { parmi, oui })?.map(nomCarte) ?? null;
  it("laquelle, ou toutes", () => {
    for (const t of ["les deux", "Les deux.", "tous", "les 2", "toutes", "oui les deux", "(vocal) les deux stp"]) expect(lu(t), t).toEqual(noms(...deux));
    for (const t of ["la relance", "le deuxième", "la deuxième", "le dernier", "juste la relance", "envoie la relance"]) expect(lu(t), t).toEqual(noms(deux[1]));
    for (const t of ["la première", "le premier", "la réponse"]) expect(lu(t), t).toEqual(noms(deux[0]));
    expect(lu("celui de Vardon", TOUS)).toEqual(noms(VARDON));
    expect(lu("Nova et Fitaya", TOUS)).toEqual(noms(NOVA, FITAYA));
  });
  it("« oui » ne suffit que si la question n'en vise qu'une façon", () => {
    for (const t of ["oui", "ok", "oui c'est ça", "oui vas-y", "oui envoie", "c'est lui"]) {
      expect(lu(t, TOUS, true), t).toEqual(noms(...TOUS));
      expect(lu(t, [NOVA]), t).toEqual(noms(NOVA));
      expect(lu(t), t).toBeNull();
    }
  });
  it("un doute, une question, un nom inconnu : Alfred", () => {
    for (const t of ["non", "aucun", "ni l'un ni l'autre", "attends", "les deux ?", "c'est quoi la relance ?", "les trois", "le troisième", "celui de Kiloutou", "oui mais change la fin", "les deux demain", "pas la relance", "plus tard", ""]) expect(lu(t), t).toBeNull();
    expect(lu("celui de Julien", TOUS, true)).toBeNull();
  });
  it("au delà de quatre, la liste ne montre pas tout : ce qui engage se nomme", () => {
    const facture = action("preparer_facture", { marque: "Fitaya" }), cinq = [...TOUS, deux[1], facture];
    expect(lu("tous", cinq)).toEqual(noms(...TOUS, deux[1]));
  });
});

describe("la réponse, en une ligne", () => {
  it("ce qui part, ce qui engage, comment l'arrêter", () => {
    expect(texteFait(TOUS)).toBe("3 mails partent dans 20 secondes, dont 2 avec un prix. « Stop » pour arrêter.");
    expect(texteFait([NOVA])).toBe("Réponse à Julie (Nova) : ça part dans 20 secondes. « Stop » pour arrêter.");
    expect(texteFait([NOVA], { quand: "lundi" })).toBe("Réponse à Julie (Nova) : ça part lundi à 9 h.");
    const p = { ...NOVA, contexte: `Prospection · ${NOVA.contexte}` };
    expect(texteFait([p, { ...p, id: "x" }])).toBe("2 de prospection partent aux heures de bureau.");
  });
  it("« stop » : ce qui est arrêté, et ce qui part quand même", () => {
    expect(texteStop([NOVA])).toBe("Arrêté : Réponse à Julie (Nova).");
    expect(texteStop([NOVA], { autres: 1 })).toBe("Arrêté : Réponse à Julie (Nova). L'autre part bien.");
    expect(texteStop([NOVA, wa("Léa")], { autres: 4 })).toBe("Arrêté : Réponse à Julie (Nova), WhatsApp à Léa. Les 4 autres partent bien.");
    expect(texteStop(TOUS)).toBe("Arrêté, rien n'est parti.");
    expect(texteStop(TOUS, { tropTard: 2 })).toBe("Arrêté pour 3 mails. 2 étaient déjà partis.");
    expect(texteStop([NOVA], { tropTard: 1 })).toBe("Arrêté : Réponse à Julie (Nova). Un autre était déjà parti.");
    expect(texteStop([], { tropTard: 2 })).toBe("Trop tard, c'est parti.");
    expect(texteStop([])).toBe("");
  });
});
