// ============================================================================
// ttp-mcp/cartesMail.ts : les cartes « À valider » d'un mail suivent le vrai brouillon Gmail
// (demande de Marc, 15 décembre 2026).
// ----------------------------------------------------------------------------
// Une carte (agent.actions, page Agents et groupe TTP Validation) montre le brouillon lu au moment
// de la proposition. Son appel et son empreinte ne changent plus ensuite (SQL action_validation) :
// si le brouillon change, la carte ne peut pas être corrigée en place, elle est marquée périmée et
// écartée. La base réveille alors la route /maj, qui met à jour le message du groupe. Le mail, lui,
// ne pouvait déjà plus partir (ttp-mcp/verrou.ts) : ici, on évite de lire un ancien texte.
// Ne valide rien, n'envoie rien, ne touche jamais à une proposition déjà validée.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { contextePerime, etatCarte, type EtatCarte } from "../_shared/cciLecture.ts";
import { brouillonDe, empreinteBrouillon } from "../_shared/verrouAgent.ts";
import { isCreatorBox } from "../_shared/creatorBox.ts";
import { mapPool } from "../_shared/gfetch.ts";
import { lireBrouillonComplet } from "./brouillonVerrou.ts";
import type { MailBox } from "./gmail.ts";

export type CarteMail = { id: string; type: string; statut: string; contexte: string | null; outil: unknown };

const OUVERTES = ["a_valider", "reporte"];

/** La carte montre t elle encore le brouillon ? « inconnu » : Gmail illisible ou trop lent, on ne change rien. */
export async function verifierCarte(sb: SupabaseClient, carte: CarteMail, delaiMs = 6000): Promise<EtatCarte> {
  const b = brouillonDe({ type: carte.type, outil: carte.outil });
  if (!b || !b.empreinte || !OUVERTES.includes(carte.statut)) return "inconnu";
  const boite = String(b.boite);
  if (boite !== "partnerships" && boite !== "talent" && !isCreatorBox(boite)) return "inconnu";
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const lecture = (async (): Promise<EtatCarte> => {
    try {
      return etatCarte(b.empreinte, await empreinteBrouillon(await lireBrouillonComplet(sb, boite as MailBox, b.brouillon)), null);
    } catch (e) {
      return etatCarte(b.empreinte, null, String((e as Error)?.message ?? e));
    }
  })();
  const limite = new Promise<EtatCarte>((r) => { minuteur = setTimeout(() => r("inconnu"), delaiMs); });
  try {
    return await Promise.race([lecture, limite]);
  } finally {
    clearTimeout(minuteur);
  }
}

/** Marque une carte encore ouverte périmée. Vrai si c'est cet appel qui l'a fait. */
export async function perimerCarte(sb: SupabaseClient, carte: CarteMail, etat: EtatCarte): Promise<boolean> {
  if (etat !== "change" && etat !== "absent") return false;
  const { data } = await sb.schema("agent").from("actions")
    .update({ statut: "ecarte", traite_le: new Date().toISOString(), contexte: contextePerime(carte.contexte, etat) })
    .eq("id", carte.id).in("statut", OUVERTES).select("id");
  return Array.isArray(data) && data.length > 0;
}

/** Relit les brouillons de ces cartes et marque les périmées. Renvoie l'état de chacune (par id). */
export async function relireCartes(sb: SupabaseClient, cartes: CarteMail[], delaiMs = 6000): Promise<Map<string, EtatCarte>> {
  const out = new Map<string, EtatCarte>();
  await mapPool(cartes, 6, async (c) => {
    const etat = await verifierCarte(sb, c, delaiMs).catch(() => "inconnu" as const);
    out.set(c.id, etat);
    await perimerCarte(sb, c, etat).catch(() => false);
  });
  return out;
}

/** Après la mise à jour d'un brouillon : ses cartes encore ouvertes, d'une autre empreinte, sont périmées. Renvoie leurs ids. */
export async function perimerCartesDuBrouillon(sb: SupabaseClient, brouillon: string, empreinte: string): Promise<string[]> {
  const { data } = await sb.schema("agent").from("actions").select("id, type, statut, contexte, outil")
    .eq("type", "brouillon_mail").in("statut", OUVERTES).not("outil", "is", null)
    .order("cree_le", { ascending: false }).limit(200);
  const faites: string[] = [];
  for (const c of (data as CarteMail[] | null) ?? []) {
    const b = brouillonDe({ type: c.type, outil: c.outil });
    if (!b || b.brouillon !== brouillon) continue;
    if (await perimerCarte(sb, c, etatCarte(b.empreinte, empreinte, null))) faites.push(c.id);
  }
  return faites;
}
