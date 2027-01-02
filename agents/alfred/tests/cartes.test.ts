import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { DOSSIERS_GARDES } from "../sauvegarde.mjs";
import { bloc, cartesPour, DOSSIERS, lireCartes, nomsDe } from "../cartes.mjs";

const carte = (nom: string, contenu: string, modifie = 1) => ({ nom: `etat/${nom}`, dossier: nom.split("/")[0], contenu, modifie });
const NOVA = carte("marques/nova.md", "# Nova Sport\nAussi : Novasport, la marque de chaussures\n- 2027-01-02 : paie à 30 jours");
const LEA = carte("whatsapp/lea-martin.md", "dispo jeudi"), LEA2 = carte("createurs/lea-durand.md", "tourne le matin");
const SITE = carte("cartes/nouveau-site.md", "# Le nouveau site\n- Marc veut « talent managers »");
const noms = (texte: string, cartes = [NOVA, LEA, SITE]) => cartesPour(texte, cartes).map((c) => c.nom.split("/").at(-1));

describe("la bonne fiche au bon moment", () => {
  it("une fiche se reconnaît à son nom, son titre, ses autres noms et le prénom d'une personne", () => {
    expect(nomsDe(NOVA)).toEqual(["nova", "nova sport", "novasport", "la marque de chaussures"]);
    expect(nomsDe(LEA)).toEqual(["lea martin", "lea"]);
  });
  it("le sujet dont Marc parle, écrit ou dit, avec ou sans accent", () => {
    expect(noms("C'est quoi le dernier mail de Nova ?")).toEqual(["nova.md"]);
    expect(noms("Léa est dispo quand ?")).toEqual(["lea-martin.md"]);
    expect(noms("où en est le nouveau site")).toEqual(["nouveau-site.md"]);
    expect(noms("NOVA et léa, on signe quand avec novasport ? nova a répondu")).toEqual(["nova.md", "lea-martin.md"]);
  });
  it("un mot dans un autre mot n'est pas un sujet ; deux Léa : les deux", () => {
    expect(noms("une innovation pour l'agence")).toEqual([]);
    expect(noms("appelle léa", [LEA, LEA2])).toHaveLength(2);
  });
  it("le bloc reste léger : une fiche longue est coupée, avec où lire la suite", () => {
    const longue = carte("marques/kora.md", "x".repeat(20_000));
    const b = bloc([longue, longue, longue, longue]);
    expect(b.length).toBeLessThan(9600);
    expect(b).toContain("(la suite : Read etat/marques/kora.md)");
    expect(bloc([])).toBe("");
  });
  it("tout ce qui est une fiche est sauvegardé", () => {
    expect(DOSSIERS.filter((d) => !DOSSIERS_GARDES.includes(d))).toEqual([]);
  });
});

describe("la commande, comme alfred.sh et Alfred l'appellent", () => {
  const ici = realpathSync(mkdtempSync(join(tmpdir(), "cartes-")));
  const ecrire = (nom: string, t: string) => { mkdirSync(dirname(join(ici, nom)), { recursive: true }); writeFileSync(join(ici, nom), t); };
  const lance = (...args: string[]) => execFileSync(process.execPath, [join(ici, "cartes.mjs"), ...args], { encoding: "utf8" });
  it("liste, lit, cherche, et donne les fiches d'un message ou de la discussion en cours", () => {
    for (const f of ["cartes.mjs", "conversation.mjs"]) copyFileSync(join(__dirname, "..", f), join(ici, f));
    expect(lance()).toBe("Aucune fiche pour l'instant.\n");
    ecrire("etat/marques/nova.md", NOVA.contenu);
    ecrire("etat/whatsapp/lea-martin.md", "dispo jeudi");
    ecrire("etat/memoire.md", "- Kora : budget en mars");
    ecrire("etat/recu-reponse.txt", "[1] et elle, elle a répondu ?");
    ecrire("etat/conversation.md", "### Marc\nLéa vient jeudi ?\n");
    expect(lance()).toContain("- etat/marques/nova.md");
    expect(lance()).toContain(": 2027-01-02 : paie à 30 jours");
    expect(lance("Novasport")).toContain("paie à 30 jours");
    expect(lance("cherche", "budget", "kora")).toBe("- etat/memoire.md : - Kora : budget en mars\n");
    expect(lance("cherche", "filaya")).toContain("lire_sauvegarde");
    // Ce qui s'est dit dans un appel ne se retrouve pas par ici : lire_appels.
    ecrire("etat/conversation.md", "\n### 10:00 · Alfred\nFilaya a écrit.\n\n### 10:05 · Alfred (appel)\nFilaya veut trois vidéos.\n");
    expect(lance("cherche", "filaya")).toBe("- etat/conversation.md : Filaya a écrit.\n");
    ecrire("etat/conversation.md", "### Marc\nLéa vient jeudi ?\n");
    expect(lance("pour", "etat/recu-reponse.txt")).toContain("dispo jeudi");
    ecrire("etat/recu-reponse.txt", "[1] et Nova ?");
    expect(lance("pour", "etat/recu-reponse.txt")).toMatch(/^--- etat\/marques\/nova\.md/);
    expect(lireCartes(ici)).toHaveLength(2);
    rmSync(ici, { recursive: true, force: true });
  });
});
