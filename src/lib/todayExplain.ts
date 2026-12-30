/*
 * Aujourd'hui : explication de chaque ligne dans le panneau de droite (demande de Marc,
 * 2026-10-23 : « que Gianni ou moi on comprenne de quoi on parle »). Deux phrases courtes :
 * ce que ça veut dire, puis quoi faire. Logique PURE, testée par todayExplain.test.ts.
 */

import { fmtDay } from "./dates";
import { formatEuro } from "./money";

export type Explain = { meaning: string; action: string };

/** Prénom lisible (« ROMANE LEFORT » → « Romane »). */
function first(name: string | null | undefined): string {
  const w = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : "";
}

/**
 * Collab qui n'avance plus : quoi faire pour passer à l'étape suivante (étape courante 1 à 10).
 * {c} = prénom du créateur, {m} = marque.
 */
const NEXT_STEP: Record<number, string> = {
  1: "Tout le monde a signé ? Envoie le brief à {c}, puis passe à « Brief transmis ».",
  2: "Demande son idée à {c}. Quand {m} dit oui, passe à « Concept validé ».",
  3: "Fixe la date avec {c}. Quand c'est tourné, passe à « Tournage ».",
  4: "Envoie la vidéo de {c} à {m}, puis passe à « Validation marque ».",
  5: "Relance {m} pour avoir son accord. Une fois en ligne, passe à « Publication ».",
  6: "7 jours après le post, note les chiffres, puis passe à « Statistiques à sept jours ».",
  7: "Envoie la facture à {m}, puis passe à « Facture envoyée ».",
  8: "{m} a payé ? Passe à « Paiement marque reçu ». Sinon, relance.",
  9: "Verse sa part à {c} dans Reversements, puis passe à « Créateur payé ».",
  10: "Envoie le bilan à {m} et propose une suite, puis passe à « Bilan et renouvellement ».",
};

export function explainCollab(c: { brand: string | null; creator: string | null; step: number; stepLabel: string; staleDays: number }): Explain {
  const name = first(c.creator) || "le créateur";
  const brand = (c.brand ?? "").trim() || "la marque";
  const action = (NEXT_STEP[c.step] ?? "Ouvre la collab et mets l'étape à jour.")
    .replace(/\{c\}/g, name)
    .replace(/\{m\}/g, brand);
  return {
    meaning: `Bloquée à « ${c.stepLabel} » depuis ${c.staleDays} jours.`,
    action,
  };
}

type ItemLike = {
  kind: string;
  lateDays?: number | null;
  daysLeft?: number;
  invoice?: { party?: string | null; creator?: string | null } | null;
  contract?: { creator: string; end: string } | null;
  collab?: { brand: string | null; creator: string | null; step: number; stepLabel: string; staleDays: number } | null;
  brief?: { brand?: string | null; creator?: string | null } | null;
  publication?: { brand: string | null; creator: string | null; step: number } | null;
  staleCreators?: string[];
  unread?: number;
  marque?: { raison: "devis" | "sequence" | "immobile"; brand: string; jours: number; email: string; sansReponse?: number } | null;
  declaration?: { title: string; deadline: string | null; ca: number; amount: number } | null;
  /** Point prévu avec un créateur (journal d'accompagnement). */
  creatorName?: string;
};

/** Explication d'une ligne d'Aujourd'hui, ou null si la ligne parle d'elle-même (tâche, rendez-vous). */
export function explainItem(it: ItemLike): Explain | null {
  if (it.collab) return explainCollab(it.collab);
  // « Nike x Sarah » (libellé de facture) → « Nike ».
  const brand = (it.invoice?.party ?? it.brief?.brand ?? "").split(/\s+[x×]\s+/i)[0].trim() || "la marque";
  switch (it.kind) {
    case "relance":
      return {
        meaning: `${brand} n'a pas payé cette facture : l'échéance est dépassée${it.lateDays ? ` de ${it.lateDays} jour${it.lateDays > 1 ? "s" : ""}` : ""}.`,
        action: "Envoie la relance ci-dessous. Déjà payé ? Touche « Payée ».",
      };
    case "echeance":
      return {
        meaning: `${brand} doit bientôt payer. Pas encore en retard.`,
        action: "Rien d'urgent. Tu peux envoyer un petit rappel.",
      };
    case "contrat": {
      const name = first(it.contract?.creator) || "ce créateur";
      return {
        meaning: `Le contrat de représentation de ${name} se termine bientôt.`,
        action: `Vois avec ${name} si vous continuez, puis prépare le nouveau contrat.`,
      };
    }
    case "stats":
      return {
        meaning: "Il manque leurs chiffres de ce mois-ci.",
        action: "Demande-leur, ou ajoute-les sur leur fiche.",
      };
    case "brief": {
      const name = first(it.brief?.creator) || "le créateur";
      return {
        meaning: `Le brief de ${brand} pour ${name} arrive à échéance.`,
        action: `Vérifie que ${name} sera prêt à temps.`,
      };
    }
    case "marque": {
      const m = it.marque;
      if (!m) return null;
      if (m.raison === "devis") return { meaning: `${m.brand || "La marque"} a ton devis depuis ${m.jours} jours et n'a pas répondu.`, action: "Touche « Préparer la relance » : le mail est prêt à relire." };
      if (m.raison === "sequence") return { meaning: `${m.brand || "Cette marque"} n'a pas répondu à ton premier mail.`, action: "Ouvre À contacter, en haut « Séquences du jour », et prépare la relance." };
      if ((m.sansReponse ?? 0) >= 3)
        return { meaning: `${m.sansReponse} mails sont partis chez ${m.brand || "cette marque"} sans réponse. Mieux vaut s'arrêter là.`, action: "Classe-la en perdue. Tu pourras la reprendre. Ou choisis « Plus tard »." };
      return { meaning: `Rien n'a bougé avec ${m.brand || "cette marque"} depuis ${m.jours} jours.`, action: m.email ? "Écris-lui un mot court. Si c'est perdu, touche « Classer »." : "Ajoute son mail pour lui écrire. C'est perdu ? Range-la dans « Perdue »." };
    }
    case "publication": {
      const p = it.publication;
      const name = first(p?.creator) || "le créateur";
      const quand = (it.daysLeft ?? 0) < 0 ? "aurait dû publier" : (it.daysLeft ?? 0) === 0 ? "publie aujourd'hui" : (it.daysLeft ?? 0) === 1 ? "publie demain" : "publie bientôt";
      return {
        meaning: `${name.charAt(0).toUpperCase()}${name.slice(1)} ${quand} pour ${p?.brand?.trim() || "la marque"}.`,
        action: (p?.step ?? 0) >= 5 ? "Une fois en ligne, passe la collab à « Publication »." : "Fais valider le contenu par la marque avant cette date, ou change la date.",
      };
    }
    case "tempsfort":
      return {
        meaning: "Les marques choisissent leurs créateurs 6 à 8 semaines avant.",
        action: "Regarde les pistes de ton assistant, et ajoute les marques auxquelles tu penses.",
      };
    case "mails":
      return {
        meaning: "Des mails non lus attendent dans les boîtes de l'agence.",
        action: "Ouvre Mails et traite-les.",
      };
    case "declaration": {
      const d = it.declaration;
      if (!d) return null;
      const date = d.deadline ? fmtDay(d.deadline) : "";
      if ((it.daysLeft ?? 0) < 0) {
        return {
          meaning: `La date limite de la ${d.title} (${date}) est passée. Garde ${formatEuro(d.amount)} de côté pour les cotisations.`,
          action: "Déjà fait ? Touche « C'est déclaré ». Sinon, déclare et paie vite sur le site de l'URSSAF.",
        };
      }
      return {
        meaning: `Avant le ${date} : déclare ${formatEuro(d.ca)} à l'URSSAF et paie ${formatEuro(d.amount)}.`,
        action: "Fais-le sur le site de l'URSSAF, puis touche « C'est déclaré ».",
      };
    }
    case "point": {
      const name = first(it.creatorName) || "ce créateur";
      const tard = it.lateDays ?? 0;
      return {
        meaning: tard > 0
          ? `Le point prévu avec ${name} était il y a ${tard} jour${tard > 1 ? "s" : ""}.`
          : `Tu fais le point avec ${name} aujourd'hui.`,
        action: "Appelle, puis note l'échange sur sa fiche. Reporté ? Change la date.",
      };
    }
    default:
      return null;
  }
}
