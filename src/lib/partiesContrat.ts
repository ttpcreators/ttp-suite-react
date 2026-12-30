import type { Agence } from "../../supabase/functions/_shared/contractSettings.ts";

/*
 * Les parties d'un contrat Marque × Créateur ou UGC, avec leurs coordonnées. Au-delà de 1 000 € HT par an
 * avec la même marque, cadeaux compris, la loi du 9 juin 2023 demande au contrat l'identité de chacun, son
 * adresse, son mail et son pays de résidence fiscale, au risque qu'il soit annulé. L'app reprend ce qu'elle
 * sait déjà, on corrige à la main, et c'est gardé avec le contrat (`form.coords`).
 * Fonctions pures, testées par partiesContrat.test.ts.
 */

export type CoordCle = "marqueSociete" | "marqueSiren" | "marqueAdresse" | "marqueMail" | "marquePays" | "marqueSignataire" | "ctAdresse" | "ctMail" | "ctPays" | "ctSiret";
export type Coords = Partial<Record<CoordCle, string>>;
/** `requis` : demandé par la loi, dit avant de signer s'il manque. */
export type ChampCoord = { key: CoordCle; label: string; ex?: string; large?: boolean; clavier?: "email" | "numeric"; requis?: string; aide?: string };

const PAYS = "pays de résidence fiscale";
export const COORDS_MARQUE: readonly ChampCoord[] = [
  { key: "marqueSociete", label: "Société", ex: "ex Maison Alba SAS" },
  { key: "marqueSiren", label: "SIREN", ex: "ex 123 456 789", clavier: "numeric" },
  { key: "marqueAdresse", label: "Adresse", large: true, requis: "adresse" },
  { key: "marqueMail", label: "Mail", clavier: "email", requis: "mail" },
  { key: "marquePays", label: "Pays de résidence fiscale", ex: "ex France", requis: PAYS },
  { key: "marqueSignataire", label: "Représentée par", ex: "ex Camille Martin, directrice marketing", large: true },
];
export const COORDS_CREATEUR: readonly ChampCoord[] = [
  { key: "ctAdresse", label: "Adresse", large: true, requis: "adresse", aide: "La marque la verra. Tu peux mettre celle de l'agence." },
  { key: "ctMail", label: "Mail", clavier: "email", requis: "mail" },
  { key: "ctPays", label: "Pays de résidence fiscale", ex: "ex France", requis: PAYS },
  { key: "ctSiret", label: "SIRET", clavier: "numeric" },
];
const DE_LA_MARQUE = COORDS_MARQUE.map((f) => f.key);
const DU_CREATEUR = COORDS_CREATEUR.map((f) => f.key);

const lire = (c: Coords | null | undefined, k: CoordCle): string => (typeof c?.[k] === "string" ? c[k].replace(/\s+/g, " ").trim() : "");
/** Un nom comparé sans accents ni majuscules. */
export const cleNom = (s: unknown): string => (typeof s === "string" ? s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim() : "");

/** Seulement ce qui est rempli ; undefined s'il n'y a rien (un ancien contrat garde alors sa phrase). */
export function coordsPropres(c: Coords | null | undefined): Coords | undefined {
  const l = [...DE_LA_MARQUE, ...DU_CREATEUR].flatMap((k) => (lire(c, k) ? [[k, lire(c, k)] as const] : []));
  return l.length ? Object.fromEntries(l) : undefined;
}

/** « 123456789 » → « SIREN 123 456 789 » ; un numéro étranger, ou un statut, reste tel quel. */
function immatriculation(v: string): string {
  const n = v.replace(/^siren?t?\s*:?\s*/i, "").replace(/[\s.]/g, "");
  if (/^\d{14}$/.test(n)) return `SIRET ${n.replace(/^(\d{3})(\d{3})(\d{3})/, "$1 $2 $3 ")}`;
  if (/^\d{9}$/.test(n)) return `SIREN ${n.replace(/^(\d{3})(\d{3})/, "$1 $2 ")}`;
  return v;
}

/** Les parties du contrat, un paragraphe chacune. Sans coordonnées : la phrase courte des anciens contrats. */
export function phraseParties(o: { ugc: boolean; marque: string; createur: string; coords?: Coords; agence: Agence }): string {
  const { ugc, createur, agence: ag } = o;
  const c = coordsPropres(o.coords);
  if (!c)
    return ugc
      ? `Entre ${o.marque || "[Client]"} (le Client) et ${createur} (Créateur UGC), via ${ag.nomCommercial}.`
      : `Entre ${o.marque || "[Annonceur]"} (l'Annonceur) et ${createur}, représenté(e) par ${ag.nomCommercial} (l'Agent).`;
  const v = (k: CoordCle) => lire(c, k);
  const suite = (...l: string[]) => l.filter(Boolean).join(", ");
  const pays = (p: string) => (p ? `résidence fiscale : ${p}` : "");
  const marque = o.marque.trim() || (ugc ? "[Client]" : "[Annonceur]");
  const societe = v("marqueSociete") && cleNom(v("marqueSociete")) !== cleNom(marque) ? `${v("marqueSociete")} (marque ${marque})` : marque;
  const signataire = v("marqueSignataire") ? `représentée par ${v("marqueSignataire")}` : "";
  return [
    `Entre ${suite(societe, immatriculation(v("marqueSiren")), v("marqueAdresse"), v("marqueMail"), pays(v("marquePays")), signataire)}, ci-après « ${ugc ? "le Client" : "l'Annonceur"} »,`,
    `${suite(createur, immatriculation(v("ctSiret")), v("ctAdresse"), v("ctMail"), pays(v("ctPays")))}, ci-après « ${ugc ? "le Créateur UGC" : "le Créateur"} »,`,
    `et ${suite(ag.entrepreneur.trim() ? `${ag.entrepreneur.trim()}, entrepreneur individuel sous le nom ${ag.nomCommercial}` : ag.nomCommercial, immatriculation(ag.siret), ag.adresse.trim(), (ag.emailPartenariats || ag.email).trim(), pays("France"))}, agent du Créateur, ci-après « l'Agent ».`,
  ].join("\n\n");
}

/** Ce que la loi demande et qui manque, par personne : « Maison Alba : adresse, mail ». */
export function manquesParties(o: { marque: string; createur: string; coords?: Coords; agence: Agence }): string[] {
  const de = (qui: string, champs: readonly ChampCoord[]) => {
    const m = champs.filter((f) => f.requis && !lire(o.coords, f.key)).map((f) => f.requis);
    return m.length ? [`${qui} : ${m.join(", ")}`] : [];
  };
  return [
    ...de(o.marque.trim() || "La marque", COORDS_MARQUE),
    ...de(o.createur, COORDS_CREATEUR),
    ...(o.agence.adresse.trim() ? [] : [`${o.agence.nomCommercial} : adresse (Contrats › Modèles)`]),
  ];
}

// ── Ce que l'app sait déjà ──

/** Contrats et factures tels que rangés (blob), fiches des créateurs, contacts. Factures : fondateurs seulement. */
export type SourcesCoords = {
  contrats: unknown;
  representations: unknown;
  factures: unknown;
  createurs: readonly { name: string; address: string | null; siren: string | null; email_pro: string | null }[];
  contacts: readonly { brand?: string | null; email?: string | null; creator?: string | null }[];
};
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const liste = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const txt = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const garder = (c: Coords, cles: readonly CoordCle[]): Coords => Object.fromEntries(cles.flatMap((k) => (lire(c, k) ? [[k, lire(c, k)]] : [])));

/**
 * Les coordonnées connues de cette marque et de ce créateur : leur dernier contrat d'abord, puis la dernière
 * facture à la marque et Contacts, ou le contrat de représentation et la fiche du créateur.
 */
export function coordsConnues(s: SourcesCoords, createur: string, marque: string): Coords {
  const contrats = liste(s.contrats).sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  const coordsDe = (e: Obj) => obj(obj(e.form).coords) as Coords;
  const m = cleNom(marque);
  const memeMarque = (v: unknown) => !!m && (cleNom(v) === m || cleNom(v).startsWith(`${m} `));

  let cote: Coords = {};
  if (m) {
    const avant = contrats.filter((e) => cleNom(e.brand) === m).map((e) => garder(coordsDe(e), DE_LA_MARQUE)).find((c) => Object.keys(c).length);
    const facture = Object.values(obj(s.factures)).map(obj).filter((d) => d.kind !== "commission" && memeMarque(d.clientName) && txt(d.clientAddress)).sort((a, b) => txt(b.issueDate).localeCompare(txt(a.issueDate)))[0];
    const contact = s.contacts.filter((c) => cleNom(c.brand) === m && /@/.test(c.email ?? "")).sort((a, b) => Number(!!a.creator) - Number(!!b.creator))[0];
    const siret = txt(facture?.clientSiret).replace(/\s/g, "");
    cote = {
      ...garder({ marqueMail: txt(contact?.email) }, DE_LA_MARQUE),
      ...garder({ marqueSociete: txt(facture?.clientName), marqueSiren: /^\d{14}$/.test(siret) ? siret.slice(0, 9) : txt(facture?.clientSiret), marqueAdresse: txt(facture?.clientAddress), ...(contact ? {} : { marqueMail: txt(facture?.clientEmail) }) }, DE_LA_MARQUE),
      ...avant,
    };
  }

  const fiche = s.createurs.find((c) => c.name === createur);
  const repr = liste(s.representations).filter((e) => e.creator === createur).map((e) => obj(e.config))[0] ?? {};
  const dernier = contrats.filter((e) => e.ctName === createur).map((e) => garder(coordsDe(e), DU_CREATEUR)).find((c) => Object.keys(c).length);
  return {
    ...cote,
    ...garder({ ctPays: txt(repr.talentPays), ctAdresse: txt(repr.talentAdresse), ctSiret: txt(repr.talentSiret), ctMail: txt(repr.talentEmailPro) }, DU_CREATEUR),
    ...garder({ ctAdresse: txt(fiche?.address), ctSiret: txt(fiche?.siren), ctMail: txt(fiche?.email_pro) }, DU_CREATEUR),
    ...dernier,
  };
}

// ── Ce qui est tapé dans le formulaire ──

/** Un champ vidé à la main reste vide : il ne se remplit pas de nouveau tout seul. */
const filtrer = (c: Coords, cles: readonly CoordCle[]): Coords => Object.fromEntries(cles.flatMap((k) => (typeof c[k] === "string" ? [[k, c[k]]] : [])));
/** Tapé à la main, et pour qui : changer de marque n'emporte pas l'adresse de la précédente. */
export type Tapees = { marque: string; createur: string; v: Coords };
export const tapeesPour = (t: Tapees, createur: string, marque: string): Coords => ({
  ...(t.marque === cleNom(marque) ? filtrer(t.v, DE_LA_MARQUE) : {}),
  ...(t.createur === createur ? filtrer(t.v, DU_CREATEUR) : {}),
});
