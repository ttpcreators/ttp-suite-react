import { describe, it, expect } from "vitest";
import {
  emptyCadence, cadenceTotal, emptyProfile, normProfile, emptyMonth,
  computeAlerts, trajectoryOf, lastMonthOf, lastContact, nextPoint, pointEnAttente,
  roadmapFrom, normRoadmap, normSelfCadence,
  type EditorialProfile, type MonthEntry, type JournalEntry,
} from "./creatorTracking";

describe("cadence", () => {
  it("somme les formats en ignorant les négatifs", () => {
    expect(cadenceTotal({ reels: 4, carrousels: 2, stories: 8, tiktoks: 6, youtube: 1 })).toBe(21);
    expect(cadenceTotal({ ...emptyCadence(), reels: -3, stories: 5 })).toBe(5);
  });
});

describe("normProfile — tolérance aux blobs partiels", () => {
  it("complète un profil vide/legacy sans casser", () => {
    const p = normProfile(undefined);
    expect(p.piliers).toEqual([]);
    expect(p.cadenceReco).toEqual(emptyCadence());
    expect(p.plateformes).toEqual([]);
  });
  it("filtre les plateformes inconnues", () => {
    const p = normProfile({ plateformes: ["instagram", "myspace", "tiktok"] as never });
    expect(p.plateformes).toEqual(["instagram", "tiktok"]);
  });
});

describe("computeAlerts", () => {
  const base: EditorialProfile = { ...emptyProfile(), cadenceReco: { reels: 8, carrousels: 0, stories: 0, tiktoks: 0, youtube: 0 } };

  it("sous-performance quand la cadence réelle < 70 % de la recommandée", () => {
    const m = { ...emptyMonth("2026-07"), cadence: { ...emptyCadence(), reels: 5 } }; // 5 < 5.6
    const a = computeAlerts({ profile: base, lastMonth: m });
    expect(a.some((x) => x.kind === "sousperf")).toBe(true);
  });
  it("pas de sous-perf si la cadence est tenue", () => {
    const m = { ...emptyMonth("2026-07"), cadence: { ...emptyCadence(), reels: 8 } };
    expect(computeAlerts({ profile: base, lastMonth: m }).some((x) => x.kind === "sousperf")).toBe(false);
  });
  it("dérive éditoriale remontée depuis le mois", () => {
    const m = { ...emptyMonth("2026-07"), cadence: { ...emptyCadence(), reels: 8 }, derive: true };
    expect(computeAlerts({ profile: base, lastMonth: m }).some((x) => x.kind === "derive")).toBe(true);
  });
  it("renouvellement selon le délai (danger ≤ 7 j)", () => {
    expect(computeAlerts({ profile: base, deadlineInDays: 40 }).some((x) => x.kind === "renouvellement")).toBe(false);
    const soon = computeAlerts({ profile: base, deadlineInDays: 5 }).find((x) => x.kind === "renouvellement");
    expect(soon?.level).toBe("danger");
  });
  it("conformité : à vérifier tant que non marquée « ok »", () => {
    expect(computeAlerts({ profile: { ...base, conformite: "à vérifier" } }).some((x) => x.kind === "conformite")).toBe(true);
    expect(computeAlerts({ profile: { ...base, conformite: "OK" } }).some((x) => x.kind === "conformite")).toBe(false);
    expect(computeAlerts({ profile: base }).some((x) => x.kind === "conformite")).toBe(false); // vide = pas d'alerte
  });

  // Alertes de suivi (lot 1 « Suivi des créateurs », 23 déc. 2026) : ne plus oublier un créateur.
  const echange = (date: string, prochainPoint = ""): JournalEntry => ({ id: date, date, type: "appel", resume: "", decisions: "", actions: "", prochainPoint });

  it("aucun échange noté depuis plus de 30 jours : à surveiller, avec le nombre de jours", () => {
    const a = computeAlerts({ profile: base, today: "2026-12-23", journal: [echange("2026-11-01"), echange("2026-11-19")] });
    expect(a).toContainEqual({ kind: "silence", label: "Aucun échange noté depuis 34 j", level: "warn" });
  });
  it("30 jours pile, ou un journal jamais rempli : pas d'alerte de silence", () => {
    const silence = (journal: JournalEntry[]) => computeAlerts({ profile: base, today: "2026-12-23", journal }).some((x) => x.kind === "silence");
    expect(silence([echange("2026-11-23")])).toBe(false); // 30 jours : le seuil est « plus de 30 »
    expect(silence([echange("2026-11-22")])).toBe(true); // 31 jours
    // Journal vide : l'app ne sait pas si on s'est parlé, elle n'accuse pas.
    expect(silence([])).toBe(false);
  });
  it("un prochain point est prévu : pas d'alerte de silence, même après 30 jours", () => {
    const a = computeAlerts({ profile: base, today: "2026-12-23", journal: [echange("2026-11-01", "2027-01-05")] });
    expect(a.some((x) => x.kind === "silence")).toBe(false);
    // Point prévu aujourd'hui : il est encore à venir.
    expect(computeAlerts({ profile: base, today: "2026-12-23", journal: [echange("2026-11-01", "2026-12-23")] }).some((x) => x.kind === "silence")).toBe(false);
    // Point prévu hier et pas tenu : le silence compte de nouveau.
    expect(computeAlerts({ profile: base, today: "2026-12-23", journal: [echange("2026-11-01", "2026-12-22")] }).some((x) => x.kind === "silence")).toBe(true);
  });

  it("aucune collab en cours et la dernière date de 3 mois ou plus : à surveiller", () => {
    const a = computeAlerts({ profile: base, today: "2026-12-23", collabs: { enCours: 0, derniere: "2026-08-10" } });
    expect(a).toContainEqual({ kind: "sanscollab", label: "Aucune collab depuis 4 mois", level: "warn" });
  });
  it("pas d'alerte « aucune collab » : une collab en cours, moins de 3 mois, ou collabs pas encore lues", () => {
    const sans = (collabs?: { enCours: number; derniere: string | null }) => computeAlerts({ profile: base, today: "2026-12-23", collabs }).some((x) => x.kind === "sanscollab");
    expect(sans({ enCours: 1, derniere: "2026-01-05" })).toBe(false);
    expect(sans({ enCours: 0, derniere: "2026-09-24" })).toBe(false); // 2 mois et 29 jours
    expect(sans({ enCours: 0, derniere: "2026-09-23" })).toBe(true); // 3 mois pile
    expect(sans(undefined)).toBe(false);
  });
  it("jamais eu de collab : le délai compte depuis son entrée dans l'agence, si elle est connue", () => {
    const entree = (dateEntree: string) => computeAlerts({ profile: { ...base, dateEntree }, today: "2026-12-23", collabs: { enCours: 0, derniere: null } });
    expect(entree("2026-06-01")).toContainEqual({ kind: "sanscollab", label: "Aucune collab depuis 6 mois", level: "warn" });
    expect(entree("2026-11-15").some((x) => x.kind === "sanscollab")).toBe(false); // arrivé il y a un mois
    expect(entree("").some((x) => x.kind === "sanscollab")).toBe(false); // date d'entrée inconnue : on ne sait pas
  });

  it("la marque a payé depuis plus de 30 jours et sa part n'est pas versée : à surveiller", () => {
    const a = computeAlerts({ profile: base, today: "2026-12-23", duDepuis: "2026-11-10" });
    expect(a).toContainEqual({ kind: "du", label: "Reversement en attente depuis 43 j", level: "warn" });
  });
  it("pas d'alerte de reversement : 30 jours pile, ou rien en attente", () => {
    const du = (duDepuis?: string | null) => computeAlerts({ profile: base, today: "2026-12-23", duDepuis }).some((x) => x.kind === "du");
    expect(du("2026-11-23")).toBe(false);
    expect(du(null)).toBe(false);
    expect(du(undefined)).toBe(false);
  });
  it("les trois alertes de suivi mettent le créateur « à surveiller », pas « en difficulté »", () => {
    const a = computeAlerts({ profile: base, today: "2026-12-23", journal: [echange("2026-10-01")], collabs: { enCours: 0, derniere: "2026-05-02" }, duDepuis: "2026-10-30" });
    expect(a.map((x) => x.kind)).toEqual(["silence", "sanscollab", "du"]);
    expect(trajectoryOf(a)).toBe("surveiller");
  });
});

describe("trajectoryOf", () => {
  it("le plus grave l'emporte", () => {
    expect(trajectoryOf([])).toBe("bonne");
    expect(trajectoryOf([{ kind: "derive", label: "", level: "warn" }])).toBe("surveiller");
    expect(trajectoryOf([{ kind: "sousperf", label: "", level: "danger" }, { kind: "derive", label: "", level: "warn" }])).toBe("difficulte");
  });
});

describe("dérivés dashboard", () => {
  it("lastMonthOf prend le mois le plus récent", () => {
    const ms: MonthEntry[] = [emptyMonth("2026-05"), emptyMonth("2026-07"), emptyMonth("2026-06")];
    expect(lastMonthOf(ms)?.month).toBe("2026-07");
    expect(lastMonthOf([])).toBeUndefined();
  });
  it("lastContact = date la plus récente du journal", () => {
    const j: JournalEntry[] = [
      { id: "1", date: "2026-07-01", type: "appel", resume: "", decisions: "", actions: "", prochainPoint: "" },
      { id: "2", date: "2026-07-15", type: "message", resume: "", decisions: "", actions: "", prochainPoint: "" },
    ];
    expect(lastContact(j)).toBe("2026-07-15");
    expect(lastContact([])).toBeNull();
  });
  it("nextPoint = prochain point futur le plus proche", () => {
    const today = new Date().toISOString().slice(0, 10);
    const future = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const j: JournalEntry[] = [
      { id: "1", date: today, type: "appel", resume: "", decisions: "", actions: "", prochainPoint: "2020-01-01" }, // passé → ignoré
      { id: "2", date: today, type: "appel", resume: "", decisions: "", actions: "", prochainPoint: future },
    ];
    expect(nextPoint(j)).toBe(future);
    expect(nextPoint([])).toBeNull();
  });
  it("nextPoint compte en jour local (le point d'hier n'est plus à venir après minuit)", () => {
    const j: JournalEntry[] = [
      { id: "1", date: "2026-10-20", type: "appel", resume: "", decisions: "", actions: "", prochainPoint: "2026-10-25" },
      { id: "2", date: "2026-10-20", type: "appel", resume: "", decisions: "", actions: "", prochainPoint: "2026-10-30" },
    ];
    expect(nextPoint(j, "2026-10-26")).toBe("2026-10-30");
    expect(nextPoint(j, "2026-10-25")).toBe("2026-10-25");
  });
});

describe("pointEnAttente : le point prévu au journal et pas encore tenu", () => {
  const e = (date: string, prochainPoint = ""): JournalEntry => ({ id: `${date}>${prochainPoint}`, date, type: "appel", resume: "", decisions: "", actions: "", prochainPoint });

  it("point prévu il y a 3 jours, sans échange noté depuis : en attente, 3 jours de retard", () => {
    expect(pointEnAttente([e("2026-12-01", "2026-12-20")], "2026-12-23")).toEqual({ date: "2026-12-20", retard: 3 });
  });
  it("point prévu aujourd'hui : en attente, sans retard", () => {
    expect(pointEnAttente([e("2026-12-01", "2026-12-23")], "2026-12-23")).toEqual({ date: "2026-12-23", retard: 0 });
  });
  it("un échange noté le jour prévu ou après : le point est tenu", () => {
    expect(pointEnAttente([e("2026-12-01", "2026-12-20"), e("2026-12-20")], "2026-12-23")).toBeNull();
    expect(pointEnAttente([e("2026-12-01", "2026-12-20"), e("2026-12-22")], "2026-12-23")).toBeNull();
  });
  it("point à venir, ou journal vide : rien en attente", () => {
    expect(pointEnAttente([e("2026-12-01", "2026-12-28")], "2026-12-23")).toBeNull();
    expect(pointEnAttente([e("2026-12-01")], "2026-12-23")).toBeNull();
    expect(pointEnAttente([], "2026-12-23")).toBeNull();
    expect(pointEnAttente(undefined, "2026-12-23")).toBeNull();
  });
  it("plusieurs points manqués : le plus récent", () => {
    expect(pointEnAttente([e("2026-11-01", "2026-11-20"), e("2026-11-05", "2026-12-10")], "2026-12-23")).toEqual({ date: "2026-12-10", retard: 13 });
  });
  it("point déplacé lors d'un échange suivant : l'ancienne date ne relance plus", () => {
    // Le 1er déc. : point fixé au 10. Le 5 déc., nouvel échange : le point passe au 30.
    const journal = [e("2026-12-01", "2026-12-10"), e("2026-12-05", "2026-12-30")];
    expect(pointEnAttente(journal, "2026-12-23")).toBeNull();
    expect(pointEnAttente(journal, "2026-12-31")).toEqual({ date: "2026-12-30", retard: 1 });
  });
  it("un échange suivant qui ne fixe pas de date ne déplace rien", () => {
    expect(pointEnAttente([e("2026-12-01", "2026-12-10"), e("2026-12-05")], "2026-12-23")).toEqual({ date: "2026-12-10", retard: 13 });
  });
  it("le point suivant, noté après un point tenu, reste seul en attente", () => {
    // 20 nov. prévu, tenu le 21 nov. ; ce jour-là le suivant est fixé au 15 déc., pas tenu.
    expect(pointEnAttente([e("2026-11-01", "2026-11-20"), e("2026-11-21", "2026-12-15")], "2026-12-23")).toEqual({ date: "2026-12-15", retard: 8 });
  });
});

describe("feuille de route partagée", () => {
  it("roadmapFrom n'expose PAS la conformité ni la date d'entrée", () => {
    const p: EditorialProfile = { ...emptyProfile(), conformite: "à vérifier", dateEntree: "2026-01-01", positionnement: "Fitness", piliers: ["a", "b"] };
    const r = roadmapFrom(p);
    expect(r.positionnement).toBe("Fitness");
    expect(r.piliers).toEqual(["a", "b"]);
    expect("conformite" in r).toBe(false);
    expect("dateEntree" in r).toBe(false);
  });
  it("normRoadmap tolère un blob null/partiel", () => {
    expect(normRoadmap(null).piliers).toEqual([]);
    expect(normRoadmap({ piliers: ["x"] }).piliers).toEqual(["x"]);
  });
  it("normSelfCadence complète chaque mois et ignore les entrées vides", () => {
    const s = normSelfCadence({ "2026-07": { reels: 5 } as never });
    expect(s["2026-07"]).toEqual({ ...emptyCadence(), reels: 5 });
    expect(normSelfCadence(null)).toEqual({});
  });
});
