import { describe, expect, it } from "vitest";
import {
  JOURS_REPORT,
  JOURS_SANS_REPONSE,
  aTrier,
  activiteDepuisEcheance,
  autreTacheDansFiche,
  dateReport,
  doneByClassee,
  estClassee,
  estTacheRelance,
  faitParSansMarque,
  gesteTri,
  joursDeRetard,
  joursEntre,
  ouvrirTache,
  plusJours,
  relanceSansReponse,
  relancesSansReponse,
  vueAAfficher,
  type TriTodo,
} from "./todoTri";

const AUJ = "2026-11-29";
const t = (p: Partial<TriTodo> & { id: string }): TriTodo => ({ text: "Tâche", source: "agency", visible_createur: false, done: false, ...p });

describe("dates", () => {
  it("compte les jours entre deux dates, mois et années compris", () => {
    expect(joursEntre("2026-11-19", AUJ)).toBe(10);
    expect(joursEntre(AUJ, "2026-11-19")).toBe(-10);
    expect(joursEntre("2026-12-28", "2027-01-04")).toBe(7);
    expect(joursEntre("pas une date", AUJ)).toBeNaN();
  });

  it("ajoute des jours sans glisser au changement d'heure ni de mois", () => {
    expect(plusJours("2026-10-24", 7)).toBe("2026-10-31"); // passage à l'heure d'hiver le 25/10
    expect(plusJours("2026-11-29", 7)).toBe("2026-12-06");
    expect(plusJours("2026-12-29", 7)).toBe("2027-01-05");
    expect(plusJours("2028-02-26", 3)).toBe("2028-02-29"); // année bissextile
    expect(plusJours("2026-11-29", -10)).toBe("2026-11-19");
    expect(plusJours("", 7)).toBe("");
  });

  it("reporte à aujourd'hui + 7 jours, quelle que soit l'ancienne échéance", () => {
    expect(JOURS_REPORT).toBe(7);
    expect(dateReport(AUJ)).toBe("2026-12-06");
  });

  it("donne les jours de retard d'une tâche ouverte seulement", () => {
    expect(joursDeRetard({ due: "2026-11-19" }, AUJ)).toBe(10);
    expect(joursDeRetard({ due: "19/11/2026" }, AUJ)).toBe(10); // ancien format jj/mm/aaaa
    expect(joursDeRetard({ due: AUJ }, AUJ)).toBe(0); // échéance aujourd'hui : pas en retard
    expect(joursDeRetard({ due: "2026-12-01" }, AUJ)).toBe(0);
    expect(joursDeRetard({ due: "2026-11-19", done: true }, AUJ)).toBe(0);
    expect(joursDeRetard({ due: "—" }, AUJ)).toBe(0);
    expect(joursDeRetard({ due: "fin juin" }, AUJ)).toBe(0);
    expect(joursDeRetard({ due: null }, AUJ)).toBe(0);
  });
});

describe("aTrier", () => {
  it("garde les tâches ouvertes en retard, la plus ancienne échéance d'abord", () => {
    const rows = [
      t({ id: "a", due: "2026-11-20" }),
      t({ id: "b", due: "2026-11-02" }),
      t({ id: "faite", due: "2026-10-01", done: true }),
      t({ id: "demain", due: "2026-11-30" }),
      t({ id: "sans", due: "—" }),
      t({ id: "c", due: "15/11/2026" }),
    ];
    expect(aTrier(rows, AUJ).map((r) => r.id)).toEqual(["b", "c", "a"]);
  });

  it("à échéance égale, la plus ancienne créée d'abord, puis le texte", () => {
    const rows = [
      t({ id: "recente", due: "2026-11-10", created_at: "2026-11-05T10:00:00Z" }),
      t({ id: "sans-date", due: "2026-11-10", created_at: null }),
      t({ id: "ancienne", due: "2026-11-10", created_at: "2026-11-01T10:00:00Z" }),
      t({ id: "z", due: "2026-11-11", text: "Zèbre" }),
      t({ id: "a", due: "2026-11-11", text: "Abeille" }),
    ];
    expect(aTrier(rows, AUJ).map((r) => r.id)).toEqual(["ancienne", "recente", "sans-date", "a", "z"]);
  });

  it("ne modifie pas la liste reçue", () => {
    const rows = [t({ id: "a", due: "2026-11-20" }), t({ id: "b", due: "2026-11-02" })];
    aTrier(rows, AUJ);
    expect(rows.map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("estTacheRelance", () => {
  it("reconnaît l'étiquette RELANCE", () => {
    expect(estTacheRelance({ text: "Marque test pour Zoé Test", tag: "RELANCE" })).toBe(true);
    expect(estTacheRelance({ text: "Marque test", tag: " relance " })).toBe(true);
  });

  it("reconnaît un texte qui commence par « Relancer »", () => {
    expect(estTacheRelance({ text: "Relancer Marque Alpha si pas de réponse" })).toBe(true);
    expect(estTacheRelance({ text: "  relancer la marque" })).toBe(true);
    expect(estTacheRelance({ text: "Penser à relancer la marque" })).toBe(false);
    expect(estTacheRelance({ text: "Relance facture" })).toBe(false);
  });

  it("reconnaît « classer si pas de réponse », accents et casse ignorés, texte ou description", () => {
    expect(estTacheRelance({ text: "Marque Beta : relancé le 23/11, classer si pas de réponse" })).toBe(true);
    expect(estTacheRelance({ text: "Marque Beta : CLASSER SI PAS DE REPONSE" })).toBe(true);
    expect(estTacheRelance({ text: "Marque Beta", descr: "Relancée lundi. Classer si pas de réponse." })).toBe(true);
    expect(estTacheRelance({ text: "Envoyer le brief", tag: "AGENCE" })).toBe(false);
  });
});

describe("activiteDepuisEcheance", () => {
  it("voit un point d'avancement daté après l'échéance", () => {
    expect(activiteDepuisEcheance({ due: "2026-11-10", progress: "12/11/2026 · Agence : toujours rien" })).toBe(true);
    expect(activiteDepuisEcheance({ due: "2026-11-10", progress: "05/11/2026 · Agence : relancé\n15/11/2026 · Créateur : la marque a répondu" })).toBe(true);
  });

  it("ignore les points d'avant l'échéance, du jour même et sans date", () => {
    expect(activiteDepuisEcheance({ due: "2026-11-10", progress: "10/11/2026 · Agence : relancé" })).toBe(false);
    expect(activiteDepuisEcheance({ due: "2026-11-10", progress: "01/11/2026 · relancé\nancien point sans date" })).toBe(false);
    expect(activiteDepuisEcheance({ due: "2026-11-10", progress: null })).toBe(false);
    expect(activiteDepuisEcheance({ due: "—", progress: "12/11/2026 · Agence : x" })).toBe(false);
  });
});

describe("relanceSansReponse", () => {
  const relance = (p: Partial<TriTodo> = {}) => t({ id: "r", text: "Marque Gamma : relancé le 05/11, classer si pas de réponse", due: "2026-11-18", ...p });

  it("propose une relance interne en retard de plus de 10 jours, sans activité", () => {
    expect(JOURS_SANS_REPONSE).toBe(10);
    expect(relanceSansReponse(relance(), AUJ)).toBe(true); // 11 jours
    expect(relanceSansReponse(relance({ tag: "RELANCE", text: "Relancer Marque Gamma pour Zoé Test : étape 3 depuis 21 jours" }), AUJ)).toBe(true);
  });

  it("attend plus de 10 jours pleins de retard", () => {
    expect(relanceSansReponse(relance({ due: "2026-11-19" }), AUJ)).toBe(false); // 10 jours
    expect(relanceSansReponse(relance({ due: "2026-11-28" }), AUJ)).toBe(false);
    expect(relanceSansReponse(relance({ due: "—" }), AUJ)).toBe(false);
  });

  it("ne propose jamais une tâche que le créateur voit", () => {
    expect(relanceSansReponse(relance({ visible_createur: true }), AUJ)).toBe(false);
    expect(relanceSansReponse(relance({ source: "creator" }), AUJ)).toBe(false);
    expect(relanceSansReponse(relance({ source: null }), AUJ)).toBe(false);
  });

  it("laisse une relance qui a bougé, une tâche faite ou une tâche qui n'est pas une relance", () => {
    expect(relanceSansReponse(relance({ progress: "20/11/2026 · Agence : relancé encore" }), AUJ)).toBe(false);
    expect(relanceSansReponse(relance(), AUJ, true)).toBe(false); // repère « nouveau » d'un créateur
    expect(relanceSansReponse(relance({ done: true }), AUJ)).toBe(false);
    expect(relanceSansReponse(relance({ text: "Envoyer le contrat" }), AUJ)).toBe(false);
  });

  it("liste les relances sans réponse, la plus ancienne d'abord", () => {
    const rows = [
      relance({ id: "recente", due: "2026-11-15" }),
      relance({ id: "vue", due: "2026-11-01", visible_createur: true }),
      relance({ id: "ancienne", due: "2026-11-01" }),
      relance({ id: "active", due: "2026-11-01" }),
      t({ id: "autre", text: "Préparer le media kit", due: "2026-11-01" }),
    ];
    expect(relancesSansReponse(rows, AUJ, (id) => id === "active").map((r) => r.id)).toEqual(["ancienne", "recente"]);
  });
});

describe("repère « classée sans suite »", () => {
  it("ajoute le repère au nom de la personne", () => {
    expect(doneByClassee("Alex")).toBe("Alex · classée sans suite");
    expect(doneByClassee("  ")).toBe("Classée sans suite");
    expect(doneByClassee(null)).toBe("Classée sans suite");
  });

  it("reconnaît une tâche classée, faite seulement", () => {
    expect(estClassee({ done: true, done_by: doneByClassee("Alex") })).toBe(true);
    expect(estClassee({ done: true, done_by: doneByClassee("") })).toBe(true);
    expect(estClassee({ done: false, done_by: doneByClassee("Alex") })).toBe(false);
    expect(estClassee({ done: true, done_by: "Alex" })).toBe(false);
    expect(estClassee({ done: true, done_by: null })).toBe(false);
  });

  it("rend le nom sans le repère", () => {
    expect(faitParSansMarque("Alex · classée sans suite")).toBe("Alex");
    expect(faitParSansMarque("Classée sans suite")).toBe("");
    expect(faitParSansMarque("Alex")).toBe("Alex");
    expect(faitParSansMarque(null)).toBe("");
  });
});

describe("gesteTri", () => {
  it("donne l'action de chaque raccourci", () => {
    expect(gesteTri({ key: "f" })).toBe("fait");
    expect(gesteTri({ key: "F" })).toBe("fait");
    expect(gesteTri({ key: "r" })).toBe("reporter");
    expect(gesteTri({ key: "c" })).toBe("classer");
    expect(gesteTri({ key: "ArrowRight" })).toBe("passer");
    expect(gesteTri({ key: "j" })).toBe("passer");
    expect(gesteTri({ key: "ArrowLeft" })).toBe("revenir");
    expect(gesteTri({ key: "Escape" })).toBe("quitter");
    expect(gesteTri({ key: "x" })).toBeNull();
  });

  it("ne fait rien dans un champ, avec un modificateur ou une touche maintenue", () => {
    expect(gesteTri({ key: "f", dansUnChamp: true })).toBeNull();
    expect(gesteTri({ key: "c", metaKey: true })).toBeNull(); // Cmd + C : copier
    expect(gesteTri({ key: "r", ctrlKey: true })).toBeNull(); // Ctrl + R : recharger
    expect(gesteTri({ key: "f", altKey: true })).toBeNull();
    expect(gesteTri({ key: "F", shiftKey: true })).toBeNull();
    expect(gesteTri({ key: "f", repeat: true })).toBeNull();
  });
});

describe("vue pendant le tri", () => {
  it("montre le tri en liste sans changer le mode mémorisé", () => {
    expect(vueAAfficher(true, "colonnes")).toBe("liste");
    expect(vueAAfficher(true, "liste")).toBe("liste");
    // À la sortie du tri, la vue Colonnes choisie revient.
    expect(vueAAfficher(false, "colonnes")).toBe("colonnes");
    expect(vueAAfficher(false, "liste")).toBe("liste");
  });
});

describe("ouvrirTache", () => {
  it("ferme le tri quand la tâche vient d'un lien (notification, Alfred, « À corriger »)", () => {
    // Ordinateur, vue liste : la fiche de droite montre la tâche du lien, pas celle du tri.
    expect(ouvrirTache("lien", { triOuvert: true, vue: "liste", ordinateur: true })).toEqual({ triOuvert: false, feuille: false });
    // Ordinateur, vue Colonnes mémorisée : on retrouve les colonnes, la tâche s'ouvre en feuille.
    expect(ouvrirTache("lien", { triOuvert: true, vue: "colonnes", ordinateur: true })).toEqual({ triOuvert: false, feuille: true });
    // Téléphone : feuille.
    expect(ouvrirTache("lien", { triOuvert: true, vue: "liste", ordinateur: false })).toEqual({ triOuvert: false, feuille: true });
  });

  it("laisse le tri ouvert pour « Fiche » du tri sur téléphone", () => {
    expect(ouvrirTache("ecran", { triOuvert: true, vue: "liste", ordinateur: false })).toEqual({ triOuvert: true, feuille: true });
    expect(ouvrirTache("ecran", { triOuvert: true, vue: "colonnes", ordinateur: false })).toEqual({ triOuvert: true, feuille: true });
  });

  it("ouvre une ligne comme avant hors du tri", () => {
    expect(ouvrirTache("ecran", { triOuvert: false, vue: "liste", ordinateur: true })).toEqual({ triOuvert: false, feuille: false });
    expect(ouvrirTache("ecran", { triOuvert: false, vue: "colonnes", ordinateur: true })).toEqual({ triOuvert: false, feuille: true });
    expect(ouvrirTache("lien", { triOuvert: false, vue: "liste", ordinateur: true })).toEqual({ triOuvert: false, feuille: false });
  });
});

describe("autreTacheDansFiche", () => {
  it("vide les brouillons quand la fiche passe à une autre tâche (le tri avance)", () => {
    expect(autreTacheDansFiche("a", "b")).toBe(true);
  });

  it("garde les brouillons pour la même tâche, fiche refermée ou première ouverture", () => {
    expect(autreTacheDansFiche("a", "a")).toBe(false);
    expect(autreTacheDansFiche("a", null)).toBe(false); // feuille refermée : on garde le texte
    expect(autreTacheDansFiche(null, "a")).toBe(false); // rien d'affiché avant
    expect(autreTacheDansFiche(null, null)).toBe(false);
  });
});
