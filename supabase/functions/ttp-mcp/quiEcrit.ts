// ============================================================================
// ttp-mcp/quiEcrit.ts : `qui_ecrit` (lecture seule) et la ligne « Qui écrit » de `lire_mail`
// (demande de Marc, 27 décembre 2026). Règles pures : _shared/quiEcrit.ts.
// ============================================================================
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { readAppState } from "../_shared/appState.ts";
import { createurDuScouting } from "../_shared/candidatureDb.ts";
import { titleCase } from "../_shared/controle.ts";
import { adresseGratuite, dernierExterne, domaineDe, ligneQuiEcrit, lireAdresse, texteQuiEcrit, type ContactLu, type DossierPersonne } from "../_shared/quiEcrit.ts";
import { CLE_QUI_EST_CE, cleMarque } from "../_shared/quiEstCe.ts";
import { str } from "../_shared/texteSur.ts";

type Json = Record<string, unknown>;
const exact = (s: string) => s.replace(/[\\%_]/g, "\\$&");
const lignes = (r: { data: unknown }) => ((r.data as Json[] | null) ?? []);

/** La fiche, le profil et le créateur de cette adresse (du roster, ou du Scouting avec son @). */
async function personne(sb: SupabaseClient, email: string) {
  const [c, p, k1, k2, scouting] = await Promise.all([
    sb.from("contacts").select("id, person, brand, role, linkedin").ilike("email", exact(email)).limit(1),
    sb.schema("agent").from("profils_contacts").select("style, delai, decideur, leviers, freins, note:notes").eq("email", email).limit(1),
    sb.from("creators").select("name").ilike("email", exact(email)).limit(1),
    sb.from("creators").select("name").ilike("email_pro", exact(email)).limit(1),
    createurDuScouting(sb, email),
  ]);
  const nom = str((lignes(k1)[0] ?? lignes(k2)[0])?.name, 80);
  return { contact: (lignes(c)[0] as (ContactLu & Json) | undefined) ?? null, profil: lignes(p)[0] ?? null, createur: nom ? titleCase(nom) : null, scouting };
}

/** La ligne à mettre en tête d'un fil lu ; "" si rien à dire ou au moindre souci (lire le mail passe avant). */
export async function enteteQuiEcrit(sb: SupabaseClient, fil: string, deNous: (de: string) => boolean): Promise<string> {
  try {
    const qui = dernierExterne(fil, deNous);
    if (!qui) return "";
    const l = ligneQuiEcrit(qui.email, { nom: qui.nom, ...(await personne(sb, qui.email)) });
    return l ? `${l}\n` : "";
  } catch {
    return "";
  }
}

const quiEcrit: AdminTool = {
  name: "qui_ecrit",
  title: "Qui écrit ? (la personne derrière un mail)",
  description:
    "Tout ce que l'app sait de la personne derrière une adresse mail, en un appel : sa fiche contact, son poste, sa façon de travailler, vos échanges, sa société, les collabs avec elle, ses collègues, et ce qui doit rendre prudent. Puis la liste exacte de ce qui manque et des recherches à faire (web, site, registre), et la ligne « Qui » à montrer à Marc. À appeler avant de répondre à une personne que lire_mail dit inconnue ou sans poste, avant un appel, et pour toute demande entrante. Lecture seule : ce que tu trouves se note avec profil_contact, ajouter_contact et noter_qui_est_ce.",
  inputSchema: {
    type: "object",
    properties: {
      email: { type: "string", description: "Son adresse, ou « Prénom Nom <adresse> »" },
      nom: { type: "string", description: "Son nom, lu dans la signature (facultatif)" },
      marque: { type: "string", description: "La marque ou l'agence dont il parle (facultatif)" },
    },
    required: ["email"],
    additionalProperties: false,
  },
  run: async (sb, ctx, a) => {
    const lu = lireAdresse(a.email);
    if (!lu) return { text: "Donne une adresse mail.", isError: true };
    const { email } = lu;
    const p = await personne(sb, email);
    if (p.createur) return { text: texteQuiEcrit({ email, nom: "", marque: "", ...p, mails: [], total: 0, fiche: null, collabs: [], collegues: [], etape: null }) };
    const marque = str(a.marque, 80) || str(p.contact?.brand, 80);
    let mails = sb.from("email_activity").select("direction, subject, created_at", { count: "exact" }).ilike("contact_email", exact(email));
    if (!ctx.founder) mails = mails.or("box.is.null,box.in.(partnerships,talent)");
    const vide = Promise.resolve({ data: [] as Json[] });
    const [m, etat, col, pro, eq] = await Promise.all([
      mails.order("created_at", { ascending: false }).limit(3),
      marque ? readAppState(sb).catch(() => null) : null,
      marque ? sb.from("collabs").select("creator, step, status").ilike("brand", exact(marque)).order("updated_at", { ascending: false }).limit(5) : vide,
      marque ? sb.from("prospects").select("stage").ilike("brand", exact(marque)).limit(1) : vide,
      adresseGratuite(email) ? vide : sb.from("contacts").select("person, role, email").ilike("email", `%@${exact(domaineDe(email))}`).neq("email", email).limit(4),
    ]);
    if (m.error) return { text: `Échanges illisibles : ${m.error.message}. Réessaie.`, isError: true };
    const fiches = (etat as Json | null)?.[CLE_QUI_EST_CE] as Record<string, DossierPersonne["fiche"]> | undefined;
    return {
      text: texteQuiEcrit({
        email, nom: str(a.nom, 80) || lu.nom, marque, ...p,
        mails: lignes(m), total: m.count ?? lignes(m).length,
        fiche: fiches?.[cleMarque(marque)] ?? null,
        collabs: lignes(col), collegues: lignes(eq).filter((x) => str(x.person)), etape: str(lignes(pro)[0]?.stage, 40) || null,
      }),
    };
  },
};

export const QUI_ECRIT_TOOLS: AdminTool[] = [quiEcrit];
