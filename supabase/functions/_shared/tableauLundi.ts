// ============================================================================
// _shared/tableauLundi.ts : le tableau de bord du lundi (stratégie du 20 nov. 2026).
// ----------------------------------------------------------------------------
// Deux parties, comme l'organisation Gianni / Marc :
//   Gianni : contacts touchés par canal (journal de contact des fiches, `contacts.touches`),
//            taux de réponse, contacts passés à Marc (tâches « Visio : … »), créatrices
//            approchées (Scouting, `creator_pool.last_contacted`).
//   Marc   : mails envoyés (journal des envois `email_activity`, auteur Marc : depuis l'app ou
//            par Claude sur son compte ; un mail parti directement de Gmail n'a pas d'auteur),
//            visios faites (planning : calls et réunions passés), devis envoyés (Facturation
//            → Devis), deals signés (étape « Signature » des collabs) et montant moyen.
//   Les « Mails envoyés » de Gianni comptent tout ce qui part des boîtes de l'agence (relève
//   Gmail, sans auteur) : Marc et Gianni écrivent depuis les mêmes boîtes.
// Incidents de conformité (semaine et mois) : journal `conformiteIncidents` du blob agence,
// rempli par ig-sync (_shared/conformite.ts), comptés à la date du post.
// Puis le mois en cours face aux cibles : montant HT signé, deal moyen, part de Léna,
// créateurs qui signent, carnet traité, agences actives.
// Lu par la page Objectifs et par l'outil MCP `tableau_lundi` (Alfred). Règles PURES,
// testées par tableauLundi.test.ts. Ce qui n'est pas mesuré est dit, jamais estimé.
// ============================================================================

import { CIBLES_MENSUELLES, VOLUMES_SEMAINE } from "./strategie.ts";
import { amountOf } from "./reversements.ts";
import { incidentCompte, readJournal } from "./conformite.ts";
import { toutLire } from "./toutLire.ts";
import { porteurDeNom } from "./dealsEquipe.ts";

export type Canal = "email" | "linkedin" | "instagram" | "whatsapp" | "tel" | "autre";
export const CANAUX: { key: Canal; label: string; cible: number | null }[] = [
  { key: "email", label: "Mails", cible: VOLUMES_SEMAINE.mailsOneToOne },
  { key: "linkedin", label: "LinkedIn", cible: VOLUMES_SEMAINE.invitationsLinkedIn },
  { key: "instagram", label: "Instagram", cible: VOLUMES_SEMAINE.dmInstagramMarques },
  { key: "whatsapp", label: "WhatsApp", cible: 15 },
  { key: "tel", label: "Téléphone", cible: null },
];

export type ContactIn = { tag?: unknown; touches?: unknown; last_contacted?: unknown };
export type SignatureIn = { reached_at?: unknown; cachet?: unknown; creator?: unknown; brand?: unknown };
export type TableauIn = {
  contacts: ContactIn[];
  creatorPool: { last_contacted?: unknown }[];
  todos: { text?: unknown; created_at?: unknown }[];
  events: { date?: unknown; type?: unknown; deleted?: unknown }[];
  /** null : devis illisibles (pas fondateur) → « non mesuré ». */
  quotes: { issueDate?: unknown; createdAt?: unknown; status?: unknown }[] | null;
  signatures: SignatureIn[];
  /** Journal de conformité (date du post de chaque incident) ; null = pas encore tenu → « non mesuré ». */
  incidents?: { at?: unknown }[] | null;
  /** Mails sortants signés (`email_activity` : date, `envoye_par_nom`) ; null = journal illisible → « non mesuré ». */
  envoisSignes?: { at?: unknown; par?: unknown }[] | null;
};

export type Semaine = {
  du: string;
  au: string;
  gianni: {
    parCanal: Record<Canal, { envois: number; reponses: number }>;
    envois: number;
    reponses: number;
    /** Réponses ÷ envois, en %, null sans envoi. */
    tauxReponse: number | null;
    contactsTouches: number;
    passesAMarc: number;
    creatricesApprochees: number;
  };
  /** mailsEnvoyes : envois signés Marc (app ou Claude), une ligne par destinataire ; null = non mesuré. */
  marc: { mailsEnvoyes: number | null; visios: number; devisEnvoyes: number | null; dealsSignes: number; dealsPayes: number; montantHT: number; montantMoyen: number | null };
  /** Incidents de conformité (posts publiés cette semaine-là) ; null = non mesuré. */
  incidentsConformite: number | null;
};

export type Mois = {
  mois: string;
  montantHT: number;
  cible: number | null;
  deals: number;
  dealsPayes: number;
  montantMoyen: number | null;
  partLena: number | null;
  creatricesQuiSignent: number;
  carnetTraite: number;
  carnetTotal: number;
  agencesActives: number;
  /** Incidents de conformité du mois (posts publiés ce mois-ci) ; null = non mesuré. */
  incidentsConformite: number | null;
  /** Gianni (acquisition) du 1er du mois à aujourd'hui : le tableau de Gianni (idée 20 du 13/12). */
  gianni: Semaine["gianni"];
};

export type Tableau = { maintenant: Semaine; precedente: Semaine; mois: Mois };

const TZ = "Europe/Paris";

/** « AAAA-MM-JJ » à Paris. */
export function jourParis(d: Date): string {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Lundi de la semaine du jour donné. */
export function lundiDe(jour: string): string {
  const wd = new Date(jour + "T12:00:00Z").getUTCDay(); // 0 = dimanche
  return addDays(jour, -((wd + 6) % 7));
}

/** Jour (Paris) d'une date ISO ou « AAAA-MM-JJ » ; "" si illisible. */
function jourDe(v: unknown): string {
  const s = String(v ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const t = Date.parse(s);
  return Number.isFinite(t) ? jourParis(new Date(t)) : "";
}

const dans = (j: string, du: string, au: string) => !!j && j >= du && j <= au;

/**
 * Montant HT d'un cachet de collab (texte libre). 0 pour le gifting et l'affiliation seule ;
 * sinon le premier montant suivi d'une devise ou de « HT », ou un nombre seul.
 */
export function montantCachet(cachet: unknown): number {
  const t = String(cachet ?? "").trim();
  if (!t) return 0;
  if (/affiliation seule|gifting|sans r[ée]mun|pas de r[ée]mun|produits? offerts?|^produits?\b|^affiliation\b(?!.*\d\s*(€|eur))/i.test(t)) return 0;
  const m = /(\d[\d\s  .,]*)\s*(k\b)?\s*(€|eur\b|euros?\b|usd\b|\$|ht\b)/i.exec(t) ?? /[€$]\s*(\d[\d\s  .,]*)/.exec(t);
  if (m) {
    const brut = m[1].trim().replace(/[\s\u00a0\u202f]/g, "");
    // « 1.500 » : le point sépare les milliers.
    const n = amountOf(/^\d{1,3}(\.\d{3})+$/.test(brut) ? brut.replace(/\./g, "") : brut);
    return m[2] ? n * 1000 : n;
  }
  return /^\d[\d\s  .,]*$/.test(t) ? amountOf(t) : 0;
}

function touchesDe(c: ContactIn): { jour: string; canal: Canal; kind: string }[] {
  if (!Array.isArray(c.touches)) return [];
  return (c.touches as Record<string, unknown>[])
    .filter((x) => x && typeof x === "object")
    .map((x) => {
      const canal = String(x.canal ?? "");
      return { jour: jourDe(x.date), canal: (CANAUX.some((k) => k.key === canal) ? canal : "autre") as Canal, kind: String(x.kind ?? "") };
    })
    .filter((x) => x.jour);
}

/** Incidents de conformité dont le post date de la période ; null sans journal. */
const incidentsEntre = (d: TableauIn, du: string, au: string): number | null =>
  d.incidents == null ? null : d.incidents.filter((i) => dans(jourDe(i.at), du, au)).length;

const isLena = (s: unknown) => /^l[ée]na\b/i.test(String(s ?? "").trim());

function semaine(d: TableauIn, du: string, au: string, aujourdhui: string): Semaine {
  const parCanal = Object.fromEntries([...CANAUX.map((c) => c.key), "autre"].map((k) => [k, { envois: 0, reponses: 0 }])) as Semaine["gianni"]["parCanal"];
  let touches = 0;
  for (const c of d.contacts) {
    let vu = false;
    for (const t of touchesDe(c)) {
      if (!dans(t.jour, du, au)) continue;
      vu = true;
      if (t.kind === "reponse") parCanal[t.canal].reponses++;
      else parCanal[t.canal].envois++;
    }
    if (vu) touches++;
  }
  const envois = Object.values(parCanal).reduce((s, x) => s + x.envois, 0);
  const reponses = Object.values(parCanal).reduce((s, x) => s + x.reponses, 0);
  const signes = d.signatures.filter((s) => dans(jourDe(s.reached_at), du, au));
  const montants = signes.map((s) => montantCachet(s.cachet));
  const payes = montants.filter((m) => m > 0);
  const total = payes.reduce((a, b) => a + b, 0);
  const finVisios = au < aujourdhui ? au : aujourdhui;
  return {
    du,
    au,
    gianni: {
      parCanal,
      envois,
      reponses,
      tauxReponse: envois ? Math.round((reponses / envois) * 100) : null,
      contactsTouches: touches,
      passesAMarc: d.todos.filter((t) => /^\s*visio\b/i.test(String(t.text ?? "")) && dans(jourDe(t.created_at), du, au)).length,
      creatricesApprochees: d.creatorPool.filter((p) => dans(jourDe(p.last_contacted), du, au)).length,
    },
    marc: {
      mailsEnvoyes: d.envoisSignes == null ? null : d.envoisSignes.filter((e) => porteurDeNom(String(e.par ?? "")) === "marc" && dans(jourDe(e.at), du, au)).length,
      visios: d.events.filter((e) => e.deleted !== true && /^(call|reunion)$/.test(String(e.type ?? "")) && dans(jourDe(e.date), du, finVisios)).length,
      devisEnvoyes: d.quotes == null ? null : d.quotes.filter((q) => /^(envoye|accepte|refuse)$/.test(String(q.status ?? "")) && dans(jourDe(q.issueDate ?? q.createdAt), du, au)).length,
      dealsSignes: signes.length,
      dealsPayes: payes.length,
      montantHT: Math.round(total),
      montantMoyen: payes.length ? Math.round(total / payes.length) : null,
    },
    incidentsConformite: incidentsEntre(d, du, au),
  };
}

/** Le tableau : semaine en cours (jusqu'à aujourd'hui), semaine précédente, mois en cours. */
export function tableauLundi(d: TableauIn, now: Date): Tableau {
  const auj = jourParis(now);
  const lundi = lundiDe(auj);
  const mois = auj.slice(0, 7);
  const debutMois = `${mois}-01`;
  const signes = d.signatures.filter((s) => dans(jourDe(s.reached_at), debutMois, auj));
  const lignes = signes.map((s) => ({ m: montantCachet(s.cachet), creator: s.creator }));
  const payes = lignes.filter((l) => l.m > 0);
  const total = payes.reduce((a, l) => a + l.m, 0);
  const lena = payes.filter((l) => isLena(l.creator)).reduce((a, l) => a + l.m, 0);
  const il30 = addDays(auj, -30);
  const agences = d.contacts.filter((c) => /agence|agency/i.test(String(c.tag ?? "")) && touchesDe(c).some((t) => t.kind === "reponse" && dans(t.jour, il30, auj)));
  return {
    maintenant: semaine(d, lundi, addDays(lundi, 6), auj),
    precedente: semaine(d, addDays(lundi, -7), addDays(lundi, -1), auj),
    mois: {
      mois,
      montantHT: Math.round(total),
      cible: CIBLES_MENSUELLES.find((c) => c.mois === mois)?.montantHT ?? null,
      deals: signes.length,
      dealsPayes: payes.length,
      montantMoyen: payes.length ? Math.round(total / payes.length) : null,
      partLena: total > 0 ? Math.round((lena / total) * 100) : null,
      creatricesQuiSignent: new Set(payes.map((l) => String(l.creator ?? "").trim().toLowerCase()).filter(Boolean)).size,
      carnetTraite: d.contacts.filter((c) => touchesDe(c).length > 0 || !!String(c.last_contacted ?? "").trim()).length,
      carnetTotal: d.contacts.length,
      agencesActives: agences.length,
      incidentsConformite: incidentsEntre(d, debutMois, auj),
      gianni: semaine(d, debutMois, auj, auj).gianni,
    },
  };
}

const eur = (n: number) => `${Math.round(n).toLocaleString("fr-FR").replace(/ /g, " ")} €`;
const frJour = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC", day: "numeric", month: "short" });
const sur = (n: number | null, cible: number | null) => (n == null ? "non mesuré" : cible ? `${n} / ${cible}` : String(n));

function texteSemaine(s: Semaine, titre: string): string {
  const g = s.gianni, m = s.marc;
  return [
    `## ${titre} (du ${frJour(s.du)} au ${frJour(s.au)})`,
    `Gianni : ${CANAUX.map((c) => `${c.label} ${sur(g.parCanal[c.key].envois, c.cible)}`).join(" · ")} · contacts touchés ${g.contactsTouches} · réponses ${g.reponses}${g.tauxReponse != null ? ` (${g.tauxReponse} %)` : ""} · passés à Marc ${g.passesAMarc} · créateurs approchés ${sur(g.creatricesApprochees, VOLUMES_SEMAINE.approchesCreatrices)}`,
    `Marc : mails envoyés ${m.mailsEnvoyes ?? "non mesuré"} (depuis l'app ou par Claude) · visios ${m.visios} · devis envoyés ${m.devisEnvoyes ?? "non mesuré"} · deals signés ${m.dealsSignes} (dont ${m.dealsPayes} payés) · ${eur(m.montantHT)} HT${m.montantMoyen != null ? ` · moyen ${eur(m.montantMoyen)}` : ""}`,
    `Conformité : incidents ${s.incidentsConformite ?? "non mesuré"}`,
  ].join("\n");
}

/** Le tableau en texte (Alfred, point du lundi). */
export function tableauTexte(t: Tableau): string {
  const m = t.mois;
  return [
    "# Tableau de bord du lundi",
    "Envois et réponses : le journal de contact des fiches (mail, LinkedIn, Instagram, WhatsApp, téléphone). Un envoi non noté dans la fiche n'est pas compté.",
    texteSemaine(t.precedente, "Semaine dernière"),
    texteSemaine(t.maintenant, "Cette semaine, à ce jour"),
    `## Mois ${m.mois}`,
    `Montant HT signé ${eur(m.montantHT)}${m.cible ? ` sur ${eur(m.cible)} (${Math.round((m.montantHT / m.cible) * 100)} %)` : ""} · ${m.deals} deals (${m.dealsPayes} payés) · deal moyen ${m.montantMoyen != null ? eur(m.montantMoyen) : "—"} · part de Léna ${m.partLena != null ? `${m.partLena} %` : "—"} · créateurs qui signent ${m.creatricesQuiSignent} · carnet traité ${m.carnetTraite} / ${m.carnetTotal} · agences actives (réponse sur 30 jours) ${m.agencesActives} · incidents de conformité ${m.incidentsConformite ?? "non mesuré"} (cible : 0)`,
    "Non mesurés ici : contrats mensuels actifs, relations proches suivies sur WhatsApp, recrues signées.",
    "Règle : un indicateur en retard deux lundis de suite → changer de méthode, pas seulement de volume.",
  ].join("\n");
}

/** Étapes de négociation (Signature, Brief transmis, Concept validé) : la première date la signature. */
export const ETAPES_SIGNATURE = 3;

/**
 * Date de signature de chaque collab : sa première étape de négociation (1 à 3). Une collab
 * créée directement à l'étape 2 (« Brief transmis ») est bien signée ce jour-là ; une collab
 * recréée tard dans sa vie (étape 8, 9…) n'a pas d'étape de négociation et ne compte pas.
 * Audit du 22/11/2026 : Korbalia (2 000 €, créée à l'étape 2) manquait au mois de novembre.
 */
export function datesSignature(steps: readonly { collab_id: unknown; step: unknown; reached_at: unknown }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of steps) {
    const n = Number(s.step);
    const at = String(s.reached_at ?? "");
    if (!(n >= 1 && n <= ETAPES_SIGNATURE) || !at) continue;
    const id = String(s.collab_id);
    const prev = out.get(id);
    if (!prev || at < prev) out.set(id, at);
  }
  return out;
}

// deno-lint-ignore no-explicit-any
type Sb = { from: (table: string) => any };

/**
 * Lit tout ce qu'il faut (mêmes requêtes dans l'app et le connecteur). `quotes` : la liste
 * des devis du blob finance, ou null si l'appelant ne la voit pas. `journalConformite` : la
 * clé `conformiteIncidents` du blob (absente avant le premier passage d'ig-sync).
 */
export async function chargerTableau(sb: Sb, now: Date, quotes: TableauIn["quotes"], journalConformite?: unknown): Promise<TableauIn> {
  const auj = jourParis(now);
  const depuis = [addDays(lundiDe(auj), -7), `${auj.slice(0, 7)}-01`].sort()[0];
  const depuisIso = new Date(depuis + "T00:00:00Z").toISOString();
  const [contacts, pool, todos, events, steps] = await Promise.all([
    // Le carnet dépasse 1 000 fiches (plafond d'une requête) : page par page.
    toutLire<Record<string, unknown>>((de, fin) => sb.from("contacts").select("*").order("id").range(de, fin)),
    toutLire<Record<string, unknown>>((de, fin) => sb.from("creator_pool").select("last_contacted").gte("last_contacted", depuis).order("id").range(de, fin)),
    sb.from("todos").select("text, created_at").gte("created_at", depuisIso).limit(1000),
    sb.from("events").select("date, type, deleted").gte("date", depuis).lte("date", auj).limit(1000),
    sb.from("collab_steps").select("collab_id").lte("step", ETAPES_SIGNATURE).gte("reached_at", depuisIso).limit(1000),
  ]);
  for (const r of [contacts, pool, todos, events, steps]) if (r.error) throw new Error(r.error.message);
  const candidats = [...new Set(((steps.data ?? []) as { collab_id: string }[]).map((s) => s.collab_id))];
  // Toutes leurs étapes de négociation, même anciennes : la PREMIÈRE date la signature.
  const toutes = candidats.length
    ? await sb.from("collab_steps").select("collab_id, step, reached_at").lte("step", ETAPES_SIGNATURE).in("collab_id", candidats).limit(3000)
    : { data: [], error: null };
  if (toutes.error) throw new Error(toutes.error.message);
  // Envois signés (« Envoyé par ») : à part, une lecture ratée (droits, colonne absente) ne
  // casse pas le tableau, elle laisse « non mesuré ».
  const envois = await toutLire<{ created_at: string; envoye_par_nom: string | null }>((de, fin) =>
    sb.from("email_activity").select("created_at, envoye_par_nom").eq("direction", "out").not("envoye_par_nom", "is", null)
      .gte("created_at", depuisIso).order("created_at").order("id").range(de, fin)
  ).catch(() => null);
  const dates = datesSignature((toutes.data ?? []) as { collab_id: string; step: number; reached_at: string }[]);
  const ids = [...dates.entries()].filter(([, at]) => at >= depuisIso).map(([id]) => id);
  const collabs = ids.length ? await sb.from("collabs").select("id, cachet, creator, brand").in("id", ids) : { data: [], error: null };
  if (collabs.error) throw new Error(collabs.error.message);
  const byId = new Map(((collabs.data ?? []) as Record<string, unknown>[]).map((c) => [String(c.id), c]));
  return {
    contacts: (contacts.data ?? []).map((c: Record<string, unknown>) => ({ tag: c.tag, touches: c.touches, last_contacted: c.last_contacted })),
    creatorPool: pool.data ?? [],
    todos: todos.data ?? [],
    events: events.data ?? [],
    quotes,
    // Clé absente du blob (ig-sync pas encore déployé) : « non mesuré », jamais 0 inventé.
    // Une exclusivité encore « à confirmer » n'est pas un incident (elle se vérifie d'abord).
    envoisSignes: !envois || envois.error ? null : envois.data.map((e) => ({ at: e.created_at, par: e.envoye_par_nom })),
    incidents: journalConformite == null ? null : Object.values(readJournal(journalConformite)).filter((e) => incidentCompte(e.type)).map((e) => ({ at: e.at })),
    signatures: ids.map((id) => {
      const c = byId.get(id) ?? {};
      return { reached_at: dates.get(id), cachet: c.cachet, creator: c.creator, brand: c.brand };
    }),
  };
}
