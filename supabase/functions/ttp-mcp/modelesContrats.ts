// ============================================================================
// ttp-mcp/modelesContrats.ts : les MODÈLES des contrats (22 déc. 2026, demande de Marc).
//
// Ce que Contrats › Modèles règle pour TOUS les nouveaux contrats : la fiche de l'agence
// (micro-entreprise), le texte de chaque article par type (marque, UGC, représentation,
// apporteur), les articles ajoutés, et l'historique avec retour en arrière.
//   • `modeles_contrats` : lire tout ça (Alfred s'en sert avant de proposer un changement).
//   • `modifier_modele_contrat` : changer, APRÈS le oui de Marc sur l'avant / après.
// Les contrats déjà faits ne bougent pas. Logique pure : _shared/contractSettings.ts et
// _shared/contractCatalog.ts (les mêmes que l'app). Clé du blob : contractSettings.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import type { Ctx } from "./oauth.ts";
import { readAppState } from "../_shared/appState.ts";
import { prenomCompte } from "../_shared/contactFavoris.ts";
import {
  AGENCE_CHAMPS, CONTRACT_SETTINGS_KEY, CT_KINDS, CT_KIND_LABEL, VARIABLES, agenceDe, isCtKind, libelleQuoi, lireReglages, modifierReglages,
  type AgenceCle, type ContractSettings, type CtKind, type Modification,
} from "../_shared/contractSettings.ts";
import { articlesModeles, estCalcule, titreArticle } from "../_shared/contractCatalog.ts";

const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const court = (t: string, n = 160) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

type Brut = { valeur: unknown; reglages: ContractSettings };

/**
 * Les réglages tels que la base les a (et la valeur brute, pour l'écriture conditionnelle).
 * Jamais Facturation › Informations émetteur (invoiceIssuer, fermé à Claude) : seulement la fiche
 * que Marc remplit dans Contrats › Modèles.
 */
async function lire(sb: SupabaseClient): Promise<Brut> {
  const etat = await readAppState(sb);
  const valeur = etat[CONTRACT_SETTINGS_KEY] ?? null;
  return { valeur, reglages: lireReglages(valeur) };
}

/** Qui a fait le changement, pour l'historique (l'agent de Marc s'appelle Alfred). */
function auteur(ctx: Ctx): string {
  const p = prenomCompte(ctx.name) || "Claude";
  if (!ctx.agent) return `${p} (Claude)`;
  return p === "Marc" ? "Alfred" : `Agent de ${p}`;
}

/** Écrit la nouvelle valeur seulement si personne n'a écrit entre-temps (3 essais). */
async function ecrire(sb: SupabaseClient, m: Modification, par: string): Promise<{ texte: string } | { erreur: string }> {
  for (let essai = 0; essai < 3; essai++) {
    const { valeur, reglages } = await lire(sb);
    const r = modifierReglages(reglages, m, par);
    if ("erreur" in r) return { erreur: r.erreur };
    const { data, error } = await sb.rpc("app_state_set_si", { p_key: CONTRACT_SETTINGS_KEY, p_value: r.reglages, p_avant: valeur });
    if (error) {
      // Base sans écriture conditionnelle : écriture simple (comme l'app).
      // Seulement si la fonction n'existe pas (base ancienne) : jamais sur un refus de droits.
      const absente = error.code === "42883" || error.code === "PGRST202" || (/app_state_set_si/i.test(error.message) && /exist|find|trouv/i.test(error.message));
      if (!absente) return { erreur: `Pas enregistré : ${error.message}` };
      const { error: e2 } = await sb.rpc("app_state_set", { p_key: CONTRACT_SETTINGS_KEY, p_value: r.reglages });
      if (e2) return { erreur: `Pas enregistré : ${e2.message}` };
    } else if (!(data as { ok?: boolean } | null)?.ok) {
      continue; // quelqu'un a écrit entre-temps : on recommence sur sa version
    }
    const titre = (t: CtKind, id: string) => titreArticle(t, id, r.reglages);
    const lib = libelleQuoi(r.quoi, titre);
    const avant = r.avant ? `\nAvant : ${court(r.avant, 400)}` : "\nAvant : (texte d'origine)";
    const apres = r.apres ? `\nAprès : ${court(r.apres, 400)}` : "\nAprès : texte d'origine remis";
    const dernier = r.reglages.historique[0];
    return { texte: `Fait : ${lib}.${avant}${apres}\nVaut pour les nouveaux contrats ; ceux déjà faits ne bougent pas. Pour annuler : modifier_modele_contrat avec revenir = « ${dernier?.id ?? "?"} ».` };
  }
  return { erreur: "Les modèles changent en ce moment sur un autre poste : réessaie dans un instant." };
}

const modelesContrats: AdminTool = {
  name: "modeles_contrats",
  title: "Modèles des contrats",
  founder: true,
  description:
    "Les MODÈLES communs à tous les nouveaux contrats (page Contrats › Modèles) : la fiche de l'agence (micro-entreprise : nom commercial, entrepreneur, SIRET, adresse, e-mails, villes), et pour un type (marque, ugc, repr, apporteur) chaque article avec son id, son titre, son texte actuel, « modifié » s'il n'est plus celui d'origine, « calculé » si son texte suit les réglages de chaque contrat (non modifiable pour tous), les articles ajoutés, les variables utilisables ({marque}, {montant}…) et les derniers changements avec leur id (pour revenir). Sans type : la fiche, un résumé par type et l'historique. article = un id : son texte complet, et celui d'origine. À lire AVANT de proposer un changement à Marc.",
  inputSchema: {
    type: "object",
    properties: {
      type: { type: "string", enum: [...CT_KINDS], description: "marque, ugc, repr (représentation) ou apporteur" },
      article: { type: "string", description: "Id d'un article : son texte complet" },
      format: { type: "string", enum: ["texte", "json"], description: "json : les modèles en JSON, à mettre tels quels dans « reglages » d'un fichier .contrat.json (le PDF aura les textes de l'app)" },
    },
    additionalProperties: false,
  },
  run: async (sb, _ctx, a) => {
    let brut: Brut;
    try {
      brut = await lire(sb);
    } catch (e) {
      return fail(String((e as Error).message ?? e));
    }
    const R = brut.reglages;
    const ag = agenceDe(R);
    if (a.format === "json") return ok(JSON.stringify({ agence: ag, textes: R.textes, ajouts: R.ajouts }));
    const type = isCtKind(a.type) ? a.type : null;
    const lignesAgence = AGENCE_CHAMPS.map((f) => `- ${f.label} [${f.key}] : ${ag[f.key] || "—"}${R.agence[f.key] ? "" : " (par défaut)"}`);
    const titre = (t: CtKind, id: string) => titreArticle(t, id, R);
    const histo = R.historique.slice(0, 10).map((h) => `- ${new Date(h.ts).toISOString().slice(0, 10)} · ${h.par} · ${libelleQuoi(h.quoi, titre)} [changement ${h.id}]`);

    if (type && str(a.article, 60)) {
      const id = str(a.article, 60);
      const art = articlesModeles(type, R).find((x) => x.id === id || x.id === `+${id}`);
      if (!art) return fail(`Pas d'article « ${id} » dans les contrats ${CT_KIND_LABEL[type]}. Ids : ${articlesModeles(type, R).map((x) => x.id).join(", ")}.`);
      return ok([
        `# ${CT_KIND_LABEL[type]} · ${art.titre} [${art.id}]${art.ajoute ? " · article ajouté" : art.modifie ? " · modifié" : ""}`,
        art.note ? `Quand : ${art.note}` : "",
        art.calcule ? "Texte CALCULÉ avec les réglages de chaque contrat : il ne se change pas pour tous (seul le titre). Pour un contrat précis, Marc l'ajuste dans le contrat." : "",
        "## Texte actuel",
        art.actuel,
        art.modifie && !art.ajoute ? `## Texte d'origine${art.titreOrigine !== art.titre ? ` (titre d'origine : ${art.titreOrigine})` : ""}\n${art.origine}` : "",
        `Variables : ${VARIABLES[type].map((v) => `{${v.cle}} = ${v.sens}`).join(" · ")}`,
      ].filter(Boolean).join("\n"));
    }

    if (type) {
      const arts = articlesModeles(type, R);
      return ok([
        `# Modèles · ${CT_KIND_LABEL[type]} · ${arts.length} articles`,
        ...arts.map((x, i) => `${i + 1}. ${x.titre} [${x.id}]${x.ajoute ? " · ajouté" : x.modifie ? " · modifié" : ""}${x.calcule ? " · calculé (texte non modifiable pour tous)" : ""}${x.note ? ` · ${x.note}` : ""}\n   ${court(x.actuel.replace(/\s+/g, " "))}`),
        `Variables : ${VARIABLES[type].map((v) => `{${v.cle}}`).join(" ")}`,
        "Texte complet d'un article : modeles_contrats avec article = son id.",
      ].join("\n"));
    }

    return ok([
      "# Modèles des contrats (Contrats › Modèles)",
      "## L'agence",
      ...lignesAgence,
      "## Articles par type",
      ...CT_KINDS.map((t) => {
        const arts = articlesModeles(t, R);
        const mod = arts.filter((x) => x.modifie && !x.ajoute).length;
        const aj = arts.filter((x) => x.ajoute).length;
        return `- ${CT_KIND_LABEL[t]} [${t}] : ${arts.length} articles${mod ? ` · ${mod} modifié(s)` : ""}${aj ? ` · ${aj} ajouté(s)` : ""}`;
      }),
      "## Derniers changements",
      ...(histo.length ? histo : ["Aucun."]),
      "Détail d'un type : modeles_contrats avec type.",
    ].join("\n"));
  },
};

const modifierModele: AdminTool = {
  name: "modifier_modele_contrat",
  title: "Modifier les modèles des contrats",
  description:
    "Change les MODÈLES de TOUS les nouveaux contrats (les contrats déjà faits ne bougent pas). Un article « calculé » (paiement, droits, commission…) ne change que de titre. AVANT d'appeler : lis modeles_contrats, montre à Marc le texte AVANT et APRÈS (en entier pour un article), et attends son « oui » dans la conversation. Une chose par appel : " +
    "(1) la fiche de l'agence : agence_champ + valeur ; " +
    "(2) le texte d'un article : type + article (id) + texte, ou titre = vrai pour changer son titre, ou origine = vrai pour remettre le texte d'origine ; " +
    "(3) ajouter un article à tous les contrats d'un type : type + ajouter_titre + texte (il se place avant les conditions particulières) ; " +
    "(4) retirer un article ajouté : type + retirer (son id, sans le +) ; " +
    "(5) annuler un changement : revenir = l'id [changement …] donné par modeles_contrats. " +
    "Le texte peut contenir les variables du type ({marque}, {montant}, {createur}, {ville_tribunal}…), remplies dans chaque contrat. Le changement est noté dans l'historique au nom d'Alfred.",
  write: true,
  founder: true,
  inputSchema: {
    type: "object",
    properties: {
      type: { type: "string", enum: [...CT_KINDS] },
      article: { type: "string", description: "Id de l'article (modeles_contrats)" },
      texte: { type: "string", description: "Nouveau texte (ou nouveau titre si titre = vrai)" },
      titre: { type: "boolean", description: "Vrai : texte est le nouveau TITRE de l'article" },
      origine: { type: "boolean", description: "Vrai : remettre le texte (ou le titre) d'origine" },
      ajouter_titre: { type: "string", description: "Titre de l'article à ajouter (avec texte)" },
      retirer: { type: "string", description: "Id d'un article ajouté à retirer" },
      agence_champ: { type: "string", enum: AGENCE_CHAMPS.map((f) => f.key) },
      valeur: { type: "string", description: "Nouvelle valeur du champ de l'agence (vide = valeur par défaut)" },
      revenir: { type: "string", description: "Id d'un changement à annuler" },
    },
    additionalProperties: false,
  },
  run: async (sb, ctx, a) => {
    const type = isCtKind(a.type) ? a.type : null;
    let m: Modification | null = null;
    if (str(a.revenir, 40)) m = { op: "revenir", changement: str(a.revenir, 40).replace(/^\[?changement\s+/i, "").replace(/\]$/, "") };
    else if (str(a.agence_champ, 40)) {
      const champ = str(a.agence_champ, 40) as AgenceCle;
      if (!AGENCE_CHAMPS.some((f) => f.key === champ)) return fail(`agence_champ : ${AGENCE_CHAMPS.map((f) => f.key).join(", ")}.`);
      m = { op: "agence", champ, valeur: typeof a.valeur === "string" ? a.valeur : "" };
    } else if (type && str(a.ajouter_titre, 200)) {
      if (!str(a.texte, 10)) return fail("Donne aussi texte : le contenu de l'article ajouté.");
      m = { op: "ajouter", type, titre: str(a.ajouter_titre, 200), texte: String(a.texte) };
    } else if (type && str(a.retirer, 40)) m = { op: "retirer", type, id: str(a.retirer, 40).replace(/^\+/, "") };
    else if (type && str(a.article, 60)) {
      const id = str(a.article, 60);
      const arts = articlesModeles(type, null);
      if (!arts.some((x) => x.id === id)) return fail(`Pas d'article « ${id} » dans les contrats ${CT_KIND_LABEL[type]}. Ids : ${arts.map((x) => x.id).join(", ")}. Pour un article ajouté : le retirer (retirer), puis en ajouter un nouveau (ajouter_titre).`);
      if (a.titre !== true && a.origine !== true && estCalcule(type, id))
        return fail(`Le texte de « ${id} » se calcule avec les réglages de chaque contrat (montants, durées, options) : il ne se change pas pour tous, sinon il contredirait le contrat. Seul son titre se change (titre = vrai). Pour un contrat précis : Marc l'ajuste dans « Ajuster les textes » du contrat.`);
      if (a.origine === true) m = { op: "texte", type, id, texte: null, titre: a.titre === true };
      else if (typeof a.texte === "string" && a.texte.trim()) m = { op: "texte", type, id, texte: a.texte, titre: a.titre === true };
      else return fail("Donne texte (le nouveau texte) ou origine = vrai.");
    }
    if (!m) return fail("Rien à faire : voir la description (agence_champ, type + article, ajouter_titre, retirer ou revenir).");
    const r = await ecrire(sb, m, auteur(ctx)).catch((e) => ({ erreur: String((e as Error).message ?? e) }));
    return "erreur" in r ? fail(r.erreur) : ok(r.texte);
  },
};

export const MODELES_CONTRATS_TOOLS: AdminTool[] = [modelesContrats, modifierModele];
