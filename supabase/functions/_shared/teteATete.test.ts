import { describe, expect, it } from "vitest";
import { ajouterEchange, createurNomme, echangeFait, faitVrai, motsDuJournal, pointSuivant, refusMot, suivreCreateurs, texteSuivi, type Echange, type Mot } from "./teteATete.ts";

const e = (id: string, o: Partial<Echange> = {}): Echange => ({ id, date: "2026-12-22", type: "appel", resume: "", decisions: "", actions: "", prochainPoint: "", ...o });

describe("le journal d'accompagnement, tenu par Alfred", () => {
  it("le même appel renoté remplace sa ligne, celles de Marc restent", () => {
    const avant = [e("rdv-1", { resume: "premier jet" }), e("j-marc", { resume: "écrit par Marc" })];
    expect(ajouterEchange(avant, e("rdv-1", { resume: "au propre" })).map((x) => [x.id, x.resume])).toEqual([["rdv-1", "au propre"], ["j-marc", "écrit par Marc"]]);
    expect(ajouterEchange(undefined, e("a"))).toHaveLength(1);
  });
  it("le prochain point tombe un jour de travail, avant que l'app signale un silence de 30 jours", () => {
    expect(pointSuivant("2027-01-05")).toBe("2027-02-02");
    // 28 jours plus tard : un samedi, puis le lundi de Pâques 2027 (29 mars).
    expect(pointSuivant("2027-01-09")).toBe("2027-02-08");
    expect(pointSuivant("2027-03-01")).toBe("2027-03-30");
  });
  it("un appel : la date et le prochain point, jamais ce qui s'est dit ; le point déjà prévu reste", () => {
    const fait = (journal: unknown, o: Partial<Echange> = {}) => echangeFait(journal, { id: "appel-1", date: "2027-01-05", type: "reunion", ...o }, "2027-01-05");
    expect(fait(undefined)).toEqual(e("appel-1", { date: "2027-01-05", type: "reunion", resume: "Point fait.", prochainPoint: "2027-02-02" }));
    // Dit par Marc, sinon celui déjà prévu plus loin ; prévu dans la semaine, c'est celui qui vient d'avoir lieu.
    const prevu = (le: string) => [e("j-marc", { prochainPoint: le })];
    expect([fait(prevu("2027-01-20"), { prochainPoint: "2027-01-12" }), fait(prevu("2027-01-20")), fait(prevu("2027-01-07")), fait(prevu("2026-12-30"))].map((x) => x.prochainPoint)).toEqual(["2027-01-12", "2027-01-20", "2027-02-02", "2027-02-02"]);
    // Un message ne remplace pas le point prévu cette semaine, ni celui qu'on vient de manquer.
    const message = (le: string) => fait(prevu(le), { id: "alfred-2", type: "message", resume: "Elle part le 12." }).prochainPoint;
    expect([message("2027-01-08"), message("2026-12-30"), message("2026-11-02")]).toEqual(["2027-01-08", "2026-12-30", "2027-02-02"]);
    // Rangé de nouveau, ou second appel le même jour : la même ligne, avec ce que Marc y a écrit.
    const deja = [e("rdv-9", { date: "2027-01-05", type: "appel", resume: "Point fait. Revoir la bio.", prochainPoint: "2027-01-15" })];
    expect(fait(deja)).toEqual(deja[0]);
    // Une discussion écrite, elle, garde son propre texte sur sa propre ligne.
    expect(fait(deja, { id: "alfred-1", type: "message", resume: "Pas libre avant le 20." })).toMatchObject({ id: "alfred-1", resume: "Pas libre avant le 20." });
  });
  it("un prénom ne suffit que s'il est seul à le porter", () => {
    const noms = ["LÉA EXEMPLE", "ZOÉ TEST", "ZOÉ AUTRE"];
    expect([createurNomme(noms, "léa exemple"), createurNomme(noms, "Lea"), createurNomme(noms, "Zoé"), createurNomme(noms, "Nova"), createurNomme(noms, "")]).toEqual(["LÉA EXEMPLE", "LÉA EXEMPLE", "", "", ""]);
  });
});

describe("un mot pour lui : rare, court, vrai", () => {
  const jour = "2027-01-20";
  const mot = (cle: string, j: string, texte: string): Mot => ({ cle, jour: j, texte });
  const refus = (t: string, mots: Mot[] = [], lien = "") => refusMot(t, { cle: "léa exemple", jour, mots, lien });
  it("un fait précis en une ou deux phrases passe", () => {
    for (const t of ["Hello Léa, 41 000 vues sur ton Reel du marché, c'est ton meilleur depuis un mois. Tu l'as tourné en une prise ?", "Hello Léa, tu pars au Japon mercredi non ? Bon voyage !", "Hello Léa, ta série sur les puces prend vraiment, les gens en redemandent dans les commentaires"]) expect(refus(t), t).toBe("");
  });
  it("le compliment passe-partout, le conseil, la demande et le pavé ne partent pas", () => {
    for (const t of ["Hello Léa, super ton petit Reel !", "Hello Léa, j'adore ta dernière vidéo", "Coucou Léa, trop bien ton post de ce matin", "Bravo pour ton TikTok d'hier Léa"]) expect(refus(t), t).toContain("passe-partout");
    expect(refus("Hello Léa, 41 000 vues hier. Tu devrais garder ce format")).toContain("conseil");
    expect(refus("Hello Léa, 41 000 vues hier ! Tu peux m'envoyer le brief signé ?")).toContain("ne demande rien");
    expect(refus("Hello Léa, ".padEnd(200, "x"))).toContain("trop long");
    expect(refus("  ")).toContain("resume");
  });
  it("dire que Marc a vu un post, seulement s'il peut le regarder d'un toucher", () => {
    const t = "Hello Léa, je viens de voir ton Reel du marché, le plan du début m'a fait rire";
    expect(refus(t)).toContain("lien");
    expect(refus(t, [], "https://ex.test/p")).toBe("");
  });
  it("jamais deux en deux semaines au même, trois créateurs par semaine au plus, jamais deux fois le même", () => {
    const t = "Hello Léa, 41 000 vues sur ton Reel du marché, ton meilleur du mois";
    expect(refus(t, [mot("léa exemple", "2027-01-08", "Bon voyage !")])).toBe("il en a eu un le 08/01 : pas avant le 22/01");
    expect(refus(t, [mot("léa exemple", "2027-01-06", "Bon voyage !")])).toBe("");
    // Le même jour : une nouvelle version, demandée par Marc.
    expect(refus(t, [mot("léa exemple", jour, "Hello Léa, 41 000 vues sur ton Reel du marché, c'est énorme")])).toBe("");
    expect(refus(t, ["a", "b", "c"].map((c) => mot(c, "2027-01-18", `mot ${c}`)))).toContain("3 créateurs cette semaine");
    expect(refus(t, [mot("zoé test", "2027-01-02", "Hello Zoé, 41 000 vues sur ton Reel de dimanche")])).toContain("ressemble");
  });
  it("relu dans le journal d'Alfred", () => {
    expect(motsDuJournal([{ action: "mot_createur", detail: "léa exemple · Bon voyage · à bientôt", cree_le: "2027-01-08T10:00:00Z" }, { action: "visio_notee", detail: "x · y" }, { action: "mot_createur", detail: "cassé" }]))
      .toEqual([mot("léa exemple", "2027-01-08", "Bon voyage · à bientôt")]);
  });
});

describe("qui a besoin de Marc", () => {
  const jour = "2027-01-20";
  const posts = (l: [string, number][]) => [{ reseau: "Instagram", posts: l.map(([d, likes]) => ({ at: `2027-01-${d}T18:00:00Z`, likes, comments: 10, caption: "Le marché [de] Lyon", url: `https://ex.test/${d}` })) }];
  const calme = posts([["02", 100], ["05", 110], ["08", 90], ["12", 105]]);
  const fort = posts([["02", 100], ["05", 110], ["08", 90], ["18", 400]]);
  it("le fait vrai : une date à lui d'abord, sinon un post qui sort de son habitude, sinon rien", () => {
    expect(faitVrai({ jour, dates: [{ categorie: "anniversaire", info: "Anniversaire", date: "1999-01-22" }], posts: fort })).toMatchObject({ texte: expect.stringMatching(/^22\/01/), lien: "" });
    expect(faitVrai({ jour, dates: [{ categorie: "voyage", info: "Japon", date: "2026-12-01" }], posts: fort })).toMatchObject({ texte: expect.stringContaining("du 18/01 fait 3,7 fois son habitude (400 j'aime, 10 commentaires) : « Le marché de Lyon »"), lien: "https://ex.test/18" });
    expect(faitVrai({ jour, dates: [], posts: calme })).toBeNull();
  });
  const e = (date: string, prochainPoint: string) => [{ id: "a", date, type: "appel", prochainPoint }];
  const l = suivreCreateurs({
    jour,
    createurs: ["LÉA EXEMPLE", "ZOÉ TEST", "INÈS CALME", "SAMI NEUF"].map((nom) => ({ nom, posts: nom === "SAMI NEUF" || nom === "ZOÉ TEST" ? fort : calme })),
    journal: { "léa exemple": e("2026-12-20", "2027-01-15"), "zoé test": e("2027-01-10", "2027-02-08"), "inès calme": e("2027-01-15", "2027-02-12") },
    taches: [{ text: "Relancer Nova", due: "2027-01-18", creators: ["ZOÉ TEST"] }, { text: "Envoyer ta preview", due: "2027-01-20", creator: "Léa Exemple", pour_createur: true }, { text: "Plus tard", due: "2027-03-01", creator: "INÈS CALME" }, { text: "Sans date", due: "—", creator: "INÈS CALME" }],
    collabs: [{ creator: "Zoé Test" }, { creator: "INÈS CALME" }], memoire: [], mots: [],
  });
  it("le point passé et la promesse en retard d'abord ; pas de mot quand on est en retard avec lui", () => {
    expect(l.map((s) => [s.nom, s.rang, s.mot])).toEqual([["LÉA EXEMPLE", 6, false], ["ZOÉ TEST", 3, false], ["SAMI NEUF", 1, true], ["INÈS CALME", 0, false]]);
  });
  it("une ligne par créateur, et ceux dont le journal est vide à part", () => {
    const t = texteSuivi(l, jour);
    expect(t).toContain("- LÉA EXEMPLE · point prévu le 15/01, pas fait · chez lui : « Envoyer ta preview » (pour aujourd'hui) · aucune collab en cours · dernier échange noté le 20/12 (appel, 31 j)");
    expect(t).toContain("chez nous : « Relancer Nova » (2 j de retard)");
    expect(t).toMatch(/Un mot possible.*\n- SAMI NEUF · son post Instagram/);
    expect(t).toMatch(/Journal vide.*\n- SAMI NEUF/);
    expect(t).not.toContain("Plus tard");
  });
});
