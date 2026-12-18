import { cents, type LineItem, type Totals } from "./invoice";
import { invoiceHTML, type Details, type Issuer } from "./factureHtml";
import { ligneSiret, nomAvecEI, sirenDe } from "./factureMentions";
import { sirenValide } from "./creatorDemarrage";

/*
 * Factures des créateurs (« Créateur encaisse ») : l'agence prépare la facture du créateur à la
 * marque, en son nom et pour son compte. Logique PURE, testée par factureCreateur.test.ts.
 * Base : supabase/sql/2026-12-17-factures-createur.sql ; lectures et écritures : factureCreateurDb.ts.
 * Règles et sources : docs/compta-lots.md.
 */

export type Regime = "franchise" | "assujetti";
/** Ce que le créateur saisit dans son espace. Lu par lui et les fondateurs, écrit par lui seul. */
export type InfosFacturation = {
  creator_id: string; nom: string; societe: boolean; mentions: string; regime_tva: Regime; numero_tva: string;
  titulaire: string; iban: string; bic: string; iban_at: string; accord_at: string | null; accord_texte: string | null;
};

type Client = { nom: string; adresse: string; siret: string; tva: string; email: string };
export type ContenuFacture = {
  marque: string; prestation: string; taux_tva: number;
  vendeur: { nom: string; societe: boolean; mentions: string; adresse: string; siren: string; numero_tva: string };
  banque: { titulaire: string; iban: string; bic: string };
  client: Client;
  lignes: { label: string; qty: number; unit: number }[];
  emetteur: { nom?: string; siret?: string };
  motif?: string; facture_ref?: string; facture_date?: string;
};
export type FactureCreateur = {
  id: string; type: "facture" | "avoir"; ref: string; creator_id: string | null; creator: string; collab_id: string | null;
  facture_id: string | null; date_emission: string; echeance: string; ht: number; tva: number; ttc: number;
  contenu: ContenuFacture; envoyee_at: string | null; payee_le: string | null;
};

/** Délai de réponse écrit dans l'accord : sans remarque d'ici là, la facture est acceptée. */
export const JOURS_ACCEPTATION = 7;
/** Texte accepté par le créateur, gardé mot pour mot en base. Le changer ne vaut que pour les prochains accords. */
export const TEXTE_ACCORD =
  "J'autorise TTP Creators à établir mes factures aux marques, en mon nom et pour mon compte. Je vois chaque facture dans mon espace dès son émission. Sans remarque de ma part sous 7 jours, elle est acceptée. Je reste responsable de ma TVA et de mes déclarations. Je peux retirer cet accord à tout moment.";

// ── RIB ─────────────────────────────────────────────────────────────────────
export const ibanNet = (v: unknown): string => String(v ?? "").replace(/\s/g, "").toUpperCase();

/** Clé de contrôle (modulo 97), même règle que la base : attrape une faute de frappe. */
export function ibanValide(v: unknown): boolean {
  const s = ibanNet(v);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  let r = 0;
  for (const c of s.slice(4) + s.slice(0, 4)) r = /\d/.test(c) ? (r * 10 + Number(c)) % 97 : (r * 100 + c.charCodeAt(0) - 55) % 97;
  return r === 1;
}
/** « FR76 3000 6000… » */
export const ibanLisible = (v: unknown): string => ibanNet(v).replace(/(.{4})(?=.)/g, "$1 ");
/** « RIB finissant par 0189 » : jamais l'IBAN entier dans une liste. */
export const finIban = (v: unknown): string => ibanNet(v).slice(-4);

// ── Saisie du créateur ──────────────────────────────────────────────────────
export type SaisieInfos = { nom: string; societe: boolean; mentions: string; regime: Regime | ""; numeroTva: string; titulaire: string; iban: string; bic: string; accord: boolean };

/** Ce qui empêche d'enregistrer, champ par champ (textes affichés au créateur, traduits). */
export function erreursInfos(s: SaisieInfos): Partial<Record<"nom" | "mentions" | "regime" | "numeroTva" | "titulaire" | "iban", string>> {
  const vide = (v: string) => v.trim().length < 2;
  return {
    ...(vide(s.nom) ? { nom: "Écris le nom qui doit figurer sur la facture." } : {}),
    ...(s.societe && vide(s.mentions) ? { mentions: "Écris la forme, le capital et la ville du RCS." } : {}),
    ...(!s.regime ? { regime: "Choisis une des deux réponses." } : {}),
    ...(s.regime === "assujetti" && s.numeroTva.trim().length < 4 ? { numeroTva: "Écris ton numéro de TVA." } : {}),
    ...(vide(s.titulaire) ? { titulaire: "Écris le nom du titulaire du compte." } : {}),
    ...(!ibanValide(s.iban) ? { iban: "Cet IBAN n'est pas bon. Vérifie les chiffres." } : {}),
  };
}

// ── Avant d'émettre ─────────────────────────────────────────────────────────
export type Brouillon = { client: Client; lignes: { label: string; qty: number; unit: number }[]; prestation: string; echeance: string };
export type Manque = { chez: "createur" | "toi"; quoi: string };

/** Ce qu'il manque au créateur pour facturer. `null` : il n'a encore rien rempli. */
export function manqueCreateur(infos: InfosFacturation | null, fiche: { address?: string | null; siren?: string | null } | null): string[] {
  const siren = String(fiche?.siren ?? "").trim();
  return [
    !infos && "son RIB et sa TVA",
    !infos?.accord_at && "son accord",
    (!siren || !sirenValide(siren)) && "son SIREN",
    !String(fiche?.address ?? "").trim() && "son adresse",
  ].filter((v): v is string => !!v);
}

/** Ce qu'il manque dans la facture elle-même. Le SIRET n'y est pas : une marque étrangère n'en a pas. */
export function manqueFacture(b: Brouillon, aujourdhui: string): string[] {
  const vide = (v: string) => !v.trim();
  return [
    vide(b.client.nom) && "nom du client",
    vide(b.client.adresse) && "adresse du client",
    (!b.lignes.length || b.lignes.some((l) => vide(l.label))) && "désignation",
    !(montants(b.lignes, 0).ht > 0) && "montant",
    vide(b.prestation) && "date de la prestation",
    (!b.echeance || b.echeance < aujourdhui) && "échéance",
  ].filter((v): v is string => !!v);
}

/** Même calcul que la base (arrondi au centime, ligne par ligne). */
export function montants(lignes: readonly { qty: number; unit: number }[], taux: number): { ht: number; tva: number; ttc: number } {
  const ht = cents(lignes.reduce((s, l) => s + cents(l.qty * l.unit), 0));
  const tva = cents((ht * taux) / 100);
  return { ht, tva, ttc: cents(ht + tva) };
}
export const tauxTva = (r: Regime | undefined): number => (r === "assujetti" ? 20 : 0);

// ── Suivi ───────────────────────────────────────────────────────────────────
export type Etat = "a-envoyer" | "attendue" | "retard" | "payee" | "annulee";
export const ETAT_LABEL: Record<Etat, string> = { "a-envoyer": "À envoyer", attendue: "Envoyée", retard: "En retard", payee: "Payée", annulee: "Annulée" };

export function etatFacture(f: FactureCreateur, avoirs: ReadonlySet<string>, aujourdhui: string): Etat {
  if (avoirs.has(f.id)) return "annulee";
  if (f.payee_le) return "payee";
  if (!f.envoyee_at) return "a-envoyer";
  return f.echeance < aujourdhui ? "retard" : "attendue";
}
/** Factures annulées par un avoir. */
export const annulees = (l: readonly FactureCreateur[]): Set<string> => new Set(l.flatMap((x) => (x.type === "avoir" && x.facture_id ? [x.facture_id] : [])));

/** La facture active d'une collab (jamais une annulée). */
export function factureActive(l: readonly FactureCreateur[], collabId: string): FactureCreateur | null {
  const ko = annulees(l);
  return l.find((f) => f.type === "facture" && f.collab_id === collabId && !ko.has(f.id)) ?? null;
}

// ── PDF ─────────────────────────────────────────────────────────────────────
const AGENCE: Issuer = { name: "TTP Creators", legalForm: "", address: "", siret: "", ape: "", rcs: "", vat: "", email: "", phone: "" };

/** Le document : tout vient du contenu figé à l'émission, il ne change plus. */
export function factureCreateurHTML(f: Pick<FactureCreateur, "type" | "ref" | "creator" | "date_emission" | "echeance" | "ht" | "tva" | "ttc" | "contenu">): string {
  const c = f.contenu;
  const items: LineItem[] = c.lignes.map((l, i) => ({ id: String(i), ...l }));
  const totals: Totals = { ht: f.ht, tva: f.tva, ttc: f.ttc, commission: 0, reversal: 0 };
  const details: Details = {
    clientName: c.client.nom, clientEmail: c.client.email, clientAddress: c.client.adresse, clientSiret: c.client.siret, clientVat: c.client.tva,
    tpoRef: "", issueDate: f.date_emission, dueDate: f.echeance, serviceDate: c.prestation, items,
    franchise: !c.taux_tva, vatRate: c.taux_tva, commissionRate: 0, bankId: "", notes: "",
  };
  return invoiceHTML({
    issuer: { ...AGENCE, name: c.emetteur.nom?.trim() || AGENCE.name, siret: c.emetteur.siret ?? "" },
    bank: { id: "", label: "", holder: c.banque.titulaire, bank: "", iban: ibanLisible(c.banque.iban), bic: c.banque.bic },
    details, ref: f.ref, brand: c.marque, creator: f.creator, totals,
    vendeur: {
      nom: nomVendeur(c.vendeur),
      lignes: [c.vendeur.mentions, c.vendeur.adresse, ligneSiret(c.vendeur.siren), c.vendeur.numero_tva ? `TVA ${c.vendeur.numero_tva}` : ""].filter(Boolean),
    },
    ...(f.type === "avoir" ? { avoir: { date: f.date_emission, motif: c.motif ?? "", factureRef: c.facture_ref ?? "", factureDate: c.facture_date ?? "" } } : {}),
  });
}

/** Un entrepreneur individuel écrit « EI » avec son nom (art. R526-27 du Code de commerce). */
export const nomVendeur = (v: { nom: string; societe: boolean }): string => (v.societe ? v.nom : nomAvecEI(v.nom, "micro-entreprise"));

/** Aperçu avant l'émission : même document, sans numéro. */
export function apercuHTML(b: Brouillon, infos: InfosFacturation, fiche: { name: string; address?: string | null; siren?: string | null }, o: { marque: string; emetteur: { nom?: string; siret?: string }; aujourdhui: string }): string {
  const taux = tauxTva(infos.regime_tva);
  return factureCreateurHTML({
    type: "facture", ref: "", creator: fiche.name, date_emission: o.aujourdhui, echeance: b.echeance, ...montants(b.lignes, taux),
    contenu: {
      marque: o.marque, prestation: b.prestation, taux_tva: taux, client: b.client, lignes: b.lignes, emetteur: o.emetteur,
      vendeur: { nom: infos.nom, societe: infos.societe, mentions: infos.mentions, adresse: String(fiche.address ?? "").trim(), siren: String(fiche.siren ?? "").replace(/\D/g, ""), numero_tva: infos.numero_tva },
      banque: { titulaire: infos.titulaire, iban: infos.iban, bic: infos.bic },
    },
  });
}

/** Mail à la marque, à relire. */
export function mailFacture(f: Pick<FactureCreateur, "ref" | "contenu">, o: { montant: string; echeance: string }): { subject: string; body: string } {
  const qui = f.contenu.vendeur.nom;
  return {
    subject: `Facture ${f.ref} · ${qui}`,
    body: ["Bonjour,", "", `Voici la facture ${f.ref} de ${qui} : ${o.montant}, à régler avant le ${o.echeance}.`, `Le règlement se fait directement sur le compte de ${qui}, indiqué sur la facture.`, "", "Merci,", f.contenu.emetteur.nom?.trim() || "TTP Creators"].join("\n"),
  };
}

/** SIRET du client absent ou illisible : à signaler, sans bloquer (marque étrangère). */
export const siretDouteux = (siret: string): boolean => !sirenDe(siret);

// ── Préremplir ──────────────────────────────────────────────────────────────
type FactureAgence = { id: string; ref?: string | null; party?: string | null; status?: string | null; collab_id?: string | null };
type DetailClient = Partial<Pick<Details, "clientName" | "clientAddress" | "clientSiret" | "clientVat" | "clientEmail" | "kind">>;
const pli = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/** La marque a déjà une facture de l'agence pour cette collab : ne pas la facturer deux fois. */
export function dejaFactureeParAgence(collabId: string, invoices: readonly FactureAgence[], details: Record<string, DetailClient | undefined>): FactureAgence | null {
  return invoices.find((i) => i.collab_id === collabId && i.status !== "annulee" && details[i.id]?.kind !== "commission") ?? null;
}

/** Coordonnées de la marque, reprises de sa dernière facture (créateur, puis agence). Vide si inconnue. */
export function clientConnu(marque: string, factures: readonly FactureCreateur[], invoices: readonly FactureAgence[], details: Record<string, DetailClient | undefined>): Client {
  const m = pli(marque);
  const f = m ? factures.find((x) => x.type === "facture" && pli(x.contenu.marque) === m) : undefined;
  if (f) return f.contenu.client;
  for (const i of m ? [...invoices].reverse() : []) {
    const d = details[i.id];
    if (!d?.clientAddress?.trim() || d.kind === "commission" || pli(String(i.party ?? "").split("×")[0]) !== m) continue;
    return { nom: d.clientName?.trim() || marque, adresse: d.clientAddress, siret: d.clientSiret ?? "", tva: d.clientVat ?? "", email: d.clientEmail ?? "" };
  }
  return { nom: marque, adresse: "", siret: "", tva: "", email: "" };
}
