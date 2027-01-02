import { describe, expect, it } from "vitest";
import { lireRdv } from "./rdv.ts";
import { heuresProposees, joursLibres, type LignePlanning, noteHeures, pasLibre, texteHeuresLibres } from "./visioLibre.ts";

// Samedi 2 janvier 2027, 10 h à Paris. Noms inventés.
const NOW = new Date("2027-01-02T09:00:00Z");
const SEMAINE = [1, 2, 3, 4, 5, 6].map((jour) => ({ jour, debut: "10:00", fin: "22:00" }));
const c = lireRdv({ actif: true, duree: 30, delaiHeures: 96, horizonJours: 14, plages: SEMAINE });
const ev = (date: string, time: string, title: string, o: Partial<LignePlanning> = {}): LignePlanning => ({ date, time, title, type: "call", interne: false, source: "agency", who: null, description: null, ...o });
const AGENDA = [
  ev("2027-01-04", "16:30", "Visio Orli (Paul Renard)"),
  ev("2027-01-08", "14:00", "Visio Kora × Zélie"),
  ev("2027-01-09", "14:00", "Annulé : séance photo de Zélie", { type: "event", who: "ZÉLIE TEST" }),
];
const mail = (texte: string, o: { objet?: string; qui?: string[] } = {}) => ({ objet: o.objet ?? "Notre visio", texte, qui: o.qui ?? ["agathe@solvi.fr"] });
const note = (texte: string, o: { objet?: string; qui?: string[] } = {}) => noteHeures(c, AGENDA, mail(texte, o), NOW);

describe("pasLibre", () => {
  const dit = (jour: string, heure: string, titre = "Visio Agathe (Solvi)", qui: string[] = []) => pasLibre(c, AGENDA, { jour, heure }, { titre, qui });
  it("jamais pendant l'entraînement, même quand l'appel commence avant et déborde dessus", () => {
    expect(dit("2027-01-11", "18:00")).toBe("« Entraînement », de 18 h à 20 h");
    expect(dit("2027-01-11", "17:15")).toContain("Entraînement");
    expect(dit("2027-01-11", "17:00")).toBe("");
    expect(dit("2027-01-11", "20:00")).toBe("");
  });
  it("jamais à moins d'une heure d'une autre visio", () => {
    expect(dit("2027-01-04", "17:00")).toBe("moins d'une heure entre les deux avec « Visio Orli (Paul Renard) », à 16 h 30");
    expect(dit("2027-01-04", "15:45")).toContain("Visio Orli");
    expect(dit("2027-01-04", "15:30")).toBe("");
  });
  it("le même rendez-vous, déjà au Planning à cette heure, a été accepté : rien à dire", () => {
    expect(dit("2027-01-08", "14:00", "Re: Reel Kora en janvier")).toBe("");
    expect(dit("2027-01-04", "16:30", "Notre échange", ["paul.renard@orli.com"])).toBe("");
    expect(pasLibre(c, [ev("2027-01-05", "18:00", "Appel Lou Test")], { jour: "2027-01-05", heure: "18:00" }, { titre: "Notre appel", qui: ["Lou Test"] })).toBe("");
  });
  it("un évènement annulé ou celui d'un créateur ne prend pas l'heure de Marc", () => expect(dit("2027-01-09", "14:00")).toBe(""));
  it("férié, jour ou heure fermés à la main", () => {
    const f = { ...c, fermes: ["2027-01-12", "2027-01-13T15:00"] };
    const a = (jour: string, heure: string) => pasLibre(f, [], { jour, heure }, { titre: "Solvi" });
    expect(a("2027-03-29", "15:00")).toBe("jour férié, lundi de Pâques");
    expect(a("2027-01-12", "15:00")).toBe("jour fermé dans ses créneaux");
    expect(a("2027-01-13", "15:30")).toBe("heure fermée dans ses créneaux");
    expect(a("2027-01-13", "16:00")).toBe("");
  });
  it("sans heure lisible, rien", () => expect(dit("2027-01-04", "—")).toBe(""));
});

describe("les heures libres", () => {
  it("une par heure, sans l'entraînement ni les visios prises, après le délai", () => {
    const j = joursLibres(c, NOW, AGENDA);
    expect(j[0]).toEqual({ jour: "2027-01-06", heures: ["10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "20:00", "21:00"] });
    expect(j.find((x) => x.jour === "2027-01-08")!.heures).not.toContain("14:00");
    expect(j.flatMap((x) => x.heures).some((h) => h >= "17:01" && h < "20:00")).toBe(false);
    expect(j.some((x) => x.jour === "2027-01-10")).toBe(false); // dimanche
  });
  it("la période demandée, sinon les premières ensuite", () => {
    const t = texteHeuresLibres(c, NOW, AGENDA, "2027-01-02", "2027-01-07").join("\n");
    expect(t).toContain("jamais pendant « Entraînement » (18 h à 20 h), ni sur un autre rendez-vous, pas avant 4 jour(s)");
    expect(t).toContain("- mercredi 6 janvier : 10 h, 11 h, 12 h, 13 h, 14 h, 15 h, 16 h, 17 h, 20 h, 21 h\n- jeudi 7 janvier : 10 h");
    expect(t).not.toContain("vendredi 8");
    const lundi = texteHeuresLibres(c, NOW, AGENDA, "2027-01-04", "2027-01-04").join("\n");
    expect(lundi).toContain("Rien de libre dans cette période. Les premières ensuite :\n- mercredi 6 janvier");
    expect(lundi.match(/^- /gm)).toHaveLength(3);
  });
  it("aucune plage ouverte : il le dit, sans planter", () => {
    expect(texteHeuresLibres(lireRdv({ plages: [] }), NOW, [], "2027-01-02", "2027-01-09").join("\n")).toContain("Aucune dans les 14 prochains jours : demande à Marc.");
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
  it("deux créneaux proposés, un seul gêne : un seul est cité", () => {
    const n = note("Je vous propose une visio mardi 5 janvier à 15 h ou mercredi 6 janvier à 19 h.");
    expect(n).toContain("mercredi 6 janvier à 19 h");
    expect(n).not.toContain("mardi 5");
  });
  it.each([
    "Je vous propose une visio jeudi 7 janvier à 15 h.",
    "Je vous confirme notre visio Kora de vendredi 8 janvier à 14 h.",
    "La vidéo sera publiée le 12 janvier à 18 h.",
    "Léa sera en tournage mardi 12 janvier à 18 h.",
    "Notre visio du 15 décembre à 18 h était top, voici le devis.",
    "Je ne suis pas disponible lundi à 18 h pour un appel.",
    "Bonjour, je vous présente Zélie, qui parle de sport et de cuisine.",
  ])("rien à dire : %s", (texte) => expect(note(texte, { qui: ["agathe@kora.fr"] })).toBe(""));
  it("un mail sans heure ne demande aucune lecture", () => {
    expect(heuresProposees(mail("On se fait une visio la semaine prochaine ?"), NOW)).toEqual([]);
    expect(heuresProposees(mail("Une visio jeudi 7 janvier à 15 h ?"), NOW)).toEqual([{ jour: "2027-01-07", heure: "15:00" }]);
  });
  it("plus rien de libre : il demande une heure à Marc", () => {
    expect(noteHeures(lireRdv({ plages: [] }), [], mail("Une visio jeudi 7 janvier à 19 h ?"), NOW)).toContain("Demande lui une heure avant de lui montrer le mail");
  });
});
