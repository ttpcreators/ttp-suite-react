import { describe, expect, it } from "vitest";
import type { JournalEntry } from "./creatorTracking";
import { alertesCreateur, duDepuis, finDeContrat, ligneReversement, nomsInactifs, ouOnEnEst, signalCollabs } from "./suiviCreateur";

// Fausses données : aucun vrai créateur, aucune vraie marque.
const collab = (id: string, creator: string, step: number, status: string, updated_at: string, extra: Record<string, unknown> = {}) => ({
  id, brand: `Marque ${id}`, creator, step, status, updated_at, created_at: updated_at, ...extra,
});

describe("signalCollabs : ce que l'alerte « aucune collab » lit des collabs d'un créateur", () => {
  it("compte ses collabs en cours et donne le jour de la dernière", () => {
    const collabs = [
      collab("1", "Créatrice A", 4, "active", "2026-12-10T09:00:00Z"),
      collab("2", "créatrice a", 11, "active", "2026-08-02T09:00:00Z"), // finie (étape 11), nom en minuscules
      collab("3", "Créateur B", 2, "active", "2026-12-20T09:00:00Z"), // un autre créateur
    ];
    expect(signalCollabs(collabs, "Créatrice A")).toEqual({ enCours: 1, derniere: "2026-12-10" });
  });
  it("une collab perdue n'est pas une collab : elle ne repousse pas la date de la dernière", () => {
    const collabs = [
      collab("1", "Créatrice A", 11, "active", "2026-07-15T09:00:00Z"),
      collab("2", "Créatrice A", 1, "perdue", "2026-12-01T09:00:00Z"),
    ];
    expect(signalCollabs(collabs, "Créatrice A")).toEqual({ enCours: 0, derniere: "2026-07-15" });
  });
  it("aucune collab à son nom : zéro en cours, pas de date ; collabs pas encore lues : rien", () => {
    expect(signalCollabs([collab("3", "Créateur B", 2, "active", "2026-12-20T09:00:00Z")], "Créatrice A")).toEqual({ enCours: 0, derniere: null });
    expect(signalCollabs(null, "Créatrice A")).toBeUndefined();
  });
  it("date une collab par son arrivée sur l'étape courante (historique), pas par sa dernière modification", () => {
    // La base remet updated_at à maintenant à chaque écriture de la ligne, et les relevés Instagram,
    // TikTok et YouTube la réécrivent deux fois par jour : seul l'historique dit quand elle a bougé.
    const collabs = [collab("1", "Créatrice A", 11, "gagnee", "2026-12-23T05:20:00Z", { created_at: "2026-06-01T09:00:00Z" })];
    const debut = { collab_id: "1", step: 1, reached_at: "2026-06-01T09:00:00Z" };
    const fin = { collab_id: "1", step: 11, reached_at: "2026-08-10T09:00:00Z" };
    expect(signalCollabs(collabs, "Créatrice A", { "1": [debut, fin] })).toEqual({ enCours: 0, derniere: "2026-08-10" });
    // Historique absent, ou sans l'étape courante : la dernière modification, comme la page Collabs.
    expect(signalCollabs(collabs, "Créatrice A")).toEqual({ enCours: 0, derniere: "2026-12-23" });
    expect(signalCollabs(collabs, "Créatrice A", { "1": [debut] })).toEqual({ enCours: 0, derniere: "2026-12-23" });
  });
  it("une collab revenue sur une étape déjà passée se date par son dernier passage", () => {
    const collabs = [collab("1", "Créatrice A", 5, "active", "2026-12-23T05:20:00Z")];
    const etapes = {
      "1": [
        { collab_id: "1", step: 5, reached_at: "2026-09-01T09:00:00Z" },
        { collab_id: "1", step: 6, reached_at: "2026-09-20T09:00:00Z" },
        { collab_id: "1", step: 5, reached_at: "2026-10-05T09:00:00Z" },
      ],
    };
    expect(signalCollabs(collabs, "Créatrice A", etapes)).toEqual({ enCours: 1, derniere: "2026-10-05" });
  });
});

describe("nomsInactifs : les créateurs sortis du roster", () => {
  it("garde le nom (en minuscules) des fiches au statut « inactif », et seulement elles", () => {
    const roster = [
      { name: "Créatrice A", status: "inactif" },
      { name: "Créateur B", status: "actif" },
      { name: " Créatrice C ", status: " Inactif " },
      { name: "Créateur D", status: "pause" },
      { name: "Créatrice E", status: null },
      { name: "", status: "inactif" },
    ];
    expect([...nomsInactifs(roster)].sort()).toEqual(["créatrice a", "créatrice c"]);
    expect(nomsInactifs(null).size).toBe(0);
  });
});

describe("duDepuis : depuis quand l'agence lui doit de l'argent", () => {
  const ligne = (id: string, paidOn: string, state: "reverse" | "partiel" | "a_reverser") => ({ id, brand: "Marque", ref: `F-${id}`, paidOn, collabId: null, du: 400, covered: state === "reverse" ? 400 : 0, state });

  it("le jour où la marque a payé la plus ancienne facture pas encore versée en entier", () => {
    const row = { reste: 800, lines: [ligne("3", "2026-12-01", "a_reverser"), ligne("2", "2026-11-10", "partiel"), ligne("1", "2026-09-05", "reverse")] };
    expect(duDepuis(row)).toBe("2026-11-10");
  });
  it("rien à verser (tout est versé, ou un écart d'arrondi) : pas de date", () => {
    expect(duDepuis({ reste: 0, lines: [ligne("1", "2026-09-05", "reverse")] })).toBeNull();
    expect(duDepuis({ reste: 0.3, lines: [ligne("1", "2026-09-05", "partiel")] })).toBeNull(); // sous la tolérance de 0,50 €
    expect(duDepuis(undefined)).toBeNull();
  });
  it("ligneReversement retrouve le créateur par son nom ou par une graphie de ses virements", () => {
    const rows = [{ creator: "Créatrice A", keys: ["creatrice a"] }, { creator: "Créateur B", keys: [] }];
    expect(ligneReversement(rows, "créatrice a")?.creator).toBe("Créatrice A");
    expect(ligneReversement(rows, "Creatrice A")?.creator).toBe("Créatrice A");
    expect(ligneReversement(rows, "Créatrice C")).toBeUndefined();
  });
});

describe("ouOnEnEst : le résumé en haut de la fiche", () => {
  const TODAY = "2026-12-23";
  const ligne = (lignes: ReturnType<typeof ouOnEnEst>, cle: string) => lignes.find((l) => l.cle === cle);

  it("collabs en cours : l'étape à venir, qui doit la faire, depuis quand ; celle en retard d'abord", () => {
    const lignes = ouOnEnEst({
      today: TODAY,
      collabs: [
        collab("Delta", "Créatrice A", 1, "active", "2026-12-22T09:00:00Z"), // brief à transmettre par l'agence (2 j) : 1 jour, à l'heure
        collab("Alpha", "Créatrice A", 4, "active", "2026-12-01T09:00:00Z"), // validation par la marque (3 j) : en retard
        collab("Iota", "Créatrice A", 11, "active", "2026-08-01T09:00:00Z"), // finie
      ],
      // L'historique des étapes dit quand l'étape courante a été atteinte (sinon : updated_at).
      etapes: { Alpha: [{ collab_id: "Alpha", step: 4, reached_at: "2026-12-14T09:00:00Z" }] },
    });
    expect(ligne(lignes, "collabs")).toEqual({
      cle: "collabs",
      libelle: "Collabs",
      texte: "2 en cours",
      points: [
        { texte: "Marque Alpha", note: "Validation marque, à faire par la marque", delai: "depuis 9 j", retard: true },
        { texte: "Marque Delta", note: "Brief transmis, à faire par l'agence", delai: "hier" },
      ],
    });
  });
  it("plus de trois collabs en cours : trois détaillées, les autres comptées", () => {
    const cinq = ["1", "2", "3", "4", "5"].map((id) => collab(id, "Créatrice A", 2, "active", `2026-12-2${id}T09:00:00Z`));
    const l = ligne(ouOnEnEst({ today: TODAY, collabs: cinq }), "collabs");
    expect(l?.texte).toBe("5 en cours");
    expect(l?.points).toHaveLength(3);
    expect(l?.reste).toBe(2);
  });
  it("aucune collab en cours : dit en gris, avec le jour de la dernière s'il y en a eu une", () => {
    const finie = [collab("Iota", "Créatrice A", 11, "active", "2026-08-01T09:00:00Z")];
    expect(ligne(ouOnEnEst({ today: TODAY, collabs: finie }), "collabs")).toEqual({ cle: "collabs", libelle: "Collabs", texte: "Aucune en cours", note: "la dernière date du 1 août", vide: true });
    expect(ligne(ouOnEnEst({ today: TODAY, collabs: [] }), "collabs")).toEqual({ cle: "collabs", libelle: "Collabs", texte: "Aucune pour le moment", vide: true });
  });
  it("aucune collab en cours : le jour de la dernière vient de l'historique, même si un relevé a touché la ligne ce matin", () => {
    const finie = [collab("Iota", "Créatrice A", 11, "gagnee", "2026-12-23T05:20:00Z", { created_at: "2026-06-01T09:00:00Z" })];
    const etapes = { Iota: [{ collab_id: "Iota", step: 11, reached_at: "2026-08-10T09:00:00Z" }] };
    expect(ligne(ouOnEnEst({ today: TODAY, collabs: finie, etapes }), "collabs")).toEqual({ cle: "collabs", libelle: "Collabs", texte: "Aucune en cours", note: "la dernière date du 10 août", vide: true });
  });
  it("ce que l'agence lui doit : le montant et le jour où la marque a payé ; en rouge après 30 jours", () => {
    // Les montants sortent de formatEuro (espaces insécables) : comparés avec des espaces simples.
    const argent = (reste: number, depuis: string | null) => {
      const l = ligne(ouOnEnEst({ today: TODAY, argent: { reste, depuis } }), "argent");
      return l && { ...l, texte: l.texte.replace(/\s/g, " ") };
    };
    expect(argent(1240, "2026-11-10")).toEqual({ cle: "argent", libelle: "À lui verser", texte: "1 240 €", note: "la marque a payé le 10 nov.", delai: "il y a 43 j", retard: true });
    expect(argent(380.5, "2026-12-12")).toEqual({ cle: "argent", libelle: "À lui verser", texte: "380,50 €", note: "la marque a payé le 12 déc.", delai: "il y a 11 j" });
    expect(argent(500, "2026-11-23")).toEqual({ cle: "argent", libelle: "À lui verser", texte: "500 €", note: "la marque a payé le 23 nov.", delai: "il y a 30 j" }); // 30 jours pile : pas encore en retard
    expect(argent(500, null)).toEqual({ cle: "argent", libelle: "À lui verser", texte: "500 €" });
  });
  it("rien à lui verser, ou montants réservés aux fondateurs : pas de ligne", () => {
    expect(ligne(ouOnEnEst({ today: TODAY, argent: { reste: 0, depuis: null } }), "argent")).toBeUndefined();
    expect(ligne(ouOnEnEst({ today: TODAY, argent: null }), "argent")).toBeUndefined();
  });
  it("fin de contrat : dite quand elle est à 60 jours ou moins, en rouge une fois passée", () => {
    const contrat = (finContrat: string | null) => ligne(ouOnEnEst({ today: TODAY, finContrat }), "contrat");
    expect(contrat("2027-01-15")).toEqual({ cle: "contrat", libelle: "Contrat", texte: "Se termine le 15 janv. 2027", delai: "dans 23 j" });
    expect(contrat("2026-12-23")).toEqual({ cle: "contrat", libelle: "Contrat", texte: "Se termine aujourd'hui" });
    expect(contrat("2026-12-01")).toEqual({ cle: "contrat", libelle: "Contrat", texte: "Terminé le 1 déc.", delai: "depuis 22 j", retard: true });
    expect(contrat("2027-02-21")).toEqual({ cle: "contrat", libelle: "Contrat", texte: "Se termine le 21 févr. 2027", delai: "dans 60 j" });
    expect(contrat("2027-02-22")).toBeUndefined(); // 61 jours : trop loin pour le résumé
    expect(contrat(null)).toBeUndefined();
  });
  const note = (date: string, extra: Partial<JournalEntry> = {}): JournalEntry => ({ id: date, date, type: "appel", resume: "", decisions: "", actions: "", prochainPoint: "", ...extra });

  it("dernier échange : son type, son jour, il y a combien de temps, et son résumé", () => {
    const journal = [note("2026-11-02", { type: "reunion", resume: "Bilan du trimestre." }), note("2026-12-12", { resume: "Veut ralentir en janvier.\nPartante pour une collab sport." })];
    expect(ligne(ouOnEnEst({ today: TODAY, journal }), "echange")).toEqual({
      cle: "echange", libelle: "Dernier échange", texte: "Appel du 12 déc.", delai: "il y a 11 j", note: "Veut ralentir en janvier. Partante pour une collab sport.",
    });
  });
  it("dernier échange : un long résumé est coupé sur un mot", () => {
    const long = "Elle veut revoir sa ligne éditoriale avant la rentrée, tester deux formats longs sur YouTube, garder un seul partenariat beauté par mois et reparler de son tarif au printemps prochain.";
    const l = ligne(ouOnEnEst({ today: TODAY, journal: [note("2026-12-20", { resume: long })] }), "echange");
    expect(l?.note?.endsWith("…")).toBe(true);
    expect(l?.note?.length).toBeLessThanOrEqual(141);
    expect(long.startsWith(l!.note!.slice(0, -1).trimEnd())).toBe(true);
  });
  it("plus de 30 jours sans échange noté et aucun point prévu : le délai passe en rouge", () => {
    expect(ligne(ouOnEnEst({ today: TODAY, journal: [note("2026-11-19")] }), "echange")).toEqual({ cle: "echange", libelle: "Dernier échange", texte: "Appel du 19 nov.", delai: "il y a 34 j", retard: true });
    // Un point à venir : on sait quand on se reparle, rien en rouge.
    expect(ligne(ouOnEnEst({ today: TODAY, journal: [note("2026-11-19", { prochainPoint: "2027-01-05" })] }), "echange")).toEqual({ cle: "echange", libelle: "Dernier échange", texte: "Appel du 19 nov.", delai: "il y a 34 j" });
  });
  it("journal vide : dit en gris, sans prochain point", () => {
    const lignes = ouOnEnEst({ today: TODAY, journal: [] });
    expect(ligne(lignes, "echange")).toEqual({ cle: "echange", libelle: "Dernier échange", texte: "Aucun échange noté", vide: true });
    expect(ligne(lignes, "point")).toBeUndefined();
    expect(ligne(ouOnEnEst({ today: TODAY }), "echange")).toBeUndefined(); // journal pas encore lu
  });
  it("prochain point : à venir, aujourd'hui, ou prévu et pas encore noté (en rouge)", () => {
    const point = (prochainPoint: string) => ligne(ouOnEnEst({ today: TODAY, journal: [note("2026-12-01", { prochainPoint })] }), "point");
    expect(point("2027-01-05")).toEqual({ cle: "point", libelle: "Prochain point", texte: "5 janv. 2027", delai: "dans 13 j" });
    expect(point("2026-12-24")).toEqual({ cle: "point", libelle: "Prochain point", texte: "24 déc.", delai: "demain" });
    expect(point("2026-12-23")).toEqual({ cle: "point", libelle: "Prochain point", texte: "Aujourd'hui" });
    expect(point("2026-12-20")).toEqual({ cle: "point", libelle: "Prochain point", texte: "Prévu le 20 déc., pas encore noté", delai: "3 j de retard", retard: true });
    expect(point("")).toBeUndefined();
  });
  it("créateur sorti du roster : le dernier échange est dit sans rouge, un point resté en attente n'est plus rappelé", () => {
    const journal = [note("2026-05-10", { prochainPoint: "2026-07-01" })];
    const sorti = ouOnEnEst({ today: TODAY, journal, inactif: true });
    expect(ligne(sorti, "echange")).toEqual({ cle: "echange", libelle: "Dernier échange", texte: "Appel du 10 mai", delai: "il y a 227 j" });
    expect(ligne(sorti, "point")).toBeUndefined();
    // Le même journal pour un créateur au roster : les deux lignes sont en rouge.
    const auRoster = ouOnEnEst({ today: TODAY, journal });
    expect(ligne(auRoster, "echange")).toEqual({ cle: "echange", libelle: "Dernier échange", texte: "Appel du 10 mai", delai: "il y a 227 j", retard: true });
    expect(ligne(auRoster, "point")).toEqual({ cle: "point", libelle: "Prochain point", texte: "Prévu le 1 juil., pas encore noté", delai: "175 j de retard", retard: true });
    // Un point prévu aujourd'hui aussi : il n'est pas en retard.
    expect(ligne(ouOnEnEst({ today: TODAY, journal: [note("2026-12-01", { prochainPoint: "2026-12-23" })], inactif: true }), "point")).toEqual({ cle: "point", libelle: "Prochain point", texte: "Aujourd'hui" });
    // Un point à venir reste dit, sorti du roster ou non.
    expect(ligne(ouOnEnEst({ today: TODAY, journal: [note("2026-12-01", { prochainPoint: "2027-01-05" })], inactif: true }), "point")).toEqual({ cle: "point", libelle: "Prochain point", texte: "5 janv. 2027", delai: "dans 13 j" });
  });
  it("tâches ouvertes : le nombre, les trois premières, les autres comptées", () => {
    const taches = ["Relire le reel", "Envoyer le contrat", "Mettre à jour le media kit", "Caler le tournage"].map((text) => ({ text, done: false }));
    expect(ligne(ouOnEnEst({ today: TODAY, taches: [...taches, { text: "Déjà faite", done: true }] }), "taches")).toEqual({
      cle: "taches", libelle: "Tâches", texte: "4 ouvertes",
      points: [{ texte: "Relire le reel" }, { texte: "Envoyer le contrat" }, { texte: "Mettre à jour le media kit" }],
      reste: 1,
    });
    expect(ligne(ouOnEnEst({ today: TODAY, taches: [taches[0]] }), "taches")).toEqual({ cle: "taches", libelle: "Tâches", texte: "1 ouverte", points: [{ texte: "Relire le reel" }] });
    expect(ligne(ouOnEnEst({ today: TODAY, taches: [{ text: "Déjà faite", done: true }] }), "taches")).toBeUndefined();
  });
  it("l'ordre des lignes : collabs, argent, dernier échange, prochain point, tâches, contrat", () => {
    const lignes = ouOnEnEst({
      today: TODAY,
      collabs: [collab("Alpha", "Créatrice A", 4, "active", "2026-12-20T09:00:00Z")],
      argent: { reste: 300, depuis: "2026-12-15" },
      journal: [note("2026-12-12", { prochainPoint: "2027-01-05" })],
      taches: [{ text: "Relire le reel", done: false }],
      finContrat: "2027-01-15",
    });
    expect(lignes.map((l) => l.cle)).toEqual(["collabs", "argent", "echange", "point", "taches", "contrat"]);
  });
  it("collabs pas encore lues : pas de ligne (rien d'affirmé à tort)", () => {
    expect(ligne(ouOnEnEst({ today: TODAY, collabs: null }), "collabs")).toBeUndefined();
    expect(ligne(ouOnEnEst({ today: TODAY }), "collabs")).toBeUndefined();
  });
});

describe("finDeContrat : la fin du contrat d'un créateur", () => {
  it("le dernier jour du contrat le plus tardif (début + durée, moins un jour)", () => {
    const deadlines = [
      { creator: "créatrice a", start: "2025-03-01", months: 6 }, // ancien contrat, fini le 31 août 2025
      { creator: "Créatrice A", start: "2026-01-15", months: 12 },
      { creator: "Créateur B", start: "2026-06-01", months: 24 },
    ];
    expect(finDeContrat(deadlines, "Créatrice A")).toBe("2027-01-14");
    expect(finDeContrat(deadlines, "Créatrice C")).toBeNull();
    expect(finDeContrat(null, "Créatrice A")).toBeNull();
  });
});

describe("alertesCreateur : les alertes d'un créateur, avec tout ce que l'app sait de lui", () => {
  const AUJOURDHUI = "2026-12-23";
  const blobs = {
    profiles: { "créatrice a": { dateEntree: "2025-01-10" } },
    monthly: {},
    journal: { "créatrice a": [{ id: "j1", date: "2026-11-01", type: "appel" as const, resume: "Point de rentrée.", decisions: "", actions: "", prochainPoint: "" }] },
    deadlines: [],
  };
  const collabs = [collab("1", "Créatrice A", 11, "gagnee", "2026-08-10T09:00:00Z"), collab("2", "Créateur B", 3, "active", "2026-12-20T09:00:00Z")];
  const reversements = [
    { creator: "Créatrice A", keys: ["créatrice a"], reste: 960, lines: [{ paidOn: "2026-11-12", state: "a_reverser" as const }] },
    { creator: "Créateur B", keys: ["créateur b"], reste: 0, lines: [{ paidOn: "2026-10-01", state: "reverse" as const }] },
  ];

  it("réunit le journal, les collabs et les reversements du créateur", () => {
    expect(alertesCreateur("Créatrice A", blobs, { collabs, reversements }, AUJOURDHUI).map((a) => a.label)).toEqual([
      "Aucun échange noté depuis 52 j",
      "Aucune collab depuis 4 mois",
      "Reversement en attente depuis 41 j",
    ]);
  });

  it("« aucune collab » se date par l'étape atteinte : le relevé du matin sur une collab finie ne l'éteint pas", () => {
    const touchee = [collab("1", "Créatrice A", 11, "gagnee", "2026-12-23T05:20:00Z", { created_at: "2026-06-01T09:00:00Z" })];
    const etapes = { "1": [{ collab_id: "1", step: 11, reached_at: "2026-08-10T09:00:00Z" }] };
    const sansJournal = { ...blobs, journal: {} };
    expect(alertesCreateur("Créatrice A", sansJournal, { collabs: touchee, reversements: null, etapes }, AUJOURDHUI).map((a) => a.label)).toEqual(["Aucune collab depuis 4 mois"]);
  });

  it("créateur sorti du roster (statut « inactif ») : ni « aucun échange noté » ni « aucune collab » ; le contrat et l'argent dû restent", () => {
    const inactifs = new Set(["créatrice a"]);
    expect(alertesCreateur("Créatrice A", blobs, { collabs, reversements, inactifs }, AUJOURDHUI).map((a) => a.kind)).toEqual(["du"]);
    // Dernier jour de son contrat le 22 déc. 2026 : « Contrat terminé » reste dit.
    const contratFini = { ...blobs, deadlines: [{ creator: "Créatrice A", start: "2025-12-23", months: 12 }] };
    expect(alertesCreateur("Créatrice A", contratFini, { collabs, reversements, inactifs }, AUJOURDHUI).map((a) => a.kind)).toEqual(["renouvellement", "du"]);
    // Un autre créateur est sorti : elle, au roster, garde ses trois alertes.
    expect(alertesCreateur("Créatrice A", blobs, { collabs, reversements, inactifs: new Set(["créateur b"]) }, AUJOURDHUI).map((a) => a.kind)).toEqual(["silence", "sanscollab", "du"]);
  });

  it("ne dit rien d'un créateur qui a une collab en cours, rien en attente et un journal vide", () => {
    expect(alertesCreateur("Créateur B", blobs, { collabs, reversements }, AUJOURDHUI)).toEqual([]);
  });

  it("sans les reversements (compte non fondateur), pas d'alerte sur l'argent", () => {
    expect(alertesCreateur("Créatrice A", blobs, { collabs, reversements: null }, AUJOURDHUI).map((a) => a.kind)).toEqual(["silence", "sanscollab"]);
  });

  it("tant que les collabs ne sont pas lues, pas d'alerte « aucune collab »", () => {
    expect(alertesCreateur("Créatrice A", blobs, { collabs: null, reversements: null }, AUJOURDHUI).map((a) => a.kind)).toEqual(["silence"]);
  });

  it("compte les jours jusqu'au dernier jour du contrat le plus tardif, comme la page Échéances", () => {
    // 16 janv. 2026 + 12 mois : dernier jour le 15 janv. 2027, soit 23 jours après le 23 déc.
    const avecContrats = { ...blobs, journal: {}, deadlines: [{ creator: "Créatrice A", start: "2024-01-01", months: 6 }, { creator: "créatrice a", start: "2026-01-16", months: 12 }] };
    const alertes = alertesCreateur("Créatrice A", avecContrats, { collabs: null, reversements: null }, AUJOURDHUI);
    expect(alertes.map((a) => a.label)).toEqual(["Renouvellement dans 23 j"]);
    // Le même jour que la ligne « Contrat » du résumé.
    const resume = ouOnEnEst({ today: AUJOURDHUI, finContrat: finDeContrat(avecContrats.deadlines, "Créatrice A") });
    expect(resume.find((l) => l.cle === "contrat")?.delai).toBe("dans 23 j");
  });

  it("le dernier jour du contrat n'est pas encore « terminé » ; le lendemain, si", () => {
    const contrat = (start: string) => ({ ...blobs, journal: {}, deadlines: [{ creator: "Créatrice A", start, months: 12 }] });
    const libelles = (start: string) => alertesCreateur("Créatrice A", contrat(start), { collabs: null, reversements: null }, AUJOURDHUI).map((a) => a.label);
    expect(libelles("2025-12-24")).toEqual(["Contrat : dernier jour aujourd'hui"]); // dernier jour : 23 déc. 2026
    expect(libelles("2025-12-23")).toEqual(["Contrat terminé"]); // dernier jour : 22 déc. 2026
  });
});
