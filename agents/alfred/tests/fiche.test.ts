import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { chercher, KITS, lireFiches, PASSAGES, plat, reglesDuPassage, rendre, sectionsDuJour, trouver } from "../fiche.mjs";

// Un Alfred plus léger (27 décembre 2026) : il lit la section utile, plus la fiche entière, et le
// programme lui colle d'office les règles de son passage.
const ici = new URL("..", import.meta.url).pathname.replace(/%20/g, " ");
const tronc = readFileSync(join(ici, "CLAUDE.md"), "utf8");
const programme = readFileSync(join(ici, "alfred.sh"), "utf8");
type Section = { titre: string; texte: string };
type Fiche = { fiche: string; intro: string; sections: Section[] };
const fiches: Fiche[] = lireFiches();
const toutes = fiches.flatMap((f) => f.sections.map((s) => ({ fiche: f.fiche, ...s })));

describe("fiche.mjs : une section à la fois", () => {
  it("retrouve chaque section par son titre exact, et une seule", () => {
    for (const s of toutes) expect(trouver(s.titre, fiches).map((x: Section) => x.titre), s.titre).toEqual([s.titre]);
  });

  it("le titre court, sans accent, sans la date, par numéro ou par nom de fiche", () => {
    expect(trouver("la boite zero", fiches)[0].titre).toMatch(/^La boîte zéro/);
    expect(trouver("reactivite:3", fiches).map((s: Section) => s.titre)).toEqual([expect.stringMatching(/^3\. Ses ordres/)]);
    expect(trouver("reactivite:3 bis", fiches)).toHaveLength(1);
    expect(trouver("fiches/voix.md", fiches)).toHaveLength(fiches.find((f) => f.fiche === "voix")!.sections.length);
  });

  it("un titre flou ou inconnu : il propose, il ne devine pas", () => {
    const flou = rendre(["Le bilan"], fiches);
    expect(flou.texte).toBe("");
    expect(flou.manque[0]).toMatch(/plusieurs sections/);
    expect(rendre(["Rien de ce nom"], fiches).manque[0]).toMatch(/cherche/);
  });

  it("cherche : la section dont c'est le sujet passe devant", () => {
    expect(chercher("code promo", fiches)[0].titre).toMatch(/^Les codes promo/);
    expect(chercher("", fiches)).toEqual([]);
  });

  it("en ligne de commande : la section sort, une erreur se voit", () => {
    const lancer = (...a: string[]) => execFileSync(process.execPath, [join(ici, "fiche.mjs"), ...a], { encoding: "utf8" });
    expect(lancer("La boîte zéro")).toContain("## La boîte zéro");
    expect(() => lancer("Rien de ce nom")).toThrow();
  });
});

describe("les règles collées à chaque passage", () => {
  it("chaque passage et chaque kit trouve toutes ses sections", () => {
    for (const m of Object.keys(PASSAGES)) expect(reglesDuPassage(m, fiches, { vocal: true }).manque, m).toEqual([]);
    for (const k of Object.keys(KITS)) expect(rendre(KITS[k], fiches).manque, k).toEqual([]);
  });

  it("chaque sorte de passage d'alfred.sh a les siennes", () => {
    const modes = new Set([...programme.matchAll(/\bmode="(l[ae'][^"$]+)"/g)].map((m) => m[1]));
    expect(modes.size).toBeGreaterThan(15);
    for (const m of modes) expect(Object.keys(PASSAGES), m).toContain(m);
  });

  it("un kit ou une section tient dans la sortie d'une commande (30 000 caractères), sinon la fin est coupée", () => {
    for (const k of Object.keys(KITS)) expect(rendre(KITS[k], fiches).texte.length, k).toBeLessThan(29_000);
    for (const s of toutes) expect(s.texte.length, s.titre).toBeLessThan(25_000);
  });

  it("les règles collées rappellent de lire la section du sujet (essai du 27 décembre 2026 : sans ça, il répondait de tête)", () => {
    expect(programme).toContain("lis la section du sujet : node fiche.mjs");
    expect(tronc).toContain("Pas de réponse sans la section du sujet");
  });

  it("un vocal ajoute sa règle, le reste du temps elle n'est pas là", () => {
    expect(reglesDuPassage("la réponse à Marc", fiches, { vocal: true }).texte).toContain("## 11. Les vocaux");
    expect(reglesDuPassage("la réponse à Marc", fiches).texte).not.toContain("## 11. Les vocaux");
  });

  it("ce que la relecture du 27 décembre 2026 avait trouvé perdu", () => {
    const regles = (m: string) => reglesDuPassage(m, fiches).texte;
    // Les demandes en cours, reprises aux points ; le vocabulaire des vocaux, réécrit le matin.
    for (const m of ["la réponse à Marc", "le point du matin", "le point du soir", "la veille"]) expect(regles(m), m).toContain("etat/demandes.md");
    expect(regles("le point du matin")).toContain("etat/vocabulaire.txt");
    // Ce que Marc valide part tout seul (1er janvier 2027) : seule la prospection, ou un échec, revient à Alfred.
    expect(regles("les nouvelles de l'app")).toMatch(/Mail parti[\s\S]*programmer_envoi[\s\S]*Pas parti/);
    expect(tronc).toContain("s'ajoute à `REDACTION.md`");
  });

  it("une réponse rapide reste légère, tronc compris", () => {
    expect(tronc.length + reglesDuPassage("la réponse à Marc", fiches).texte.length).toBeLessThan(66_000);
  });

  it("le lundi et le début du mois n'arrivent au point du matin que le bon jour (1er janvier 2027)", () => {
    const du = (jour?: string) => sectionsDuJour("le point du matin", jour);
    const lundi = ["Le lundi, en plus", "Le regard d'un patron"];
    const mois = "Le début du mois, en plus";
    expect(du("2027-01-12")).toEqual([]); // un mardi ordinaire
    expect(du("2027-01-11")).toEqual(lundi);
    expect(du("2027-02-02")).toEqual([mois]); // un mardi 2
    expect(du("2027-02-01")).toEqual([...lundi, mois]); // un lundi 1er
    expect(du("2027-03-08")).toEqual(lundi); // le deuxième lundi du mois
    expect(du("2027-06-07")).toEqual([...lundi, mois]); // le premier lundi tombe le 7
    // Sans date, ou avec une date illisible : tout, plutôt qu'un oubli.
    for (const x of [undefined, "", "demain", "2027-13-45"]) expect(du(x), String(x)).toEqual([...lundi, mois]);
    expect(sectionsDuJour("le point du soir", "2027-01-11")).toEqual([]);
    expect(reglesDuPassage("le point du matin", fiches, { jour: "2027-01-11" }).texte).toContain("\n## Le lundi, en plus");
    expect(reglesDuPassage("le point du matin", fiches, { jour: "2027-01-12" }).texte).not.toContain("\n## Le lundi, en plus");
    expect(programme).toMatch(/fiche\.mjs passage "\$mode" --jour/);
  });

  it("le dimanche à 22 h, sa semaine se relit ; l'examen de 10 h n'a aucun outil de l'app (2 janvier 2027)", () => {
    const nuit = (jour?: string) => sectionsDuJour("la préparation de nuit", jour);
    expect(nuit("2027-01-10")).toEqual(["Ton bilan du dimanche soir"]);
    for (const j of ["2027-01-04", "2027-01-07"]) expect(nuit(j), j).toEqual([]);
    expect(nuit(undefined)).toEqual(["Ton bilan du dimanche soir"]);
    const dimanche = reglesDuPassage("la préparation de nuit", fiches, { jour: "2027-01-10" });
    expect(dimanche.manque).toEqual([]);
    for (const x of ["qualite_alfred", "pages_vente", "etat/suivi.md", "Le carnet de phrases"]) expect(dimanche.texte, x).toContain(x);
    expect(programme).toContain("Ton bilan du dimanche soir");
  });

  it("avant une page de vente, un seul kit : le deal, la page, l'idée, la réponse (guide de Gianni et Marc, janvier 2027)", () => {
    const { texte, manque } = rendre(KITS.page, fiches);
    expect(manque).toEqual([]);
    for (const x of ["`ouvrir_deal`", "`preparer_page_vente`", "`mettre_en_ligne_page_vente`", "Deux ou trois idées par créateur", "Ce qui nous intéresse", "zéro erreur"]) expect(texte, x).toContain(x);
    expect(tronc).toContain("`kit page`");
  });

  it("une vidéo qui cale : un seul kit, collé d'office au point contenu et à la veille (2 janvier 2027)", () => {
    const { texte, manque } = rendre(KITS.video, fiches);
    expect(manque).toEqual([]);
    for (const x of ["## La grille d'une vidéo qui retient", "## Comment une vidéo est diffusée", "## Pourquoi une vidéo cale", "## Ce qui bloque une vidéo", "## Les chiffres d'une vidéo, pour une marque", "## Les 8 leviers de l'attention"]) expect(texte, x).toContain(x);
    // Un fait du réseau et un conseil de métier ne se disent pas pareil, et personne ne promet de vues.
    for (const x of ["**(piste)**", "Jamais de promesse de vues", "un seul", "peu de vues ne prouve aucune sanction"]) expect(texte.toLowerCase(), x).toContain(x.toLowerCase());
    expect(reglesDuPassage("le point contenu des créateurs", fiches).texte).toContain("## Pourquoi une vidéo cale");
    expect(reglesDuPassage("la veille créative de la semaine", fiches).texte).toContain("## Avant de tourner, et dans un brief");
    expect(tronc).toContain("`kit video`");
  });

  it("une idée : la méthode entière dans un seul kit, des preuves avant les idées (2 janvier 2027)", () => {
    const { texte, manque } = rendre(KITS.idees, fiches);
    expect(manque).toEqual([]);
    for (const x of ["## Trouver une idée vraiment originale", "## Avant de tourner, et dans un brief", "## La grille d'une vidéo qui retient", "## Les 8 leviers de l'attention"]) expect(texte, x).toContain(x);
    // Les pages « marque » ne pèsent que sur une idée pour une marque : la méthode y mène.
    expect(texte).toContain("`node fiche.mjs kit idees-marque`");
    const marque = rendre(KITS["idees-marque"], fiches);
    expect(marque.manque).toEqual([]);
    for (const x of ["## Les idées de vidéo pour une marque", "## Une bonne idée de vidéo", "`node fiche.mjs kit idees`"]) expect(marque.texte, x).toContain(x);
    // La matière d'abord, la vidéo vraiment regardée, trois origines, un seul travail, et ce que l'idée a donné.
    for (const x of ["`matiere_idees`", "node telegram.mjs telecharger", "Sa recette, en une phrase", "Trois idées, trois origines", "Et trois fins", "**le moment**", "Un seul travail par idée", "Aucune promesse de vues", "`suivre_idee`"]) expect(texte, x).toContain(x);
    // Le tronc y mène, pour une idée demandée comme pour un oui ; la veille du jeudi et le point contenu aussi.
    expect(tronc.match(/`kit idees`/g)).toHaveLength(2);
    const veille = reglesDuPassage("la veille créative de la semaine", fiches).texte;
    for (const x of ["## Trouver une idée vraiment originale", "trois idées les plus fortes"]) expect(veille, x).toContain(x);
    expect(rendre(["Les vidéos qui cartonnent"], fiches).texte).toContain("sa suite, le jour même");
    // Un bouton porte 64 octets : au delà, la ligne reste du texte et Marc n'a rien à toucher.
    for (const [, message] of texte.matchAll(/Bouton : [^=\n]+ = ([^\n`]+)/g)) expect(Buffer.byteLength(message.trim()), message).toBeLessThanOrEqual(64);
  });

  it("alfred.sh les colle, et revient aux fiches entières si la commande échoue", () => {
    expect(programme).toContain('regles=$(node fiche.mjs passage "$mode"');
    expect(programme).toContain("Commence par lire fiches/telegram.md et fiches/reactivite.md.");
    expect(programme.indexOf("regles=$(node fiche.mjs")).toBeLessThan(programme.indexOf('claude -p "$consigne"'));
  });
});

describe("aucune section oubliée", () => {
  it("chaque section est citée par le tronc, collée à un passage, dans un kit, ou dans une fiche lue en entier", () => {
    const connu = new Set<string>();
    for (const m of Object.keys(PASSAGES)) for (const x of reglesDuPassage(m, fiches, { vocal: true }).texte.matchAll(/^## (.+)$/gm)) connu.add(x[1].trim());
    for (const k of Object.keys(KITS)) for (const x of rendre(KITS[k], fiches).texte.matchAll(/^## (.+)$/gm)) connu.add(x[1].trim());
    for (const [, t] of tronc.matchAll(/« ([^«»]{5,90}) »/g)) for (const s of trouver(t, fiches)) connu.add(s.titre);
    const t = plat(tronc);
    const oubliees = toutes
      .filter((s) => !connu.has(s.titre) && !["linkedin", "x"].includes(s.fiche) && !t.includes(plat(s.titre.split(" (")[0])))
      .filter((s) => !(s.fiche === "reactivite" && new RegExp(`(\\b|:)${s.titre.split(".")[0]}\\b`).test(tronc)));
    expect(oubliees.map((s) => `${s.titre} (${s.fiche})`)).toEqual([]);
  });

  it("chaque « voir « … » » du tronc mène à une seule section", () => {
    const titresDuTronc = [...tronc.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    for (const [, t] of tronc.matchAll(/voir « ([^«»]+?) »/g)) {
      if (titresDuTronc.some((x) => x.startsWith(t))) continue;
      expect(trouver(t, fiches), t).toHaveLength(1);
    }
  });
});
