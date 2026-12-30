// ============================================================================
// ttp-mcp/favoris.ts : les FAVORIS des contacts (21 déc. 2026, demande de Marc).
//
// Les bons contacts du réseau (talent managers, chefs de projet, marques, agences…), ceux
// avec qui l'équipe s'entend bien. Chacun a les siens (table contact_favoris) ; Alfred et
// l'agent de Gianni les lisent (`favoris`) et les utilisent EN PREMIER quand ils proposent
// qui contacter ; `noter_favori` met, change ou retire l'étoile du compte de la connexion.
// Agence seulement : jamais montré à un créateur ni à une freelance. Logique pure :
// _shared/contactFavoris.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import {
  FAVORI_TYPES, favorisParContact, grouperFavoris, listeNoms, noteFavori, prenomCompte, texteFavori, typeFavori, typeParDefaut,
  type ContactLite, type Favori, type FavoriDuContact,
} from "../_shared/contactFavoris.ts";

type Json = Record<string, unknown>;
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const SQL_ABSENT = "Les favoris ne sont pas encore en place (SQL 2026-12-21-contacts-favoris à appliquer).";
const absente = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /contact_favoris/i.test(e.message ?? ""));

/** user_id → nom du compte (comptes de l'agence). */
async function nomsAgence(sb: SupabaseClient): Promise<Map<string, string>> {
  const { data } = await sb.from("profiles").select("user_id, display_name, role").eq("role", "agency").limit(50);
  return new Map(((data as Json[] | null) ?? []).map((p) => [String(p.user_id), String(p.display_name ?? "")]));
}

export type FavorisLus = { parContact: Map<string, FavoriDuContact> } | { absente: true } | { erreur: string };

/** Tous les favoris, regroupés par contact (moi = compte de la connexion). */
export async function lireFavoris(sb: SupabaseClient, moi?: string | null): Promise<FavorisLus> {
  const [{ data, error }, noms] = await Promise.all([
    sb.from("contact_favoris").select("contact_id, user_id, type, note, created_at").order("created_at").limit(5000),
    nomsAgence(sb),
  ]);
  if (absente(error)) return { absente: true };
  if (error) return { erreur: error.message };
  return { parContact: favorisParContact((data as Favori[] | null) ?? [], noms, moi) };
}

const ligneContact = (c: ContactLite & Json, f: FavoriDuContact) =>
  `- ${c.brand ?? "—"}${c.person ? ` · ${c.person}${c.role ? ` (${c.role})` : ""}` : ""} · ${c.email || "sans email"}${c.instagram ? ` · ${c.instagram}` : ""} · ${texteFavori(f)} [contact ${c.id}]`;

const favoris: AdminTool = {
  name: "favoris",
  title: "Favoris de l'équipe (contacts)",
  description:
    "Les contacts FAVORIS de Marc et de Gianni : les gens du réseau avec qui l'agence s'entend bien (talent managers, chefs de projet, marques, agences, médias), rangés par type, avec qui l'a mis en favori (« Marc et Gianni » = favori des deux) et sa note (« réactive », « paie vite »). À lire AVANT de proposer qui contacter, une marque ou une agence à démarcher, ou à qui présenter un créateur : un favori passe en premier, les favoris des deux d'abord. Filtres : type, qui (« moi », « Marc », « Gianni », « les_deux »), recherche.",
  inputSchema: {
    type: "object",
    properties: {
      type: { type: "string", enum: [...FAVORI_TYPES] },
      qui: { type: "string", description: "« moi », un prénom, ou « les_deux » (favoris de plusieurs personnes)" },
      recherche: { type: "string", description: "Marque, personne ou adresse" },
    },
    additionalProperties: false,
  },
  run: async (sb, ctx, a) => {
    const lus = await lireFavoris(sb, ctx.userId);
    if ("absente" in lus) return fail(SQL_ABSENT);
    if ("erreur" in lus) return fail(`Lecture des favoris impossible : ${lus.erreur}`);
    const ids = [...lus.parContact.keys()];
    if (!ids.length) return ok("Aucun favori pour l'instant. L'étoile se met sur la page Contacts, ou avec noter_favori.");
    const contacts: (ContactLite & Json)[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await sb.from("contacts").select("id, brand, person, role, tag, email, instagram").in("id", ids.slice(i, i + 200));
      if (error) return fail(`Lecture des contacts impossible : ${error.message}`);
      contacts.push(...((data as (ContactLite & Json)[] | null) ?? []));
    }
    const type = typeFavori(a.type);
    const qui = str(a.qui, 40).toLowerCase();
    const q = str(a.recherche, 60).toLowerCase();
    const garde = contacts.filter((c) => {
      const f = lus.parContact.get(c.id)!;
      if (type && f.type !== type) return false;
      if (qui === "moi" && !f.moi) return false;
      if (qui === "les_deux" || qui === "les deux") { if (f.qui.length < 2) return false; }
      else if (qui && qui !== "moi" && !f.qui.some((n) => n.toLowerCase() === prenomCompte(qui).toLowerCase())) return false;
      if (q && !`${c.brand ?? ""} ${c.person ?? ""} ${c.email ?? ""} ${c.role ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const groupes = grouperFavoris(garde, lus.parContact);
    const deux = garde.filter((c) => (lus.parContact.get(c.id)?.qui.length ?? 0) > 1).length;
    return ok([
      `# Favoris · ${garde.length} contact(s)${deux ? ` · ${deux} favori(s) des deux` : ""}`,
      ...groupes.flatMap((g) => [`## ${g.type} (${g.items.length})`, ...g.items.map((i) => ligneContact(i.contact, i.favori))]),
      garde.length ? "" : "Aucun favori pour ces filtres.",
    ].filter((l) => l !== "").join("\n"));
  },
};

const noterFavori: AdminTool = {
  name: "noter_favori",
  title: "Mettre un contact en favori",
  description:
    "Met un contact en FAVORI au nom du compte de la connexion (Marc pour Alfred, Gianni pour son agent), change son type ou sa note, ou le retire (retirer = vrai). À faire quand Marc ou Gianni dit qu'avec quelqu'un ça se passe bien (« super talent manager », « réactive, paie vite ») : confirmer avec lui d'abord. `contact` = l'id [contact …] donné par contacts ou rechercher ; sinon `recherche` (marque, personne ou adresse) si elle désigne une seule fiche. Type : Talent manager, Chef de projet, Marque, Agence, Média, Autre (deviné d'après le poste et la catégorie s'il manque). Note : 280 caractères, sur le travail seulement.",
  write: true,
  inputSchema: {
    type: "object",
    properties: {
      contact: { type: "string", description: "Id de la fiche contact" },
      recherche: { type: "string" },
      type: { type: "string", enum: [...FAVORI_TYPES] },
      note: { type: "string", description: "Pourquoi : « on s'entend bien », « réactive », « paie vite »" },
      retirer: { type: "boolean" },
    },
    additionalProperties: false,
  },
  run: async (sb, ctx, a) => {
    if (!ctx.userId) return fail("Connexion sans compte : favori impossible.");
    let fiche: (ContactLite & Json) | null = null;
    const id = str(a.contact, 60).replace(/^\[?contact\s+/i, "").replace(/\]$/, "");
    if (id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("contact : un id de fiche [contact …].");
      const { data } = await sb.from("contacts").select("id, brand, person, role, tag, email").eq("id", id).maybeSingle<ContactLite & Json>();
      fiche = data ?? null;
      if (!fiche) return fail("Aucune fiche avec cet id.");
    } else {
      const q = str(a.recherche, 60).replace(/[%,()*]/g, " ").trim();
      if (q.length < 2) return fail("Donne contact (l'id) ou recherche.");
      const motif = `%${q}%`;
      const { data } = await sb.from("contacts").select("id, brand, person, role, tag, email")
        .or(`brand.ilike.${JSON.stringify(motif)},person.ilike.${JSON.stringify(motif)},email.ilike.${JSON.stringify(motif)}`).limit(8);
      const l = (data as (ContactLite & Json)[] | null) ?? [];
      if (!l.length) return fail(`Aucune fiche pour « ${q} ».`);
      if (l.length > 1) return fail(`Plusieurs fiches pour « ${q} » : redonner l'id.\n${l.map((c) => `- ${c.brand ?? "—"}${c.person ? ` · ${c.person}` : ""} · ${c.email || "sans email"} [contact ${c.id}]`).join("\n")}`);
      fiche = l[0];
    }
    const nom = `${fiche.brand ?? "—"}${fiche.person ? ` · ${fiche.person}` : ""}`;
    const table = sb.from("contact_favoris");
    if (a.retirer === true) {
      const { error } = await table.delete().eq("contact_id", fiche.id).eq("user_id", ctx.userId);
      if (absente(error)) return fail(SQL_ABSENT);
      if (error) return fail(`Favori non retiré : ${error.message}`);
      return ok(`Retiré des favoris de ${prenomCompte(ctx.name) || "ce compte"} : ${nom}.`);
    }
    const { data: avant, error: e1 } = await table.select("type, note").eq("contact_id", fiche.id).eq("user_id", ctx.userId).maybeSingle<Json>();
    if (absente(e1)) return fail(SQL_ABSENT);
    const type = typeFavori(a.type) ?? typeFavori(avant?.type) ?? typeParDefaut(fiche);
    const note = a.note !== undefined ? noteFavori(a.note) : noteFavori(avant?.note);
    const { error } = await table.upsert({ contact_id: fiche.id, user_id: ctx.userId, type, note }, { onConflict: "contact_id,user_id" });
    if (error) return fail(`Favori non enregistré : ${error.message}`);
    const lus = await lireFavoris(sb, ctx.userId);
    const f = "parContact" in lus ? lus.parContact.get(fiche.id) : undefined;
    return ok(`★ ${avant ? "Favori mis à jour" : "Ajouté aux favoris"} : ${nom} · ${type}${note ? ` · « ${note} »` : ""}${f && f.qui.length > 1 ? ` · favori de ${listeNoms(f.qui)}` : ""} [contact ${fiche.id}].`);
  },
};

export const FAVORIS_TOOLS: AdminTool[] = [favoris, noterFavori];
