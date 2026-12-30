import { describe, expect, it } from "vitest";
import {
  choisirRappel,
  jourParis,
  jourStatsPost,
  lienRappel,
  messageRappel,
  rappelsPossibles,
  statsDuMoisEnvoyees,
  texteRappel,
  type RappelIn,
  type RcBrief,
  type RcCollab,
} from "./rappelsCreateurs.ts";

// Données fictives uniquement (marques et ids inventés).
const AUJ = "2026-11-18";
const vide = (p: Partial<RappelIn> = {}): RappelIn => ({
  aujourdhui: AUJ, briefs: [], collabs: [], etapes: [], posts: [], docs: [], statsMois: "2026-11", suiviLecture: true, ...p,
});
const brief = (p: Partial<RcBrief> & { id: string }): RcBrief => ({ brand: "Alpha", due: null, status: "cours", read_at: null, concept: null, concept_status: null, ...p });
const collab = (p: Partial<RcCollab> & { id: string }): RcCollab => ({ brand: "Alpha", step: 4, status: "active", brief_id: null, ...p });
const post = (createdAt: string, chiffres: Record<string, number> = {}) => ({ id: "p1", collab_id: "c1", created_at: createdAt, ...chiffres });

describe("rendu de contenu", () => {
  it("échéance aujourd'hui : rappel du jour, vers Missions", () => {
    const r = choisirRappel(vide({ briefs: [brief({ id: "b1", due: AUJ })] }));
    expect(r).toMatchObject({ type: "rendu", jours: 0, marque: "Alpha", onglet: "missions", item: "b1" });
    expect(lienRappel(r!)).toBe("/?open=cs-tab&tab=missions&item=b1");
  });

  it("échéance demain (date française) : rappel de la veille", () => {
    expect(choisirRappel(vide({ briefs: [brief({ id: "b1", due: "19/11/2026" })] }))).toMatchObject({ type: "rendu", jours: 1 });
  });

  it("rien pour après-demain, une échéance passée ou sans date", () => {
    for (const due of ["2026-11-20", "2026-11-22", "2026-11-17", null, "à voir"]) {
      expect(choisirRappel(vide({ briefs: [brief({ id: "b1", due })] }))).toBeNull();
    }
  });

  it("brief terminé ou « À valider » (contenu déjà rendu) : rien", () => {
    expect(choisirRappel(vide({ briefs: [brief({ id: "b1", due: AUJ, status: "Terminé" })] }))).toBeNull();
    expect(choisirRappel(vide({ briefs: [brief({ id: "b1", due: AUJ, status: "À valider" })] }))).toBeNull();
  });

  it("collab au-delà du tournage (contenu validé) ou pas encore au brief : rien", () => {
    const b = brief({ id: "b1", due: AUJ });
    expect(choisirRappel(vide({ briefs: [b], collabs: [collab({ id: "c1", brief_id: "b1", step: 5 })] }))).toBeNull();
    expect(choisirRappel(vide({ briefs: [b], collabs: [collab({ id: "c1", brief_id: "b1", step: 1 })] }))).toBeNull();
    expect(choisirRappel(vide({ briefs: [b], collabs: [collab({ id: "c1", brief_id: "b1", step: 4 })] }))).toMatchObject({ type: "rendu" });
  });

  it("dans trois jours : rappel, mais après le brief pas lu, qui n'a que ce jour", () => {
    const b1 = brief({ id: "b1", due: "2026-11-21" });
    const r = choisirRappel(vide({ briefs: [b1] }));
    expect(r).toMatchObject({ type: "rendu", jours: 3 });
    expect(texteRappel(r!, "fr").title).toBe("Dans 3 jours : ton contenu Alpha");
    expect(texteRappel(r!, "en").title).toBe("In 3 days: your Alpha content");
    const e = vide({ briefs: [b1], collabs: [collab({ id: "c1", brief_id: "b1", step: 2 })], etapes: [{ collab_id: "c1", step: 2, reached_at: "2026-11-16T09:00:00Z" }] });
    expect(rappelsPossibles(e).map((x) => x.type)).toEqual(["brief", "rendu"]);
  });

  it("contenu déjà déposé, ou collab perdue : rien ; dépôts illisibles : le rappel part", () => {
    const now = Date.parse("2026-11-18T07:00:00Z");
    const briefs = [brief({ id: "b1", due: AUJ })];
    const collabs = [collab({ id: "c1", brief_id: "b1" })];
    const depot = { type: "contenu", name: "Contenu Alpha · 17 nov.", path: "creator-uploads/u1/a.mp4", created_at: "2026-11-17T10:00:00Z", collab_id: "c1" };
    expect(choisirRappel(vide({ briefs, collabs, contenus: [depot] }), now)).toBeNull();
    expect(choisirRappel(vide({ briefs, collabs, contenus: [{ ...depot, collab_id: "autre" }] }), now)).toMatchObject({ type: "rendu" });
    expect(choisirRappel(vide({ briefs, collabs, contenus: null }), now)).toMatchObject({ type: "rendu" });
    expect(choisirRappel(vide({ briefs, collabs: [{ ...collabs[0], status: "perdue" }] }), now)).toBeNull();
  });

  it("aujourd'hui passe avant demain", () => {
    const r = rappelsPossibles(vide({ briefs: [brief({ id: "b1", brand: "Beta", due: "2026-11-19" }), brief({ id: "b2", brand: "Gamma", due: AUJ })] }));
    expect(r.map((x) => x.marque)).toEqual(["Gamma", "Beta"]);
  });
});

describe("stats à 7 jours", () => {
  const collabs = [collab({ id: "c1", step: 6 })];

  it("post publié il y a 7 jours (heure de Paris) sans chiffre : rappel du jour", () => {
    // 11 nov. 23 h 30 à Paris (22 h 30 UTC) : dues le 18 nov., pas le 19.
    const r = choisirRappel(vide({ collabs, posts: [post("2026-11-11T22:30:00Z")] }));
    expect(r).toMatchObject({ type: "stats-post", marque: "Alpha", onglet: "missions", item: "c1" });
  });

  it("chiffres déjà envoyés, autre jour, collab perdue ou table absente : rien", () => {
    expect(choisirRappel(vide({ collabs, posts: [post("2026-11-11T10:00:00Z", { views: 1200 })] }))).toBeNull();
    expect(choisirRappel(vide({ collabs, posts: [post("2026-11-12T10:00:00Z")] }))).toBeNull();
    expect(choisirRappel(vide({ collabs: [collab({ id: "c1", status: "perdue" })], posts: [post("2026-11-11T10:00:00Z")] }))).toBeNull();
    expect(choisirRappel(vide({ collabs, posts: null }))).toBeNull();
  });

  it("jour attendu calculé à l'heure de Paris", () => {
    expect(jourStatsPost("2026-11-11T22:30:00Z")).toBe("2026-11-18");
    expect(jourStatsPost("2026-11-11T21:30:00Z")).toBe("2026-11-18");
    expect(jourStatsPost("2026-11-11T23:30:00Z")).toBe("2026-11-19"); // 0 h 30 le 12 à Paris
    expect(jourStatsPost("")).toBe("");
  });
});

describe("brief pas lu", () => {
  const b = brief({ id: "b1", due: "2026-12-10" });
  const c = collab({ id: "c1", brief_id: "b1", step: 2 });
  const transmis = (iso: string) => [{ collab_id: "c1", step: 2, reached_at: iso }];

  it("transmis il y a 2 jours, pas lu : rappel, puis à 5 jours", () => {
    expect(choisirRappel(vide({ briefs: [b], collabs: [c], etapes: transmis("2026-11-16T09:00:00Z") }))).toMatchObject({ type: "brief", marque: "Alpha", item: "b1" });
    expect(choisirRappel(vide({ briefs: [b], collabs: [c], etapes: transmis("2026-11-13T09:00:00Z") }))).toMatchObject({ type: "brief" });
  });

  it("à 1, 3 ou 6 jours : rien (pas de relance chaque matin)", () => {
    for (const iso of ["2026-11-17T09:00:00Z", "2026-11-15T09:00:00Z", "2026-11-12T09:00:00Z"]) {
      expect(choisirRappel(vide({ briefs: [b], collabs: [c], etapes: transmis(iso) }))).toBeNull();
    }
  });

  it("dernière arrivée à l'étape 2 : un retour en arrière remet le compteur", () => {
    const etapes = [...transmis("2026-11-01T09:00:00Z"), ...transmis("2026-11-16T09:00:00Z")];
    expect(choisirRappel(vide({ briefs: [b], collabs: [c], etapes }))).toMatchObject({ type: "brief" });
  });

  it("déjà lu, concept proposé, sans suivi de lecture, sans date de transmission, ou brief seul : rien", () => {
    const etapes = transmis("2026-11-16T09:00:00Z");
    expect(choisirRappel(vide({ briefs: [{ ...b, read_at: "2026-11-17T08:00:00Z" }], collabs: [c], etapes }))).toBeNull();
    expect(choisirRappel(vide({ briefs: [{ ...b, concept: "Une idée" }], collabs: [c], etapes }))).toBeNull();
    expect(choisirRappel(vide({ briefs: [b], collabs: [c], etapes, suiviLecture: false }))).toBeNull();
    expect(choisirRappel(vide({ briefs: [b], collabs: [c], etapes: [] }))).toBeNull();
    expect(choisirRappel(vide({ briefs: [b], collabs: [], etapes }))).toBeNull();
  });

  it("collab passée à l'étape 3 (concept validé) : rien", () => {
    expect(choisirRappel(vide({ briefs: [b], collabs: [{ ...c, step: 3 }], etapes: transmis("2026-11-16T09:00:00Z") }))).toBeNull();
  });
});

describe("stats du mois", () => {
  const debut = (jour: string, p: Partial<RappelIn> = {}) => vide({ aujourdhui: `2026-12-0${jour}`, statsMois: "2026-11", ...p });

  it("du 1er au 3 du mois, stats pas cochées : rappel vers l'Accueil", () => {
    for (const j of ["1", "2", "3"]) {
      expect(choisirRappel(debut(j))).toMatchObject({ type: "stats-mois", ref: "2026-12", onglet: "accueil" });
    }
    expect(lienRappel(choisirRappel(debut("1"))!)).toBe("/?open=cs-tab&tab=accueil");
  });

  it("le 4, mois coché par l'agence, captures déjà envoyées ou dossier illisible : rien", () => {
    expect(choisirRappel(debut("4"))).toBeNull();
    expect(choisirRappel(debut("1", { statsMois: "2026-12" }))).toBeNull();
    const capture = { type: "stats", name: "Stats · 1 déc.", path: "creator-uploads/u1/a.png", created_at: "2026-12-01T07:00:00Z", collab_id: null };
    expect(choisirRappel(debut("2", { docs: [capture] }))).toBeNull();
    expect(choisirRappel(debut("1", { docs: null }))).toBeNull();
  });

  it("captures : seulement les siennes, du mois de Paris, hors stats d'un post", () => {
    const d = { type: "stats", name: "Stats · 1 déc.", path: "creator-uploads/u1/a.png", created_at: "2026-11-30T23:30:00Z" };
    expect(statsDuMoisEnvoyees([d], "2026-12")).toBe(true); // 0 h 30 le 1er à Paris
    expect(statsDuMoisEnvoyees([{ ...d, path: "agence/a.png" }], "2026-12")).toBe(false);
    expect(statsDuMoisEnvoyees([{ ...d, collab_id: "c1" }], "2026-12")).toBe(false);
    expect(statsDuMoisEnvoyees([{ ...d, name: "Stats Alpha · 1 déc." }], "2026-12")).toBe(false);
    expect(statsDuMoisEnvoyees([{ ...d, created_at: "2026-11-30T21:00:00Z" }], "2026-12")).toBe(false);
  });
});

describe("priorité : un seul rappel, le plus urgent", () => {
  const tout = (p: Partial<RappelIn> = {}) =>
    vide({
      aujourdhui: "2026-12-02",
      statsMois: "2026-11",
      briefs: [brief({ id: "b1", brand: "Alpha", due: "2026-12-03" }), brief({ id: "b2", brand: "Beta", due: "2026-12-20" })],
      collabs: [collab({ id: "c1", brand: "Alpha", brief_id: "b1", step: 4 }), collab({ id: "c2", brand: "Beta", brief_id: "b2", step: 2 }), collab({ id: "c3", brand: "Gamma", step: 6 })],
      etapes: [{ collab_id: "c2", step: 2, reached_at: "2026-11-30T09:00:00Z" }],
      posts: [{ id: "p3", collab_id: "c3", created_at: "2026-11-25T10:00:00Z" }],
      ...p,
    });

  it("ordre : rendu, stats à 7 jours, brief pas lu, stats du mois", () => {
    expect(rappelsPossibles(tout()).map((r) => r.type)).toEqual(["rendu", "stats-post", "brief", "stats-mois"]);
    expect(choisirRappel(tout())).toMatchObject({ type: "rendu", marque: "Alpha" });
  });

  it("sans rendu : stats à 7 jours ; puis brief ; puis stats du mois", () => {
    const sansRendu = tout({ briefs: [brief({ id: "b2", brand: "Beta", due: "2026-12-20" })] });
    expect(choisirRappel(sansRendu)?.type).toBe("stats-post");
    expect(choisirRappel({ ...sansRendu, posts: [] })?.type).toBe("brief");
    expect(choisirRappel({ ...sansRendu, posts: [], etapes: [] })?.type).toBe("stats-mois");
  });

  it("rien ne presse : aucun rappel", () => {
    expect(choisirRappel(vide())).toBeNull();
  });
});

describe("textes", () => {
  const types = [
    { type: "rendu", ref: "b1", marque: "Alpha", jours: 0, onglet: "missions" },
    { type: "rendu", ref: "b1", marque: "Alpha", jours: 1, onglet: "missions" },
    { type: "stats-post", ref: "p1", marque: "Alpha", onglet: "missions" },
    { type: "brief", ref: "b1", marque: "Alpha", onglet: "missions" },
    { type: "stats-mois", ref: "2026-12", marque: "", onglet: "accueil" },
  ] as const;

  it("courts, tutoiement, sans emoji, sans tiret long ni montant, en français et en anglais", () => {
    for (const r of types) {
      for (const lang of ["fr", "en"] as const) {
        const { title, body } = texteRappel(r, lang);
        expect(title.length).toBeLessThanOrEqual(45);
        expect(body.length).toBeLessThanOrEqual(80);
        expect(`${title} ${body}`).not.toMatch(/[\p{Extended_Pictographic}—–€$]/u);
        if (lang === "fr") expect(`${title} ${body}`).not.toMatch(/\bvous\b/i);
      }
    }
    expect(texteRappel(types[0], "fr").title).toBe("Aujourd'hui : ton contenu Alpha");
    expect(texteRappel(types[1], "en").title).toBe("Tomorrow: your Alpha content");
  });

  it("sans marque : titre sans trou", () => {
    expect(texteRappel({ ...types[3], marque: "" }, "fr").title).toBe("Un brief t'attend");
    expect(texteRappel({ ...types[0], marque: "" }, "fr").title).toBe("Aujourd'hui : ton contenu à rendre");
  });

  it("une notification par jour sur l'appareil (tag daté)", () => {
    expect(messageRappel(types[2], "fr", AUJ)).toMatchObject({ tag: "ttp-rappel-2026-11-18", url: "/?open=cs-tab&tab=missions" });
  });

  it("jour de Paris d'un instant", () => {
    expect(jourParis("2026-11-17T23:30:00Z")).toBe("2026-11-18");
    expect(jourParis("pas une date")).toBe("");
  });
});

describe("publication", () => {
  const c = (step: number, publication_le: string | null, status = "active") => collab({ id: "c1", step, status, publication_le });

  it("contenu validé : la veille et le jour même, vers la collab", () => {
    const auj = choisirRappel(vide({ collabs: [c(5, AUJ)] }))!;
    expect(auj).toMatchObject({ type: "publication", jours: 0, item: "c1", onglet: "missions" });
    expect(texteRappel(auj, "fr").title).toBe("Aujourd'hui : publie ton contenu Alpha");
    expect(texteRappel(choisirRappel(vide({ collabs: [c(5, "2026-11-19")] }))!, "en").title).toBe("Tomorrow: post your Alpha content");
  });

  it("pas encore validé, déjà publié, autre jour, collab perdue ou sans date : rien", () => {
    for (const x of [c(4, AUJ), c(6, AUJ), c(5, "2026-11-17"), c(5, "2026-11-20"), c(5, AUJ, "perdue"), c(5, null)]) {
      expect(choisirRappel(vide({ collabs: [x] }))).toBeNull();
    }
  });

  it("un contenu à rendre passe avant", () => {
    const e = vide({ briefs: [brief({ id: "b1", brand: "Beta", due: AUJ })], collabs: [c(5, AUJ)] });
    expect(rappelsPossibles(e).map((r) => r.type)).toEqual(["rendu", "publication"]);
  });
});
