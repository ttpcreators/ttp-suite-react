import { describe, expect, it } from "vitest";
import type { AFaire } from "./creatorAccueil";
import type { NextStep } from "./creatorNextStep";
import { aFairePourDepart, carteDepart, etapesDepart, infosManquantes, jamaisDeCollab, patchDepart, phraseDepart, prochaineDepart, sirenValide } from "./creatorDemarrage";

const base: Parameters<typeof etapesDepart>[0] = {
  fiche: { phone: "", address: null, siren: "—" },
  ig: { ouvert: true, lie: false, essais: [] },
  push: "default",
  pushCoupees: false,
  mediakitEnLigne: false,
};
const pret: typeof base = { ...base, fiche: { phone: "06", address: "1 rue A", siren: "" }, ig: { ouvert: true, lie: true, essais: [] }, push: "enabled", mediakitEnLigne: true };
const essai = (raison: string) => ({ at: "2026-12-16T10:00:00Z", ok: false, raison }) as never;
const etats = (x: typeof base) => Object.fromEntries(etapesDepart(x).map((e) => [e.id, e.etat]));
const tache = (kind: NextStep["kind"], days: number | null): AFaire => ({ id: kind, type: "etape", etape: { id: kind, kind, title: "", vars: {}, detail: "", detailVars: {}, due: null, days, target: { tab: "stats" } } as unknown as NextStep });

describe("ses informations", () => {
  it("le tiret et le vide comptent comme manquants", () => {
    expect(infosManquantes(base.fiche)).toEqual(["phone", "address", "siren"]);
  });
  it("cochées sans SIREN, pas sans adresse", () => {
    expect(etats(pret).infos).toBe("fait");
    expect(etats({ ...pret, fiche: { phone: "06", siren: "123456789" } }).infos).toBe("a_faire");
  });
  it("n'envoie que ce qui manquait et qu'il a rempli", () => {
    expect(patchDepart({ phone: "06 déjà là", address: "", siren: "" }, { phone: "07 autre", address: " 1 rue A ", siren: " " })).toEqual({ address: "1 rue A" });
  });
  it("SIREN : 9 ou 14 chiffres, ou vide", () => {
    expect([sirenValide(""), sirenValide("123 456 789"), sirenValide("12345678900011"), sirenValide("12345")]).toEqual([true, true, true, false]);
  });
});

describe("qui voit la liste", () => {
  it("seulement qui n'a jamais eu de collab ; une négociation perdue ne compte pas", () => {
    const rien = { collabs: [], briefs: [], invoices: [] };
    expect(jamaisDeCollab(rien)).toBe(true);
    expect(jamaisDeCollab({ ...rien, collabs: [{ status: "perdue" }] })).toBe(true);
    expect(jamaisDeCollab({ ...rien, collabs: [{ status: "archivee" }] })).toBe(false);
    expect(jamaisDeCollab({ ...rien, briefs: [{}] })).toBe(false);
    expect(jamaisDeCollab({ ...rien, invoices: [{}] })).toBe(false);
  });
});

describe("les étapes", () => {
  it("première ouverture : trois à faire, deux en attente", () => {
    expect(etats(base)).toEqual({ infos: "a_faire", instagram: "a_faire", notifications: "a_faire", mediakit: "attente", collab: "attente" });
  });
  it("Instagram bloqué par Meta ou l'agence : en attente, plus à faire", () => {
    const x = etapesDepart({ ...pret, ig: { ouvert: true, lie: false, essais: [essai("pas_autorise")] } });
    expect(x.find((e) => e.id === "instagram")?.etat).toBe("attente");
    expect(prochaineDepart(x)).toBeNull();
  });
  it("un autre échec laisse passer les étapes suivantes, puis revient", () => {
    const ig = { ouvert: true, lie: false, essais: [essai("sans_compte")] };
    expect(prochaineDepart(etapesDepart({ ...pret, ig, push: "default" }))?.id).toBe("notifications");
    expect(prochaineDepart(etapesDepart({ ...pret, ig }))?.id).toBe("instagram");
  });
  it("notifications : absentes si impossibles, coupées exprès ou en aperçu", () => {
    for (const x of [{ push: "unsupported" as const }, { push: null }, { push: "disabled" as const, pushCoupees: true }]) expect(etats({ ...base, ...x })).not.toHaveProperty("notifications");
    expect(etats({ ...base, push: "disabled" }).notifications).toBe("a_faire");
    expect(etats({ ...base, push: "denied" }).notifications).toBe("attente");
  });
  it("Instagram fermé : l'étape disparaît, sauf s'il est déjà lié", () => {
    expect(etats({ ...base, ig: { ouvert: false, lie: false, essais: [] } })).not.toHaveProperty("instagram");
    expect(etats({ ...base, ig: { ouvert: false, lie: true, essais: [] } }).instagram).toBe("fait");
  });
});

describe("la carte du haut", () => {
  it("la liste de départ d'abord, sauf ce qui presse", () => {
    const e = etapesDepart(base);
    expect(carteDepart(e, [tache("todo", null)], false)).toMatchObject({ type: "depart", etape: { id: "infos" } });
    expect(carteDepart(e, [tache("event", 1)], false)).toMatchObject({ type: "tache" });
  });
  it("tout est prêt : le reste, puis le media kit s'il est en ligne, sinon rien", () => {
    const e = etapesDepart(pret);
    expect(carteDepart(e, [tache("todo", null)], true)).toMatchObject({ type: "tache" });
    expect(carteDepart(e, [], true)).toEqual({ type: "partage" });
    expect(carteDepart(e, [], false)).toBeNull();
  });
  it("les stats attendent la connexion Instagram, pas une connexion en échec", () => {
    const l = [tache("stats", null), tache("todo", null)];
    expect(aFairePourDepart(etapesDepart(base), l).map((x) => x.id)).toEqual(["todo"]);
    expect(aFairePourDepart(etapesDepart({ ...base, ig: { ouvert: true, lie: false, essais: [essai("sans_compte")] } }), l)).toHaveLength(2);
  });
  it("la phrase suit l'avancement", () => {
    expect(phraseDepart(etapesDepart(base))).toContain("Bienvenue");
    expect(phraseDepart(etapesDepart(pret))).toContain("Tout est prêt");
    expect(phraseDepart(etapesDepart({ ...pret, mediakitEnLigne: false }))).toContain("de ton côté");
  });
});
