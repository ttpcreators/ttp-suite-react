import { describe, expect, it } from "vitest";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { citation, enReponse, contientMots, appleVersDate, attente, balleChezMarc, cleVocal, contenu, duree, correspond, dateVersApple, heure, ligne, lireDate, lireListe, numeroDe, trouver, lirePreparation, refusEnvoi, destinataire, ligneAutorisee, ID_ENVOI, envoyerLot, lireLot, dejaEnvoye, lirePontLog, pasVus } from "../whatsapp.mjs";

describe("Alfred : discussions WhatsApp", () => {
  it("convertit les dates WhatsApp (secondes depuis 2001) à l'heure de Paris", () => {
    const d = new Date("2026-11-10T14:48:00Z");
    expect(appleVersDate(dateVersApple(d)).getTime()).toBe(d.getTime());
    expect(heure(d)).toBe("2026-11-10 15:48");
    expect(lireDate("2026-11-10 09:05")?.getHours()).toBe(9);
    expect(lireDate("n'importe quoi")).toBeNull();
  });

  it("lit la liste autorisée sans planter sur une ligne bizarre", () => {
    const liste = lireListe("# créateurs\n33600000000@s.whatsapp.net | Créateur Test\n\nmauvais id ; drop | X\n120363000000@g.us | Groupe Marque × Test\n");
    expect(liste).toEqual([
      { jid: "33600000000@s.whatsapp.net", nom: "Créateur Test" },
      { jid: "120363000000@g.us", nom: "Groupe Marque × Test" },
    ]);
    expect(trouver(liste, "createur test")?.jid).toBe("33600000000@s.whatsapp.net");
    expect(trouver(liste, "120363000000@g.us")?.nom).toBe("Groupe Marque × Test");
    expect(trouver(liste, "Inconnu")).toBeNull();
  });

  it("un bout de nom ne vise qu'une seule discussion (jamais Léa pour Léana)", () => {
    const l = lireListe("33600000001@s.whatsapp.net | Léana Test\n33600000002@s.whatsapp.net | Léa Exemple\n33600000003@s.whatsapp.net | Zoé Test\n");
    expect(trouver(l, "Léa")?.jid).toBe("33600000002@s.whatsapp.net");
    expect(trouver(l, "Léan")).toBeNull();
    expect(trouver(l, "Test")).toBeNull();
    expect(trouver(l, "zoe")?.jid).toBe("33600000003@s.whatsapp.net");
    expect(trouver(l, "Léa Exemple")?.jid).toBe("33600000002@s.whatsapp.net");
  });

  it("retrouve un sujet déjà traité, tous les mots, sans accents", () => {
    expect(contientMots("Farid : voici la Facture de Léna", ["facture", "lena"])).toBe(true);
    expect(contientMots("Farid : voici le devis", ["facture", "farid"])).toBe(false);
    expect(contientMots("ok", ["de", "a"])).toBe(false);
  });
  it("ne cherche qu'avec des mots de 3 lettres ou plus", () => {
    expect(correspond("Léna Morel", ["lena"])).toBe(true);
    expect(correspond("Léna Morel", ["le"])).toBe(false);
    expect(correspond("Maman", ["lena", "morel"])).toBe(false);
  });

  it("montre les médias et cache les évènements système", () => {
    expect(contenu(0, " Coucou ")).toBe("Coucou");
    expect(contenu(3, null)).toBe("[vocal]");
    expect(contenu(8, null, "Contrat.pdf")).toBe("[document : Contrat.pdf]");
    expect(contenu(1, "regarde")).toBe("[photo] regarde");
    expect(contenu(10, null)).toBeNull();
    expect(contenu(14, null)).toBe("[message supprimé]");
    const m = { date: dateVersApple(new Date("2026-11-10T14:48:00Z")), type: 0, texte: "ligne 1\nligne 2" };
    expect(ligne(m, "Créateur Test")).toBe("2026-11-10 15:48 · Créateur Test : ligne 1 / ligne 2");
    expect(ligne({ ...m, type: 6 }, "X")).toBeNull();
  });

  it("montre la transcription d'un vocal, ou pourquoi elle manque", () => {
    expect(duree(42)).toBe("0:42");
    expect(duree(725)).toBe("12:05");
    expect(contenu(3, null, null, { secondes: 42, texte: "Je peux tourner jeudi" })).toBe("[vocal 0:42] « Je peux tourner jeudi »");
    expect(contenu(3, null, null, { secondes: 900, raison: "trop long pour être transcrit" })).toBe("[vocal 15:00] (trop long pour être transcrit)");
    expect(contenu(3, null)).toBe("[vocal]");
    expect(cleVocal("Media/123@lid/8/0/abc.opus")).toBe("Media_123_lid_8_0_abc.opus.txt");
  });

  it("trouve le numéro d'une discussion à deux, jamais d'un groupe", () => {
    expect(numeroDe("33600000000@s.whatsapp.net")).toBe("33600000000");
    expect(numeroDe("111@lid", [{ lid: "111@lid", wa: "33600000001@s.whatsapp.net" }])).toBe("33600000001");
    expect(numeroDe("111@lid", [{ lid: "111", wa: null, tel: "+33 6 00 00 00 02" }])).toBe("33600000002");
    expect(numeroDe("222@lid", [{ lid: "111@lid", wa: "33600000001@s.whatsapp.net" }])).toBeNull();
    expect(numeroDe("120363000000@g.us")).toBeNull();
  });

  it("voit quand la balle est dans le camp de Marc", () => {
    const now = new Date("2026-11-11T12:00:00Z");
    const a = (iso: string, moi: number, type = 0) => ({ date: dateVersApple(new Date(iso)), moi, type, texte: "msg" });
    expect(balleChezMarc([a("2026-11-10T08:00:00Z", 1), a("2026-11-10T09:00:00Z", 0)], now)?.heures).toBe(27);
    // Marc a répondu en dernier : rien.
    expect(balleChezMarc([a("2026-11-10T09:00:00Z", 0), a("2026-11-10T10:00:00Z", 1)], now)).toBeNull();
    // Un évènement système après le message ne compte pas ; trop récent : rien.
    expect(balleChezMarc([a("2026-11-10T09:00:00Z", 0), a("2026-11-10T10:00:00Z", 1, 6)], now)).not.toBeNull();
    expect(balleChezMarc([a("2026-11-11T08:00:00Z", 0)], now)).toBeNull();
    expect(attente(5)).toBe("5 h");
    expect(attente(28)).toBe("1 j 4 h");
    expect(attente(150)).toBe("6 j");
  });
});

describe("WhatsApp : les pièces jointes", () => {
  it("donne le numéro de la pièce à ouvrir, ou dit pourquoi elle ne s'ouvre pas", async () => {
    const { ligne, reperePiece } = await import("../whatsapp.mjs");
    const doc = { id: 123, type: 8, titre: "brief Nova.pdf", fichier: "Media/x/brief.pdf", date: 784_400_000, moi: 0 };
    expect(reperePiece(doc)).toBe(" · pièce 123");
    expect(ligne(doc, "Léa")).toMatch(/Léa : \[document : brief Nova\.pdf · pièce 123\]$/);
    expect(reperePiece({ ...doc, fichier: null })).toBe(" · pas téléchargée sur ce Mac");
    expect(reperePiece({ ...doc, type: 0 })).toBe("");
    expect(reperePiece({ ...doc, type: 3 })).toBe("");
  });

  it("nomme la copie sans pouvoir sortir du dossier", async () => {
    const { nomPiece } = await import("../whatsapp.mjs");
    expect(nomPiece(123, "brief Nova.pdf")).toBe("wa-123-brief_Nova.pdf");
    expect(nomPiece(7, "../../.ssh/id_rsa")).toBe("wa-7-id_rsa");
    expect(nomPiece(8, "")).toBe("wa-8-piece");
  });

  it("lit le texte préparé que Marc a vu sur Telegram", () => {
    expect(lirePreparation("Pour Léa sur WhatsApp · 33 6 00 00 00 00\nCoucou Léa !\nÀ demain")).toEqual({ nom: "Léa", numero: "33600000000", texte: "Coucou Léa !\nÀ demain" });
    expect(lirePreparation("Pour Groupe Nova × TTP sur WhatsApp\nHello")).toEqual({ nom: "Groupe Nova × TTP", numero: null, texte: "Hello" });
    expect(lirePreparation("Pour @lea sur Instagram\nHello")).toHaveProperty("erreur");
    expect(ID_ENVOI.test("ab12cd34")).toBe(true);
    expect(ID_ENVOI.test("../x")).toBe(false);
  });

  it("refuse un texte qui ne peut pas partir tel quel", () => {
    expect(refusEnvoi("Coucou Léa, ton tournage est demain !")).toBeNull();
    expect(refusEnvoi("")).toMatch(/vide/);
    expect(refusEnvoi("Coucou — à demain")).toMatch(/tiret/);
    expect(refusEnvoi("Hello Léa, je reste à ta disposition !")).toMatch(/fait IA/);
    expect(refusEnvoi("Hello Inès, j'ai une agence à Lyon, tu bosses déjà avec quelqu'un ?")).toMatch(/comme une agence/);
    expect(refusEnvoi("Coucou [prénom]")).toMatch(/trou/);
    expect(refusEnvoi("Coucou\nÀ VÉRIFIER : le prix")).toMatch(/note/);
    expect(refusEnvoi("x".repeat(4001))).toMatch(/trop long/);
  });

  it("n'envoie qu'à un contact de la liste, au bon numéro", () => {
    const liste = [{ jid: "33600000000@s.whatsapp.net", nom: "Léa Test" }, { jid: "120363000000@g.us", nom: "Nova × TTP" }];
    const num = (e: { jid: string }) => numeroDe(e.jid);
    expect(destinataire(liste, { nom: "Léa", numero: "33600000000" }, num)).toEqual({ entree: liste[0] });
    expect(destinataire(liste, { nom: "Léa", numero: "33611111111" }, num)).toHaveProperty("erreur");
    expect(destinataire(liste, { nom: "Maman", numero: null }, num)).toHaveProperty("erreur");
    expect(destinataire(liste, { nom: "Nova", numero: null }, num)).toEqual({ entree: liste[1] });
  });

  it("n'ajoute à la liste qu'un identifiant WhatsApp valide", () => {
    expect(ligneAutorisee("33600000000@s.whatsapp.net", "Paul (marque Nova)")).toBe("33600000000@s.whatsapp.net | Paul (marque Nova)");
    expect(ligneAutorisee("33600000000@s.whatsapp.net", "a | b\nc")).toBe("33600000000@s.whatsapp.net | a   b c");
    expect(ligneAutorisee("rm -rf", "X")).toBeNull();
    expect(ligneAutorisee("120363000000@g.us", "")).toBeNull();
  });
});

describe("WhatsApp : les réponses citées", () => {
  // Protobuf de WhatsApp : champ 5 = id du message cité, champ 19 { 1 = son texte }.
  const pb = (stanza: string, texte: string) => {
    const enc = (s: string) => [...new TextEncoder().encode(s)];
    const t = enc(texte);
    const sub = [0x0a, t.length, ...t];
    const id = enc(stanza);
    const champ19 = [0x9a, 0x01, sub.length, ...sub];
    return Buffer.from([0x2a, id.length, ...id, ...champ19, 0x08, 0x01]).toString("hex");
  };
  it("retrouve l'id et le texte du message cité", () => {
    expect(citation(pb("3EB0ABCDEF123456", "Tu es dispo jeudi ?"))).toEqual({ stanza: "3EB0ABCDEF123456", texte: "Tu es dispo jeudi ?" });
  });
  it("pas une réponse, ou blob illisible : null", () => {
    expect(citation(null)).toBeNull();
    expect(citation("zz")).toBeNull();
    expect(citation(Buffer.from([0x08, 0x01]).toString("hex"))).toBeNull();
    expect(citation(pb("3EB0", "x").slice(0, 10))).toBeNull();
  });
  it("la ligne dit à quoi répond le message", () => {
    expect(enReponse({ qui: "Marc", texte: "Tu es dispo\njeudi ?" })).toBe(" (en réponse à Marc : « Tu es dispo / jeudi ? »)");
    expect(enReponse(null)).toBe("");
    const l = ligne({ date: 784000000, type: 0, texte: "Oui !", cite: { qui: "Marc", texte: "On cale le tournage le 12 ?" } }, "Léna");
    expect(l).toMatch(/· Léna \(en réponse à Marc : « On cale le tournage le 12 \? »\) : Oui !$/);
  });
});

describe("Alfred : Tout envoyer sur WhatsApp (envoyer-lot)", () => {
  it("T105 : chaque texte passe par envoyer, un refus n'arrête pas les autres, une ligne par refus", async () => {
    const vus: string[] = [];
    const envoyerUn = async (id: string) => {
      vus.push(id);
      if (id === "bb22bb22") throw new Error("Texte préparé il y a plus de 7 jours.");
    };
    const nomDe = (id: string) => ({ aa11aa11: "Léa", bb22bb22: "Zoé", cc33cc33: "Inès" })[id] ?? id;
    const r = await envoyerLot(["aa11aa11", "bb22bb22", "cc33cc33"], envoyerUn, nomDe);
    expect(vus).toEqual(["aa11aa11", "bb22bb22", "cc33cc33"]);
    expect(r.envoyes).toEqual(["aa11aa11", "cc33cc33"]);
    expect(r.refus).toEqual(["Pas parti : WhatsApp pour Zoé. Texte préparé il y a plus de 7 jours."]);
  });

  it("lit le fichier du lot et refuse un identifiant douteux", () => {
    expect(lireLot(JSON.stringify({ textes: [{ id: "aa11aa11", message_id: 1 }, { id: "bb22bb22", message_id: 2 }] }))).toEqual({ ids: ["aa11aa11", "bb22bb22"] });
    expect(lireLot(JSON.stringify({ textes: [{ id: "../etat", message_id: 1 }] })).erreur).toBeTruthy();
    expect(lireLot("pas du json").erreur).toBeTruthy();
    expect(lireLot(JSON.stringify({ textes: [] })).erreur).toBeTruthy();
  });
});

describe("Alfred : pas de double envoi sur WhatsApp", () => {
  it("un texte que Marc a déjà envoyé lui même (discussion ouverte depuis Telegram) ne repart pas", () => {
    const rows = [
      { moi: 0, texte: "Bonjour Léa, à jeudi." },
      { moi: 1, texte: "Bonjour Léa,  à jeudi.\n" },
    ];
    expect(dejaEnvoye(rows, "Bonjour Léa, à jeudi.")).toBe(true);
    expect(dejaEnvoye([{ moi: 0, texte: "Bonjour Léa, à jeudi." }], "Bonjour Léa, à jeudi.")).toBe(false);
    expect(dejaEnvoye([{ moi: 1, texte: "Bonjour Léa, à vendredi." }], "Bonjour Léa, à jeudi.")).toBe(false);
    expect(dejaEnvoye([], "x")).toBe(false);
  });
});

describe("lirePontLog : l'état du pont d'après son journal", () => {
  it("connecté, déconnecté, ou inconnu : la dernière nouvelle l'emporte", () => {
    expect(lirePontLog("Starting\n✓ Connected to WhatsApp! Type 'help'")).toBe("connecte");
    expect(lirePontLog("Connected to WhatsApp\nDevice logged out, please scan QR code")).toBe("deconnecte");
    expect(lirePontLog("Scan this QR code with your phone\nConnected to WhatsApp")).toBe("connecte");
    expect(lirePontLog("")).toBe("inconnu");
    expect(lirePontLog(undefined)).toBe("inconnu");
  });
});

describe("relire avant d'écrire (1er janvier 2027)", () => {
  const a = (h: string) => new Date(`2027-01-01T${h}:00Z`);
  const m = (h: string, texte: string, moi = 0) => ({ date: dateVersApple(a(h)), type: 0, texte, moi });
  it("seuls les messages reçus après la lecture, et restés sans réponse de Marc, comptent", () => {
    const rows = [m("09:00", "Bonjour"), m("10:30", "La vidéo est en ligne"), m("10:31", "Tu as vu ?")];
    expect(pasVus(rows, a("10:00").toISOString(), a("11:00")).map((x: { texte: string }) => x.texte)).toEqual(["La vidéo est en ligne", "Tu as vu ?"]);
    expect(pasVus(rows, a("10:45").toISOString(), a("11:00"))).toEqual([]);
    expect(pasVus([...rows, m("10:40", "Oui, bravo", 1)], a("10:00").toISOString(), a("11:00"))).toEqual([]);
  });
  it("sans lecture notée : les deux heures avant le texte", () => {
    expect(pasVus([m("08:00", "Vieux"), m("10:00", "Récent")], undefined, a("11:00"))).toHaveLength(1);
    expect(pasVus([m("08:00", "Vieux")], "illisible", a("11:00"))).toEqual([]);
  });
});
