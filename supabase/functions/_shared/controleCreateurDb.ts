// ============================================================================
// _shared/controleCreateurDb.ts : les lectures en base des contrôles sur un créateur (1er janvier 2027).
//   • erreurCreateur : abonnés, comptes et lien de connexion faux dans un texte (_shared/controleCreateur.ts) ;
//   • exclusivitesNotees : exclusivités écrites seulement dans une note (_shared/exclusNotes.ts).
// Une lecture ratée ne bloque rien : ces contrôles s'ajoutent à ceux de kitGarde.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { readAppState } from "./appState.ts";
import { CITE_ABONNES, refusAbonnes, refusCompte, refusLienPersonnel } from "./controleCreateur.ts";
import { createursCites } from "./excluMail.ts";
import { memeCreateur, readExclusivites } from "./exclusivites.ts";
import { exclusDansNotes, type ExcluNotee, type NoteLue } from "./exclusNotes.ts";
import { ilikeExact } from "./ilikeExact.ts";
import { jourParis } from "./memoireAgence.ts";
import { createursDuMail, type FicheRoster, type Mesure } from "./mediakitControle.ts";

/** Les réglages de l'app déjà lus par l'appelant ; sinon, lus ici. */
type Reglages = Promise<Record<string, unknown>>;

/** Ce texte a-t-il quelque chose à vérifier ? Sinon, rien n'est lu. */
const aVerifier = (t: string) => CITE_ABONNES.test(t) || /@[a-z0-9._]{3}|(?:instagram|tiktok)\.com|\/relier\//i.test(t);

/** L'erreur sur un créateur dans ce texte ; null si rien de sûrement faux. */
export async function erreurCreateur(sb: SupabaseClient, o: { texte: string; roster?: FicheRoster[]; createurs?: readonly FicheRoster[]; lecteurs?: readonly string[]; marque?: string; reglages?: Reglages }): Promise<string | null> {
  if (!aVerifier(o.texte)) return null;
  let roster = o.roster;
  if (!roster) {
    const { data, error } = await sb.from("creators").select("*");
    if (error) return null;
    roster = (data as FicheRoster[] | null) ?? [];
  }
  let erreur = refusCompte(o.texte, roster) ?? refusLienPersonnel(o.texte, o.lecteurs ?? []);
  if (!erreur && CITE_ABONNES.test(o.texte)) {
    const noms = roster.map((c) => c.name);
    const cites = new Set([...(o.createurs ?? []).map((c) => c.name), ...(o.lecteurs ?? []), ...createursDuMail(roster, { texte: o.texte }).map((c) => c.name), ...createursCites(noms.map((creator) => ({ creator })), noms, o.texte)]);
    const st = await (o.reglages ?? readAppState(sb)).catch(() => null);
    const mesures = Array.isArray(st?.engagementHistory) ? (st.engagementHistory as Mesure[]) : [];
    erreur = refusAbonnes(o.texte, roster.filter((c) => cites.has(c.name)), roster, mesures, new Date(), o.marque ?? "");
  }
  return erreur;
}

/** Les exclusivités écrites dans la mémoire, une collab en cours ou un brief ouvert, absentes du registre. `createurs` vide : tout le roster. */
export async function exclusivitesNotees(sb: SupabaseClient, createurs: readonly string[], reglages?: Reglages): Promise<ExcluNotee[]> {
  const seul = createurs.length === 1 ? ilikeExact(createurs[0]) : null;
  // deno-lint-ignore no-explicit-any
  const pour = (q: any, col: string) => (seul ? q.ilike(col, seul) : q).limit(1000);
  const [mem, col, br, st] = await Promise.all([
    pour(sb.schema("agent").from("memoire_createurs").select("creatrice, info").ilike("info", "%xclusi%"), "creatrice"),
    pour(sb.from("collabs").select("creator, brand, note").eq("status", "active").ilike("note", "%xclusi%"), "creator"),
    pour(sb.from("briefs").select("creator, brand, note, consignes").neq("status", "terminé").or("note.ilike.%xclusi%,consignes.ilike.%xclusi%"), "creator"),
    (reglages ?? readAppState(sb)).catch(() => null),
  ]);
  if (!st) return [];
  const l = (r: { data: unknown }) => (r.data as Record<string, string | null>[] | null) ?? [];
  const notes: NoteLue[] = [
    ...l(mem).map((x) => ({ createur: String(x.creatrice ?? ""), ou: "sa mémoire", texte: x.info })),
    ...l(col).map((x) => ({ createur: String(x.creator ?? ""), ou: `la note de sa collab ${x.brand ?? "?"}`, texte: x.note, marque: x.brand })),
    ...l(br).map((x) => ({ createur: String(x.creator ?? ""), ou: `son brief ${x.brand ?? "?"}`, texte: [x.note, x.consignes].filter(Boolean).join("\n"), marque: x.brand })),
  ].filter((n) => !createurs.length || createurs.some((c) => memeCreateur(c, n.createur)));
  return exclusDansNotes(notes, readExclusivites(st.exclusivites), jourParis(Date.now()));
}
