import type { Feuille } from "../../supabase/functions/_shared/xlsx.ts";
import { ACTIVITIES } from "./comptaRates";
import { periodName, socialRate, type ComptaDetail, type ComptaInvoice, type ComptaSettings, type InvoiceLine } from "./compta";
import { anneeEnClair, createursDeLAnnee, facturesEmises, livreDesRecettes, pointsAVerifier, seuilsDeLAnnee, tvaAVerifier, versementsDeLAnnee, type Emetteur, type Montants, type Versements } from "./comptaAnnee";
import type { Avoir } from "./avoir";
import { cents } from "./invoice";

/**
 * Dossier de l'année pour le comptable (page Compta, « Télécharger ») : le contenu du classeur
 * Excel, mêmes chiffres que l'écran. Logique PURE, testée ; le fichier est écrit par
 * comptaDossierFichier.ts.
 */

const STATUT: Record<string, string> = { attente: "En attente", payee: "Payée", retard: "En retard", annulee: "Annulée" };
const pct = (n: number) => `${String(Math.round(n * 100) / 100).replace(".", ",")} %`;
const ligne = (nom: string, m: Montants) => [nom, m.encaisse, m.tva, m.createurs, m.agence, m.ca, m.urssaf, m.reste, m.verse];
const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const nomDossier = (annee: string, jour: string) => `compta-${annee}-au-${jour}.xlsx`;

export function feuillesDossier(x: {
  annee: string;
  /** Jour de l'export (« AAAA-MM-JJ »). */
  jour: string;
  settings: ComptaSettings;
  lines: readonly InvoiceLine[];
  invoices: readonly ComptaInvoice[];
  details: Record<string, ComptaDetail | undefined>;
  payouts: Versements;
  tvaReglees: ReadonlySet<string>;
  emetteur: Emetteur;
  avoirs?: readonly Pick<Avoir, "invoice_id" | "ref" | "invoice_ref" | "date_emission" | "motif" | "ht" | "tva" | "ttc">[] | null;
}): Feuille[] {
  const { annee, settings: s, lines, invoices, details, payouts } = x;
  const a = anneeEnClair(lines, payouts, annee);
  const seuils = seuilsDeLAnnee(lines, annee);
  const recettes = livreDesRecettes(lines, invoices, details, annee);
  const parLigne = new Map(lines.map((l) => [l.id, l]));
  const tva = tvaAVerifier(lines, invoices, details, x.tvaReglees);
  const points = pointsAVerifier({ annee, invoices, details, lines, payouts, emetteur: x.emetteur, avoirs: x.avoirs });
  const avoirs = (x.avoirs ?? []).filter((v) => v.date_emission.startsWith(`${annee}-`)).sort((p, q) => p.ref.localeCompare(q.ref));
  const euros = (titre: string) => ({ titre, type: "euros" as const, largeur: 16 });
  const total = (k: "ht" | "tva" | "encaisse" | "ca") => cents(recettes.reduce((t, r) => t + r[k], 0));

  return [
    {
      nom: "Lisez-moi",
      colonnes: [{ titre: `Dossier compta ${annee}`, largeur: 34 }, { titre: "", largeur: 90 }],
      lignes: [
        ["Émetteur", [x.emetteur?.name, x.emetteur?.legalForm].filter(Boolean).join(", ")],
        ["SIRET", String(x.emetteur?.siret ?? "")],
        ["Exporté le", x.jour.split("-").reverse().join("/")],
        ["Régime", `Micro-entreprise, ${ACTIVITIES[s.activity].label}${s.saved ? "" : " (réglage par défaut, à confirmer)"}`],
        ["TVA", s.vatRegime === "franchise" ? "Franchise en base" : `Assujettie, ${pct(s.vatRate)}`],
        ["Cotisations retenues", `${pct(socialRate(s))} du chiffre d'affaires encaissé`],
        ["Encaissé", "Montants reçus par l'agence, TTC, au jour où la facture est passée « Payée » dans l'application. À rapprocher du relevé bancaire."],
        ["Part des créateurs", "Ce que l'agence doit aux créateurs sur ces encaissements."],
        ["Part de l'agence", "Encaissé, moins la TVA, moins la part des créateurs."],
        ["Chiffre d'affaires", "Tout le HT d'une facture au nom de l'agence ; la seule commission si elle est au nom du créateur."],
        ["Pas dans ce dossier", `Dépenses et justificatifs, relevé bancaire.${x.avoirs ? "" : " Les avoirs n'ont pas pu être lus."}`],
        ["Nature du document", "Export de gestion, préparé pour vérification. Ce n'est pas une déclaration."],
      ],
    },
    {
      nom: "Année",
      colonnes: [{ titre: "Période", largeur: 24 }, euros("Encaissé"), euros("TVA"), euros("Part des créateurs"), euros("Part de l'agence"), euros("Chiffre d'affaires"), euros("URSSAF estimée"), euros("Reste à l'agence"), euros("Versé aux créateurs")],
      lignes: [
        ...a.mois.map((m) => ligne(majuscule(periodName(m.mois)), m)),
        ...a.trimestres.map((t) => ligne(majuscule(periodName(t.trimestre)), t)),
        ligne(`Total ${annee}`, a.total),
      ],
    },
    {
      nom: "Livre des recettes",
      colonnes: [
        { titre: "Date", type: "date", largeur: 12 }, { titre: "Facture", largeur: 14 }, { titre: "Client", largeur: 28 }, { titre: "Nature", largeur: 24 },
        { titre: "Créateur", largeur: 22 }, euros("HT"), euros("TVA"), euros("Encaissé"), euros("Chiffre d'affaires"), { titre: "Mode de règlement (vide : à compléter)", largeur: 36 },
      ],
      lignes: [...recettes.map((r) => [r.jour, r.numero, r.client, r.nature, r.createur, r.ht, r.tva, r.encaisse, r.ca, r.reglement]), ["Total", "", "", "", "", total("ht"), total("tva"), total("encaisse"), total("ca"), ""]],
    },
    {
      nom: "Factures émises",
      colonnes: [
        { titre: "Numéro", largeur: 14 }, { titre: "Émise le", type: "date", largeur: 12 }, { titre: "Client", largeur: 28 }, { titre: "SIRET client", largeur: 18 }, { titre: "Adresse client", largeur: 36 },
        { titre: "Créateur", largeur: 22 }, euros("HT"), euros("TVA"), euros("TTC"), { titre: "Statut", largeur: 12 }, { titre: "Payée le", type: "date", largeur: 12 }, { titre: "Encaissée par", largeur: 14 },
      ],
      // Une facture annulée garde sa ligne (son numéro), sans montant : elle ne compte nulle part.
      lignes: facturesEmises(invoices, details, annee).map((f) => {
        const l = parLigne.get(f.iv.id);
        return [f.numero, f.emise, f.client, f.siret, f.adresse, f.iv.creator ?? "", l?.ht, l?.tva, l?.ttc, STATUT[String(f.iv.status)] ?? String(f.iv.status ?? ""), l?.paid && f.iv.paid_at ? l.day : "", l ? (l.kind === "commission" || l.mode === "agence" ? "Agence" : "Créateur") : ""];
      }),
    },
    {
      nom: "Avoirs",
      colonnes: [{ titre: "Numéro", largeur: 14 }, { titre: "Émis le", type: "date", largeur: 12 }, { titre: "Facture annulée", largeur: 16 }, euros("HT"), euros("TVA"), euros("TTC"), { titre: "Motif", largeur: 40 }],
      lignes: avoirs.map((v) => [v.ref, v.date_emission, v.invoice_ref, v.ht, v.tva, v.ttc, v.motif]),
    },
    {
      nom: "Versements créateurs",
      colonnes: [{ titre: "Date", type: "date", largeur: 12 }, { titre: "Créateur", largeur: 26 }, euros("Versé"), { titre: "Note", largeur: 40 }],
      lignes: versementsDeLAnnee(payouts, annee).map((v) => [v.jour, v.createur, v.montant, v.note]),
    },
    {
      nom: "Total par créateur",
      colonnes: [{ titre: "Créateur", largeur: 26 }, { ...euros(`Part des encaissements ${annee}`), largeur: 30 }, { ...euros(`Versé en ${annee}`), largeur: 18 }],
      lignes: createursDeLAnnee(lines, payouts, annee).map((c) => [c.createur, c.part, c.verse]),
    },
    {
      nom: "À vérifier",
      colonnes: [{ titre: "Point", largeur: 34 }, { titre: "Facture ou élément", largeur: 30 }, euros("Montant"), { titre: "Détail", largeur: 70 }],
      lignes: [
        ...(s.vatRegime === "franchise" && seuils.majoreLe ? [["Seuil majoré de TVA dépassé", `Le ${seuils.majoreLe.split("-").reverse().join("/")}`, seuils.ca, "D'après les encaissements et les seuils 2026 : TVA due dès le jour du dépassement."]] : []),
        ...(s.vatRegime === "franchise" && !seuils.majoreLe && seuils.ca > seuils.base ? [["Seuil de base de TVA dépassé", annee, seuils.ca, "D'après les encaissements et les seuils 2026 : TVA à partir du 1er janvier suivant."]] : []),
        ...(s.vatRegime === "franchise" && seuils.anneeAvantDepassee ? [["Franchise de TVA à confirmer", annee, null, "Les encaissements de l'année d'avant dépassent le seuil de base."]] : []),
        ...tva.map((t) => ["TVA facturée en franchise", t.numero || t.client, t.tva, `${t.client}, ${t.encaissee ? "encaissée" : "pas encaissée par l'agence"}${t.reglee ? ", notée réglée" : ""}`]),
        ...points.flatMap((p) => p.items.map((i) => [p.titre, i, null, p.detail])),
      ],
    },
  ];
}
