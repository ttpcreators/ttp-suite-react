// ============================================================================
// ttp-mcp/suivi.ts : qui a ouvert les liens envoyés (Gianni et Marc, 1er janvier 2027).
// ----------------------------------------------------------------------------
// Lecture seule de la vue suivi_resume (SQL 2027-01-01-suivi-liens). Sert à mieux choisir les marques,
// les créateurs et les objets de la prospection. Règles : _shared/suiviLiens.ts, docs/suivi-liens.md.
// ============================================================================
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { ilikeExact } from "../_shared/ilikeExact.ts";
import { nomPage, type LigneSuivi } from "../_shared/suiviLiens.ts";
import { toutLire } from "../_shared/toutLire.ts";

type Json = Record<string, unknown>;
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const jour = (v: string | null) => (v ? new Date(v).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" }) : "");
const part = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)} %` : "0 %");

/** Par page : combien de personnes l'ont reçue, combien l'ont ouverte. */
export function bilanParPage(l: readonly LigneSuivi[]): { page: string; recues: number; ouvertes: number }[] {
  const par = new Map<string, { recues: number; ouvertes: number }>();
  for (const x of l) {
    if (!x.envois) continue;
    const b = par.get(x.page) ?? { recues: 0, ouvertes: 0 };
    b.recues++;
    if (x.ouvertures) b.ouvertes++;
    par.set(x.page, b);
  }
  return [...par].map(([page, b]) => ({ page, ...b })).sort((a, b) => b.ouvertes - a.ouvertes || b.recues - a.recues);
}

async function fiches(sb: SupabaseClient, emails: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < emails.length; i += 20) {
    const motifs = emails.slice(i, i + 20).map((e) => ilikeExact(e)).filter((m): m is string => m !== null);
    if (!motifs.length) continue;
    const { data } = await sb.from("contacts").select("id, email, brand, person, tag").or(motifs.map((m) => `email.ilike.${JSON.stringify(m)}`).join(",")).limit(200);
    for (const c of (data as Json[] | null) ?? []) {
      out.set(String(c.email ?? "").toLowerCase(), `${[c.brand, c.person, c.tag].filter((x) => x && x !== "—").join(" · ")} [contact ${c.id}]`);
    }
  }
  return out;
}

const ouverturesLiens: AdminTool = {
  name: "ouvertures_liens",
  title: "Qui a ouvert les liens envoyés",
  description:
    "Qui a ouvert les media kits (agence, créateurs) et les pages de vente envoyés par mail, et qui ne les a pas ouverts : personne par personne, avec les dates, et le taux d'ouverture de chaque page. Pour mieux choisir les marques, les créateurs et les relances. Filtres : `email` (une personne), `page` (« agence », le nom d'un créateur, « vente »), `ouvert` (vrai ou faux), `jours` (envoyés ou ouverts depuis N jours, 30 par défaut). « Pas ouvert » veut dire lien pas ouvert : le mail a pu être lu. Une ouverture peut venir d'un collègue, ou du créateur en copie cachée. Ne JAMAIS dire ni laisser entendre à un contact qu'on a vu son ouverture. Lecture seule.",
  inputSchema: {
    type: "object",
    properties: {
      email: { type: "string" },
      page: { type: "string", description: "« agence », un créateur (« ana »), ou « vente »" },
      ouvert: { type: "boolean" },
      jours: { type: "integer", minimum: 1, maximum: 400 },
      limite: { type: "integer", minimum: 1, maximum: 300, description: "Personnes affichées (60 par défaut)" },
    },
    additionalProperties: false,
  },
  run: async (sb, _ctx, a) => {
    const email = typeof a.email === "string" ? a.email.trim().toLowerCase().slice(0, 320) : "";
    const jours = Math.max(1, Math.min(400, Number(a.jours) || 30));
    const limite = Math.max(1, Math.min(300, Number(a.limite) || 60));
    const depuis = new Date(Date.now() - jours * 86_400_000).toISOString();
    const r = await toutLire<LigneSuivi>((de, fin) => {
      const q = sb.from("suivi_resume").select("email, page, premier_envoi, dernier_envoi, envois, ouvertures, premiere, derniere");
      return (email ? q.eq("email", email) : q.or(`dernier_envoi.gte.${depuis},derniere.gte.${depuis}`)).order("email").order("page").range(de, fin);
    });
    if (r.error) return fail(/suivi_resume/.test(r.error.message) ? "Le suivi des liens n'est pas encore en service (SQL 2027-01-01-suivi-liens à lancer)." : `Suivi illisible : ${r.error.message}`);
    const mot = typeof a.page === "string" ? a.page.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim().slice(0, 60) : "";
    const cle = mot.replace(/[^a-z0-9]+/g, "-");
    const lignes = r.data.filter((l) => !mot || (/^(page de )?vente$/.test(mot) ? l.page.startsWith("proposition/") : l.page.startsWith(`mediakit/${cle}`)));
    if (!lignes.length) return ok("Aucun lien suivi pour ces filtres. Seuls les mails partis depuis la mise en service sont suivis.");
    const personnes = new Map<string, LigneSuivi[]>();
    for (const l of lignes) personnes.set(l.email, [...(personnes.get(l.email) ?? []), l]);
    const aOuvert = (l: LigneSuivi[]) => l.some((x) => x.ouvertures > 0);
    const recent = (l: LigneSuivi[]) => Math.max(...l.map((x) => Date.parse(x.derniere ?? x.dernier_envoi ?? "") || 0));
    const nb = [...personnes.values()].filter(aOuvert).length;
    const vues = [...personnes].filter(([, l]) => typeof a.ouvert !== "boolean" || aOuvert(l) === a.ouvert)
      .sort(([, x], [, y]) => Number(aOuvert(y)) - Number(aOuvert(x)) || recent(y) - recent(x));
    const montrees = vues.slice(0, limite);
    const noms = await fiches(sb, montrees.map(([e]) => e));
    return ok([
      `# Liens envoyés${email ? ` à ${email}` : ` · ${jours} derniers jours`} · ${nb} personne(s) sur ${personnes.size} ont ouvert (${part(nb, personnes.size)})`,
      ...(email ? [] : ["## Par page", ...bilanParPage(lignes).slice(0, 30).map((b) => `- ${nomPage(b.page)} : ${b.ouvertes} ouverte(s) sur ${b.recues} (${part(b.ouvertes, b.recues)})`)]),
      `## Par personne (${montrees.length} sur ${vues.length})`,
      ...montrees.map(([e, l]) => `- ${e}${noms.get(e) ? ` · ${noms.get(e)}` : ""} : ${l.map((x) => `${nomPage(x.page)} ${x.ouvertures ? `OUVERT ${x.ouvertures} fois (première ${jour(x.premiere)}, dernière ${jour(x.derniere)})` : `pas ouvert, envoyé le ${jour(x.dernier_envoi)}`}`).join(" ; ")}`),
      personnes.size < 30 ? "Moins de 30 personnes : trop peu pour conclure." : "",
    ].filter(Boolean).join("\n"));
  },
};

export const SUIVI_TOOLS: AdminTool[] = [ouverturesLiens];
