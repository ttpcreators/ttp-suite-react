import { describe, expect, it } from "vitest";
import {
  FAIT_PAR_RELANCE, JOURS_APRES_COCHE, detailRelance, ligneRelance, relanceFaite, relancesACreer, relancesAFermer, texteRelance,
  type TacheRelance,
} from "./relanceFigees.ts";
import { TAG_RELANCE, estRelance, missionsFigees, relanceOuverte, type CcCollab, type CcStep, type MissionFigee } from "./controleCreateurs.ts";
import { controler, type ControleInput } from "./controle.ts";

// Données fictives uniquement (noms ZZZ, marques inventées).
const NOW = new Date("2026-11-29T07:00:00Z");
const collab = (o: Partial<CcCollab> = {}): CcCollab => ({ id: "c1", brand: "Alpha", creator: "ZZZ TEST", step: 3, status: "active", created_at: "2026-10-01T10:00:00Z", ...o });
const figee = (o: Partial<CcCollab> = {}, jours = 21): MissionFigee => ({ collab: collab(o), depuis: "2026-11-08", jours });
const tache = (o: Partial<TacheRelance> = {}): TacheRelance => ({ id: "t1", tag: TAG_RELANCE, collab_id: "c1", done: false, created_at: "2026-11-20T07:00:00Z", ...o });
const joursAvant = (n: number) => new Date(NOW.getTime() - n * 86400000).toISOString();

describe("texte et ligne de la tâche", () => {
  it("texte validé par Marc : marque, créateur, étape, jours", () => {
    expect(texteRelance(figee())).toBe("Relancer Alpha pour Zzz Test : étape 3 depuis 21 jours");
    expect(texteRelance(figee({ brand: " ", creator: "" }))).toBe("Relancer la marque pour le créateur : étape 3 depuis 21 jours");
  });

  it("détail : date, consigne, lien vers la collab ; ni montant ni adresse mail", () => {
    const d = detailRelance(figee());
    expect(d).toContain("étape 3 depuis le 8 nov.");
    expect(d).toContain("https://app.ttpcreators.pro/?open=view&view=collabs&item=c1");
    expect(d).not.toMatch(/€|@/);
  });

  it("tâche interne de l'agence, marquée RELANCE et liée à la collab", () => {
    const l = ligneRelance(figee(), NOW);
    expect(l).toMatchObject({
      source: "agency", visible_createur: false, pour_createur: false, done: false, status: "À faire",
      tag: TAG_RELANCE, collab_id: "c1", creator: "ZZZ TEST", creators: ["ZZZ TEST"], due: "2026-11-29",
    });
    expect(estRelance({ tag: l.tag as string, collab_id: l.collab_id as string })).toBe(true);
  });

  it("sans créateur : liste vide, toujours interne", () => {
    expect(ligneRelance(figee({ creator: null }), NOW)).toMatchObject({ creator: null, creators: [], visible_createur: false });
  });
});

describe("relancesACreer : une seule tâche ouverte par collab, 7 jours après une coche", () => {
  it("aucune tâche : on crée", () => {
    expect(relancesACreer([figee()], [], NOW)).toHaveLength(1);
  });
  it("tâche ouverte : pas de doublon", () => {
    expect(relancesACreer([figee()], [tache()], NOW)).toEqual([]);
  });
  it("tâche cochée il y a moins de 7 jours : on attend", () => {
    expect(relancesACreer([figee()], [tache({ done: true, done_at: joursAvant(JOURS_APRES_COCHE - 1) })], NOW)).toEqual([]);
  });
  it("tâche cochée il y a 7 jours ou plus : nouvelle tâche", () => {
    expect(relancesACreer([figee()], [tache({ done: true, done_at: joursAvant(JOURS_APRES_COCHE) })], NOW)).toHaveLength(1);
  });
  it("cochée sans date de coche : la création compte ; aucune date lisible : on attend", () => {
    expect(relancesACreer([figee()], [tache({ done: true, done_at: null, created_at: joursAvant(10) })], NOW)).toHaveLength(1);
    expect(relancesACreer([figee()], [tache({ done: true, done_at: null, created_at: null })], NOW)).toEqual([]);
  });
  it("le marqueur, pas le texte : une tâche d'une autre collab ou sans étiquette RELANCE ne bloque rien", () => {
    expect(relancesACreer([figee()], [tache({ collab_id: "c2" }), tache({ id: "t2", tag: "CRÉATEUR" }), tache({ id: "t3", collab_id: null })], NOW)).toHaveLength(1);
  });
  it("plusieurs collabs : chacune selon ses tâches", () => {
    const out = relancesACreer([figee(), figee({ id: "c2" })], [tache()], NOW);
    expect(out.map((m) => m.collab.id)).toEqual(["c2"]);
  });
});

describe("relancesAFermer : la collab a avancé", () => {
  const steps = (reached: string): CcStep[] => [{ collab_id: "c1", step: 4, reached_at: reached }];
  it("étape notée après la création de la tâche : on coche", () => {
    expect(relancesAFermer([tache()], [collab({ step: 4 })], steps("2026-11-25T10:00:00Z")).map((t) => t.id)).toEqual(["t1"]);
  });
  it("dernière étape avant la tâche : on laisse", () => {
    expect(relancesAFermer([tache()], [collab()], steps("2026-11-08T10:00:00Z"))).toEqual([]);
  });
  it("publiée, perdue ou archivée : on coche", () => {
    expect(relancesAFermer([tache()], [collab({ step: 6 })], [])).toHaveLength(1);
    expect(relancesAFermer([tache()], [collab({ status: "perdue" })], [])).toHaveLength(1);
    expect(relancesAFermer([tache()], [collab({ status: "archivee" })], [])).toHaveLength(1);
  });
  it("collab introuvable, tâche déjà cochée ou sans date : on ne touche à rien", () => {
    expect(relancesAFermer([tache()], [], steps("2026-11-25T10:00:00Z"))).toEqual([]);
    expect(relancesAFermer([tache({ done: true })], [collab({ step: 6 })], [])).toEqual([]);
    expect(relancesAFermer([tache({ created_at: null })], [collab()], steps("2026-11-25T10:00:00Z"))).toEqual([]);
  });
  it("une tâche qui n'est pas une relance n'est jamais cochée", () => {
    expect(relancesAFermer([tache({ tag: "CRÉATEUR" })], [collab({ step: 6 })], [])).toEqual([]);
  });
  it("champs de la coche automatique", () => {
    expect(relanceFaite("Détail", NOW)).toMatchObject({ done: true, status: "Fait", done_at: NOW.toISOString(), done_by: FAIT_PAR_RELANCE });
    expect(relanceFaite("Détail", NOW).descr).toBe("Détail\n\nCochée toute seule le 29 nov. : la collab a avancé.");
  });
});

describe("de bout en bout avec missionsFigees", () => {
  it("collab figée depuis 21 jours, puis rien le lendemain (tâche ouverte)", () => {
    const f = missionsFigees([collab()], [{ collab_id: "c1", step: 3, reached_at: "2026-11-08T10:00:00Z" }], "2026-11-29");
    expect(relancesACreer(f, [], NOW).map(texteRelance)).toEqual(["Relancer Alpha pour Zzz Test : étape 3 depuis 21 jours"]);
    expect(relancesACreer(f, [tache({ created_at: NOW.toISOString() })], NOW)).toEqual([]);
  });
});

describe("règle mission_figee du contrôle", () => {
  const base: ControleInput = {
    aujourdhui: "2026-11-29",
    collabs: [{ id: "c1", brand: "Alpha", creator: "ZZZ TEST", step: 3, status: "active", cachet: "gifting", created_at: "2026-10-01" }],
    collabSteps: [{ collab_id: "c1", step: 3, reached_at: "2026-11-08T10:00:00Z" }],
    invoices: null,
    creators: null,
    briefs: null,
    prospects: null,
    todos: [],
  } as unknown as ControleInput;
  const detail = (input: ControleInput) => controler(input).find((p) => p.regle === "mission_figee")?.detail ?? "";

  it("tâche de relance ouverte : le détail dit qu'elle a été créée, avec sa date", () => {
    const todos = [{ id: "t1", text: "Relancer", done: false, tag: TAG_RELANCE, collab_id: "c1", created_at: "2026-11-23T07:00:00Z" }];
    expect(detail({ ...base, todos })).toContain("Une tâche de relance a été créée le 23 nov. dans la To-do");
    expect(relanceOuverte(todos, "c1")?.id).toBe("t1");
  });
  it("pas encore de tâche : le détail dit qu'elle arrive au passage de 8 h", () => {
    expect(detail(base)).toContain("Une tâche de relance est créée toute seule dans la To-do au passage de 8 h");
    expect(detail({ ...base, todos: [{ id: "t1", text: "Relancer", done: true, tag: TAG_RELANCE, collab_id: "c1" }] })).toContain("au passage de 8 h");
  });
});
