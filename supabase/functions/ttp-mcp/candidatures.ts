// ============================================================================
// ttp-mcp/candidatures.ts : les créateurs qui demandent à nous rejoindre (1er janvier 2027).
// ----------------------------------------------------------------------------
//   • `candidatures` (lecture) : à lire, sans réponse de Marc, celles qui l'intéressent et leur
//     prochaine étape, les dernières refusées ;
//   • `noter_candidature` : la lecture du profil et l'avis d'Alfred, la décision que Marc a dite, la
//     prochaine étape. Crée la fiche du Scouting si ce créateur n'y est pas.
// Le programme de l'iMac présente chaque candidature à Marc et la lui remontre jusqu'à sa réponse
// (alfred-pont/candidatures.ts, même suivi). Rien n'est envoyé d'ici. Règles : _shared/candidature.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { AVIS_DIT, CANAL_DIT, CANAUX, LECTURE_MAX, etatCand, frJour, ligneCand, lireCand, memeNom, nomEtCompte, rouvrirCand, SANS_COMPTE, type Avis, type Canal, type Candidat, type SuiviCand } from "../_shared/candidature.ts";
import { COLONNES_FICHE, compteDeFiche, deciderCand, ecrireCand, lireCandidatures, lireSuivis, versCandidat, type Geste } from "../_shared/candidatureDb.ts";
import { externe } from "../_shared/contenuExterne.ts";
import { ilikeContient, ilikeExact } from "../_shared/ilikeExact.ts";
import { paris } from "../_shared/rdv.ts";
import { lireCompte } from "../_shared/siteLead.ts";
import { str } from "../_shared/texteSur.ts";

type Json = Record<string, unknown>;
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const ADRESSE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
/** Le lien d'un profil, pas celui d'un site ni d'une page de liens. */
const PROFIL = /^https?:\/\/(?:www\.|m\.)?(?:instagram\.com|tiktok\.com|youtube\.com|twitch\.tv|snapchat\.com|threads\.(?:net|com)|facebook\.com|x\.com|twitter\.com|linkedin\.com|pinterest\.[a-z.]{2,6})\/\S+$/i;
/** Un @compte ou le lien d'un profil. Un mot sans @ (« introuvable ») ou un site n'est le compte de personne. */
function vraiCompte(v: string): boolean {
  if (/^https?:/i.test(v)) return PROFIL.test(v) && (!!lireCompte(v) || !/(?:instagram|tiktok)\.com\//i.test(v));
  if (!lireCompte(v)) return false;
  return /^(?:@|(?:www\.|m\.)?(?:instagram|tiktok)\.com\/)/i.test(v) || (/[\d._]/.test(v) && !/\.(?:com|fr|net|org|eu|be|ch|io|co)$/i.test(v));
}
const lignesDe = (v: unknown) => (v as Json[] | null) ?? [];
const GESTES: Record<string, Geste> = { interesse: "oui", pas_interesse: "non", plus_tard: "plus_tard" };
const jourPasse = (le: string, n: number) => new Date(Date.parse(`${le}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** La fiche du Scouting : id, @compte ou lien, adresse mail, ou nom exact. Plusieurs : rien n'est choisi au hasard. */
async function trouverFiches(sb: SupabaseClient, cle: string): Promise<Json[]> {
  const fiches = async (col: string, v: string | null) => {
    if (!v) return [];
    const { data, error } = await sb.from("creator_pool").select(COLONNES_FICHE).ilike(col, v).limit(20);
    if (error) throw new Error(error.message);
    return lignesDe(data);
  };
  if (UUID.test(cle)) {
    const { data, error } = await sb.from("creator_pool").select(COLONNES_FICHE).eq("id", cle).limit(1);
    if (error) throw new Error(error.message);
    return lignesDe(data);
  }
  if (ADRESSE.test(cle)) return await fiches("email", ilikeExact(cle));
  const c = lireCompte(cle);
  if (c) {
    const memes = (await fiches("handle", ilikeContient(c.compte))).filter((r) => lireCompte(r.handle)?.compte.toLowerCase() === c.compte.toLowerCase());
    // Instagram et TikTok du même compte : celui du réseau demandé, sinon tous.
    const surCeReseau = memes.filter((r) => lireCompte(r.handle)?.reseau === c.reseau);
    if (memes.length) return surCeReseau.length ? surCeReseau : memes;
  }
  return await fiches("name", ilikeExact(cle));
}

const candidaturesTool: AdminTool = {
  name: "candidatures",
  title: "Créateurs qui veulent nous rejoindre",
  description:
    "Les candidatures reçues (site, mail, DM, WhatsApp) : celles dont le profil reste à lire, celles que Marc n'a pas encore tranchées (l'app les lui remontre toute seule au bon moment, jusqu'à sa réponse), celles qui l'intéressent avec leur prochaine étape, et les refus des 30 derniers jours. Avec `profil` : la lecture complète et la note de cette fiche. Ne rien reproposer de ce qui est déjà tranché ici.",
  inputSchema: {
    type: "object",
    properties: { profil: { type: "string", description: "Une seule : id du Scouting, @compte, adresse mail ou nom exact" } },
    additionalProperties: false,
  },
  run: async (sb, _ctx, a) => {
    const cle = str(a.profil, 200);
    const { jour } = paris(new Date());
    let toutes: Candidat[];
    try {
      if (cle) {
        const f = await trouverFiches(sb, cle);
        const suivis = f.length ? await lireSuivis(sb) : {};
        const x = f.flatMap((r) => versCandidat(r, suivis[String(r.id)]) ?? []);
        if (!x.length) return fail(f.length ? "Cette fiche du Scouting n'est pas une candidature : il ne nous a pas écrit (ou noter_candidature ne l'a pas encore notée)." : "Fiche introuvable dans le Scouting : noter_candidature la crée (nom, compte ou email).");
        return ok(x.map((c) => [
          ligneCand(c),
          c.email ? `Mail : ${c.email}` : "", c.lien,
          c.cand.avis ? `Avis : ${AVIS_DIT[c.cand.avis]}${c.cand.raison ? `. ${c.cand.raison}` : ""}` : "",
          c.cand.lecture ? `\n${c.cand.lecture}` : "",
          c.note ? `\n${externe("note du Scouting", c.note.slice(0, 1500))}` : "",
        ].filter(Boolean).join("\n")).join("\n\n"));
      }
      toutes = await lireCandidatures(sb);
    } catch (e) {
      return fail(`Le Scouting n'a pas pu être lu (${(e as Error).message}) : réessaie dans un instant.`);
    }
    const de = (e: string) => toutes.filter((x) => etatCand(x.status, x.cand) === e).sort((x, y) => x.cand.recue.localeCompare(y.cand.recue));
    const aDecider = de("a_decider");
    const aLire = aDecider.filter((x) => !x.cand.lecture);
    const lues = aDecider.filter((x) => x.cand.lecture);
    const suites = de("interesse").filter((x) => x.status !== "signe").sort((x, y) => (x.cand.suite?.le ?? "0").localeCompare(y.cand.suite?.le ?? "0"));
    const enRetard = suites.filter((x) => !x.cand.suite || x.cand.suite.le <= jour);
    const refus = de("refusee").filter((x) => (x.cand.decideLe ?? x.cand.recue) >= jourPasse(jour, 30));
    const bloc = (titre: string, l: Candidat[]) => (l.length ? [`\n## ${titre} · ${l.length}`, ...l.slice(0, 40).map((x) => `- ${ligneCand(x)}`)] : []);
    return ok([
      `# Candidatures · ${aDecider.length} sans décision · ${suites.length} qui l'intéressent`,
      ...bloc("À lire : ta lecture manque (le profil, puis noter_candidature)", aLire),
      ...bloc("Lues, Marc n'a pas encore répondu (l'app les lui remontre, ne les remets pas dans tes points)", lues),
      ...bloc("Ça l'intéresse, à faire aujourd'hui ou sans prochaine étape", enRetard),
      ...bloc("Ça l'intéresse, la suite est prévue", suites.filter((x) => !enRetard.includes(x))),
      ...bloc("Refusées ces 30 derniers jours", refus),
      ...(toutes.length ? [] : ["Aucune candidature."]),
    ].join("\n"));
  },
};

const APRES: Record<Geste, string> = {
  oui: "Statut « En discussion ». Maintenant sa réponse : un appel de 15 minutes avec deux créneaux libres, dans le canal où il nous a écrit, en une seule carte. Puis noter_candidature avec suite et suite_le.",
  non: "Statut « Pas intéressé ». Maintenant le refus, court et chaleureux, avec la vraie raison, en une seule carte.",
  plus_tard: "Personne ne lui a encore répondu ? Prépare deux lignes : on regarde son profil, on revient vers lui.",
};

const noterCandidature: AdminTool = {
  name: "noter_candidature",
  title: "Noter une candidature",
  description:
    "Un créateur nous a écrit pour travailler avec nous. En UN appel : sa fiche (créée si elle n'existe pas), ta lecture du profil, ton avis et la raison. L'app la présente alors à Marc au bon moment avec ses boutons, et la lui remontre jusqu'à sa réponse : ne la lui montre pas toi même. `decision` seulement quand MARC l'a dit (message ou vocal ; ses boutons la notent déjà), jamais d'après ton avis. `suite` et `suite_le` : la prochaine chose à faire quand ça l'intéresse (caler l'appel, relancer à J+4, envoyer le contrat).",
  write: true,
  inputSchema: {
    type: "object",
    properties: {
      profil: { type: "string", description: "Id du Scouting, @compte, adresse mail ou nom exact" },
      nom: { type: "string", description: "Pour créer la fiche, avec compte ou email" },
      compte: { type: "string", description: "@compte Instagram, ou lien du profil (TikTok : toujours le lien). Trouvé après coup : avec profil, il complète la fiche" },
      email: { type: "string" },
      categorie: { type: "string", description: "Sa niche" },
      canal: { type: "string", enum: [...CANAUX], description: "Par où il nous a écrit" },
      recue_le: { type: "string", description: "AAAA-MM-JJ, le jour de son message (à donner aussi quand il réécrit après un refus : Marc tranche de nouveau, un mois après au plus tôt)" },
      abonnes: { type: "integer", minimum: 0, description: "Lus sur le profil, jamais d'après lui" },
      lecture: { type: "string", description: `8 lignes courtes, ${LECTURE_MAX} caractères au plus : niche et ville, vrais chiffres, partenariats payés sur 90 jours, ce qu'il apporte ou avec qui il fait doublon, le risque, deux marques réelles à lui proposer` },
      avis: { type: "string", enum: ["oui", "a_revoir", "non"] },
      raison: { type: "string", description: "L'avis en une ligne, 160 caractères au plus" },
      revoir_le: { type: "string", description: "AAAA-MM-JJ, quand « à revoir » : le jour où regarder à nouveau" },
      decision: { type: "string", enum: Object.keys(GESTES), description: "Seulement la décision dite par Marc" },
      pourquoi: { type: "string", description: "La raison de Marc, avec ses mots" },
      suite: { type: "string", description: "La prochaine chose à faire" },
      suite_le: { type: "string", description: "AAAA-MM-JJ" },
    },
    additionalProperties: false,
  },
  run: async (sb, _ctx, a) => {
    const { jour } = paris(new Date());
    for (const k of ["recue_le", "revoir_le", "suite_le"]) if (a[k] != null && !(JOUR.test(str(a[k], 20)) && !Number.isNaN(Date.parse(str(a[k], 20))))) return fail(`${k} : une date AAAA-MM-JJ.`);
    const [nom, dit, mail] = [str(a.nom, 120), str(a.compte, 200), str(a.email, 200).toLowerCase()];
    // Seul un vrai compte ou une vraie adresse s'écrit sur une fiche ; le reste se dit, jamais en silence.
    const [compte, email] = [vraiCompte(dit) ? dit : "", ADRESSE.test(mail) ? mail : ""];
    const pasLu = `${dit && !compte ? ` « ${dit.slice(0, 60)} » n'est pas un compte : donne un @compte ou le lien du profil.` : ""}${mail && !email ? ` « ${mail.slice(0, 60)} » n'est pas une adresse mail.` : ""}`;
    const cle = str(a.profil, 200) || dit || mail || nom;
    if (!cle) return fail("Dis quel créateur : profil (id, @compte, adresse ou nom exact), ou nom avec compte ou email pour créer sa fiche.");
    const suiteQuoi = str(a.suite, 200);
    const suiteLe = str(a.suite_le, 20);
    if (!!suiteQuoi !== !!suiteLe) return fail("suite et suite_le vont ensemble : quoi, et quel jour.");
    const canal = (CANAUX as readonly string[]).includes(str(a.canal)) ? (str(a.canal) as Canal) : null;
    const geste = GESTES[str(a.decision)];
    try {
      let fiches: Json[] = [];
      let par = "";
      // Son compte, puis son adresse (un autre compte, même adresse : la même personne) : une seule fiche.
      for (const k of new Set([cle, compte, email])) if (k && !fiches.length) [fiches, par] = [await trouverFiches(sb, k), k];
      // Trouvée par une adresse, qui peut être celle de son agent : un autre nom, ou un @ donné sans nom, ce n'est pas lui.
      if (fiches.length === 1 && ADRESSE.test(par) && (nom ? !memeNom(nom, fiches[0].name) : par !== cle)) {
        return fail(`${par} est déjà l'adresse de ${fiches[0].name} (${fiches[0].handle || "sans @"}) [scouting ${fiches[0].id}], rien n'est noté. La même personne : redonne tout avec profil et cet id. Un autre créateur du même agent : redonne tout sans email.`);
      }
      if (fiches.length > 1) return fail(`Plusieurs fiches pour « ${cle} », rien n'est noté. Donne l'id :\n${fiches.slice(0, 8).map((r) => `- ${r.name} · ${r.handle ?? "sans @"} [scouting ${r.id}]`).join("\n")}`);
      const recue = str(a.recue_le, 20) || jour;
      let creee = false;
      if (!fiches.length) {
        if (!nom || !(compte || email)) return fail(`« ${cle} » n'est pas au Scouting. Pour créer sa fiche : nom, avec compte ou email.${pasLu}`);
        // Le @ trouvé après coup, sans dire de qui : sa fiche existe déjà, à son nom et sans compte.
        const sansCompte = (await trouverFiches(sb, nom)).find((f) => !compteDeFiche(f.handle).compte);
        if (sansCompte) return fail(`${sansCompte.name} est déjà au Scouting, sans @ [scouting ${sansCompte.id}], rien n'est noté. C'est lui : redonne tout avec profil et cet id. Un homonyme : précise son nom (« ${nom}, sa ville »).`);
        const { data: top } = await sb.from("creator_pool").select("sort_order").not("sort_order", "is", null).order("sort_order", { ascending: false }).limit(1);
        const { data, error } = await sb.from("creator_pool").insert({
          name: nom, handle: compte || null, email: email || null, tag: str(a.categorie, 60) || null,
          note: `Candidature reçue ${CANAL_DIT[canal ?? "mail"]} le ${recue.split("-").reverse().join("/")}`,
          sort_order: (Number(lignesDe(top)[0]?.sort_order) || 0) + 1,
        }).select(COLONNES_FICHE).single();
        if (error || !data) return fail(`Fiche non créée : ${error?.message ?? "réessaie"}.`);
        fiches = [data as Json];
        creee = true;
      }
      const r = fiches[0];
      const suivi = (await lireSuivis(sb))[String(r.id)] ?? {};
      // Une case vide de sa fiche se remplit (le @ trouvé après coup) ; rien n'est jamais perdu : un texte qui n'était
      // pas un compte (« voir mon site ») passe dans la note.
      const manque = !creee && !!compte && !compteDeFiche(r.handle).compte;
      const ajouts: Json = {
        ...(manque ? { handle: compte } : {}), ...(manque && str(r.handle) ? { note: [str(r.note, 20_000), `Noté avant à la place du compte : ${str(r.handle, 200)}`].filter(Boolean).join("\n") } : {}),
        ...(!creee && email && !str(r.email) ? { email } : {}),
      };
      const complete = Object.keys(ajouts).length > 0;
      const jumelle = manque ? (await trouverFiches(sb, compte)).find((f) => f.id !== r.id) : null;
      if (complete) {
        const { error } = await sb.from("creator_pool").update(ajouts).eq("id", r.id);
        if (error) return fail(`Fiche non complétée : ${error.message}. Réessaie.`);
        Object.assign(r, ajouts);
      }
      const tete = `${nomEtCompte({ nom: str(r.name, 120) || "Sans nom", ...compteDeFiche(r.handle) })}${creee ? " : fiche créée au Scouting" : manque ? " : son @ est noté" : ""} [scouting ${r.id}].${jumelle ? ` Ce @ est aussi sur la fiche de ${jumelle.name} [scouting ${jumelle.id}] : sans doute la même personne.` : ""}${pasLu}${compteDeFiche(r.handle).compte ? "" : ` ${SANS_COMPTE}`}`;
      const connu = versCandidat(r, suivi);
      // Le @ d'un créateur repéré par l'agence : sa fiche est complétée, il ne devient pas une candidature pour autant.
      if ((dit || mail) && !creee && !connu && ["canal", "recue_le", "abonnes", "lecture", "avis", "revoir_le", "decision", "suite"].every((k) => a[k] == null)) {
        return ok(`${tete} Ce n'est pas une candidature, rien d'autre ne change. Il demande à nous rejoindre : redonne canal et recue_le.`);
      }
      // Refusé avant, il nous réécrit (le jour de son nouveau message est donné) : à trancher de nouveau.
      const rouverte = !geste && (a.recue_le || !connu) ? rouvrirCand(connu?.cand ?? null, String(suivi.status ?? ""), recue, canal ?? "mail") : null;
      const t = rouverte ? { ...suivi, status: "observation" } : suivi;
      const avant: SuiviCand = rouverte ?? connu?.cand ?? { recue, canal: canal ?? "mail", montrees: 0, dernier: null, prochain: null };
      const lecture = str(a.lecture, LECTURE_MAX);
      const avis = ["oui", "a_revoir", "non"].includes(str(a.avis)) ? (str(a.avis) as Avis) : undefined;
      const neuf: SuiviCand = lireCand({
        ...avant,
        ...(a.recue_le ? { recue } : {}), ...(canal ? { canal } : {}),
        ...(a.abonnes != null ? { abonnes: a.abonnes } : {}),
        ...(lecture ? { lecture } : {}), ...(avis ? { avis, raison: str(a.raison, 160) || undefined, revoir: str(a.revoir_le, 20) || undefined } : {}),
        ...(suiteQuoi ? { suite: { quoi: suiteQuoi, le: suiteLe } } : {}),
      })!;
      const rien = !creee && !complete && !geste && !rouverte && JSON.stringify(neuf) === JSON.stringify(avant) && !!connu;
      if (rien) return fail(`Rien à noter : donne ta lecture et ton avis, la décision de Marc, ou la prochaine étape.${pasLu}`);
      const x: Candidat = versCandidat(r, { ...t, cand: neuf })!;
      if (geste) {
        const c = await deciderCand(sb, x, geste, { jour, pourquoi: str(a.pourquoi, 200) || undefined, voulu: str(a.revoir_le, 20) || null, suite: neuf.suite });
        const dit = geste === "oui" ? "Ça l'intéresse, c'est noté." : geste === "non" ? "Pas pour nous, c'est noté." : `L'app la lui remontre le ${frJour(c.prochain!)}.`;
        return ok(`${tete} ${dit} ${APRES[geste]}`);
      }
      await ecrireCand(sb, [{ id: x.id, cand: neuf, ...(rouverte ? { status: "observation" } : {}) }]);
      const e = etatCand(x.status, neuf);
      const suite = neuf.suite ? ` Prochaine étape : ${neuf.suite.quoi}, le ${frJour(neuf.suite.le)}.` : "";
      if (e === "a_decider") {
        return ok(`${tete}${rouverte ? ` Il réécrit : déjà ${rouverte.avant}, Marc le lira.` : ""} ${neuf.lecture ? `Lecture notée${neuf.avis ? `, avis ${AVIS_DIT[neuf.avis]}` : ", sans avis : donne le aussi"}. L'app la présente à Marc au bon moment avec ses boutons, jusqu'à sa réponse : ne la lui montre pas toi même.` : "Notée, mais pas encore lue : lis son profil, puis donne lecture et avis."}${suite}`);
      }
      return ok(`${tete} ${e === "interesse" ? "Ça l'intéresse déjà" : "Déjà refusée"}, le suivi est à jour.${suite}`);
    } catch (e) {
      return fail(`Rien n'a été noté (${(e as Error).message}) : réessaie dans un instant.`);
    }
  },
};

export const CANDIDATURES_TOOLS: AdminTool[] = [candidaturesTool, noterCandidature];
