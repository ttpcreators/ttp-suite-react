// ============================================================================
// ttp-mcp/memoireAgence.ts : la mémoire de travail des sessions Claude (décision de Gianni du
// 17/12/2026). Rien de visible dans l'app : seulement des outils pour Claude, réservés aux
// fondateurs.
// - Règles de l'agence (table regles_agence) : `regles` les lit pour une marque, un créateur ou
//   toute l'agence ; `noter_regle` en ajoute une ; `changer_regle` la corrige ou la clôt.
// - DM Instagram à envoyer (table dm_a_envoyer) : `proposer_dms` les range, `dm_a_envoyer` les
//   rend prêts à copier-coller pour Gianni, `dms_traites` note ceux qu'il a envoyés ou écartés.
//   Aucun DM n'est envoyé par ces outils.
// Logique pure : _shared/memoireAgence.ts.
// ============================================================================

import type { AdminTool } from "./admin.ts";
import { str } from "../_shared/texteSur.ts";
import {
  PORTEES, REGLE_MAX, STATUTS_DM, blocDm, compteIg, jourParis, jourValide, ligneRegle, preparerDms, reglesPour, texteEntier, trierDms,
  type Dm, type Portee, type Regle, type StatutDm,
} from "../_shared/memoireAgence.ts";

const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });

/** Table pas encore créée en prod (le SQL passe après la fusion) : message clair, jamais d'erreur obscure. */
const tableAbsente = (e: { code?: string; message?: string } | null | undefined, table: string) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || (new RegExp(`\\b${table}\\b`).test(e.message ?? "") && /does not exist|could not find|schema cache/i.test(e.message ?? "")));
const pasEncore = (table: string) => fail(`La table ${table} n'existe pas encore en prod : le SQL du 17/12/2026 (supabase/sql/2026-12-17-memoire-claude.sql) attend le « oui » de Gianni ou de Marc.`);

const REGLE_COLS = "id, portee, cible, sujet, regle, debut, fin, decide_par, decide_le, source, close_le";

const regles: AdminTool = {
  name: "regles",
  title: "Règles de l'agence",
  description: "Fondateurs. Les décisions qui encadrent le travail (pauses, exclusivités, marques à ne pas écrire, volumes, tournures interdites…), une ligne par règle, avec sa date de fin : une règle échue ne s'applique plus. Avec `cible` (une marque, un créateur, un contact, une routine) : les règles de toute l'agence plus celles de cette cible, à lire AVANT d'écrire à cette marque ou de proposer ce créateur. Sans cible : toutes les règles en vigueur. `toutes` = vrai : aussi les règles finies ou closes.",
  inputSchema: {
    type: "object",
    properties: {
      cible: { type: "string", description: "Nom de la marque, du créateur, du contact ou de la routine (facultatif)" },
      portee: { type: "string", enum: [...PORTEES], description: "Limiter à un type de règle (les règles de toute l'agence restent)" },
      toutes: { type: "boolean", description: "Inclure les règles finies ou closes" },
    },
    additionalProperties: false,
  },
  founder: true,
  run: async (sb, _c, a) => {
    const { data, error } = await sb.from("regles_agence").select(REGLE_COLS).order("decide_le", { ascending: false }).limit(1000);
    if (tableAbsente(error, "regles_agence")) return pasEncore("regles_agence");
    if (error) return fail(`Règles illisibles : ${error.message}`);
    const jour = jourParis();
    const portee = PORTEES.includes(a.portee as Portee) ? (a.portee as Portee) : null;
    const cible = str(a.cible, 120);
    const liste = reglesPour((data ?? []) as Regle[], { cible, portee, jour, toutes: a.toutes === true });
    if (!liste.length) return ok(cible ? `Aucune règle pour « ${cible} » ni pour toute l'agence.` : "Aucune règle enregistrée.");
    return ok([`# Règles${cible ? ` pour « ${cible} »` : ""} · ${liste.length} (au ${jour})`, ...liste.map((r) => ligneRegle(r, jour))].join("\n"));
  },
};

const noterRegle: AdminTool = {
  name: "noter_regle",
  title: "Noter une règle de l'agence",
  description: "Fondateurs. Enregistre une décision de Gianni ou de Marc comme règle, pour que toutes les sessions et routines la respectent sans relire les docs : une phrase claire et vérifiable (« Aucun mail, aucune relance ni proposition »), sa cible (marque, créateur, contact, routine, ou toute l'agence), et sa date de fin si elle en a une (« jusqu'au 16/02/2027 »). Seulement une décision qu'ils ont dite eux-mêmes, avec la date et qui l'a prise. Une règle qui en remplace une autre : clore l'ancienne avec changer_regle.",
  inputSchema: {
    type: "object",
    properties: {
      portee: { type: "string", enum: [...PORTEES] },
      cible: { type: "string", description: "Obligatoire sauf pour la portée « agence »" },
      sujet: { type: "string", description: "Quelques mots (« Pause prospection », « Exclusivité »)" },
      regle: { type: "string", description: "La règle elle-même, une ou deux phrases (4 000 signes au plus, sinon elle est refusée)" },
      debut: { type: "string", description: "AAAA-MM-JJ (facultatif)" },
      fin: { type: "string", description: "AAAA-MM-JJ, dernier jour (facultatif)" },
      decide_par: { type: "string", description: "Gianni, Marc…" },
      decide_le: { type: "string", description: "AAAA-MM-JJ (défaut : aujourd'hui)" },
      source: { type: "string", description: "D'où vient la règle (conversation, doc, mail)" },
    },
    required: ["portee", "sujet", "regle", "decide_par"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const portee = PORTEES.includes(a.portee as Portee) ? (a.portee as Portee) : null;
    if (!portee) return fail(`portee : ${PORTEES.join(", ")}.`);
    const cible = str(a.cible, 120);
    if (portee !== "agence" && !cible) return fail("Donne la cible (la marque, le créateur, le contact ou la routine).");
    const sujet = str(a.sujet, 120);
    const lu = texteEntier(a.regle, REGLE_MAX, "Règle");
    if ("erreur" in lu) return fail(lu.erreur);
    const texte = lu.texte;
    const decidePar = str(a.decide_par, 60);
    if (!sujet || texte.length < 5 || !decidePar) return fail("sujet, regle et decide_par sont obligatoires.");
    if (/[—–]/.test(texte) || /[—–]/.test(sujet)) return fail("Pas de tiret long dans une règle (règle d'écriture de l'agence).");
    const debut = a.debut ? jourValide(a.debut) : null;
    const fin = a.fin ? jourValide(a.fin) : null;
    if ((a.debut && !debut) || (a.fin && !fin)) return fail("Dates au format AAAA-MM-JJ.");
    if (debut && fin && fin < debut) return fail("La fin est avant le début.");
    const decideLe = (a.decide_le ? jourValide(a.decide_le) : null) ?? jourParis();
    const { data, error } = await sb.from("regles_agence")
      .insert({ portee, cible: portee === "agence" ? null : cible, sujet, regle: texte, debut, fin, decide_par: decidePar, decide_le: decideLe, source: str(a.source, 300) || null })
      .select(REGLE_COLS).single();
    if (tableAbsente(error, "regles_agence")) return pasEncore("regles_agence");
    if (error) return fail(`Règle non enregistrée : ${error.message}`);
    return ok(`Règle enregistrée :\n${ligneRegle(data as Regle, jourParis())}`);
  },
};

const changerRegle: AdminTool = {
  name: "changer_regle",
  title: "Corriger ou clore une règle",
  description: "Fondateurs. Change le texte ou la date de fin d'une règle (id complet ou ses 8 premiers caractères, donnés par `regles`), ou la clôt (`clore` = vrai) quand Gianni ou Marc la retirent. Une règle close n'est jamais effacée : elle reste lisible avec `regles` et `toutes`.",
  inputSchema: {
    type: "object",
    properties: {
      id: { type: "string" },
      regle: { type: "string" },
      fin: { type: "string", description: "AAAA-MM-JJ, ou vide pour retirer la fin" },
      clore: { type: "boolean" },
    },
    required: ["id"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const id = str(a.id, 40).toLowerCase();
    if (!/^[0-9a-f-]{8,36}$/.test(id)) return fail("id : l'identifiant donné par `regles` (au moins ses 8 premiers caractères).");
    const { data: rows, error: e1 } = await sb.from("regles_agence").select(REGLE_COLS).limit(1000);
    if (tableAbsente(e1, "regles_agence")) return pasEncore("regles_agence");
    if (e1) return fail(`Règles illisibles : ${e1.message}`);
    const trouves = ((rows ?? []) as Regle[]).filter((r) => r.id.startsWith(id));
    if (trouves.length !== 1) return fail(trouves.length ? "Plusieurs règles commencent ainsi : donne l'id complet." : "Aucune règle avec cet id.");
    const patch: Record<string, unknown> = {};
    if (typeof a.regle === "string") {
      const lu = texteEntier(a.regle, REGLE_MAX, "Règle");
      if ("erreur" in lu) return fail(lu.erreur);
      const t = lu.texte;
      if (t.length < 5 || /[—–]/.test(t)) return fail("Texte trop court ou avec un tiret long.");
      patch.regle = t;
    }
    if (typeof a.fin === "string") {
      if (a.fin.trim() === "") patch.fin = null;
      else {
        const f = jourValide(a.fin);
        if (!f) return fail("fin au format AAAA-MM-JJ.");
        patch.fin = f;
      }
    }
    if (a.clore === true) patch.close_le = jourParis();
    if (!Object.keys(patch).length) return fail("Rien à changer : donne regle, fin ou clore.");
    const { data, error } = await sb.from("regles_agence").update(patch).eq("id", trouves[0].id).select(REGLE_COLS).single();
    if (error) return fail(`Règle non modifiée : ${error.message}`);
    return ok(`Règle mise à jour :\n${ligneRegle(data as Regle, jourParis())}`);
  },
};

const DM_COLS = "id, compte, nom, texte, priorite, source, note, statut, propose_le, traite_le";

const dmAEnvoyer: AdminTool = {
  name: "dm_a_envoyer",
  title: "DM Instagram à envoyer",
  description: "Fondateurs. La liste des DM Instagram préparés que Gianni n'a pas encore envoyés, prêts à copier-coller (le @ puis le texte tel quel), les plus prioritaires d'abord (les émergents validés en tête). `statut` « envoye » ou « ecarte » : l'historique. Rien n'est envoyé : Gianni les envoie lui-même, puis on les note avec dms_traites.",
  inputSchema: {
    type: "object",
    properties: {
      statut: { type: "string", enum: [...STATUTS_DM], description: "Défaut : a_envoyer" },
      limite: { type: "integer", minimum: 1, maximum: 200, description: "Défaut : 60" },
      compte: { type: "string", description: "Un seul @ (facultatif)" },
    },
    additionalProperties: false,
  },
  founder: true,
  run: async (sb, _c, a) => {
    const statut: StatutDm = STATUTS_DM.includes(a.statut as StatutDm) ? (a.statut as StatutDm) : "a_envoyer";
    const limite = Math.max(1, Math.min(200, Number(a.limite) || 60));
    let q = sb.from("dm_a_envoyer").select(DM_COLS).eq("statut", statut);
    const compte = a.compte ? compteIg(a.compte) : "";
    if (a.compte && !compte) return fail("@ illisible.");
    if (compte) q = q.eq("compte", compte);
    const { data, error } = await q.order("propose_le", { ascending: statut === "a_envoyer" }).limit(1000);
    if (tableAbsente(error, "dm_a_envoyer")) return pasEncore("dm_a_envoyer");
    if (error) return fail(`DM illisibles : ${error.message}`);
    const tous = (data ?? []) as Dm[];
    const liste = statut === "a_envoyer" ? trierDms(tous) : tous;
    if (!liste.length) return ok(statut === "a_envoyer" ? "Aucun DM en attente." : "Aucun DM avec ce statut.");
    const vus = liste.slice(0, limite);
    const tete = `# DM ${statut === "a_envoyer" ? "à envoyer" : statut === "envoye" ? "envoyés" : "écartés"} · ${liste.length}${liste.length > vus.length ? ` (les ${vus.length} premiers)` : ""}`;
    return ok(`${tete}\n\n${vus.map((d, i) => blocDm(d, i + 1)).join("\n\n")}`);
  },
};

const proposerDms: AdminTool = {
  name: "proposer_dms",
  title: "Ranger des DM à envoyer",
  description: "Fondateurs. Range dans la liste de Gianni des DM Instagram déjà écrits et relus (règles d'écriture de l'agence : une vraie vidéo récente citée, jamais de chiffres d'abonnés, pas de tiret long, jamais Gianni cité). Refuse un @ déjà en attente ou déjà envoyé. `priorite` 0 = tout en haut (émergents validés), 5 par défaut. N'envoie rien.",
  inputSchema: {
    type: "object",
    properties: {
      dms: {
        type: "array",
        minItems: 1,
        maxItems: 100,
        items: {
          type: "object",
          properties: {
            compte: { type: "string" },
            nom: { type: "string" },
            texte: { type: "string", description: "Le DM exact, une ligne vide entre les blocs" },
            priorite: { type: "integer", minimum: 0, maximum: 9 },
            source: { type: "string", description: "Muse 17/12, émergent validé, vivier…" },
            note: { type: "string", description: "À savoir pour Gianni (facultatif)" },
          },
          required: ["compte", "texte"],
          additionalProperties: false,
        },
      },
    },
    required: ["dms"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const items = Array.isArray(a.dms) ? a.dms : [];
    const comptes = items.map((d) => compteIg((d as { compte?: unknown })?.compte)).filter(Boolean);
    const { data: deja, error: e1 } = comptes.length
      ? await sb.from("dm_a_envoyer").select("compte, statut").in("compte", comptes).in("statut", ["a_envoyer", "envoye"])
      : { data: [], error: null };
    if (tableAbsente(e1, "dm_a_envoyer")) return pasEncore("dm_a_envoyer");
    if (e1) return fail(`Liste illisible : ${e1.message}`);
    const { garder, refus } = preparerDms(items, (deja ?? []) as { compte: string; statut: StatutDm }[]);
    if (!garder.length) return fail(`Aucun DM rangé.${refus.length ? `\n- ${refus.join("\n- ")}` : ""}`);
    const { error } = await sb.from("dm_a_envoyer").insert(garder.map((d) => ({ ...d, statut: "a_envoyer" })));
    if (error) return fail(`DM non rangés : ${error.message}`);
    return ok(`${garder.length} DM rangé(s) dans la liste à envoyer : ${garder.map((d) => `@${d.compte}`).join(", ")}.${refus.length ? `\nPas rangés :\n- ${refus.join("\n- ")}` : ""}`);
  },
};

const dmsTraites: AdminTool = {
  name: "dms_traites",
  title: "Noter des DM envoyés ou écartés",
  description: "Fondateurs. Quand Gianni dit qu'il a envoyé (ou laissé de côté) des DM de sa liste : les passe en « envoye » ou « ecarte », avec la date. `tous` = vrai : toute la liste en attente d'un coup (seulement s'il le dit). Seulement ce que Gianni a dit, jamais supposé.",
  inputSchema: {
    type: "object",
    properties: {
      comptes: { type: "array", items: { type: "string" }, maxItems: 200 },
      tous: { type: "boolean" },
      statut: { type: "string", enum: ["envoye", "ecarte"] },
      raison: { type: "string", description: "Pour un DM écarté (facultatif)" },
    },
    required: ["statut"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const statut = a.statut === "ecarte" ? "ecarte" : a.statut === "envoye" ? "envoye" : null;
    if (!statut) return fail("statut : envoye ou ecarte.");
    const comptes = (Array.isArray(a.comptes) ? a.comptes : []).map(compteIg).filter(Boolean);
    if (!comptes.length && a.tous !== true) return fail("Donne les @ (comptes), ou tous = vrai.");
    const raison = str(a.raison, 300);
    let q = sb.from("dm_a_envoyer").update({ statut, traite_le: new Date().toISOString(), ...(raison ? { note: raison } : {}) }).eq("statut", "a_envoyer");
    if (comptes.length) q = q.in("compte", comptes);
    const { data, error } = await q.select("compte");
    if (tableAbsente(error, "dm_a_envoyer")) return pasEncore("dm_a_envoyer");
    if (error) return fail(`Non noté : ${error.message}`);
    const faits = ((data ?? []) as { compte: string }[]).map((d) => d.compte);
    const absents = comptes.filter((c) => !faits.includes(c));
    return ok(`${faits.length} DM passé(s) en « ${statut === "envoye" ? "envoyé" : "écarté"} »${faits.length ? ` : ${faits.map((c) => `@${c}`).join(", ")}` : ""}.${absents.length ? `\nPas en attente dans la liste : ${absents.map((c) => `@${c}`).join(", ")}.` : ""}`);
  },
};

export const MEMOIRE_AGENCE_TOOLS: AdminTool[] = [regles, noterRegle, changerRegle, dmAEnvoyer, proposerDms, dmsTraites];
