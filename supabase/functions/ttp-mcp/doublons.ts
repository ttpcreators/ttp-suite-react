// ============================================================================
// ttp-mcp/doublons.ts : les fiches en double du carnet de contacts (lot 6 de
// docs/DONNEES-ET-ALFRED.md, demande de Marc du 5 décembre 2026). Fondateurs seulement.
//   • doublons_contacts (lecture) : les doublons probables, la fiche à garder, ce que la fusion
//     reprendrait, et l'appel exact à proposer ;
//   • fusionner_contacts (écriture) : fusionne vraiment deux fiches, une seule gardée. Jamais
//     automatique : Claude demande l'accord avant, et un agent (Alfred) ne le lance qu'avec une
//     proposition validée dans la page Agents (OUTILS_A_VALIDER, _shared/verrouAgent.ts).
// Ce qui pointe vers un contact (relevé dans SETUP.sql le 6 déc. 2026) :
//   • par id : prospects.contact_id, ig_threads.contact_id (rattachés à la fiche gardée) ;
//   • dans la fiche : touches (échanges), sequence, email_check, tag, ig (repris par le plan) ;
//   • en texte libre : collabs.contact et prospects.contact (le nom de la personne, remplacé
//     seulement pour les deux marques des fiches) ;
//   • par adresse : email_activity, sequence_enrollments, envoi_file, ne_plus_contacter (rien à
//     déplacer : la fiche gardée garde son adresse, l'autre adresse est signalée) ;
//   • journaux (agency_activity, mcp_log) : laissés tels quels, c'est l'histoire.
// L'autre fiche part à la Corbeille de l'app (restaurable 30 jours), comme supprimer_element.
// Règles pures : _shared/doublonsContacts.ts.
// ============================================================================

import type { AdminTool } from "./admin.ts";
import { chercherDoublons, citerFiche, planFusion, texteDoublons, type FicheContact } from "../_shared/doublonsContacts.ts";
import { estUuid } from "../_shared/idCourt.ts";
import { str } from "../_shared/texteSur.ts";
import { toutLire } from "../_shared/toutLire.ts";

type Json = Record<string, unknown>;
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const COLONNES = "id, brand, person, first_name, last_name, role, tag, email, phone, instagram, city, linkedin, creator, touches, sequence, last_contacted, created_at";
/** Tables qui rattachent un contact par son id. */
const PAR_ID = ["prospects", "ig_threads"] as const;
const colonneAbsente = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42703" || e.code === "PGRST204" || /contact_id/.test(e.message ?? ""));

const doublonsContacts: AdminTool = {
  name: "doublons_contacts",
  title: "Doublons du carnet de contacts",
  description:
    "Fondateurs. Les fiches du carnet (page Contacts) qui sont sans doute la même personne : sûres (même adresse mail, même LinkedIn) ou probables (même domaine de société et nom proche, même marque écrite pareil ou presque et nom proche, deux fiches de la marque sans personne). Plusieurs personnes d'une même marque ne sont PAS des doublons. Pour chaque groupe : la fiche à garder (la plus riche), ce que la fusion reprendrait de l'autre (échanges, séquence, téléphone…), ce qui ne suivrait pas, et l'appel exact de fusionner_contacts à proposer. Puis les marques écrites de plusieurs façons, à harmoniser (pas à fusionner). Lecture seule : rien n'est fusionné ici.",
  inputSchema: {
    type: "object",
    properties: {
      marque: { type: "string", description: "Seulement les fiches dont la marque contient ce texte" },
      limite: { type: "integer", minimum: 1, maximum: 100, description: "Groupes affichés (30 par défaut)" },
    },
    additionalProperties: false,
  },
  founder: true,
  run: async (sb, _c, a) => {
    // Tout le carnet, page par page : il dépasse 1 000 fiches (plafond d'une requête).
    const { data, error } = await toutLire((de, fin) => sb.from("contacts").select(COLONNES).order("id").range(de, fin));
    if (error) return fail(`Carnet illisible : ${error.message}`);
    let fiches = (data ?? []) as unknown as FicheContact[];
    const filtre = str(a.marque, 80).toLowerCase();
    if (filtre) fiches = fiches.filter((f) => String(f.brand ?? "").toLowerCase().includes(filtre));
    // Une fiche reliée à des prospects ou des DM pèse plus lourd pour être gardée (moins de liens à déplacer).
    const liens: Record<string, number> = {};
    for (const t of PAR_ID) {
      const r = await toutLire<{ contact_id: string | null }>((de, fin) => sb.from(t).select("contact_id").not("contact_id", "is", null).order("contact_id").range(de, fin));
      for (const l of ((r.error ? [] : r.data) ?? []) as { contact_id: string | null }[]) if (l.contact_id) liens[l.contact_id] = (liens[l.contact_id] ?? 0) + 1;
    }
    const limite = typeof a.limite === "number" ? Math.max(1, Math.min(100, Math.round(a.limite))) : 30;
    return ok(texteDoublons(chercherDoublons(fiches, liens), limite) + "\n\nPour fusionner : l'accord de Marc pour chaque paire (un agent la propose avec proposer_action et l'appel `outil` donné), puis fusionner_contacts.");
  },
};

const fusionnerContacts: AdminTool = {
  name: "fusionner_contacts",
  title: "Fusionner deux fiches contact",
  description:
    "Fondateurs. Fusionne deux fiches du carnet en une seule, après l'accord de Marc pour CETTE paire (un agent : proposition validée dans la page Agents, avec l'appel exact donné par doublons_contacts). `garder` : l'id de la fiche gardée ; `supprimer` : l'id de l'autre. La fiche gardée reçoit ce qui lui manque (téléphone, Instagram, adresse…), tous les échanges des deux fiches et la séquence en cours ; les prospects et les DM Instagram reliés à l'autre fiche passent sur elle ; le nom de la personne est mis à jour dans les collabs et prospects des deux marques. L'autre fiche part à la Corbeille de l'app (restaurable 30 jours, mais les liens restent sur la fiche gardée). Refusé si les deux fiches ne sont pas du même carnet (agence ou un créateur).",
  inputSchema: {
    type: "object",
    properties: {
      garder: { type: "string", description: "Id de la fiche gardée" },
      supprimer: { type: "string", description: "Id de la fiche fusionnée puis mise à la Corbeille" },
    },
    required: ["garder", "supprimer"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  destructive: true,
  run: async (sb, _c, a) => {
    const idG = str(a.garder, 40);
    const idA = str(a.supprimer, 40);
    if (!estUuid(idG) || !estUuid(idA)) return fail("Donne les deux ids complets (outil doublons_contacts).");
    const { data, error } = await sb.from("contacts").select("*").in("id", [idG, idA]);
    if (error) return fail(`Lecture impossible : ${error.message}`);
    const lignes = (data ?? []) as Json[];
    const garde = lignes.find((r) => r.id === idG) as FicheContact | undefined;
    const autre = lignes.find((r) => r.id === idA) as (FicheContact & Json) | undefined;
    if (!garde || !autre) return fail(`Fiche introuvable : ${!garde ? idG : idA} (déjà fusionnée ou supprimée ?).`);
    const plan = planFusion(garde, autre);
    if ("erreur" in plan) return fail(`Fusion refusée : ${plan.erreur}.`);

    // 1. La fiche gardée complétée (rien d'autre n'a bougé si ça échoue).
    if (Object.keys(plan.patch).length) {
      const { error: e1 } = await sb.from("contacts").update(plan.patch).eq("id", idG);
      if (e1) return fail(`Fusion refusée, rien n'a changé : ${e1.message}`);
    }
    // 2. Ce qui pointe vers l'autre fiche passe sur la fiche gardée.
    const deplaces: string[] = [];
    for (const t of PAR_ID) {
      const { data: d, error: e2 } = await sb.from(t).update({ contact_id: idG }).eq("contact_id", idA).select("id");
      if (e2 && !colonneAbsente(e2)) {
        return fail(`Fiche gardée complétée, mais ${t} n'a pas pu être rattaché (${e2.message}) : l'autre fiche n'a PAS été supprimée. Réessaie ou finis dans l'app.`);
      }
      const n = ((d as unknown[] | null) ?? []).length;
      if (n) deplaces.push(`${n} ${t === "prospects" ? "prospect(s)" : "conversation(s) Instagram"}`);
    }
    // 3. Le nom de la personne, écrit en texte dans les collabs et prospects des deux marques.
    if (plan.renommer) {
      const marques = [...new Set([garde.brand, autre.brand].map((b) => String(b ?? "")).filter(Boolean))];
      for (const t of ["collabs", "prospects"] as const) {
        const { data: d } = await sb.from(t).update({ contact: plan.renommer.vers }).eq("contact", plan.renommer.de).in("brand", marques).select("id");
        const n = ((d as unknown[] | null) ?? []).length;
        if (n) deplaces.push(`${n} ${t === "collabs" ? "collab(s)" : "prospect(s)"} renommé(s)`);
      }
    }
    // 4. L'autre fiche à la Corbeille (copie complète AVANT de supprimer, comme supprimer_element).
    const nom = String(autre.brand ?? "Contact");
    const entry = { id: `tr${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, table: "contacts", label: nom, sub: String(autre.person ?? "") || undefined, data: autre, deletedAt: new Date().toISOString() };
    const { error: e3 } = await sb.rpc("app_state_list", { p_key: "trashBin", p_upsert: [entry], p_remove: [], p_prepend: true });
    if (e3) return fail(`Fiche gardée complétée et liens rattachés, mais la Corbeille est indisponible : l'autre fiche (${citerFiche(autre)}) n'a pas été supprimée (${e3.message}).`);
    const { error: e4 } = await sb.from("contacts").delete().eq("id", idA);
    if (e4) {
      await sb.rpc("app_state_list", { p_key: "trashBin", p_upsert: [], p_remove: [entry.id], p_prepend: false });
      return fail(`Fiche gardée complétée et liens rattachés, mais l'autre fiche n'a pas pu être supprimée : ${e4.message}`);
    }
    return ok([
      `✓ Fusion faite : ${citerFiche(garde)} gardée.`,
      plan.repris.length ? `Repris de l'autre fiche : ${plan.repris.join(", ")}.` : "Rien à reprendre de l'autre fiche.",
      deplaces.length ? `Rattachés : ${deplaces.join(", ")}.` : "",
      `L'autre fiche (${citerFiche(autre)}) est à la Corbeille, restaurable 30 jours (les liens restent sur la fiche gardée).`,
      ...plan.avertissements.map((w) => `⚠ ${w}`),
    ].filter(Boolean).join("\n"));
  },
};

export const DOUBLONS_TOOLS: AdminTool[] = [doublonsContacts, fusionnerContacts];
