import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Les droits d'Alfred (listes de alfred.sh) suivent les outils du connecteur (supabase/functions/ttp-mcp).
// Alfred ne reçoit que le dossier agents/alfred : un outil ajouté au connecteur sans être classé ici lui
// est refusé, sans bruit, dans tous les passages où Marc n'a pas écrit (audit du 27 novembre 2026, T1).
// Ce test tourne dans le contrôle « build » des PR, celles de la session de Gianni comprises.
const ici = fileURLToPath(new URL("..", import.meta.url));
const dossierMcp = join(ici, "..", "..", "supabase", "functions", "ttp-mcp");
const alfred = readFileSync(join(ici, "alfred.sh"), "utf8");

const sources = readdirSync(dossierMcp)
  .filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"))
  .map((n) => ({ fichier: n, texte: readFileSync(join(dossierMcp, n), "utf8") }));

type Outil = { nom: string; fichier: string; ecrit: boolean };

// Un outil du connecteur : la ligne « name: "…", » indentée de deux espaces, dans tools.ts, admin.ts,
// autonomie.ts, envois.ts, prospection.ts… L'en-tête de l'outil (jusqu'à « run: ») dit s'il écrit.
const outils: Outil[] = sources.flatMap(({ fichier, texte }) => {
  const lignes = [...texte.matchAll(/^ {2}name: "([a-z][a-z0-9_]*)",$/gm)];
  return lignes.map((m, i) => {
    const bloc = texte.slice(m.index, i + 1 < lignes.length ? lignes[i + 1].index : texte.length);
    const run = bloc.search(/^ {2}run:/m);
    return { nom: m[1], fichier, ecrit: /^ {2}write: true,/m.test(run >= 0 ? bloc.slice(0, run) : bloc) };
  });
});
const noms = new Set(outils.map((o) => o.nom));

function liste(nom: string): string[] {
  const m = alfred.match(new RegExp(`^${nom}="([^"]*)"$`, "m"));
  if (!m) throw new Error(`La liste ${nom}="…" est introuvable dans agents/alfred/alfred.sh.`);
  return m[1].split(/\s+/).filter(Boolean);
}
const listes = { lire: liste("lire"), agir: liste("agir"), sur_oui: liste("sur_oui"), interdits: liste("interdits") };
const validesApp = liste("valides_app");

// Le verrou du serveur (supabase/functions/_shared/verrouAgent.ts), lu comme texte : Alfred ne reçoit
// que agents/alfred, ce test compare les deux côtés dans le contrôle « build ».
const verrou = readFileSync(join(ici, "..", "..", "supabase", "functions", "_shared", "verrouAgent.ts"), "utf8");
function ensembleVerrou(debut: RegExp, nom: string): string[] {
  const m = verrou.match(debut);
  if (!m) throw new Error(`${nom} introuvable dans supabase/functions/_shared/verrouAgent.ts.`);
  return [...m[1].matchAll(/"([a-z][a-z0-9_]*)"/g)].map((x) => x[1]);
}
const outilsAValider = ensembleVerrou(/export const OUTILS_A_VALIDER = \[([\s\S]*?)\] as const;/, "OUTILS_A_VALIDER");
const libres = ensembleVerrou(/export const LIBRES_SELON_APPEL = \[([\s\S]*?)\] as const;/, "LIBRES_SELON_APPEL");
const toujours = ensembleVerrou(/const TOUJOURS = new Set\(\[([\s\S]*?)\]\);/, "TOUJOURS");

const QUOI_FAIRE =
  "Classe chaque outil dans UNE liste de agents/alfred/alfred.sh : " +
  "lire (lecture seule et gratuite, permise à Alfred sans message de Marc), " +
  "agir (écrit dans l'app sans risque, permise aussi), " +
  "sur_oui (envoie ou programme : seulement quand Marc a écrit, dans une délégation avec envoi autorisé, ou validé dans la page Agents et rendu à Alfred), " +
  "interdits (refusé quand Marc n'a pas écrit). " +
  "Par défaut, un outil qui écrit, envoie, programme ou coûte (crédits FullEnrich, quota Meta) va dans interdits : " +
  "le mettre dans lire ou agir est une décision de Marc. " +
  "S'il envoie ou ne se défait pas, ajoute-le aussi à besoinValidation (supabase/functions/_shared/verrouAgent.ts), " +
  "et cite-le dans la fiche d'Alfred qui s'en sert (agents/alfred/fiches/), jamais dans son CLAUDE.md.";

describe("Alfred : les droits suivent les outils du connecteur", () => {
  it("les outils du connecteur sont tous lus", () => {
    expect(outils.length, "Aucun outil trouvé dans supabase/functions/ttp-mcp : le dossier a bougé ?").toBeGreaterThan(80);
    // Un outil écrit autrement (« name: » sur la même ligne que l'accolade, par exemple) serait oublié ici.
    const vus = sources.reduce((n, { texte }) => n + [...texte.matchAll(/\bname: "[a-z][a-z0-9_]*"/g)].length, 0);
    expect(vus, "Un outil du connecteur est déclaré autrement : garde « name: \"…\", » seul sur sa ligne, indenté de deux espaces.").toBe(outils.length);
  });

  it("chaque outil du connecteur est classé pour Alfred, dans une seule liste", () => {
    const places = (nom: string) => Object.entries(listes).filter(([, l]) => l.includes(nom)).map(([k]) => k);
    const oublies = outils.filter((o) => places(o.nom).length === 0).map((o) => `${o.nom} (${o.fichier})`);
    expect(oublies, `Outil du connecteur pas classé pour Alfred. ${QUOI_FAIRE}`).toEqual([]);
    const doubles = outils.filter((o) => places(o.nom).length > 1).map((o) => `${o.nom} : ${places(o.nom).join(" et ")}`);
    expect(doubles, `Outil classé dans plusieurs listes de agents/alfred/alfred.sh : garde-le dans une seule. ${QUOI_FAIRE}`).toEqual([]);
  });

  it("le passage des appels a les outils que sa fiche lui demande, et jamais le journal ni un envoi", () => {
    const fiche = readFileSync(join(ici, "fiches", "appels.md"), "utf8");
    const passage = fiche.slice(fiche.indexOf("\n## Les appels de Marc\n"), fiche.indexOf("\n## La cohérence avec les appels\n"));
    const ouverts = /outils_appels=" ([a-z_ ]+) "/.exec(alfred)?.[1].split(" ") ?? [];
    const cites = [...new Set([...passage.matchAll(/`([a-z]+_?[a-z_]*)`/g)].map((m) => m[1]).filter((n) => noms.has(n)))];
    expect(cites.length).toBeGreaterThan(12);
    expect(cites.filter((n) => !listes.lire.includes(n) && !ouverts.includes(n)), "Cité dans « Les appels de Marc », mais refusé dans ce passage (outils_appels, alfred.sh).").toEqual([]);
    expect(ouverts.filter((n) => !listes.agir.includes(n))).toEqual([]);
    for (const n of ["noter_journal", "noter_visio", "noter_echange_contact", "noter_echange_createur", "noter_lecon"]) expect(ouverts).not.toContain(n);
  });

  it("aucune liste de alfred.sh ne vise un outil disparu", () => {
    const tout = [...Object.values(listes).flat(), ...validesApp];
    const inconnus = [...new Set(tout.filter((n) => !noms.has(n)))];
    expect(inconnus, "Nom absent du connecteur (supabase/functions/ttp-mcp) : retire-le de agents/alfred/alfred.sh, ou corrige son nom s'il a été renommé.").toEqual([]);
    for (const k of Object.keys(listes) as (keyof typeof listes)[]) {
      const deux = listes[k].filter((n, i) => listes[k].indexOf(n) !== i);
      expect(deux, `Nom répété dans la liste ${k} de agents/alfred/alfred.sh.`).toEqual([]);
    }
  });

  it("valides_app est égale à OUTILS_A_VALIDER du verrou", () => {
    expect(outilsAValider.length, "OUTILS_A_VALIDER lu vide : sa forme a changé dans verrouAgent.ts ?").toBeGreaterThan(5);
    const manquent = outilsAValider.filter((n) => !validesApp.includes(n));
    const enTrop = validesApp.filter((n) => !outilsAValider.includes(n));
    expect(manquent, "Outil validé par le serveur (OUTILS_A_VALIDER, _shared/verrouAgent.ts) absent de valides_app (agents/alfred/alfred.sh) : Alfred ne pourrait pas le lancer après la validation de Marc.").toEqual([]);
    expect(enTrop, "Outil de valides_app (agents/alfred/alfred.sh) absent de OUTILS_A_VALIDER (_shared/verrouAgent.ts) : il serait ouvert à Alfred sans que le serveur exige de validation.").toEqual([]);
    expect(validesApp.filter((n, i) => validesApp.indexOf(n) !== i), "Nom répété dans valides_app.").toEqual([]);
  });

  it("valides_app n'ouvre jamais sans validation un outil de sur_oui ou interdits", () => {
    // Dans le passage lancé par une validation de la page Agents, valides_app est ouverte : un outil
    // fermé d'habitude (sur_oui, interdits) n'y va que si le serveur le valide à chaque appel.
    const fermes = validesApp.filter((n) => listes.sur_oui.includes(n) || listes.interdits.includes(n));
    const sansVerrou = fermes.filter((n) => !toujours.includes(n) && !["supprimer_element", "reglages_app", "preparer_facture", "inviter_rdv"].includes(n));
    expect(sansVerrou, "Outil de sur_oui ou interdits ouvert par valides_app alors que le serveur ne le valide pas à chaque appel (TOUJOURS, _shared/verrouAgent.ts) : décision de Marc.").toEqual([]);
  });

  it("un appel libre selon le serveur est toujours ouvert à Alfred", () => {
    // proposer_action lui répond alors « lance le toi même » : fermé ici, il serait dans une impasse.
    expect(libres.length).toBeGreaterThan(5);
    expect(libres.filter((n) => !listes.agir.includes(n)), "Outil de LIBRES_SELON_APPEL (_shared/verrouAgent.ts) absent de agir (agents/alfred/alfred.sh).").toEqual([]);
    expect(libres.filter((n) => !outilsAValider.includes(n)), "LIBRES_SELON_APPEL ne liste que des outils de OUTILS_A_VALIDER.").toEqual([]);
  });

  it("un outil qui écrit n'est jamais dans lire", () => {
    const ecrivent = outils.filter((o) => o.ecrit && listes.lire.includes(o.nom)).map((o) => o.nom);
    expect(ecrivent, `Outil marqué write: true rangé dans lire (agents/alfred/alfred.sh). ${QUOI_FAIRE}`).toEqual([]);
  });

  it("envoyer ou programmer un mail n'est jamais permis sans « oui »", () => {
    const envois = ["envoyer_brouillon", "envoyer_brouillons_valides", "programmer_envoi", "envoyer_mail", "envoyer_dm"];
    const ouverts = envois.filter((n) => listes.lire.includes(n) || listes.agir.includes(n));
    expect(ouverts, "Un outil d'envoi est dans lire ou agir de agents/alfred/alfred.sh : il va dans sur_oui (ou interdits).").toEqual([]);
    expect(listes.sur_oui, "Un lot de prospection passe par la file d'envoi (programmer_envoi), dans sur_oui.").toContain("programmer_envoi");
  });
});
