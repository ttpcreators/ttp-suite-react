// ============================================================================
// _shared/argentSuivi.ts : le point argent de l'agence (demandes de Marc : 1er décembre 2026,
// « qu'Alfred n'oublie pas les paiements, car moi je vais peut-être oublier », et 23 décembre
// 2026, « un bon suivi paiement, compta, reversement, que je sois constamment à jour »).
// ----------------------------------------------------------------------------
// L'état de l'argent, calculé une seule fois, ici : à facturer, à envoyer, en retard, à
// encaisser, à reverser, à déclarer, avec les vrais jours, les montants, le total qui dort et
// ce qui est nouveau depuis le dernier jour de semaine. Alfred recopie le message, il ne calcule
// plus rien (avant : « 0 j sans facture » chaque matin, parce que l'âge se lisait dans
// `collabs.updated_at`, réécrit deux fois par jour par les relevés des réseaux).
// Aucune règle nouvelle : chaque rubrique reprend celle de l'app.
//   • collab publiée sans facture : _shared/controle.ts (facturesDeCollab, lectureCachet, les
//     règles « Sans facture » et « Commission à facturer » de « À corriger ») ;
//   • facture en retard : _shared/factureRetard.ts ; montants TTC : _shared/reversements.ts ;
//   • reversements : reversementRows ; déclarations : comptaSummary (_shared/compta.ts).
// Logique PURE, testée par argentSuivi.test.ts.
// ============================================================================

import { lireCachet } from "./cachet.ts";
import { parisDay, type DeclarationDue } from "./compta.ts";
import {
  ETAPE_PAIEMENT, ETAPE_PUBLICATION, ETAPE_STATS,
  cachetCurrency, facturesDeCollab, jourCourt, joursEntre, lectureCachet, nomCollab, parseAmountStrict, titleCase,
} from "./controle.ts";
import { echeanceIso, factureEnRetard } from "./factureRetard.ts";
import { DEFAULT_COMMISSION, amountOf, cents, invoiceTotals, owesMoney, type Detail, type RevRow } from "./reversements.ts";

export type ArgCollab = { id: string; brand?: string | null; creator?: string | null; step?: number | null; status?: string | null; cachet?: string | null };
export type ArgEtape = { collab_id: string; step: number; reached_at: string | null };
export type ArgFacture = {
  id: string; ref?: string | null; party?: string | null; amount?: unknown;
  /** Échéance (« AAAA-MM-JJ » ou ancien « jj/mm/aaaa »). */
  date?: string | null;
  status?: string | null; creator?: string | null; collab_id?: string | null; created_at?: string | null; paid_at?: string | null;
};

/** Une collab publiée dont la facture reste à créer. */
export type AFacturer = {
  collabId: string;
  /** « Marque × Créateur ». */
  nom: string;
  etape: number;
  /** Le cachet tel qu'il est écrit dans la collab. */
  cachet: string;
  /** Ce que l'agence facturera : le cachet, ou sa commission si la marque paie le créateur. null : pas de montant. */
  montant: number | null;
  devise: string;
  commission: boolean;
  /** Un montant fixe, plus de l'affiliation. */
  affiliation: boolean;
  /** Pourquoi il n'y a pas de montant (« affiliation », « cachet non saisi »…), sinon null. */
  sansMontant: string | null;
  /** Jour d'arrivée à « Publication » (historique des étapes), null s'il n'est pas connu. */
  publieeLe: string | null;
  jours: number | null;
  /** Publiée depuis le dernier point. */
  nouveau: boolean;
};
/** Une facture suivie. `jours` : âge du brouillon, jours de retard (null si l'échéance n'est pas passée ou pas lisible), ou jours avant l'échéance. */
export type FactureSuivie = {
  id: string; ref: string; nom: string;
  /** Client facturé (« Nom <email> »), pour préparer une relance ; "" s'il n'est pas saisi. */
  client: string;
  /** TTC, en euros. */
  montant: number;
  /** Jour de création (brouillon) ou échéance. */
  jour: string | null;
  jours: number | null;
  relances: number;
  derniereRelance: string | null;
  /** En retard depuis le dernier point. */
  nouveau: boolean;
};
export type AReverser = {
  createur: string; reste: number; horsRoster: boolean;
  /** Jour où la marque a payé la plus ancienne facture pas encore reversée en entier. */
  depuis: string | null;
  jours: number | null;
  /** La marque de cette facture. */
  marque: string;
  /** Nombre de factures payées pas encore reversées en entier. */
  factures: number;
};
export type ADeclarer = { titre: string; cotisations: number; dateLimite: string; /** Jours qui restent (négatif : en retard). */ jours: number; enRetard: boolean };
export type Paiement = { id: string; ref: string; nom: string; montant: number; jour: string };
/** Les trois chiffres de la page Compta : sur le compte pro, à mettre de côté, vraiment disponible. */
export type Tresorerie = { compte: number; aCote: number; dispo: number };

export type PointArgent = {
  today: string;
  /** Le dernier jour de semaine avant aujourd'hui : le jour du point précédent. */
  depuis: string;
  aFacturer: AFacturer[];
  /** Publiées sans facture et sans montant à annoncer (affiliation seule, cachet vide ou illisible). */
  sansMontant: AFacturer[];
  /** Factures en brouillon. */
  aEnvoyer: FactureSuivie[];
  enRetard: FactureSuivie[];
  /** En attente, pas encore échues. */
  aEncaisser: FactureSuivie[];
  aReverser: AReverser[];
  aDeclarer: ADeclarer[];
  /** Factures payées depuis le dernier point. */
  payes: Paiement[];
  /** Ce qui dort, en euros : à facturer + à envoyer + en retard. */
  dort: number;
  /** null si la page Compta n'a pas été lue. */
  tresorerie: Tresorerie | null;
};

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const jourIso = (v: unknown): string | null => /^(\d{4}-\d{2}-\d{2})/.exec(String(v ?? ""))?.[1] ?? null;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const texte = (v: unknown) => String(v ?? "").trim();
/** « Comète × Zoé » → « Comète » (même découpe que facturesDeCollab). */
const marqueDe = (party: string) => texte(party).split(/\s+(?:x|×|\/|-)\s+/i)[0] ?? "";
/** Le plus gros montant d'abord, puis le plus ancien. */
const parMontant = <T extends { montant: number | null; jours: number | null }>(a: T, b: T) => (b.montant ?? -1) - (a.montant ?? -1) || (b.jours ?? -1) - (a.jours ?? -1);

/** Le dernier jour de semaine avant `today` : la veille, ou le vendredi pour un lundi et un week-end. */
export function dernierJourOuvre(today: string): string {
  const d = new Date(`${today.slice(0, 10)}T12:00:00Z`);
  do d.setUTCDate(d.getUTCDate() - 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  return d.toISOString().slice(0, 10);
}

/**
 * Collabs vivantes dont la facture reste à créer, comme « À corriger » dans l'app : à
 * « Publication » ou « Stats à 7 jours » sans facture, ou payée en direct au créateur par la
 * marque (étape 9 ou plus) sans facture de commission. `modes` : blob `collabCashMode`.
 */
export function collabsSansFacture<C extends ArgCollab>(collabs: readonly C[], factures: readonly ArgFacture[], modes: Record<string, string> = {}): C[] {
  return collabs.filter((c) => {
    if (c.status === "archivee" || c.status === "perdue") return false;
    const etape = Number(c.step) || 0;
    const publiee = etape === ETAPE_PUBLICATION || etape === ETAPE_STATS;
    const commissionDue = modes[c.id] === "createur" && etape >= ETAPE_PAIEMENT;
    return (publiee || commissionDue) && !facturesDeCollab(c, factures).length;
  });
}

/** Le montant d'un cachet : la lecture de l'app (champ cachet), sinon un seul nombre lisible dans le texte. */
function montantCachet(cachet: string): { montant: number | null; devise: string } {
  const lu = lireCachet(cachet);
  if (lu.lisible && lu.montant != null && lu.montant > 0) return { montant: lu.montant, devise: lu.devise };
  const n = parseAmountStrict(cachet);
  return { montant: n != null && n > 0 ? n : null, devise: cachetCurrency(cachet) };
}

/** L'état de l'argent de l'agence au jour `today` (« AAAA-MM-JJ », heure de Paris). */
export function pointArgent(input: {
  today: string;
  /** Collabs (au moins celles à partir de l'étape « Publication »). */
  collabs: readonly ArgCollab[];
  /** Historique des étapes (`collab_steps`) de ces collabs. */
  etapes: readonly ArgEtape[];
  factures: readonly ArgFacture[];
  /** Blob `invoiceDetails` : lignes, TVA, client. */
  details?: Record<string, Detail | undefined>;
  /** Blob `invoiceReminders` : relances déjà faites, par facture. */
  relances?: unknown;
  /** Blob `collabCashMode` : « createur » quand la marque paie le créateur en direct. */
  modes?: Record<string, string>;
  /** Taux de commission d'un créateur (20 % par défaut). */
  tauxDe?: (createur: unknown) => number;
  /** Lignes de la page Reversements (reversementRows). */
  reversements?: readonly RevRow[];
  /** Déclarations pas encore notées faites (comptaSummary). */
  declarations?: readonly DeclarationDue[];
  /** Les chiffres de la page Compta (comptaSummary), dits dans le message du lundi. */
  tresorerie?: Tresorerie | null;
}): PointArgent {
  const today = input.today.slice(0, 10);
  const depuis = dernierJourOuvre(today);
  const details = input.details ?? {};
  const modes = input.modes ?? {};
  const tauxDe = input.tauxDe ?? (() => DEFAULT_COMMISSION);

  // Le jour d'arrivée à « Publication » : la première étape à partir de 6 dans l'historique
  // (une collab peut passer de 5 à 7 sans ligne pour la 6), comme la règle « Sans facture ».
  const publiee = new Map<string, string>();
  for (const s of input.etapes) {
    const d = String(s.reached_at ?? "").slice(0, 10);
    if (Number(s.step) < ETAPE_PUBLICATION || !JOUR.test(d)) continue;
    const cur = publiee.get(s.collab_id);
    if (!cur || d < cur) publiee.set(s.collab_id, d);
  }

  const aFacturer: AFacturer[] = [];
  const sansMontant: AFacturer[] = [];
  for (const c of collabsSansFacture(input.collabs, input.factures, modes)) {
    const lu = lectureCachet(c.cachet);
    // Gifting : rien à facturer.
    if (lu === "gifting") continue;
    const cachet = texte(c.cachet);
    const brut = lu === "ok" ? montantCachet(cachet) : { montant: null, devise: "EUR" };
    const direct = modes[c.id] === "createur";
    let montant = brut.montant;
    if (direct && montant != null) {
      // La marque paie le créateur : l'agence ne facture que sa commission (aucune sous 100 € HT).
      montant = invoiceTotals(montant, null, tauxDe(c.creator)).commission;
      if (!(montant > 0)) continue;
    }
    const avecAffiliation = /\baffiliation\b/i.test(cachet);
    const publieeLe = publiee.get(c.id) ?? null;
    const ligne: AFacturer = {
      collabId: c.id,
      nom: nomCollab({ brand: c.brand ?? null, creator: c.creator ?? null }),
      etape: Number(c.step) || 0,
      cachet,
      montant,
      devise: brut.devise,
      commission: direct && montant != null,
      affiliation: avecAffiliation && montant != null,
      sansMontant: montant != null ? null : lu === "vide" ? "cachet non saisi" : lu === "devise" ? "devise à convertir" : lu === "ok" && avecAffiliation ? "affiliation" : "cachet illisible",
      publieeLe,
      jours: publieeLe ? Math.max(0, joursEntre(publieeLe, today)) : null,
      nouveau: !!publieeLe && publieeLe >= depuis,
    };
    (montant != null ? aFacturer : sansMontant).push(ligne);
  }
  aFacturer.sort(parMontant);
  sansMontant.sort((a, b) => (b.jours ?? -1) - (a.jours ?? -1));

  const relances = obj(input.relances);
  const suivie = (f: ArgFacture, jour: string | null, jours: number | null, nouveau = false): FactureSuivie => {
    const r = obj(relances[f.id]);
    const d = obj(details[f.id]);
    const client = [texte(d.clientName), texte(d.clientEmail) ? `<${texte(d.clientEmail)}>` : ""].filter(Boolean).join(" ");
    return {
      id: f.id, ref: texte(f.ref), nom: texte(f.party) || texte(f.ref) || "Facture", client,
      montant: invoiceTotals(amountOf(f.amount), details[f.id], tauxDe(f.creator)).ttc,
      jour, jours,
      relances: Math.max(0, Math.floor(Number(r.count) || 0)),
      derniereRelance: jourIso(r.last),
      nouveau,
    };
  };
  const aEnvoyer: FactureSuivie[] = [];
  const enRetard: FactureSuivie[] = [];
  const aEncaisser: FactureSuivie[] = [];
  const payes: Paiement[] = [];
  for (const f of input.factures) {
    if (f.status === "brouillon") {
      const cree = jourIso(parisDay(f.created_at));
      aEnvoyer.push(suivie(f, cree, cree ? Math.max(0, joursEntre(cree, today)) : null));
    } else if (factureEnRetard(f, today)) {
      const due = echeanceIso(f.date, today) || null;
      const echue = !!due && due < today;
      enRetard.push(suivie(f, due, echue ? joursEntre(due, today) : null, echue && due >= depuis));
    } else if (f.status === "attente") {
      const due = echeanceIso(f.date, today) || null;
      aEncaisser.push(suivie(f, due, due ? joursEntre(today, due) : null));
    } else if (f.status === "payee") {
      const paye = jourIso(parisDay(f.paid_at));
      if (!paye || paye < depuis || paye > today) continue;
      const s = suivie(f, paye, null);
      payes.push({ id: s.id, ref: s.ref, nom: s.nom, montant: s.montant, jour: paye });
    }
  }
  aEnvoyer.sort(parMontant);
  enRetard.sort(parMontant);
  aEncaisser.sort((a, b) => (a.jour ?? "9999").localeCompare(b.jour ?? "9999"));
  payes.sort((a, b) => b.jour.localeCompare(a.jour));

  const aReverser: AReverser[] = (input.reversements ?? []).filter(owesMoney).map((r) => {
    const dues = r.lines.filter((l) => l.state !== "reverse");
    const premiere = dues.filter((l) => JOUR.test(l.paidOn)).sort((a, b) => a.paidOn.localeCompare(b.paidOn))[0];
    return {
      createur: titleCase(r.creator), reste: r.reste, horsRoster: r.horsRoster,
      depuis: premiere?.paidOn ?? null,
      jours: premiere ? Math.max(0, joursEntre(premiere.paidOn, today)) : null,
      marque: premiere ? marqueDe(premiere.brand) : "",
      factures: dues.length,
    };
  });

  const aDeclarer: ADeclarer[] = (input.declarations ?? [])
    .map((d) => ({ titre: d.titre, cotisations: d.cotisations, dateLimite: d.dateLimite, jours: joursEntre(today, d.dateLimite), enRetard: d.enRetard || d.dateLimite < today }))
    .sort((a, b) => a.dateLimite.localeCompare(b.dateLimite));

  const somme = (l: readonly { montant: number | null }[]) => l.reduce((s, x) => s + (x.montant ?? 0), 0);
  const dort = cents(somme(aFacturer.filter((l) => l.devise === "EUR")) + somme(aEnvoyer) + somme(enRetard));
  return { today, depuis, aFacturer, sansMontant, aEnvoyer, enRetard, aEncaisser, aReverser, aDeclarer, payes, dort, tresorerie: input.tresorerie ?? null };
}

// ── Le texte ─────────────────────────────────────────────────────────────────
const SIGNE: Record<string, string> = { EUR: "€", USD: "$", GBP: "£", CHF: "CHF" };
/** « 1 200 € », « 420,50 € », « 1 000 $ ». */
function argent(n: number, devise = "EUR"): string {
  const [ent, dec] = cents(n).toFixed(2).split(".");
  const groupe = ent.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${dec === "00" ? groupe : `${groupe},${dec}`} ${SIGNE[devise] ?? devise}`;
}
const nb = (n: number, un: string) => `${n} ${n > 1 ? `${un}s` : un}`;
const SEMAINE = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const dans = (j: number | null) => (j == null ? "" : j <= 0 ? "aujourd'hui" : j === 1 ? "demain" : `dans ${j} j`);
const ilYA = (j: number | null) => (j == null ? "" : j <= 0 ? "aujourd'hui" : j === 1 ? "hier" : `il y a ${j} j`);
const depuisTxt = (j: number | null) => (j == null ? "" : j <= 0 ? " depuis aujourd'hui" : j === 1 ? " depuis hier" : ` depuis ${j} j`);
const publieeTxt = (j: number | null) => (j == null ? "publiée (date inconnue)" : j <= 0 ? "publiée aujourd'hui" : j === 1 ? "publiée hier" : `publiée depuis ${j} j`);
/** `jours` null : notée « en retard » à la main, échéance pas passée ou pas lisible. */
const retardTxt = (f: FactureSuivie) => (f.jours != null ? `${f.jours} j de retard` : f.jour ? `notée en retard (échéance le ${jourCourt(f.jour)})` : "en retard (sans échéance lisible)");
const SUJET = "Sujet : L'argent";
const tresorerieTxt = (t: Tresorerie) => `${argent(t.compte)} sur le compte pro, dont ${argent(t.aCote)} à mettre de côté, ${argent(t.dispo)} vraiment disponibles`;
const estLundi = (jour: string) => new Date(`${jour}T12:00:00Z`).getUTCDay() === 1;

/**
 * Le message « L'argent » de Marc sur Telegram, toujours sous la même forme : le total qui dort,
 * ce qui est nouveau depuis le dernier point, puis chaque rubrique, et le lundi la trésorerie.
 * Une ou deux lignes tiennent sur la ligne de la rubrique ; à partir de trois, une liste à puces
 * avec son total (des « • », jamais de tirets : les consignes d'Alfred n'en veulent pas). La ligne
 * « Sujet » ne s'affiche pas : elle range chaque matin dans le même fil (agents/alfred/telegram.mjs).
 */
export function messageArgent(p: PointArgent): string {
  const dormants: [number, string][] = [[p.aFacturer.length, "à créer"], [p.aEnvoyer.length, "à envoyer"], [p.enRetard.length, "en retard"]];
  const compte = dormants.filter(([n]) => n > 0).map(([n, quoi], i) => (i === 0 ? `${nb(n, "facture")} ${quoi}` : `${n} ${quoi}`)).join(", ");
  const tresorerie = p.tresorerie && estLundi(p.today) ? [`Trésorerie : ${tresorerieTxt(p.tresorerie)}`] : [];
  if (!compte && !p.sansMontant.length && !p.aEncaisser.length && !p.aReverser.length && !p.aDeclarer.length && !p.payes.length) {
    return ["ARGENT : tout est à jour.", ...tresorerie, SUJET].join("\n");
  }
  const out = [!compte ? "ARGENT : rien ne dort." : p.dort > 0 ? `ARGENT : ${argent(p.dort)} dorment (${compte})` : `ARGENT : ${compte}`];
  const rubrique = (titre: string, lignes: string[], resume: string) => {
    if (!lignes.length) return;
    if (lignes.length <= 2) out.push(`${titre} : ${lignes.join(" · ")}`);
    else out.push(`${titre} : ${resume}`, ...lignes.map((l) => `• ${l}`));
  };
  const total = (l: readonly { montant: number | null }[]) => argent(l.reduce((s, x) => s + (x.montant ?? 0), 0));

  const quand = joursEntre(p.depuis, p.today) === 1 ? "hier" : SEMAINE[new Date(`${p.depuis}T12:00:00Z`).getUTCDay()];
  const neuf = [
    ...[...p.aFacturer, ...p.sansMontant].filter((l) => l.nouveau).map((l) => `${l.nom} est publiée`),
    ...p.enRetard.filter((f) => f.nouveau).map((f) => `${f.nom} est en retard`),
    ...p.payes.map((f) => `${f.nom} est payée, ${argent(f.montant)} TTC`),
  ];
  if (neuf.length) rubrique(`Nouveau depuis ${quand}`, neuf, nb(neuf.length, "changement"));
  else out.push(`Rien de nouveau depuis ${quand}.`);

  const enEuros = p.aFacturer.filter((l) => l.devise === "EUR");
  rubrique(
    "À facturer",
    p.aFacturer.map((l) => `${l.nom}, ${argent(l.montant ?? 0, l.devise)} HT${l.commission ? " de commission" : ""}${l.affiliation ? " + affiliation" : ""}, ${publieeTxt(l.jours)}`),
    `${nb(p.aFacturer.length, "collab")}${enEuros.length ? `, ${total(enEuros)} HT` : ""}`,
  );
  rubrique("Publiées sans montant", p.sansMontant.map((l) => `${l.nom} (${l.sansMontant})`), nb(p.sansMontant.length, "collab"));
  rubrique("À envoyer", p.aEnvoyer.map((f) => `${f.nom}, ${argent(f.montant)} TTC, en brouillon${depuisTxt(f.jours)}`), `${nb(p.aEnvoyer.length, "brouillon")}, ${total(p.aEnvoyer)} TTC`);
  rubrique(
    "En retard",
    p.enRetard.map((f) => `${f.nom}, ${argent(f.montant)} TTC, ${retardTxt(f)}, ${f.relances ? `relancée ${f.relances} fois` : "pas encore relancée"}`),
    `${nb(p.enRetard.length, "facture")}, ${total(p.enRetard)} TTC`,
  );
  rubrique(
    "À encaisser",
    p.aEncaisser.map((f) => `${f.nom}, ${argent(f.montant)} TTC, ${f.jour ? `échéance le ${jourCourt(f.jour)} (${dans(f.jours)})` : "sans échéance lisible"}`),
    `${nb(p.aEncaisser.length, "facture")}, ${total(p.aEncaisser)} TTC`,
  );
  rubrique(
    "À reverser",
    p.aReverser.map((r) => {
      const qui = `${r.createur}${r.horsRoster ? " (sorti du roster)" : ""}, ${argent(r.reste)}`;
      if (r.jours == null) return qui;
      return r.factures > 1 ? `${qui}, ${r.factures} factures payées, la plus ancienne ${ilYA(r.jours)}${r.marque ? ` (${r.marque})` : ""}` : `${qui}, ${r.marque || "la marque"} a payé ${ilYA(r.jours)}`;
    }),
    `${argent(p.aReverser.reduce((s, r) => s + r.reste, 0))} à ${nb(p.aReverser.length, "créateur")}`,
  );
  rubrique(
    "À déclarer",
    p.aDeclarer.map((d) => `${d.titre}, ${argent(d.cotisations)} de cotisations, ${d.enRetard ? `EN RETARD de ${Math.abs(d.jours)} j (date limite le ${jourCourt(d.dateLimite)})` : `avant le ${jourCourt(d.dateLimite)} (${dans(d.jours)})`}`),
    nb(p.aDeclarer.length, "déclaration"),
  );
  out.push(...tresorerie, SUJET);
  return out.join("\n");
}

/**
 * Le texte de l'outil `argent_a_suivre` : le message de Marc, prêt à recopier, puis le détail
 * dont Alfred a besoin pour agir (ids, client à relancer, dates complètes). `reversements` :
 * le texte de la page Reversements (reversementsTexte).
 */
export function texteArgent(p: PointArgent, o: { reversements?: string } = {}): string {
  const out = [
    `# L'argent à suivre · ${jourCourt(p.today)} (tout, sans plafond, déjà calculé par l'app)`,
    "",
    "## Le message « L'argent », à recopier tel quel, de la ligne « ARGENT » à la ligne « Sujet » (ne rien recalculer, retirer ni arrondir)",
    "",
    messageArgent(p),
    "",
    "## Le détail, pour agir (jamais dans le message)",
  ];
  const partie = (titre: string, lignes: string[]) => {
    if (lignes.length) out.push(`### ${titre}`, ...lignes);
  };
  const numero = (f: { ref: string }) => f.ref || "sans numéro";
  const client = (f: FactureSuivie) => (f.client ? ` · client ${f.client}` : "");
  partie(
    "Collabs publiées sans facture",
    [...p.aFacturer, ...p.sansMontant].map((l) => `- ${l.nom} · étape ${l.etape} · cachet « ${l.cachet || "vide"} »${l.commission ? " · la marque paie le créateur : facture de commission" : ""}${l.publieeLe ? ` · publiée le ${l.publieeLe}` : ""} [collab ${l.collabId}]`),
  );
  partie("Factures en brouillon", p.aEnvoyer.map((f) => `- ${numero(f)} · ${f.nom} · ${argent(f.montant)} TTC${f.jour ? ` · créée le ${f.jour}` : ""} [facture ${f.id}]`));
  partie(
    "Factures en retard",
    p.enRetard.map((f) => `- ${numero(f)} · ${f.nom}${client(f)} · ${argent(f.montant)} TTC · échéance ${f.jour ?? "illisible"} · ${f.relances ? `relancée ${f.relances} fois${f.derniereRelance ? `, dernière le ${f.derniereRelance}` : ""}` : "jamais relancée"} [facture ${f.id}]`),
  );
  partie("Factures à encaisser", p.aEncaisser.map((f) => `- ${numero(f)} · ${f.nom}${client(f)} · ${argent(f.montant)} TTC · échéance ${f.jour ?? "illisible"} [facture ${f.id}]`));
  partie(`Payé depuis le ${p.depuis}`, p.payes.map((f) => `- ${numero(f)} · ${f.nom} · ${argent(f.montant)} TTC · payée le ${f.jour} [facture ${f.id}]`));
  if (texte(o.reversements)) out.push("### Reversements", texte(o.reversements));
  if (p.tresorerie) out.push("### Trésorerie (page Compta)", `- ${tresorerieTxt(p.tresorerie)}`);
  return out.join("\n");
}
