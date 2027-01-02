import { describe, expect, it } from "vitest";
import { nouvellesCaptures, capturesDuKit, alfredHorsLigne, bucketDuChemin, cibleDePhoto, createurNomme, commandesGagnantes, depotLien, envoiHorsConnecteur, finPrevue, lienVisio, lireSuiviWhatsApp, minutesEntre, OUTIL_SPARK, OUTIL_WHATSAPP, propositionDeRef, rappelsPropres, RAPPELS_MAX, rdvDuJour, reglagesPropres, REGLAGES_DE_BASE, typeLien, typePhoto, attenteWhatsApp } from "./alfredPont.ts";

describe("pont Alfred ↔ app", () => {
  it("complète et borne les réglages", () => {
    expect(reglagesPropres(undefined)).toEqual(REGLAGES_DE_BASE);
    const r = reglagesPropres({ heures: { matin: 8, soir: 99, veille: [15, 11, 11, "x"] }, sonner: { points: false } });
    expect(r.heures.matin).toBe(8);
    expect(r.heures.soir).toBe(17);
    expect(r.heures.veille).toEqual([11, 15]);
    // Les passages coupés dans l'app (idée 11 du 13/12) arrivent à l'iMac, rien d'autre.
    expect(reglagesPropres({ regles: { matin: false, soir: true, rien: false } }).regles).toEqual({ matin: false });
    expect(r.sonner).toEqual({ points: false, valider: true });
  });

  it("garde les commandes les plus récentes", () => {
    expect(commandesGagnantes({ texte: "/a = A", maj_le: "2026-11-18T10:00:00Z" }, { texte: "/b = B", maj_le: "2026-11-17T10:00:00Z" }).source).toBe("imac");
    expect(commandesGagnantes({ texte: "/a = A", maj_le: "2026-11-16T10:00:00Z" }, { texte: "/b = B", maj_le: "2026-11-17T10:00:00Z" }).texte).toBe("/b = B");
    expect(commandesGagnantes(undefined, undefined).source).toBe("aucune");
  });

  it("alerte une seule fois par panne, pas la nuit", () => {
    const midi = new Date("2026-11-18T11:00:00Z"); // 12 h à Paris
    expect(alfredHorsLigne(midi, "2026-11-18T10:50:00Z", null).alerte).toBe(false);
    expect(alfredHorsLigne(midi, "2026-11-18T10:30:00Z", null).alerte).toBe(true);
    expect(alfredHorsLigne(midi, "2026-11-18T10:30:00Z", "2026-11-18T10:50:00Z").alerte).toBe(false);
    expect(alfredHorsLigne(new Date("2026-11-18T02:00:00Z"), "2026-11-18T01:00:00Z", null).alerte).toBe(false);
    expect(alfredHorsLigne(midi, null, null).alerte).toBe(false);
  });

  it("lit la cible d'une photo téléversée par Alfred", () => {
    const id = "0a1b2c3d-1111-2222-3333-444455556666";
    expect(cibleDePhoto("")).toEqual({ kind: "aucune" });
    expect(cibleDePhoto(`createur:${id}`)).toEqual({ kind: "createur", id });
    expect(cibleDePhoto(`mediakit:${id}:hero`)).toEqual({ kind: "mediakit", id, cle: "hero" });
    expect(cibleDePhoto(`MEDIAKIT:${id.toUpperCase()}:Instagram`)).toEqual({ kind: "mediakit", id, cle: "instagram" });
    // Un prénom suffit (27 décembre 2026) ; un emplacement que la page n'affiche pas est refusé.
    expect(cibleDePhoto("createur:Léna")).toEqual({ kind: "createur", id: "", nom: "léna" });
    expect(cibleDePhoto("mediakit:Léna B.:capture-2")).toEqual({ kind: "mediakit", id: "", nom: "léna b.", cle: "capture-2" });
    expect(cibleDePhoto("mediakit:lena:truc")).toBeNull();
    expect(cibleDePhoto(`mediakit:${id}:couverture`)).toBeNull();
    const roster = [{ name: "LÉNA B." }, { name: "Léna C." }, { name: "Léa" }];
    expect(createurNomme(roster, "lena b.")).toBe(roster[0]);
    expect(createurNomme(roster, "léa")).toBe(roster[2]);
    expect(createurNomme(roster, "léna")).toHaveProperty("erreur");
    expect(createurNomme(roster, "zoé")).toHaveProperty("erreur");
    expect(cibleDePhoto(`mediakit:${id}:../x`)).toBeNull();
    expect(cibleDePhoto(`invoices:${id}`)).toBeNull();
  });

  it("remplace les captures de la page d'un coup, seulement avec nos images", () => {
    const B = "https://abc.supabase.co";
    const u = (n: string) => `${B}/storage/v1/object/public/avatars/${n}.jpg`;
    expect(capturesDuKit([u("a"), null, "", 3])).toEqual([u("a")]);
    expect(nouvellesCaptures([u("a")], [u("a")], [u("b")], B)).toEqual({ liste: [u("b")] });
    expect(nouvellesCaptures([u("a")], [], [u("b")], B)).toHaveProperty("erreur");
    expect(nouvellesCaptures([], [], ["https://autre.test/x.jpg"], B)).toHaveProperty("erreur");
    expect(nouvellesCaptures([], [], [`${B}/storage/v1/object/public/../x.jpg`], B)).toHaveProperty("erreur");
    expect(nouvellesCaptures([], [], [u("a"), u("a")], B)).toHaveProperty("erreur");
    expect(nouvellesCaptures([], [], Array.from({ length: 7 }, (_, i) => u(String(i))), B)).toHaveProperty("erreur");
  });

  it("n'accepte que des photos", () => {
    expect(typePhoto("Léna.JPG")).toBe("image/jpeg");
    expect(typePhoto("a.heic")).toBe("image/heic");
    expect(typePhoto("contrat.pdf")).toBeNull();
  });

  it("ne partage par lien que ce qu'une marque attend", () => {
    expect(typeLien("VF Opera.MOV")).toBe("video/quicktime");
    expect(typeLien("brief.pdf")).toBe("application/pdf");
    expect(typeLien("script.sh")).toBeNull();
  });
});

describe("les fichiers lourds à partager", () => {
  it("choisit le stockage selon la taille", () => {
    expect(depotLien(10 * 1048576)).toEqual({ bucket: "documents", prefixe: "alfred/liens" });
    expect(depotLien(800 * 1048576)).toEqual({ bucket: "transferts", prefixe: "alfred/gros" });
    expect(depotLien(6 * 1073741824)).toHaveProperty("erreur");
    expect(depotLien(0)).toHaveProperty("erreur");
  });
  it("retrouve le stockage d'un chemin d'Alfred, et seulement d'Alfred", () => {
    expect(bucketDuChemin("alfred/gros/2026-12-01/ab12cd34-video.mp4")).toBe("transferts");
    expect(bucketDuChemin("alfred/liens/2026-12-01/ab12cd34-brief.pdf")).toBe("documents");
    expect(bucketDuChemin("createurs/zoe/contrat.pdf")).toBeNull();
  });
});

describe("pont Alfred ↔ app : rappels et envois hors connecteur (lot 4)", () => {
  it("garde les rappels et délégations lisibles, bornés et dans l'ordre", () => {
    const l = rappelsPropres([
      { genre: "rappel", quand: "2026-12-08 15:00", echeance: "2026-12-08T14:00:00.000Z", texte: "  Appeler   Lorna (Nova)  " },
      { genre: "delegation", quand: "jusqu'au 2026-12-12", texte: "Relances des factures", envoi_autorise: true },
      { genre: "autre", texte: "ignoré" },
      { genre: "rappel", texte: "   " },
      { genre: "rappel", texte: "Sans date", echeance: "pas une date" },
    ]);
    expect(l).toEqual([
      { genre: "rappel", quand: "2026-12-08 15:00", echeance: "2026-12-08T14:00:00.000Z", texte: "Appeler Lorna (Nova)", envoi_autorise: false, ordre: 0 },
      { genre: "delegation", quand: "jusqu'au 2026-12-12", echeance: null, texte: "Relances des factures", envoi_autorise: true, ordre: 1 },
      { genre: "rappel", quand: null, echeance: null, texte: "Sans date", envoi_autorise: false, ordre: 2 },
    ]);
    expect(rappelsPropres("pas une liste")).toBeNull();
    expect(rappelsPropres([])).toEqual([]);
    expect(rappelsPropres(Array.from({ length: 150 }, (_, i) => ({ genre: "rappel", texte: `R${i}` })))?.length).toBe(RAPPELS_MAX);
    expect(rappelsPropres([{ genre: "rappel", texte: "x".repeat(900) }])?.[0].texte.length).toBe(400);
  });

  it("note un WhatsApp du pont sans numéro ni texte", () => {
    expect(envoiHorsConnecteur({ canal: "whatsapp", nom: "Léa Exemple", numero: "33600000000", message: "privé" })).toEqual({ tool: OUTIL_WHATSAPP, args: { nom: "Léa Exemple", canal: "whatsapp", par: "pont de l'iMac" } });
    expect(envoiHorsConnecteur({ canal: "whatsapp", nom: "Léa", par_marc: true })?.args.par).toBe("Marc depuis WhatsApp");
    expect(envoiHorsConnecteur({ canal: "whatsapp", nom: " " })).toBeNull();
  });

  it("note un brouillon Spark comme un brouillon du connecteur (a, boite, objet)", () => {
    expect(envoiHorsConnecteur({ canal: "spark", boite: "Nova.Pro@Exemple.fr", a: ["Paul@marque.fr", "pas une adresse"], objet: "Tournage", corps: "secret" })).toEqual({
      tool: OUTIL_SPARK,
      args: { boite: "nova.pro@exemple.fr", a: "paul@marque.fr", objet: "Tournage" },
    });
    expect(envoiHorsConnecteur({ canal: "spark", boite: "nova.pro@exemple.fr", reponse_a: "12345" })?.args).toEqual({ boite: "nova.pro@exemple.fr", reponse_spark: "12345" });
    expect(envoiHorsConnecteur({ canal: "spark", boite: "nova.pro@exemple.fr" })).toBeNull();
    expect(envoiHorsConnecteur({ canal: "spark", a: "paul@marque.fr" })).toBeNull();
    expect(envoiHorsConnecteur({ canal: "mail" })).toBeNull();
  });
});

describe("pont Alfred ↔ app : la file WhatsApp synchronisée (idée 9)", () => {
  it("garde seulement des faits et des suivis valides, sans doublon", () => {
    const r = lireSuiviWhatsApp({
      faits: [{ ref: "1a2b3c4d", statut: "envoye" }, { ref: "1a2b3c4d", statut: "ecarte" }, { ref: "5e6f7a8b", statut: "valide" }, { ref: "XYZ", statut: "envoye" }, null],
      suivis: ["9c0d1e2f", "9c0d1e2f", "1a2b3c4d", "pas-un-id", 12],
    });
    expect(r.faits).toEqual([{ ref: "1a2b3c4d", statut: "envoye" }]);
    expect(r.suivis).toEqual(["9c0d1e2f"]);
    expect(lireSuiviWhatsApp(undefined)).toEqual({ faits: [], suivis: [] });
    expect(lireSuiviWhatsApp({ faits: "non", suivis: {} })).toEqual({ faits: [], suivis: [] });
  });
  it("plafonne ce que l'iMac peut demander", () => {
    const refs = Array.from({ length: 300 }, (_, i) => i.toString(16).padStart(8, "0"));
    const r = lireSuiviWhatsApp({ faits: refs.map((ref) => ({ ref, statut: "envoye" })), suivis: refs });
    expect(r.faits).toHaveLength(50);
    expect(r.suivis).toHaveLength(150);
  });
  it("retrouve une proposition par ses 8 premiers caractères, seulement sans ambiguïté", () => {
    const rows = [{ id: "1a2b3c4d-0000-4000-8000-000000000001" }, { id: "5e6f7a8b-0000-4000-8000-000000000002" }, { id: "5e6f7a8b-0000-4000-8000-000000000003" }];
    expect(propositionDeRef(rows, "1a2b3c4d")?.id).toBe(rows[0].id);
    expect(propositionDeRef(rows, "5e6f7a8b")).toBeNull();
    expect(propositionDeRef(rows, "00000000")).toBeNull();
  });
});

describe("attenteWhatsApp", () => {
  it("garde le nom et l'heure, rien d'autre", () => {
    const r = attenteWhatsApp([{ nom: " Léa  Martin ", depuis: "2026-12-18T10:00:00Z", texte: "secret", numero: "33600000000" }, { nom: "", depuis: "2026-12-18T10:00:00Z" }, { nom: "Sam", depuis: "pas une date" }], "2026-12-18T11:00:00.000Z");
    expect(r).toEqual({ maj: "2026-12-18T11:00:00.000Z", discussions: [{ nom: "Léa Martin", depuis: "2026-12-18T10:00:00.000Z" }] });
  });
  it("null sans liste", () => {
    expect(attenteWhatsApp(undefined, "x")).toBeNull();
  });
});

describe("les rendez-vous où Marc est attendu", () => {
  it("garde les calls et les réunions avec une heure, dans l'ordre", () => {
    const r = rdvDuJour([
      { type: "reunion", time: "17:30:00", title: "Point équipe", google_event_id: null },
      { type: "call", time: "15:00:00", title: "Visio  Marque Exemple", google_event_id: "abc" },
      { type: "call", time: null, title: "Sans heure" },
      { type: "deadline", time: "10:00", title: "Poster le reel" },
      { type: "call", time: "11:00", title: "Tâche : appeler la marque" },
      { type: "shoot", time: "09:00", title: "Tournage" },
    ]);
    expect(r).toEqual([{ heure: "15:00", titre: "Visio Marque Exemple", googleId: "abc" }, { heure: "17:30", titre: "Point équipe", googleId: null }]);
    expect(minutesEntre("14:50", "15:00")).toBe(10);
    expect(minutesEntre("15:03", "15:00")).toBe(-3);
  });
  it("l'heure de fin de l'agenda, à l'heure de Paris ; rien pour une journée entière, trois heures passées ou après minuit", () => {
    const ev = (de: string, a: string) => ({ start: { dateTime: de }, end: { dateTime: a } });
    expect(finPrevue(ev("2027-01-07T14:00:00+01:00", "2027-01-07T15:00:00+01:00"))).toBe("15:00");
    expect(finPrevue(ev("2027-07-07T12:00:00Z", "2027-07-07T12:45:00Z"))).toBe("14:45");
    for (const x of [null, {}, { start: {}, end: {} }, ev("2027-01-07T09:00:00Z", "2027-01-07T18:00:00Z"), ev("2027-01-07T22:30:00Z", "2027-01-07T23:30:00Z"), ev("2027-01-07T15:00:00Z", "2027-01-07T14:00:00Z")]) expect(finPrevue(x), JSON.stringify(x)).toBe("");
  });
  it("ne donne qu'un lien de visio connu", () => {
    expect(lienVisio("https://meet.google.com/abc-defg-hij")).toBe("https://meet.google.com/abc-defg-hij");
    expect(lienVisio("", "https://exemple.zoom.us/j/123?pwd=x", "")).toBe("https://exemple.zoom.us/j/123?pwd=x");
    expect(lienVisio("", "Paris", "Rejoindre : https://zoom.us.piege-exemple.com/j/1")).toBe("");
  });
});
