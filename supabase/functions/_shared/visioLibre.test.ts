import { describe, expect, it } from "vitest";
import { basculerHeure, basculerJour, lireRdv, occupeDepuisApp } from "./rdv.ts";
import { horizonPour, joursLibres, type LignePlanning, type MailHeures, noteHeures, pasLibre, rdvDeMarc, texteHeuresLibres } from "./visioLibre.ts";

// Samedi 2 janvier 2027, 10 h à Paris. Noms inventés.
const NOW = new Date("2027-01-02T09:00:00Z");
const SEMAINE = [1, 2, 3, 4, 5, 6].map((jour) => ({ jour, debut: "10:00", fin: "22:00" }));
const c = lireRdv({ actif: true, duree: 30, delaiHeures: 96, horizonJours: 14, plages: SEMAINE });
const ev = (date: string, time: string, title: string, o: Partial<LignePlanning> = {}): LignePlanning => ({ date, time, title, type: "call", interne: false, source: "agency", who: null, description: null, ...o });
const AGENDA = [
  ev("2027-01-04", "16:30", "Visio Orli (Paul Renard)"),
  ev("2027-01-06", "17:00", "Visio Solvi"),
  ev("2027-01-08", "14:00", "Visio Kora × Zélie"),
  ev("2027-01-09", "14:00", "Annulé : séance photo de Zélie", { type: "event", who: "ZÉLIE TEST" }),
];
const OCCUPE = occupeDepuisApp(AGENDA);
const CREATEURS = ["ZÉLIE TEST", "ZOÉ TEST"];
const mail = (texte: string, o: Partial<MailHeures> = {}): MailHeures => ({ objet: "Notre visio", texte, qui: ["agathe@lumio.fr"], createurs: CREATEURS, ...o });
const note = (texte: string, o: Partial<MailHeures> = {}, lignes = AGENDA) => noteHeures(c, { lignes, occupe: occupeDepuisApp(lignes) }, mail(texte, o), NOW);

describe("pasLibre, pour un rendez-vous posé ou déplacé", () => {
  const dit = (jour: string, heure: string, o: { duree?: number; agenda?: LignePlanning[] } = {}) => pasLibre(c, o.agenda ?? AGENDA, { jour, heure, duree: o.duree });
  it("jamais pendant l'entraînement, même quand l'appel commence avant et déborde dessus", () => {
    expect(dit("2027-01-11", "18:00")).toBe("« Entraînement », de 18 h à 20 h");
    expect(dit("2027-01-11", "17:15")).toContain("Entraînement");
    expect(dit("2027-01-11", "17:00")).toBe("");
    expect(dit("2027-01-11", "20:00")).toBe("");
    expect(dit("2027-01-11", "16:30", { duree: 120 })).toContain("Entraînement");
  });
  it("jamais à moins d'une heure d'une autre visio, ni pendant une longue", () => {
    expect(dit("2027-01-04", "17:00")).toBe("moins d'une heure entre les deux avec « Visio Orli (Paul Renard) », à 16 h 30");
    expect(dit("2027-01-04", "15:45")).toContain("Visio Orli");
    expect(dit("2027-01-04", "15:30")).toBe("");
    expect(dit("2027-01-04", "14:45", { duree: 120 })).toBe("l'appel déborde sur « Visio Orli (Paul Renard) », à 16 h 30");
    const longue = [ev("2027-01-07", "14:00", "Réunion Tika", { type: "reunion", duree: 180 })];
    expect(dit("2027-01-07", "16:00", { agenda: longue })).toBe("« Réunion Tika » dure jusqu'à 17 h");
    expect(dit("2027-01-07", "17:00", { agenda: longue })).toBe("");
  });
  it("seuls ses appels le gênent : ni une annulation, ni un rappel, ni la journée d'un créateur", () => {
    expect(dit("2027-01-09", "14:00")).toBe("");
    for (const e of [
      ev("2027-01-12", "15:00", "Appel avec ma comptable", { source: "creator", who: "ZOÉ TEST" }),
      ev("2027-01-12", "15:00", "Appel Nova à préparer", { interne: true }),
      ev("2027-01-12", "15:00", "Tâche : rappeler Nova"),
      ev("2027-01-12", "15:00", "Publication Zoé × Nova", { type: "collab" }),
      ev("2027-01-12", "15:00", "Match de Zoé à Bercy", { who: "ZOÉ TEST" }), // « call » faute de mieux
    ]) expect(dit("2027-01-12", "15:30", { agenda: [e] }), String(e.title)).toBe("");
    expect(rdvDeMarc(ev("2027-01-12", "15:00", "Paul Renard, Orli"))).toBe(true);
    expect(rdvDeMarc(ev("2027-01-12", "15:00", "Visio Orli × Zoé", { who: "ZOÉ TEST" }))).toBe(true);
  });
  it("férié, jour ou heure fermés à la main ; une heure ouverte à la main passe devant", () => {
    const f = { ...c, fermes: ["2027-01-12", "2027-01-13T15:00"] };
    const a = (jour: string, heure: string, reglage = f) => pasLibre(reglage, [], { jour, heure });
    expect(a("2027-03-29", "15:00")).toBe("jour férié, lundi de Pâques");
    expect(a("2027-01-12", "15:00")).toBe("jour fermé dans ses créneaux");
    expect(a("2027-01-13", "15:30")).toBe("heure fermée dans ses créneaux");
    expect(a("2027-01-13", "16:00")).toBe("");
    const ouvert = basculerHeure(basculerJour(c, NOW, "2027-01-12", false), NOW, "2027-01-12", "15:00", true);
    expect(joursLibres(ouvert, NOW, []).find((x) => x.jour === "2027-01-12")?.heures).toEqual(["15:00"]);
    expect(a("2027-01-12", "15:00", ouvert)).toBe("");
    expect(a("2027-01-12", "16:00", ouvert)).toBe("jour fermé dans ses créneaux");
  });
  it("sans heure lisible, rien", () => expect(dit("2027-01-04", "—")).toBe(""));
});

describe("les heures libres", () => {
  it("une par heure, sans l'entraînement ni les visios prises, après le délai", () => {
    const j = joursLibres(c, NOW, OCCUPE);
    expect(j[0]).toEqual({ jour: "2027-01-06", heures: ["10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "20:00", "21:00"] });
    expect(j.find((x) => x.jour === "2027-01-08")!.heures).not.toContain("14:00");
    expect(j.flatMap((x) => x.heures).some((h) => h >= "17:01" && h < "20:00")).toBe(false);
    expect(j.some((x) => x.jour === "2027-01-10")).toBe(false); // dimanche
  });
  it("une heure donnée comme libre ne fait jamais d'alerte ensuite (30 agendas au hasard)", () => {
    let n = 7;
    const hasard = (max: number) => (n = (n * 48_271) % 2_147_483_647) % max;
    for (let i = 0; i < 30; i++) {
      const agenda = Array.from({ length: hasard(25) }, (_, k) => ev(`2027-01-${String(3 + hasard(14)).padStart(2, "0")}`, `${10 + hasard(12)}:${["00", "15", "30", "45"][hasard(4)]}`, `Visio ${k}`, { type: hasard(4) ? "call" : "collab" }));
      const reglage = { ...c, fermes: [`2027-01-${String(6 + hasard(10)).padStart(2, "0")}`, `2027-01-0${6 + hasard(4)}T15:00`], ouverts: [`2027-01-${String(6 + hasard(10)).padStart(2, "0")}T16:00`] };
      for (const x of joursLibres(reglage, NOW, occupeDepuisApp(agenda))) for (const heure of x.heures) expect(pasLibre(reglage, agenda, { jour: x.jour, heure }), `${i} ${x.jour} ${heure}`).toBe("");
    }
  });
  it("la période demandée, sinon les premières après elle", () => {
    const t = texteHeuresLibres(c, NOW, OCCUPE, "2027-01-02", "2027-01-07").join("\n");
    expect(t).toContain("jamais pendant « Entraînement » (18 h à 20 h), ni sur un autre rendez-vous, pas avant 4 jour(s)");
    expect(t).toContain("- mercredi 6 janvier : 10 h, 11 h, 12 h, 13 h, 14 h, 15 h, 16 h, 20 h, 21 h\n- jeudi 7 janvier : 10 h");
    expect(t).not.toContain("vendredi 8");
    const lundi = texteHeuresLibres(c, NOW, OCCUPE, "2027-01-04", "2027-01-04").join("\n");
    expect(lundi).toContain("Rien de libre dans cette période. Les premières ensuite :\n- mercredi 6 janvier");
    expect(lundi.match(/^- /gm)).toHaveLength(3);
  });
  it("plus loin que les deux semaines de la page de réservation : calculé aussi", () => {
    expect(horizonPour(c, NOW, "2027-01-07")).toBe(14);
    expect(horizonPour(c, NOW, "2027-12-01")).toBe(121);
    const t = texteHeuresLibres(c, NOW, [], "2027-02-08", "2027-02-12").join("\n");
    expect(t).toContain("- lundi 8 février : 10 h");
    expect(t.match(/^- /gm)).toHaveLength(5);
    expect(t).not.toMatch(/Rien de libre|janvier/);
    const long = texteHeuresLibres(c, NOW, [], "2027-01-02", "2027-02-12").join("\n");
    expect(long.match(/^- /gm)).toHaveLength(14);
    expect(long).toMatch(/\(\d+ autres jours libres ensuite, jusqu'au vendredi 12 février\.\)/);
  });
  it("aucune plage ouverte, ou une période trop loin : il le dit, sans planter", () => {
    expect(texteHeuresLibres(lireRdv({ plages: [] }), NOW, [], "2027-01-02", "2027-01-09").join("\n")).toContain("demande à Marc");
    expect(texteHeuresLibres(c, NOW, [], "2027-09-01", "2027-09-07").join("\n")).toContain("demande à Marc");
  });
});

describe("un brouillon de mail", () => {
  it("le cas du 31 décembre : une visio reproposée à 18 h, avec deux heures libres à la place", () => {
    const n = note("Bonjour Agathe,\n\nPetit imprévu de mon côté : est-ce qu'on peut décaler notre visio de lundi 4 janvier à 18 h ?\n\nBelle journée, Marc");
    expect(n).toContain("⚠ Marc n'est pas libre lundi 4 janvier à 18 h (« Entraînement », de 18 h à 20 h).");
    expect(n).toContain("Libre : mercredi 6 janvier à 14 h, jeudi 7 janvier à 14 h.");
  });
  it("et celui du 1er janvier : 17 h 15, entre une visio à 16 h 30 et l'entraînement", () => {
    expect(note("On peut passer notre visio de lundi 4 janvier à 17h15 ?")).toContain("lundi 4 janvier à 17 h 15 (« Entraînement »");
  });
  it("plusieurs heures le même jour, une liste, une fourchette : chacune est regardée", () => {
    expect(note("Je suis disponible mardi 5 janvier à 11h, 15h ou 18h pour une visio.")).toContain("pas libre mardi 5 janvier à 18 h (");
    expect(note("Voici mes disponibilités pour la visio :\n- mardi 5 janvier : 10h, 15h\n- jeudi 7 janvier : 11h\n- vendredi 8 janvier : 14h", { objet: "Lumio × Zoé" })).toContain("vendredi 8 janvier à 14 h (moins d'une heure entre les deux avec « Visio Kora × Zélie »");
    const n = note("Je suis libre pour un appel mardi 5 janvier entre 14 h et 20 h.");
    expect(n).toContain("mardi 5 janvier à 18 h (« Entraînement », de 18 h à 20 h) ; mardi 5 janvier à 19 h (");
    expect(n).not.toMatch(/à 1[4567] h \(/);
    expect(note("Je suis libre pour un appel mardi 5 janvier entre 14 h et 18 h.")).toBe("");
  });
  it("le même créateur pour une autre marque n'est pas le même rendez-vous", () => {
    expect(note("Je vous propose une visio vendredi 8 janvier à 14h30.", { objet: "Zélie × Lumio : notre visio" })).toContain("avec « Visio Kora × Zélie », à 14 h");
    expect(note("Je vous propose une visio vendredi 8 janvier à 14 h.", { objet: "Zélie × Lumio : notre visio" })).toContain("Visio Kora × Zélie");
  });
  it("le rendez-vous du mail, déplacé : plus à son ancienne heure, mais toujours pas sur un autre ni sur l'entraînement", () => {
    const solvi = { qui: ["agathe@solvi.fr"] };
    expect(note("Peut-on passer notre visio à mercredi 6 janvier à 17h30 ?", solvi)).toContain("Entraînement");
    expect(note("Peut-on passer notre visio à mercredi 6 janvier à 16h30 ?", solvi)).toBe("");
    const deux = [ev("2027-01-07", "15:00", "Visio Solvi"), ev("2027-01-07", "16:30", "Visio Orli")];
    expect(note("On décale notre visio à jeudi 7 janvier à 15h45 ?", solvi, deux)).toContain("avec « Visio Orli », à 16 h 30");
  });
  it.each([
    ["une heure libre", "Je vous propose une visio jeudi 7 janvier à 15 h.", {}],
    ["une heure déjà acceptée, reconnue à la marque", "Je vous confirme notre visio de vendredi 8 janvier à 14 h.", { qui: ["agathe@kora.fr"] }],
    ["ou au nom de la personne", "Je vous confirme notre visio de lundi 4 janvier à 16 h 30.", { qui: ["paul.renard@gmail.com"] }],
    ["une heure refusée, une autre proposée", "Je ne peux pas mardi 5 janvier à 18 h pour la visio. Est-ce que mercredi 6 janvier à 15 h vous irait ?", {}],
    ["le refus après l'heure", "Mardi 5 janvier à 18 h n'est pas possible pour moi pour l'appel, je vous propose 15 h.", {}],
    ["pas libre", "Je ne serai pas libre mardi 5 janvier à 18 h pour l'appel.", {}],
    ["en anglais", "Unfortunately I can't make the call on Tuesday at 6 pm, how about Wednesday at 3 pm?", {}],
    ["une publication", "La vidéo sera publiée le 12 janvier à 18 h.", {}],
    ["un tournage", "Léa sera en tournage mardi 12 janvier à 18 h.", {}],
    ["une date passée", "Notre visio du 15 décembre à 18 h était top, voici le devis.", {}],
    ["aucune date", "Bonjour, je vous présente Zélie, qui parle de sport et de cuisine.", {}],
  ] as [string, string, Partial<MailHeures>][])("rien à dire : %s", (_nom, texte, o) => expect(note(texte, o)).toBe(""));
  it("l'appel d'un créateur avec Marc, confirmé à l'heure du Planning", () => {
    const agenda = [ev("2027-01-05", "18:00", "Appel Zoé Test", { who: "ZOÉ TEST" })];
    expect(note("On se cale bien notre appel mardi 5 janvier à 18 h ?", { qui: ["zoe@exemple.test", "ZOÉ TEST"], createurs: ["ZÉLIE TEST"] }, agenda)).toBe("");
  });
  it("beaucoup d'heures : trois citées, les autres comptées", () => {
    const n = note("Je te propose une visio : mardi 5 janvier à 18h ou 19h, mercredi 6 janvier à 18h ou 19h, jeudi 7 janvier à 18h.");
    expect(n.match(/Entraînement/g)).toHaveLength(3);
    expect(n).toContain("ni à 2 autre(s) heure(s) de ce mail");
  });
  it("plus rien de libre : il demande une heure à Marc", () => {
    expect(noteHeures(lireRdv({ plages: [] }), { lignes: [], occupe: [] }, mail("Une visio jeudi 7 janvier à 19 h ?"), NOW)).toContain("Demande lui une heure avant de lui montrer le mail");
  });
});
