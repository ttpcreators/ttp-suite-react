import { describe, expect, it } from "vitest";
import {
  aAlerter, aCopier, createurDuMail, dejaFait, dossiersDe, etatRecent, fenetre, genreDe, ligneEtatCopie, nomDrive, nomLisible, octetsDeBase64, piecesDuMail, requeteMails, texteRecherche, type Reperes,
} from "./copieFichiers.ts";

describe("genreDe : le type d'un fichier", () => {
  it("suit d'abord le type de la page Documents, puis le dossier", () => {
    expect(genreDe({ type: "contract", chemin: "17669-x.pdf", nom: "Facture.pdf" })).toBe("contrat");
    expect(genreDe({ type: "stats" })).toBe("capture");
    expect(genreDe({ type: "autre", chemin: "contrats/maison-alba-1766990000000.pdf" })).toBe("contrat");
    expect(genreDe({ chemin: "contracts/lea-1766990000000.html" })).toBe("contrat");
    expect(genreDe({ chemin: "creator-uploads/u1/facture-1766990000000.pdf" })).toBe("facture");
    expect(genreDe({ chemin: "debrief/nova-lea/1766990000000-0.jpg" })).toBe("capture");
  });
  it("lit les mots du nom, puis ceux de l'objet du mail", () => {
    expect(genreDe({ nom: "Contrat_Maison-Alba_signé.pdf", objet: "Facture à venir" })).toBe("contrat");
    expect(genreDe({ nom: "INV-2026-04 invoice.pdf" })).toBe("facture");
    expect(genreDe({ nom: "PO 4512.pdf" })).toBe("devis");
    expect(genreDe({ nom: "Rate card 2026.pdf" })).toBe("mediakit");
    expect(genreDe({ nom: "doc1.pdf", objet: "Re: Brief campagne de printemps" })).toBe("brief");
    expect(genreDe({ nom: "scan.pdf", objet: "Bonjour" })).toBe("autre");
  });
  it("ne se trompe pas sur les mots courants d'une phrase", () => {
    expect(genreDe({ nom: "scan.pdf", objet: "Merci d'avoir répondu, report du tournage" })).toBe("autre");
    expect(genreDe({ nom: "Campaign report.pdf" })).toBe("bilan");
    expect(genreDe({ nom: "Avoir n° 12.pdf" })).toBe("facture");
    expect(genreDe({ nom: "Mandat à signer.pdf" })).toBe("contrat");
    expect(genreDe({ nom: "Mandat SEPA.pdf" })).toBe("autre");
    expect(genreDe({ nom: "scan.pdf", objet: "D'accord pour jeudi" })).toBe("autre");
  });
});

describe("aCopier : ce qui reste de côté", () => {
  it("laisse les vidéos et ce qui dépasse 25 Mo", () => {
    expect(aCopier({ mime: "video/mp4", octets: 10 })).toBe("video");
    expect(aCopier({ mime: "application/octet-stream", chemin: "creator-uploads/u/contenu-1.MOV" })).toBe("video");
    expect(aCopier({ mime: "application/pdf", octets: 26 * 1024 * 1024 })).toBe("trop_lourd");
    expect(aCopier({ mime: "application/pdf", octets: 4000 })).toBe("oui");
  });
});

describe("nomDrive : un nom lisible et unique", () => {
  const rien = new Set<string>();
  it("met la date et la marque devant, sans la répéter", () => {
    expect(nomDrive({ jour: "2026-12-29", nom: "Contrat.pdf", marque: "Maison Alba" }, rien)).toBe("2026-12-29 · Maison Alba · Contrat.pdf");
    expect(nomDrive({ jour: "2026-12-29", nom: "Contrat Maison-Alba.PDF", marque: "Maison Alba" }, rien)).toBe("2026-12-29 · Contrat Maison-Alba.pdf");
  });
  it("retire ce qui casse un nom de fichier, et retrouve l'extension", () => {
    expect(nomDrive({ jour: "2026-12-29", nom: "a/b\\c:\u202Efdp.exe\n.pdf" }, rien)).toBe("2026-12-29 · a b c fdp.exe.pdf");
    expect(nomDrive({ jour: "2026-12-29", nom: "Contrat v1.2", mime: "application/pdf" }, rien)).toBe("2026-12-29 · Contrat v1.2.pdf");
    expect(nomDrive({ jour: "2026-12-29", nom: "Brief · Nova.com", mime: "application/pdf" }, rien)).toBe("2026-12-29 · Brief · Nova.com.pdf");
    expect(nomDrive({ jour: "2026-12-29", nom: "..", mime: "image/png" }, rien)).toBe("2026-12-29 · Fichier.png");
  });
  it("ne remplace jamais un autre fichier du même nom", () => {
    const pris = new Set(["2026-12-29 · facture.pdf", "2026-12-29 · facture (2).pdf"]);
    expect(nomDrive({ jour: "2026-12-29", nom: "Facture.pdf" }, pris)).toBe("2026-12-29 · Facture (3).pdf");
  });
  it("tire un nom du chemin quand le fichier n'a pas de fiche", () => {
    expect(nomLisible("contrats/maison-alba-1766990000000.pdf")).toBe("Maison alba.pdf");
    expect(nomLisible("debrief/nova-lea/1766990000000-0.jpg")).toBe("Bilan nova lea.jpg");
    expect(nomLisible("1766990000000-charte.pdf")).toBe("Charte.pdf");
    expect(nomLisible("creator-uploads/u1/stats-1766990000000-2.png")).toBe("Stats.png");
    expect(nomLisible("alfred/2026-12-26/1a2b3c4d-contrat-nova.pdf")).toBe("Contrat nova.pdf");
    expect(nomLisible("todo-attachments/t1/1766990000000-0.pdf")).toBe("Fichier.pdf");
  });
});

it("range par créateur puis par type, sinon dans « Agence »", () => {
  expect(dossiersDe({ createur: "Léa Exemple", genre: "facture" })).toEqual(["Léa Exemple", "Factures"]);
  expect(dossiersDe({ createur: " ../ ", genre: "autre" })).toEqual(["Agence", "Autres"]);
  expect(texteRecherche({ createur: "Léa Exemple", marque: "Maison Alba", nom: "Contrat signé.pdf", objet: null, genre: "contrat" })).toBe("lea exemple maison alba contrat signe pdf contrats");
});

describe("fenetre : quels mails lire", () => {
  const nuit = new Date("2026-12-30T01:10:00Z");
  it("reprend sept jours à la fois depuis le 1er janvier", () => {
    const f = fenetre(null, nuit);
    expect([new Date(f.de).toISOString().slice(0, 10), f.suivant, f.derniere]).toEqual(["2026-01-01", "2026-01-08", false]);
  });
  it("une fois à jour, relit les trois derniers jours", () => {
    const f = fenetre("2026-12-30", nuit);
    expect([new Date(f.de).toISOString().slice(0, 10), f.suivant, f.derniere]).toEqual(["2026-12-27", "2026-12-30", true]);
  });
  it("ne saute aucun jour entre deux fenêtres, et avance toujours", () => {
    let c: string | null = null, fin = 0, tours = 0;
    for (;;) {
      const f = fenetre(c, nuit);
      if (fin) expect(f.de).toBeLessThanOrEqual(fin);
      fin = f.a; c = f.suivant; tours++;
      if (f.derniere) break;
      expect(tours).toBeLessThan(60);
    }
    expect(fin).toBeGreaterThan(nuit.getTime());
    expect(requeteMails(fenetre(c, nuit))).toMatch(/after:\d+ before:\d+ .*-in:drafts/);
  });
});

it("piecesDuMail : les PDF et les Word, à leur place dans le mail", () => {
  const p = piecesDuMail({ parts: [
    { mimeType: "multipart/alternative", parts: [{ mimeType: "text/plain", body: { size: 10 } }] },
    { filename: "logo.png", mimeType: "image/png", body: { attachmentId: "a", size: 1 } },
    { filename: "Contrat.pdf", mimeType: "application/octet-stream", body: { attachmentId: "b", size: 2 } },
    { filename: "Brief.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", body: { attachmentId: "c", size: 3 } },
    { filename: "vide.pdf", mimeType: "application/pdf", body: {} },
  ] });
  expect(p.map((x) => [x.rang, x.nom])).toEqual([[2, "Contrat.pdf"], [3, "Brief.docx"]]);
});

it("octetsDeBase64 : les octets exacts d'une pièce de Gmail, avec ou sans « = »", () => {
  for (const n of [0, 1, 2, 3, 4, 255, 1000]) {
    const o = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) % 256);
    const b64 = btoa(String.fromCharCode(...o));
    expect([...octetsDeBase64(b64)]).toEqual([...o]);
    expect([...octetsDeBase64(b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""))]).toEqual([...o]);
  }
});

describe("createurDuMail : jamais chez le mauvais créateur", () => {
  const r: Reperes = {
    adresses: new Map([["lea@exemple.pro", "Léa Exemple"], ["tom@exemple.pro", "Tom Essai"]]),
    libelles: new Map([["L1", "Léa Exemple"]]),
    fils: new Map([["f1", { createur: "Tom Essai", marque: "Nova" }]]),
    noms: ["Léa Exemple", "Tom Essai", "Nina"],
  };
  const m = (o: Partial<{ adresses: string[]; libelles: string[]; fil: string; texte: string }>) => createurDuMail({ adresses: [], libelles: [], fil: "x", texte: "", ...o }, r);
  it("adresse, libellé, collab reliée, puis nom complet", () => {
    expect(m({ adresses: ["marque@nova.fr", "lea@exemple.pro"], fil: "f1" })).toBe("Léa Exemple");
    expect(m({ libelles: ["INBOX", "L1"] })).toBe("Léa Exemple");
    expect(m({ fil: "f1" })).toBe("Tom Essai");
    expect(m({ texte: "Contrat LEA-EXEMPLE signé.pdf" })).toBe("Léa Exemple");
  });
  it("deux créateurs, un prénom seul ou un nom d'un mot : personne", () => {
    expect(m({ adresses: ["lea@exemple.pro", "tom@exemple.pro"] })).toBeNull();
    expect(m({ texte: "Contrat Léa.pdf" })).toBeNull();
    expect(m({ texte: "Nina x Nova.pdf" })).toBeNull();
    expect(m({ texte: "Léa Exemple et Tom Essai" })).toBeNull();
  });
});

describe("ligneEtatCopie : la phrase de Paramètres", () => {
  const j = () => "30 déc.";
  const base = { at: "2026-12-30T01:20:00Z", ok: true, drive: "ok", fichiers: 842, videos: 0, videosOctets: 0, echecs: 0, restants: 0, complet: "2026-12-30T01:20:00Z", dossier: "1AbCdEfGhIjKl" };
  it("dit simplement où on en est", () => {
    expect(ligneEtatCopie(null, j).texte).toBe("Pas encore de copie.");
    expect(ligneEtatCopie(base, j)).toEqual({ texte: "Dernière copie : 30 déc. · 842 fichiers", echec: false, lien: "https://drive.google.com/drive/folders/1AbCdEfGhIjKl" });
    expect(ligneEtatCopie({ ...base, videos: 34, videosOctets: 2.1 * 1024 ** 3 }, j).texte).toBe("Dernière copie : 30 déc. · 842 fichiers · sans 34 vidéos (2,1 Go)");
    expect(ligneEtatCopie({ ...base, complet: undefined }, j).texte).toContain("rattrapage en cours");
  });
  it("signale une panne", () => {
    expect(ligneEtatCopie({ ...base, ok: false, drive: "autorisation_manquante" }, j)).toMatchObject({ texte: "30 déc. : copie arrêtée, Drive n'est pas autorisé, reconnecte Google dans Planning.", echec: true });
    expect(ligneEtatCopie({ ...base, echecs: 2 }, j)).toMatchObject({ texte: "Dernière copie : 30 déc. · 842 fichiers · 2 fichiers pas passés", echec: true });
    expect(ligneEtatCopie({ ...base, dossier: "x\"><script>" }, j).lien).toBeNull();
  });
});

describe("etatRecent : le passage qu'on vient de lancer, ou celui de la nuit", () => {
  it("garde le plus récent, et ignore ce qui n'est pas un état", () => {
    const a = { at: "2026-12-30T01:00:00Z" }, b = { at: "2026-12-30T09:00:00Z" };
    expect(etatRecent(a, b)).toBe(b);
    expect(etatRecent(b, a)).toBe(b);
    expect(etatRecent(a, null)).toBe(a);
    expect(etatRecent("x", {})).toBeNull();
  });
});

describe("les passages d'une même nuit", () => {
  const h = (n: number) => new Date(Date.parse("2026-12-30T01:00:00Z") + n * 3_600_000);
  const iso = (n: number) => h(n).toISOString();
  it("s'arrêtent dès que tout est copié, et reprennent la nuit suivante", () => {
    expect(dejaFait(null, h(0))).toBe(false);
    expect(dejaFait({ ok: true, complet: iso(0) }, h(0.2))).toBe(true);
    expect(dejaFait({ ok: true }, h(0.2))).toBe(false);
    expect(dejaFait({ ok: true, complet: iso(0) }, h(24))).toBe(false);
  });
  it("une alerte par jour, et jamais pour une panne de dix minutes", () => {
    expect(aAlerter({ ok: false }, h(0))).toBe(true);
    expect(aAlerter({ ok: false, dernierOk: iso(-24) }, h(0))).toBe(false);
    expect(aAlerter({ ok: false, dernierOk: iso(-27) }, h(0))).toBe(true);
    expect(aAlerter({ ok: false, dernierOk: iso(-27), alerte: iso(-1) }, h(0))).toBe(false);
    expect(aAlerter({ ok: true, dernierOk: iso(-27) }, h(0))).toBe(false);
  });
});
