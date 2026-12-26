// ============================================================================
// ttp-mcp/fiche.ts : la fiche d'un créateur remplie avec ce que l'agence a déjà (demande de Marc,
// 26 décembre 2026). Fondateurs seulement.
//   • `infos_createur` LIT : ce qui manque, et où ça se trouve déjà (contrats faits dans l'app, ses
//     mails, mémoire, scouting, registre officiel). Rend l'appel exact à faire valider ;
//   • `completer_fiche` ÉCRIT, et se valide toujours quand un agent l'appelle (TOUJOURS,
//     _shared/verrouAgent.ts). Il ne remplit que des champs VIDES, relit chaque format et relit le
//     SIREN au registre. Corriger un champ déjà rempli : modifier_element.
// Règles pures : _shared/infosCreateur.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { PARTOUT, readThreadMessages, searchThreads } from "./gmail.ts";
import { readAppState } from "../_shared/appState.ts";
import { CONTRACT_DRAFTS_KEY, lireBrouillons } from "../_shared/contractDraft.ts";
import { lireEnregistres } from "../_shared/contractLecture.ts";
import { CONTRACT_SETTINGS_KEY, agenceDe, lireReglages } from "../_shared/contractSettings.ts";
import { titleCase } from "../_shared/controle.ts";
import { listCreatorBoxes } from "../_shared/creatorBox.ts";
import { foldName } from "../_shared/exclusivites.ts";
import { URL_RECHERCHE } from "../_shared/ficheEntreprise.ts";
import {
  INFOS, etatSiren, infoVide, infosDansTexte, infosManquantes, labelInfo, nomsAChercher, normaliserInfo, parNom, phraseSiren, trier, villeDe,
  type CleInfo, type EtatSiren, type Tri, type Trouvaille,
} from "../_shared/infosCreateur.ts";
import { ligneFicheCreateur } from "../_shared/lienApp.ts";
import { nomDuRoster } from "../_shared/nomRoster.ts";
import { str } from "../_shared/texteSur.ts";

type Json = Record<string, unknown>;
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const DOMAINE = (Deno.env.get("AGENCY_MAIL_DOMAIN") ?? "ttpcreators.pro").trim().toLowerCase();
const COLONNES = "id, name, handle, status, email_pro, phone, email, address, siren, birth, ville, instagram, tiktok";
const inactif = (f: Json) => String(f.status ?? "").trim().toLowerCase() === "inactif";
const jour = (v: unknown) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? "")); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const jourDe = (ts: number) => (ts > 0 ? jour(new Date(ts).toISOString()) : "");
const memeNom = (a: unknown, b: unknown) => !!foldName(String(a ?? "")) && foldName(String(a ?? "")) === foldName(String(b ?? ""));
/** Pour ilike : le texte exact, sans joker. */
const exact = (s: string) => s.replace(/[\\%_]/g, "\\$&");
const adresseDe = (entete: string) => (/<([^<>\s]+@[^<>\s]+)>/.exec(entete)?.[1] ?? entete).trim().toLowerCase();

// ── Les sources ──────────────────────────────────────────────────────────────
type Contrats = { trouve: Trouvaille[]; noms: string[]; mails: string[] };

/** Le contrat de représentation porte ce que le créateur a donné pour signer. */
function dansContrats(st: Json, nom: string): Contrats {
  const lus = [
    ...lireEnregistres(st.contractHistory).map((c) => ({ qui: c.creator, cf: c.config, source: `contrat du ${jour(c.createdAt) || "?"}` })),
    ...lireBrouillons(st[CONTRACT_DRAFTS_KEY]).map((d) => ({ qui: d.ctName, cf: d.config ?? {}, source: `brouillon de contrat du ${jourDe(d.ts) || "?"}` })),
  ].filter((c) => memeNom(c.qui, nom) || memeNom(c.cf.talentNom, nom));
  const out: Contrats = { trouve: [], noms: [], mails: [] };
  for (const { cf, source } of lus) {
    for (const [cle, brut] of [["siren", cf.talentSiret], ["adresse", cf.talentAdresse], ["naissance", cf.talentDateNaissance], ["email", cf.talentEmailPro]] as const) {
      const n = normaliserInfo(cle, brut, DOMAINE);
      if (!("valeur" in n)) continue;
      // L'email ouvre son espace : il vient d'elle ou de Marc, jamais retenu d'office.
      out.trouve.push({ cle, valeur: n.valeur, source, sure: cle === "adresse" || cle === "naissance" });
      if (cle === "email") out.mails.push(n.valeur);
    }
    const n = str(cf.talentNom, 80);
    if (n && !out.noms.some((x) => memeNom(x, n))) out.noms.push(n);
  }
  return out;
}

async function dansMemoire(sb: SupabaseClient, nom: string): Promise<Trouvaille[]> {
  const { data } = await sb.schema("agent").from("memoire_createurs").select("info, cree_le").ilike("creatrice", exact(nom)).order("cree_le", { ascending: false }).limit(60);
  return ((data as Json[] | null) ?? []).flatMap((m) => infosDansTexte(String(m.info ?? ""), `mémoire du ${jour(m.cree_le) || "?"}`, DOMAINE).map((t) => ({ ...t, sure: false })));
}

/** Le scouting : trouvé par son @ (exact), sinon par son nom. Un homonyme est possible : toujours à vérifier. */
async function dansScouting(sb: SupabaseClient, nom: string, arobase: string): Promise<Trouvaille[]> {
  const at = arobase.replace(/^@+/, "").trim();
  const lire = async (table: string) => {
    const q = () => sb.from(table).select("name, handle, email");
    const r = await Promise.all([q().ilike("name", exact(nom)).limit(3), ...(at ? [q().in("handle", [at, `@${at}`]).limit(3)] : [])]);
    return r.flatMap((x) => (x.data as Json[] | null) ?? []);
  };
  const lignes = (await Promise.all(["creator_pool", "athlete_pool"].map(lire))).flat();
  return lignes.flatMap((l) => ([["email", l.email], ["instagram", l.handle]] as const).flatMap(([cle, v]) => {
    const n = normaliserInfo(cle, v, DOMAINE);
    return "valeur" in n ? [{ cle, valeur: n.valeur, source: "scouting", sure: false }] : [];
  }));
}

const SUJETS = "{siren siret adresse naissance anniversaire téléphone portable numéro coordonnées rib}";

/** SES messages seulement (l'expéditeur est une de ses adresses) : la signature d'une marque n'est jamais la sienne. */
async function dansMails(sb: SupabaseClient, adresses: string[]): Promise<{ trouve: Trouvaille[]; lus: number; erreurs: string[] }> {
  if (!adresses.length) return { trouve: [], lus: 0, erreurs: [] };
  const de = `from:(${adresses.map((a) => `"${a}"`).join(" OR ")})`;
  const [cibles, recents] = await Promise.all([searchThreads(sb, PARTOUT, `${de} ${SUJETS}`, 8), searchThreads(sb, PARTOUT, de, 4)]);
  const fils = [...new Map([...cibles.threads, ...recents.threads].map((t) => [`${t.box}/${t.threadId}`, t])).values()].slice(0, 10);
  let rates = 0;
  const messages = (await Promise.all(fils.map((f) => readThreadMessages(sb, f.box, f.threadId).then((r) => r.messages, () => { rates++; return []; })))).flat()
    .filter((m) => !m.auto && adresses.includes(adresseDe(m.from))).sort((a, b) => b.ts - a.ts);
  return {
    trouve: messages.flatMap((m) => infosDansTexte(m.text, `son mail du ${jourDe(m.ts) || "?"}`, DOMAINE)),
    lus: messages.length,
    erreurs: [...new Set([...cibles.errors, ...recents.errors, ...(rates ? [`${rates} fil(s) pas lus`] : [])])],
  };
}

/** Le registre officiel (gratuit). null : il ne répond pas. */
async function registre(params: Record<string, string>): Promise<{ results: unknown; pages: number } | null> {
  try {
    const res = await fetch(`${URL_RECHERCHE}?${new URLSearchParams(params)}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const d = await res.json() as Json;
    return { results: d.results, pages: Number(d.total_pages) || 1 };
  } catch {
    return null;
  }
}
const relireSiren = async (siren: string, noms: string[]): Promise<EtatSiren | null> => {
  const r = await registre({ q: siren.slice(0, 9), per_page: "3" });
  return r && etatSiren(r.results, siren, noms);
};

const PAGES_MAX = 4; // 100 homonymes : au delà, le nom est trop courant

/** Sa micro-entreprise, cherchée par son nom seul ; naissance et code postal se comparent ici. */
async function chercherSiren(noms: string[], f: { naissance: unknown; adresse: unknown }): Promise<{ trouve: Trouvaille[]; note: string }> {
  const essais = nomsAChercher(noms);
  if (!essais.length) return { trouve: [], note: "registre : il faut son prénom et son nom" };
  if (infoVide(f.naissance) && infoVide(f.adresse)) return { trouve: [], note: "registre pas cherché : sans date de naissance ni adresse, un homonyme passerait pour lui" };
  let homonymes = 0;
  let coupe = false;
  for (const e of essais) {
    const vus = [];
    for (let page = 1, fin = 1; page <= Math.min(fin, PAGES_MAX); page++) {
      const r = await registre({ nom_personne: e.nom, prenoms_personne: e.prenom, type_personne: "dirigeant", nature_juridique: "1000", etat_administratif: "A", per_page: "25", page: String(page) });
      if (!r) return { trouve: [], note: "registre : il ne répond pas, à relancer" };
      fin = r.pages;
      coupe ||= fin > PAGES_MAX;
      const p = parNom(r.results, { ...e, ...f });
      vus.push(...p.trouves);
      homonymes += p.homonymes;
    }
    if (vus.length) {
      return {
        note: "",
        trouve: vus.flatMap((v): Trouvaille[] => [
          { cle: "siren", valeur: v.siren, source: "registre officiel", sure: true, note: v.preuve },
          ...("valeur" in normaliserInfo("adresse", v.siege, DOMAINE) ? [{ cle: "adresse" as const, valeur: v.siege, source: "registre officiel (siège)", sure: false }] : []),
        ]),
      };
    }
  }
  if (coupe) return { trouve: [], note: "registre : nom très courant, seuls les 100 premiers ont été lus, rien de sûr" };
  return { trouve: [], note: homonymes ? `registre : ${homonymes} homonyme(s), rien ne prouve que c'est lui` : "registre : rien à son nom (pas encore de micro-entreprise, ou nom caché)" };
}

// ── Lire ─────────────────────────────────────────────────────────────────────
const lireRoster = async (sb: SupabaseClient): Promise<Json[] | null> => {
  const { data, error } = await sb.from("creators").select(COLONNES).order("sort_order");
  return error ? null : ((data as Json[] | null) ?? []);
};
const ligne = (t: Trouvaille) => `- ${labelInfo(t.cle)} : ${t.valeur} (${t.source}${t.note ? ` ; ${t.note}` : ""})`;
const liste = (cles: readonly CleInfo[]) => cles.map(labelInfo).join(", ");

function carte(f: Json, neuf: boolean, tri: Tri): string[] {
  if (!tri.retenues.length) return [];
  const sources = tri.retenues.map((t) => `${labelInfo(t.cle)} : ${t.source}${t.note ? ` (${t.note})` : ""}`).join(" ; ");
  const appel = neuf
    ? { nom: "creer_element", arguments: { table: "creators", champs: { name: f.name, ...Object.fromEntries(tri.retenues.map((t) => [INFOS.find((i) => i.cle === t.cle)!.colonne, t.valeur])) } } }
    : { nom: "completer_fiche", arguments: { createur: titleCase(String(f.name)), ...Object.fromEntries(tri.retenues.map((t) => [t.cle, t.valeur])), sources } };
  return ["", neuf ? "## À mettre dans la carte de création de sa fiche, avec le reste (@, commission, niche…)" : "## La carte à montrer à Marc (proposer_action, outil), avec ce que WhatsApp ajoute", JSON.stringify(appel)];
}

/** Tout le roster, sans réseau : ce qui manque à chacun. */
function tableau(roster: Json[], st: Json): string {
  const lignes = roster.filter((f) => !inactif(f)).flatMap((f) => {
    const manque = infosManquantes(f);
    if (!manque.length) return [];
    const tri = trier(manque, dansContrats(st, String(f.name)).trouve);
    return [`- ${titleCase(String(f.name))} : ${liste(manque)}${tri.retenues.length ? ` (déjà dans son contrat : ${liste(tri.retenues.map((t) => t.cle))})` : ""}`];
  });
  return lignes.length
    ? ["# Fiches à compléter", ...lignes, "", "infos_createur avec un nom cherche dans ses contrats, ses mails, la mémoire, le scouting et le registre officiel."].join("\n")
    : "Les fiches de tous les créateurs actifs sont complètes.";
}

const infosCreateur: AdminTool = {
  name: "infos_createur",
  title: "Infos d'un créateur déjà connues",
  description:
    "Avant de demander quoi que ce soit à un créateur : ce qui manque dans sa fiche (téléphone, email perso, adresse, SIREN, date de naissance, ville, Instagram, TikTok) et ce que l'agence a déjà, avec la source de chaque info. Cherche dans ses contrats faits dans l'app, SES mails (toutes les boîtes), la mémoire, le scouting et le registre officiel des entreprises (qui ne reçoit que son nom). Rend l'appel exact à faire valider en une seule carte. Marche aussi pour quelqu'un qui n'est pas encore au roster (donne alors son email et son @). Sans `createur` : la liste de toutes les fiches incomplètes. Lecture seule. Ne lit pas WhatsApp ni les PDF.",
  inputSchema: {
    type: "object",
    properties: {
      createur: { type: "string", description: "Prénom et nom. Vide : toutes les fiches incomplètes" },
      email: { type: "string", description: "Facultatif : une adresse à lui, pour lire ses mails (créateur pas encore au roster)" },
      arobase: { type: "string", description: "Facultatif : son @, pour le retrouver au scouting" },
    },
    additionalProperties: false,
  },
  founder: true,
  run: async (sb, _c, a) => {
    const [roster, st] = await Promise.all([lireRoster(sb), readAppState(sb) as Promise<Json>]);
    if (!roster) return fail("Lecture du roster impossible : réessaie dans un instant.");
    const saisi = str(a.createur, 80);
    if (!saisi) return ok(tableau(roster, st));

    const r = nomDuRoster(saisi, roster.map((f) => String(f.name ?? "")));
    if (!r || ("erreur" in r && !/^Aucun créateur/.test(r.erreur))) return fail(r && "erreur" in r ? r.erreur : "Créateur manquant.");
    const neuf = "erreur" in r;
    const f: Json = neuf ? { name: saisi, handle: str(a.arobase, 60) } : roster.find((x) => x.name === r.nom)!;
    const nom = String(f.name);
    const titre = `# ${titleCase(nom)}${neuf ? " · pas encore au roster" : ""}`;
    const manque = infosManquantes(f);
    if (!manque.length) return ok(`${titre}\nSa fiche est complète : rien à lui demander.`);

    const contrats = dansContrats(st, nom);
    const [memoire, scouting, boites] = await Promise.all([dansMemoire(sb, nom), dansScouting(sb, nom, str(a.arobase, 60) || String(f.handle ?? "")), listCreatorBoxes(sb)]);
    // Une adresse trouvée au scouting n'est pas prouvée : on ne lit pas ses mails comme les siens.
    const adresses = [...new Set([f.email, f.email_pro, str(a.email, 120), ...contrats.mails, ...boites.filter((b) => memeNom(b.creator, nom)).map((b) => b.email)]
      .map((x) => normaliserInfo("email", x, DOMAINE)).flatMap((n) => ("valeur" in n ? [n.valeur] : [])))];
    const mails = await dansMails(sb, adresses).catch(() => ({ trouve: [] as Trouvaille[], lus: 0, erreurs: ["Gmail ne répond pas"] }));

    // Les coordonnées de l'agence traînent dans les contrats et les mails cités : jamais les siennes.
    const ag = agenceDe(lireReglages(st[CONTRACT_SETTINGS_KEY]));
    const chiffres = (v: unknown) => String(v ?? "").replace(/\D/g, "");
    const deLAgence = (t: Trouvaille) =>
      (t.cle === "siren" && !!chiffres(ag.siret) && chiffres(ag.siret).startsWith(t.valeur.slice(0, 9))) ||
      (t.cle === "telephone" && chiffres(ag.telephone).length > 8 && chiffres(ag.telephone).slice(-9) === chiffres(t.valeur).slice(-9)) ||
      (t.cle === "adresse" && memeNom(ag.adresse, t.valeur));
    const trouve = [...contrats.trouve, ...mails.trouve, ...memoire, ...scouting].filter((t) => !deLAgence(t));

    const notes: string[] = [];
    if (manque.includes("siren")) {
      const noms = [...contrats.noms, nom];
      const connus = [...new Set(trouve.filter((t) => t.cle === "siren").map((t) => t.valeur))].slice(0, 3);
      for (const s of connus) {
        const e = await relireSiren(s, noms);
        for (const t of trouve) if (t.cle === "siren" && t.valeur === s) { t.sure = e?.etat === "ok"; t.note = e ? phraseSiren(e) : "registre muet : pas vérifié"; }
      }
      if (!trouve.some((t) => t.cle === "siren" && t.sure)) {
        const date = (cle: CleInfo) => trouve.find((t) => t.cle === cle && t.sure)?.valeur;
        const c = await chercherSiren(noms, { naissance: infoVide(f.birth) ? date("naissance") : f.birth, adresse: infoVide(f.address) ? date("adresse") : f.address });
        trouve.push(...c.trouve.filter((t) => !deLAgence(t)));
        if (c.note) notes.push(c.note);
      }
    }
    // La ville se lit dans une adresse sûre.
    const adresse = infoVide(f.address) ? trier(["adresse"], trouve).retenues[0] : { valeur: String(f.address), source: "adresse de sa fiche" };
    const ville = adresse && normaliserInfo("ville", villeDe(adresse.valeur), DOMAINE);
    if (adresse && ville && "valeur" in ville) trouve.push({ cle: "ville", valeur: ville.valeur, source: adresse.source, sure: true });

    const tri = trier(manque, trouve);
    return ok([
      titre,
      `Manque : ${liste(manque)}.`,
      ...(tri.retenues.length ? ["", "## Trouvé", ...tri.retenues.map(ligne)] : []),
      ...(tri.aVerifier.length ? ["", "## À vérifier avec Marc, jamais rangé d'office", ...tri.aVerifier.map(ligne)] : []),
      ...(tri.conflits.length ? [`Deux valeurs différentes : ${liste(tri.conflits)}. Marc choisit.`] : []),
      ...(tri.absentes.length ? ["", `Pas trouvé ici : ${liste(tri.absentes)}. Cherche dans WhatsApp, puis demande le lui en une seule fois.`] : []),
      ...carte(f, neuf, tri),
      "",
      `Cherché : contrats, mémoire, scouting, ${adresses.length ? `${mails.lus} mail(s) de lui` : "pas ses mails (aucune adresse connue)"}${mails.erreurs.length ? ` (Gmail en partie : ${mails.erreurs.join(" ; ").slice(0, 200)})` : ""}${notes.length ? `. ${notes.join(". ")}` : ""}.`,
    ].join("\n"));
  },
};

// ── Écrire ───────────────────────────────────────────────────────────────────
const completerFiche: AdminTool = {
  name: "completer_fiche",
  title: "Compléter la fiche d'un créateur",
  description:
    "Remplit les champs VIDES de la fiche d'un créateur du roster, en un seul appel, avec la source de chaque info (infos_createur donne l'appel prêt). Ne change jamais un champ déjà rempli (modifier_element pour corriger). Relit chaque format ; le SIREN est relu au registre officiel et refusé s'il est fermé ou au nom de quelqu'un d'autre. L'email est celui avec lequel il se connecte à son espace : il vient de lui ou de Marc. Jamais de RIB ni de mot de passe ici.",
  inputSchema: {
    type: "object",
    properties: {
      createur: { type: "string", description: "Nom du créateur, tel qu'au roster" },
      telephone: { type: "string" },
      email: { type: "string", description: "Son email perso (connexion à son espace), donné par lui ou par Marc" },
      adresse: { type: "string", description: "Numéro, rue, code postal, ville" },
      siren: { type: "string", description: "SIREN (9 chiffres) ou SIRET (14)" },
      naissance: { type: "string", description: "AAAA-MM-JJ" },
      ville: { type: "string" },
      instagram: { type: "string" },
      tiktok: { type: "string" },
      sources: { type: "string", description: "D'où vient chaque info : « SIREN : contrat du 03/11/2026 ; adresse : WhatsApp du 12/12/2026 »" },
    },
    required: ["createur", "sources"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    if (!str(a.sources, 1000)) return fail("Dis d'où vient chaque info (sources) : sans source, rien n'est rangé.");
    const roster = await lireRoster(sb);
    if (!roster) return fail("Lecture du roster impossible : réessaie dans un instant.");
    const r = nomDuRoster(str(a.createur, 80), roster.map((f) => String(f.name ?? "")));
    if (!r || "erreur" in r) return fail(`${r && "erreur" in r ? r.erreur : "Créateur manquant."} Crée d'abord sa fiche.`);
    const f = roster.find((x) => x.name === r.nom)!;

    const patch: Record<string, string> = {};
    const faits: string[] = [];
    const refus: string[] = [];
    for (const { cle, colonne, label } of INFOS) {
      const brut = str(a[cle], 300);
      if (!brut) continue;
      if (!infoVide(f[colonne])) { refus.push(`${label} : déjà rempli, pas changé (modifier_element pour le corriger)`); continue; }
      const n = normaliserInfo(cle, brut, DOMAINE);
      if ("refus" in n) { refus.push(`${label} : ${n.refus}`); continue; }
      if (cle === "email" && roster.some((x) => x !== f && [x.email, x.email_pro].some((e) => String(e ?? "").trim().toLowerCase() === n.valeur))) { refus.push(`${label} : c'est déjà l'adresse d'un autre créateur`); continue; }
      let note = "";
      if (cle === "siren") {
        const st = await readAppState(sb) as Json;
        const siretAgence = agenceDe(lireReglages(st[CONTRACT_SETTINGS_KEY])).siret.replace(/\D/g, "");
        if (siretAgence && siretAgence.startsWith(n.valeur.slice(0, 9))) { refus.push(`${label} : c'est celui de l'agence`); continue; }
        const e = await relireSiren(n.valeur, [...dansContrats(st, String(f.name)).noms, String(f.name)]);
        if (e?.etat === "ferme" || e?.etat === "autre_nom") { refus.push(`${label} : ${phraseSiren(e)}. S'il est bien à lui, Marc l'écrit lui même dans sa fiche`); continue; }
        note = e ? ` (${phraseSiren(e)})` : " (registre muet : pas vérifié)";
      }
      patch[colonne] = n.valeur;
      faits.push(`${label}${note}`);
    }
    const nom = titleCase(String(f.name));
    if (!faits.length) return fail([`Fiche de ${nom} : rien de rangé.`, ...refus.map((x) => `✗ ${x}`)].join("\n"));
    const { error } = await sb.from("creators").update(patch).eq("id", f.id);
    if (error) return fail(`Fiche de ${nom} pas enregistrée : ${error.message}`);
    const reste = infosManquantes({ ...f, ...patch });
    return ok([
      `✓ Fiche de ${nom} complétée : ${faits.join(", ")}.`,
      ...refus.map((x) => `✗ ${x}`),
      reste.length ? `Il manque encore : ${liste(reste)}.` : "Sa fiche est complète.",
      ligneFicheCreateur(f.id),
    ].filter(Boolean).join("\n"));
  },
};

export const FICHE_TOOLS: AdminTool[] = [infosCreateur, completerFiche];
