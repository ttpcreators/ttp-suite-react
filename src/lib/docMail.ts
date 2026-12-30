/**
 * « Envoyer au client » d'une facture ou d'un devis (page Facturation) : destinataire,
 * objet et texte du mail préparé dans le rédacteur de l'app, PDF déjà joint.
 * Logique pure, testée dans `docMail.test.ts` ; la recherche dans Contacts est dans
 * `docMailDb.ts`.
 */

const EMAIL_RE = /^[^@\s<>,;"]+@[^@\s<>,;"]+\.[^@\s<>,;"]+$/;

export const isEmail = (v: unknown): boolean => EMAIL_RE.test(String(v ?? "").trim());

/** Première adresse valide d'un champ (« a@b.fr, c@d.fr » ou « Nom <a@b.fr> »), en minuscules. */
export function firstEmail(raw: unknown): string {
  for (const part of String(raw ?? "").split(/[,;\s<>]+/)) {
    const v = part.trim().toLowerCase();
    if (isEmail(v)) return v;
  }
  return "";
}

/** Adresse d'une fiche de Contacts : la plus récemment contactée d'abord (lignes déjà triées). */
export function pickContactEmail(rows: { email?: string | null }[] | null | undefined): string {
  for (const r of rows ?? []) {
    const e = firstEmail(r.email);
    if (e) return e;
  }
  return "";
}

/** Noms de marque à chercher dans Contacts : la marque, puis le nom du client s'il diffère. */
export function brandNames(...names: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of names) {
    const v = String(n ?? "").trim();
    if (!v || v === "—" || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out;
}

/** Échappe `%`, `_` et `\` pour un `ilike` qui cherche le nom exact (sans majuscules). */
export const likeExact = (s: string): string => s.trim().replace(/[\\%_]/g, (m) => `\\${m}`);

export type DocMailInput = {
  kind: "facture" | "devis" | "avoir";
  /** Avoir : numéro de la facture annulée. */
  factureRef?: string;
  /** Facture d'acompte : le mail le dit, comme le document. */
  acompte?: boolean;
  ref: string;
  issuerName: string;
  /** Montant déjà mis en forme comme dans le document (« 1 273,00 € », « 900,00 € HT »). */
  amount: string;
  /** Échéance (facture) ou fin de validité (devis), au format du document (« 30/12/2026 »). */
  date: string;
  /** Devis : relance « J+2 », « J+5 » ou « J+10 » (texte de relance au lieu de l'envoi). */
  relance?: string;
  /** Devis relancé : jour de l'envoi, au format du document. */
  sentOn?: string;
};

/** Objet et texte du mail (même texte que l'ancien envoi par l'app mail de l'appareil). */
export function docMailText(o: DocMailInput): { subject: string; body: string } {
  const issuer = o.issuerName.trim() || "TTP Creators";
  if (o.kind === "devis" && o.relance) {
    // Relances du closing (stratégie du 20/11/2026) : J+2 douce, J+5 avec la date limite, J+10 dernière.
    const envoi = o.sentOn ? ` envoyé le ${o.sentOn}` : "";
    const corps =
      o.relance === "J+2"
        ? [`Vous avez pu regarder notre devis ${o.ref}${envoi} (${o.amount}) ?`, "Si quelque chose coince, dites-le-moi et je l'ajuste."]
        : o.relance === "J+5"
          ? [`Pour notre devis ${o.ref} (${o.amount}) : pour tenir vos dates, j'ai besoin de votre accord avant le ${o.date}.`, "Après, je ne peux plus bloquer le planning du créateur. On valide ?"]
          : [`Dernier rappel pour notre devis ${o.ref} (${o.amount}), valable jusqu'au ${o.date}.`, "Sans réponse d'ici là, je libère le créneau du créateur. Si le projet est décalé, dites-le-moi, on en reparlera au bon moment."];
    return {
      subject: `Relance · Devis ${o.ref} · ${issuer}`,
      body: ["Bonjour,", "", ...corps, "", "Merci,", issuer].join("\n"),
    };
  }
  if (o.kind === "avoir") {
    return {
      subject: `Avoir ${o.ref} · ${issuer}`,
      body: ["Bonjour,", "", `Voici l'avoir ${o.ref} de ${o.amount}, qui annule la facture ${o.factureRef ?? ""}.`, "Vous n'avez rien à régler pour cette facture.", "", "Merci,", issuer].join("\n"),
    };
  }
  if (o.kind === "devis") {
    return {
      subject: `Devis ${o.ref} · ${issuer}`,
      body: [
        "Bonjour,",
        "",
        `Voici notre devis ${o.ref} : ${o.amount}, valable jusqu'au ${o.date}.`,
        "Pour l'accepter, renvoyez-le daté et signé avec « Bon pour accord ».",
        "",
        "Merci,",
        issuer,
      ].join("\n"),
    };
  }
  const quoi = o.acompte ? "facture d'acompte" : "facture";
  return {
    subject: `${o.acompte ? "Facture d'acompte" : "Facture"} ${o.ref} · ${issuer}`,
    body: ["Bonjour,", "", `Voici la ${quoi} ${o.ref} : ${o.amount}, à régler avant le ${o.date}.`, "", "Merci,", issuer].join("\n"),
  };
}

/** Clé du brouillon gardé sur l'appareil : un par facture ou par devis. */
export const docMailKey = (kind: "facture" | "devis" | "avoir", id: string): string => `${kind}:${id}`;

/** Clé complète du brouillon dans la fenêtre « Nouveau mail » (préfixe `contact:` des mails pré-remplis). */
export const docDraftKey = (kind: "facture" | "devis", id: string): string => `contact:${docMailKey(kind, id)}`;

/** Document d'une clé de brouillon (`contact:devis:<id>`), null pour tout autre mail. */
export function docFromDraftKey(key: string | null | undefined): { kind: "facture" | "devis"; id: string } | null {
  const m = /^contact:(facture|devis):(.+)$/.exec(String(key ?? ""));
  return m ? { kind: m[1] as "facture" | "devis", id: m[2] } : null;
}

/**
 * Pièce jointe qu'on peut ouvrir pour la relire : un PDF seulement. Un autre fichier (HTML,
 * SVG) ouvert depuis l'app tournerait dans son origine, avec la session de l'utilisateur.
 */
export const isPdfAttachment = (f: { mimeType?: string | null }): boolean => String(f.mimeType ?? "").trim().toLowerCase() === "application/pdf";
