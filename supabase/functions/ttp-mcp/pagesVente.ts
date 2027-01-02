// ============================================================================
// ttp-mcp/pagesVente.ts : les pages de vente, préparées et modifiées par Alfred (demande de Marc,
// 28 décembre 2026 : « fais en sorte qu'Alfred puisse modifier comme il veut les fichiers par
// créateurs »). Fondateurs seulement. Quatre outils :
//   • `pages_vente` LIT : la liste, une page en entier, ou le dossier de vente d'un créateur ;
//   • `preparer_page_vente` crée le brouillon d'une marque (chiffres du media kit, prix de la grille) ;
//   • `modifier_page_vente` change n'importe quel texte, image, vidéo, prix ou formule : d'une page,
//     du bloc d'un créateur dans une page, ou de son dossier de vente ;
//   • `mettre_en_ligne_page_vente` montre la page à qui a le lien.
// Ce qui tient Alfred : les trois premiers n'écrivent que des brouillons, qu'aucune marque ne voit.
// Mettre en ligne se valide (_shared/verrouAgent.ts), sur UNE version : si la page a changé depuis
// la carte de Marc, rien ne part. Couper un lien est libre. Le lien n'est donné qu'une fois en ligne.
// Règles pures : _shared/pageVente.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { grilleDuRoster } from "./grille.ts";
import { readAppState } from "../_shared/appState.ts";
import { titleCase } from "../_shared/controle.ts";
import { alertesExclu, foldName, readExclusivites, texteAlerte } from "../_shared/exclusivites.ts";
import { lignePage } from "../_shared/lienApp.ts";
import { nomDuRoster } from "../_shared/nomRoster.ts";
import {
  aRepublier, avertissements, changerLanguePage, COMPOS, depuisUnites, etatPage, euros, ficheDepuisPage, jourFr, lienPage, lireFiche, lirePage, modifier, nouvellePage, pagesASuivre, problemes, rafraichir, resumeSuivi, unitesChangees, unitesGrille,
  type DealOuvert, type LigneCreateur, type LigneSuivi, type Modification, type PageVente,
} from "../_shared/pageVente.ts";
import type { ReleveLu } from "../_shared/pointsCreateur.ts";
import { composer, grillePrix } from "../_shared/prixGrille.ts";
import { readTarifGrid } from "../_shared/tarif.ts";
import { str } from "../_shared/texteSur.ts";

type Json = Record<string, unknown>;
type Ligne = { id: string; jeton: string; marque: string; prospect_id: string | null; brouillon: unknown; publie: unknown; publie_le: string | null; coupe_le: string | null; version: number; maj_par: string | null; maj_le: string };
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const jourParis = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MINIMUM = 500; // DEAL_MINIMUM_HT de src/lib/devisPlus.ts
const PAR = "Alfred";
const ETAT = { brouillon: "brouillon", en_ligne: "en ligne", expiree: "expirée", coupee: "coupée" } as const;
const absente = (e: { code?: string } | null) => e?.code === "42P01" || e?.code === "PGRST205";
const muette = (e: { code?: string; message?: string } | null) => fail(absente(e) ? "Les pages de vente ne sont pas encore ouvertes : le SQL du 28 décembre 2026 n'est pas lancé. Dis le à Marc." : `Lecture impossible : ${e?.message ?? "réessaie dans un instant"}`);

/** La page demandée, par son id ou par le nom de la marque (la plus récente). */
async function trouver(sb: SupabaseClient, v: string): Promise<Ligne | ReturnType<typeof fail>> {
  if (UUID.test(v)) {
    const { data, error } = await sb.from("propositions").select("*").eq("id", v).maybeSingle();
    return error ? muette(error) : (data as Ligne | null) ?? fail("Aucune page avec cet id : pages_vente donne la liste.");
  }
  const { data, error } = await sb.from("propositions").select("*").order("created_at", { ascending: false }).limit(300);
  if (error) return muette(error);
  return ((data as Ligne[]) ?? []).find((l) => foldName(l.marque) === foldName(v)) ?? fail(`Aucune page pour « ${v} » : pages_vente donne la liste.`);
}
const estRate = (x: unknown): x is ReturnType<typeof fail> => !!(x as { isError?: boolean }).isError;

async function roster(sb: SupabaseClient): Promise<LigneCreateur[]> {
  const { data } = await sb.from("creators").select("id, name, handle, niche, ville, photo_url, mediakit, ig").limit(2000);
  return (data as LigneCreateur[] | null) ?? [];
}
function duRoster(liste: LigneCreateur[], saisi: string): LigneCreateur | ReturnType<typeof fail> {
  if (!liste.length) return fail("Roster illisible pour le moment, réessaie dans un instant.");
  const r = nomDuRoster(saisi, liste.map((c) => c.name));
  return !r || "erreur" in r ? fail(`Créateur refusé : ${r && "erreur" in r ? r.erreur : "nom vide."}`) : liste.find((c) => c.name === r.nom)!;
}

/** Prix et planchers de la grille pour les formules de départ. */
async function prixDe(sb: SupabaseClient, nom: string) {
  const prix: Record<string, number> = {}, pleins: Record<string, number> = {}, planchers: Record<string, number> = {};
  const l = await grilleDuRoster(sb, nom, Date.now());
  const g = "erreur" in l ? null : grillePrix(l.entree);
  if (g && !g.surDevis) for (const [k, c] of Object.entries(COMPOS)) { const d = composer(g, c); prix[k] = d.total; pleins[k] = d.sousTotal; planchers[k] = d.plancher; }
  return { prix, pleins, planchers, reel: g && !g.surDevis ? g.prix.reel : null, unites: g && !g.surDevis ? unitesGrille(g) : null };
}
/** Les chiffres lus sur ses captures. Table pas encore créée : la relève quotidienne seule. */
async function relevesDe(sb: SupabaseClient, id: string): Promise<ReleveLu[]> {
  const { data } = await sb.from("releves_createurs").select("reseau, chiffre, valeur, detail, releve_le").eq("creator_id", id).order("releve_le", { ascending: false }).limit(60);
  return (data as ReleveLu[] | null) ?? [];
}

/** Ce qui bloque la mise en ligne, et ce que Marc doit savoir : jamais écrit dans la page. */
async function controle(sb: SupabaseClient, p: PageVente): Promise<string[]> {
  const noms = new Map((await roster(sb)).map((c) => [c.id, c.name]));
  const planchers: Record<string, Record<string, number>> = {};
  for (const c of p.createurs) if (noms.has(c.id)) planchers[c.id] = (await prixDe(sb, noms.get(c.id)!)).planchers;
  return [
    ...problemes(p, jourParis()).map((x) => `- À compléter avant la mise en ligne : ${x}`),
    ...avertissements(p, { minimum: MINIMUM, planchers }).map((x) => `- Pour Marc, pas pour la marque : ${x}`),
  ];
}
const resume = (p: PageVente) => [
  ...(p.langue === "en" ? ["- Langue : anglais"] : []),
  `- Titre : ${p.ouverture.fin} ${p.ouverture.gras}`,
  `- Ce qu'on a compris d'elle : ${p.compris ? "écrit" : "à écrire"}`,
  ...p.createurs.map((c) => `- Idées pour ${c.nom} : ${c.idees.map((i) => i.titre).filter(Boolean).join(" ; ") || "à écrire (deux ou trois)"} · chiffres prouvés : ${c.chiffres.map((x) => `${x.valeur} (${x.source}, ${x.date})`).join(" ; ") || "aucun"}`),
  ...p.createurs.map((c) => `- ${c.nom} : ${p.formules.map((f) => `${f.nom} ${c.prix[f.id] ? euros(c.prix[f.id]) : "prix à fixer"}`).join(", ")} (HT)`),
  `- Valable jusqu'au ${jourFr(p.validite) || "?"}`,
].join("\n");

const pagesVente: AdminTool = {
  name: "pages_vente",
  title: "Pages de vente",
  description:
    "Les pages de vente privées, une par marque. Sans rien : la liste (état, ouvertures, date de fin), puis ce qui demande un geste (marques intéressées sans page, pages à finir, prêtes, ouvertes sans suite, bientôt expirées). Avec `page` (id ou marque) : tout son contenu, avec les noms de champs que modifier_page_vente attend. Avec `createur` seul : son dossier de vente, repris dans chaque nouvelle page. Une ouverture n'est comptée que si le lien est parti dans un mail de l'app : « aucune » ne veut pas dire qu'elle n'est pas venue, ne le dis jamais.",
  inputSchema: { type: "object", properties: { page: { type: "string", description: "Id de la page, ou nom de la marque" }, createur: { type: "string", description: "Créateur du roster : son dossier de vente" } }, additionalProperties: false },
  founder: true,
  run: async (sb, _c, a) => {
    const jour = jourParis();
    if (str(a.createur, 120) && !str(a.page, 120)) {
      const c = duRoster(await roster(sb), str(a.createur, 120));
      if (estRate(c)) return c;
      const { data, error } = await sb.from("fiches_vente").select("*").eq("creator_id", c.id).maybeSingle();
      if (error) return muette(error);
      return ok(`Dossier de vente de ${titleCase(c.name)} (un champ vide : la page prend son media kit ou la grille)\n${JSON.stringify(lireFiche(data?.contenu), null, 1)}`);
    }
    if (str(a.page, 120)) {
      const l = await trouver(sb, str(a.page, 120));
      if (estRate(l)) return l;
      const { data } = await sb.from("propositions_suivi").select("*").eq("proposition_id", l.id).order("created_at", { ascending: false }).limit(200);
      const s = resumeSuivi((data as LigneSuivi[] | null) ?? []), e = etatPage(l, jour), p = lirePage(l.brouillon);
      return ok([
        `Page de ${l.marque} · ${ETAT[e]} · version ${l.version} · id ${l.id}`,
        e === "en_ligne" ? `Lien à donner à la marque : ${lienPage(l.jeton, l.marque, p.langue)}` : "Pas de lien à donner : la page n'est pas en ligne.",
        ...(e === "en_ligne" && aRepublier(l) ? ["⚠ Le brouillon a changé : la marque voit encore l'ancienne version."] : []),
        `Ouvertures comptées : ${s.ouvertures || "aucune"}${s.derniere ? `, la dernière le ${jourFr(s.derniere.slice(0, 10))}` : ""}`,
        ...(await controle(sb, p)),
        lignePage("pagesvente", l.id),
        JSON.stringify(p, null, 1),
      ].join("\n"));
    }
    const [p, s, n] = await Promise.all([
      sb.from("propositions").select("*").order("created_at", { ascending: false }).limit(60),
      sb.from("propositions_suivi").select("proposition_id, type, created_at").order("created_at", { ascending: false }).limit(1000),
      sb.from("prospects").select("id, brand, creator").eq("stage", "Négociation").order("updated_at", { ascending: false }).limit(200),
    ]);
    if (p.error || s.error) return muette(p.error ?? s.error);
    const lignes = ((p.data as Ligne[]) ?? []).map((l) => ({ ...l, ...resumeSuivi(((s.data as (LigneSuivi & { proposition_id: string })[]) ?? []).filter((x) => x.proposition_id === l.id)) }));
    const suite = [
      ...pagesASuivre(lignes, ((n.data as DealOuvert[] | null) ?? []).map((d) => ({ ...d, creator: d.creator ? titleCase(d.creator) : null })), jour),
      ...(n.error ? ["- Négociations pas lues cette fois : ne dis pas que toutes les marques intéressées ont leur page."] : []),
    ];
    return ok([
      ...(lignes.length ? lignes.map((l) => `- ${l.marque} (${lirePage(l.brouillon).createurs.map((c) => c.nom).join(", ")}) · ${ETAT[etatPage(l, jour)]}${etatPage(l, jour) === "en_ligne" ? ` jusqu'au ${jourFr(lirePage(l.publie).validite)}` : ""}${l.ouvertures ? ` · ouverte ${l.ouvertures} fois, la dernière le ${jourFr(l.derniere!.slice(0, 10))}` : ""} · version ${l.version} · id ${l.id}`) : ["Aucune page de vente. preparer_page_vente en crée une."]),
      ...(suite.length ? ["", "À suivre :", ...suite] : []),
    ].join("\n"));
  },
};

const preparer: AdminTool = {
  name: "preparer_page_vente",
  title: "Préparer une page de vente",
  description:
    "Prépare le BROUILLON de la page de vente d'une marque, avec un à trois créateurs : ses points forts PROUVÉS du jour (trois au plus, avec source et date ; jamais un chiffre du media kit), son dossier de vente, quatre formules au prix de la grille, une campagne sur mesure que la marque compose elle-même, et le prix à plusieurs déjà remisé. À appeler dès qu'une marque est intéressée, après ouvrir_deal. La marque n'en voit rien. Vérifie l'exclusivité. Une page existe déjà pour cette négociation ou cette marque : elle est rendue telle quelle, sauf `nouvelle: true`. Ensuite, lis le site de la marque (lire_site_marque) et le dossier de chaque créateur (dossier_prive), puis écris avec modifier_page_vente : compris, createurs.1.role, createurs.1.idees (DEUX ou TROIS idées complètes par créateur, jamais une seule) et, à partir de deux créateurs, ensemble.points, ensemble.ordre et ensemble.conseil. Une idée doit ne marcher qu'avec ce créateur et cette marque.",
  inputSchema: {
    type: "object",
    properties: {
      marque: { type: "string", description: "La marque (pas l'agence qui écrit pour elle)" },
      createurs: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 3, description: "Un à trois créateurs du roster, le plus adapté d'abord" },
      negociation: { type: "string", description: "Id de la ligne du pipeline (ouvrir_deal ou pipeline le donne)" },
      nouvelle: { type: "boolean", description: "true : une deuxième page pour la même marque" },
      langue: { type: "string", enum: ["fr", "en"], description: "La langue de la marque. en : écris ensuite l'idée et les accroches en anglais" },
    },
    required: ["marque", "createurs"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const marque = str(a.marque, 120);
    const saisis = (Array.isArray(a.createurs) ? a.createurs : []).map((x) => str(x, 120)).filter(Boolean);
    if (!marque || !saisis.length || saisis.length > 3) return fail("Donne la marque et un à trois créateurs.");
    const nego = str(a.negociation, 40);
    if (nego && !UUID.test(nego)) return fail("Id de négociation illisible.");
    const liste = await roster(sb), choisis: LigneCreateur[] = [];
    for (const s of saisis) {
      const c = duRoster(liste, s);
      if (estRate(c)) return c;
      if (!choisis.includes(c)) choisis.push(c);
    }
    let st: Json;
    try { st = await readAppState(sb); } catch { return fail("Réglages de l'agence illisibles (exclusivités, barème) : rien n'est préparé, réessaie dans un instant."); }
    const jour = jourParis(), aDire: string[] = [];
    for (const c of choisis) {
      const alertes = alertesExclu(readExclusivites(st.exclusivites), marque, jour, { creator: c.name, categories: true });
      const bloque = alertes.find((x) => x.niveau === "bloque");
      if (bloque) return fail(`✗ ${titleCase(c.name)} ne peut pas travailler avec ${marque} : ${texteAlerte(bloque, marque)}. Rien n'est préparé, propose un autre créateur.`);
      aDire.push(...alertes.map((x) => `- Exclusivité à vérifier : ${texteAlerte(x, marque)}`));
    }
    const { data: deja, error } = await sb.from("propositions").select("*").order("created_at", { ascending: false }).limit(300);
    if (error) return muette(error);
    const la = ((deja as Ligne[]) ?? []).find((l) => (nego && l.prospect_id === nego) || foldName(l.marque) === foldName(marque));
    if (la && a.nouvelle !== true) return ok(`Une page existe déjà pour ${la.marque} (${ETAT[etatPage(la, jour)]}, version ${la.version}, id ${la.id}). Rien n'est créé : complète la avec modifier_page_vente.\n${resume(lirePage(la.brouillon))}\n${lignePage("pagesvente", la.id)}`);
    let contact: string | null = null;
    if (nego) {
      const { data: d } = await sb.from("prospects").select("contact_id").eq("id", nego).maybeSingle();
      if (!d) return fail("Cette négociation n'existe pas dans le pipeline.");
      contact = (d as { contact_id?: string | null }).contact_id ?? null;
    }
    const { data: fiches } = await sb.from("fiches_vente").select("creator_id, contenu").in("creator_id", choisis.map((c) => c.id));
    const createurs = [];
    for (const c of choisis) createurs.push({ ligne: c, fiche: ((fiches as { creator_id: string; contenu: unknown }[] | null) ?? []).find((f) => f.creator_id === c.id)?.contenu, releves: await relevesDe(sb, c.id), ...(await prixDe(sb, c.name)) });
    const p = nouvellePage({ marque, jour, createurs, langue: a.langue === "en" ? "en" : "fr", bareme: readTarifGrid((st.pricingRates as Json | undefined)?.ttp) });
    const { data, error: e } = await sb.from("propositions").insert({ jeton: "", marque, contact_id: contact, prospect_id: nego || null, brouillon: p, maj_par: PAR }).select("id, version").single();
    if (e || !data) return muette(e);
    return ok([`✓ Brouillon prêt pour ${marque} (version ${data.version}, id ${data.id}). La marque n'en voit rien.`, resume(p), ...aDire, ...(await controle(sb, p)), lignePage("pagesvente", data.id as string),
      "Suite : ce qu'on a compris d'elle, deux ou trois idées détaillées par créateur, pourquoi ensemble et dans quel ordre (modifier_page_vente), puis la carte de Marc pour mettre_en_ligne_page_vente."].join("\n"));
  },
};

const MODIFS = {
  type: "array", minItems: 1, maxItems: 60,
  items: { type: "object", properties: { chemin: { type: "string", description: "Le champ, avec des points : ouverture.gras, createurs.1.idees.2.produit, createurs.1.prix.trois, formules.+ (ajouter), conditions.3" }, valeur: { description: "La nouvelle valeur (texte, nombre, liste ou objet) ; null retire" } }, required: ["chemin", "valeur"], additionalProperties: false },
};
const modifierPage: AdminTool = {
  name: "modifier_page_vente",
  title: "Modifier une page de vente ou le dossier d'un créateur",
  description:
    "Change ce que tu veux dans une page de vente : langue (fr ou en), textes, images, vidéos, idée, chiffres, prix, formules, options, conditions, date. `page` seule : toute la page. `page` et `createur` : son bloc dans cette page (role, accroche, photo, idees.1.resume, idees.+, prix.un…). `createur` seul : son dossier de vente, repris dans ses prochaines pages (role, accroche, photo, sansAbonnes, ouverture.image, ouverture.video, idee, prix). Écrit le BROUILLON : la marque garde la version en ligne jusqu'à la prochaine mise en ligne. Tout est fait ou rien. Les éléments d'une liste se comptent à partir de 1 (ou par leur nom). Images et vidéos : seulement celles déposées dans l'app. N'écris JAMAIS un chiffre de créateur dans un texte : la mise en ligne le refuse. Ses chiffres viennent seuls, avec leur preuve (`relire_chiffres: true` les remet au jour). Écris pour convaincre une marque pressée, sur son téléphone : des titres courts, des verbes, des scènes qu'on voit. Mais une idée n'est JAMAIS une ligne : elle est repliée sur la page, donc détaille la. Chaque idée de `createurs.N.idees` (deux au moins, trois au plus, vraiment différentes) : `titre` (on devine l'idée rien qu'en le lisant) ; `resume` (200 signes au plus, qui fait quoi puis comment ça finit : quelqu'un qui n'a rien suivi comprend du premier coup) ; `format` ; `debut` (ce qu'on voit ou entend à la première seconde) ; `deroule` (trois à cinq moments, { moment: « 0 à 5 s », texte }) ; `produit` (à quel geste il sert) ; `stories` ; `pourquoi` (ce que son public aime, et ce que la marque y gagne). Des mots de tous les jours, une phrase = une action, sujet puis verbe : aucune métaphore, aucun sous-entendu, aucune formule d'auteur. Relis en te demandant « est-ce que je comprends en une seule lecture ? ». Pour chaque créateur : `atouts` (deux ou trois, sans chiffre), `limites` (ce qui pourrait gêner la marque : pour Marc seulement, jamais sur la page) et, à plusieurs, `choisir` (« vous voulez… », ce qui le distingue). `collabs` (ce qu'il a déjà fait pour d'autres marques : marque, quoi, resultat avec source et date, avis mot pour mot avec auteur, image, video, lien) : seulement des faits que Marc a donnés ou prouvés, jamais inventés. N'annonce jamais les dates libres d'un créateur. Les pourcentages des options se changent pour CETTE page : `options.pub.pct` (en % par palier), `options.pub.offerts` (paliers offerts ; la publicité a son premier mois offert). Prix d'une négociation : `geste` (remise de plus en %, pour toute la page) ou `createurs.N.unites.reel` (ses formules et le sur mesure suivent ; `unites.ugc` : le prix d'une vidéo UGC, tournée pour la marque et pas publiée, jamais remisée, 0 si ce créateur n'en fait pas) ; seulement ce que Marc a décidé. À plusieurs créateurs : `ensemble.points` (deux à quatre : le public, l'émotion, le rôle de chacun), `ensemble.ordre` ({ titre: « Semaine 1 », texte : qui publie et comment la vidéo suivante y répond }) et `ensemble.conseil` (qui prendre si elle n'en veut qu'un). Zéro remplissage, zéro superlatif, et rien qu'on ne puisse prouver : jamais de résultat promis.",
  inputSchema: {
    type: "object",
    properties: {
      page: { type: "string", description: "Id de la page, ou nom de la marque" },
      createur: { type: "string", description: "Créateur du roster" },
      modifications: MODIFS,
      relire_chiffres: { type: "boolean", description: "Avec page : remet les chiffres de chaque créateur à ceux d'aujourd'hui" },
      garder: { type: "boolean", description: "Avec page et createur : range aussi son bloc dans son dossier de vente" },
    },
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const modifs = (Array.isArray(a.modifications) ? a.modifications : []) as Modification[];
    const cible = str(a.page, 120), nom = str(a.createur, 120), relire = a.relire_chiffres === true && !!cible;
    if ((!modifs.length && !relire) || modifs.length > 60) return fail("Donne une à soixante modifications.");
    if (!cible && !nom) return fail("Donne la page, le créateur, ou les deux.");
    const c = nom ? duRoster(await roster(sb), nom) : null;
    if (c && estRate(c)) return c;
    const ecrireFiche = async (cree: LigneCreateur, change: (ancienne: unknown) => { contenu: unknown } | { erreur: string }) => {
      const { data, error } = await sb.from("fiches_vente").select("*").eq("creator_id", cree.id).maybeSingle();
      if (error) return muette(error);
      const r = change(data?.contenu);
      if ("erreur" in r) return fail(`Rien n'est changé : ${r.erreur}.`);
      const t = sb.from("fiches_vente");
      const w = data ? await t.update({ contenu: r.contenu, maj_par: PAR }).eq("creator_id", cree.id).eq("version", data.version).select("version") : await t.insert({ creator_id: cree.id, contenu: r.contenu, maj_par: PAR }).select("version");
      return w.error || !w.data?.length ? fail("Le dossier vient de changer ailleurs : relis le, puis recommence.") : null;
    };
    if (!cible) {
      const e = await ecrireFiche(c!, (ancienne) => modifier(lireFiche(ancienne), modifs, lireFiche));
      return e ?? ok(`✓ Dossier de vente de ${titleCase(c!.name)} à jour (${modifs.map((m) => m.chemin).join(", ")}). Il sert à ses prochaines pages ; celles qui existent ne bougent pas.\n${lignePage("pagesvente")}`);
    }
    const l = await trouver(sb, cible);
    if (estRate(l)) return l;
    const avant = lirePage(l.brouillon);
    const i = c ? avant.createurs.findIndex((x) => x.id === c.id) : -1;
    if (c && i < 0) return fail(`${titleCase(c.name)} n'est pas dans la page de ${l.marque}. Sans \`page\`, tu modifies son dossier de vente.`);
    // Un changement de langue traduit d'abord les textes de départ ; les autres champs s'appliquent ensuite.
    const langue = c ? undefined : modifs.find((m) => m.chemin === "langue")?.valeur;
    const r = modifier(langue === "fr" || langue === "en" ? changerLanguePage(avant, langue) : avant, c ? modifs.map((m) => ({ ...m, chemin: `createurs.${i + 1}.${m.chemin}` })) : modifs, lirePage);
    if ("erreur" in r) return fail(`Rien n'est changé : ${r.erreur}. pages_vente avec cette page montre les champs.`);
    // Un prix à l'unité changé entraîne ses formules, sauf celles dont le prix est donné dans le même appel.
    r.contenu.createurs = r.contenu.createurs.map((x, k) => {
      const ici = (re: RegExp) => modifs.some((m) => re.test(c ? `createurs.${i + 1}.${m.chemin}` : m.chemin));
      return avant.createurs[k]?.unites && unitesChangees(x.unites, avant.createurs[k].unites) && !ici(/\.prix(\.|$)/) ? depuisUnites(x) : x;
    });
    if (relire) {
      const tous = await roster(sb), lus = [];
      for (const x of r.contenu.createurs) {
        const ligne = tous.find((y) => y.id === x.id);
        if (!ligne) continue;
        const { data: fiche } = await sb.from("fiches_vente").select("contenu").eq("creator_id", ligne.id).maybeSingle();
        lus.push({ ligne, fiche: (fiche as { contenu?: unknown } | null)?.contenu, releves: await relevesDe(sb, ligne.id), ...(await prixDe(sb, ligne.name)) });
      }
      r.contenu = rafraichir(r.contenu, lus, jourParis());
    }
    const { data, error } = await sb.from("propositions").update({ brouillon: r.contenu, marque: r.contenu.marque || l.marque, maj_par: PAR }).eq("id", l.id).eq("version", l.version).select("version");
    if (error) return muette(error);
    if (!data?.length) return fail("La page vient de changer ailleurs (Marc la modifie peut-être) : relis la avec pages_vente, puis recommence.");
    const out = [`✓ Page de ${l.marque} modifiée (${[...modifs.map((m) => m.chemin), ...(relire ? ["chiffres du jour"] : [])].join(", ")}) · version ${data[0].version}`];
    if (c && a.garder === true) out.push((await ecrireFiche(c, (ancienne) => ({ contenu: ficheDepuisPage(r.contenu, i, ancienne) })))?.text ?? `✓ Gardé dans le dossier de vente de ${titleCase(c.name)}`);
    if (etatPage(l, jourParis()) === "en_ligne") out.push("⚠ La marque voit encore l'ancienne version : une nouvelle mise en ligne demande le oui de Marc.");
    return ok([...out, ...(await controle(sb, r.contenu)), lignePage("pagesvente", l.id)].join("\n"));
  },
};

const mettreEnLigne: AdminTool = {
  name: "mettre_en_ligne_page_vente",
  title: "Mettre une page de vente en ligne, ou couper son lien",
  description:
    "action publier : la page devient visible pour qui a le lien, puis l'outil te donne ce lien à mettre dans le mail (qui a sa propre carte). Un agent a besoin du oui de Marc : proposer_action avec cet appel exact, page ET version, et le lien de l'app pour qu'il la relise. Si la page a changé depuis, c'est refusé : nouvelle carte. action couper : le lien s'arrête tout de suite, sans validation.",
  inputSchema: {
    type: "object",
    properties: { page: { type: "string", description: "Id de la page" }, action: { type: "string", enum: ["publier", "couper"] }, version: { type: "integer", description: "publier : la version relue par Marc" } },
    required: ["page", "action"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const id = str(a.page, 40), action = str(a.action, 10);
    if (!UUID.test(id)) return fail("Donne l'id de la page (pages_vente).");
    if (action !== "publier" && action !== "couper") return fail("action : publier ou couper.");
    const l = await trouver(sb, id);
    if (estRate(l)) return l;
    const p = lirePage(l.brouillon);
    let patch: Json = { coupe_le: new Date().toISOString(), maj_par: PAR };
    if (action === "publier") {
      if (Number(a.version) !== l.version) return fail(`La page est à la version ${l.version}, pas ${a.version ?? "précisée"} : elle a changé depuis la relecture. Rien n'est en ligne, refais une carte avec cette version.`);
      const non = problemes(p, jourParis());
      if (non.length) return fail(`Pas encore : ${non.join(" ; ")}.`);
      patch = { publie: p, publie_le: new Date().toISOString(), coupe_le: null, marque: p.marque, maj_par: PAR };
    }
    const { data, error } = await sb.from("propositions").update(patch).eq("id", l.id).eq("version", l.version).select("jeton");
    if (error) return muette(error);
    if (!data?.length) return fail("La page vient de changer ailleurs : relis la, puis recommence.");
    return ok(action === "couper" ? `✓ Lien de ${l.marque} coupé.` : `✓ Page de ${p.marque} en ligne jusqu'au ${jourFr(p.validite)} compris.\nLien pour la marque : ${lienPage(data[0].jeton as string, p.marque, p.langue)}\nRien ne lui est envoyé : mets ce lien dans ta réponse, avec sa carte.`);
  },
};

export const PAGES_VENTE_TOOLS: AdminTool[] = [pagesVente, preparer, modifierPage, mettreEnLigne];
