import type { ViewId } from "./nav";

/**
 * Synonymes pour retrouver une page même sans taper son nom exact. Partagés par la
 * recherche globale (téléphone) et la palette ⌘K.
 */
export const PAGE_ALIASES: Partial<Record<ViewId, string[]>> = {
  aujourdhui: ["aujourd'hui", "journee", "a traiter", "today", "inbox zero", "accueil", "dashboard", "tableau de bord", "apercu"],
  reversements: ["paie", "paiement", "reverser", "reversement", "salaire createur"],
  compta: ["comptabilite", "urssaf", "tva", "compte pro", "banque", "cotisations", "chiffre d'affaires"],
  relances: ["impaye", "retard", "relancer", "relance facture"],
  facturation: ["facture", "devis"],
  planning: ["agenda", "calendrier", "rendez-vous", "rdv", "créneaux", "disponibilités", "visio", "réservation", "posts instagram", "programmer un post", "publier"],
  mediakit: ["media kit", "kit"],
  contrats: ["contrat"],
  pagesvente: ["page de vente", "proposition", "offre", "lien marque", "formules"],
  prospection: ["prospect", "deal", "pipeline"],
  whatsapp: ["a contacter", "prospection", "relancer une marque", "whatsapp"],
  pricing: ["prix", "tarif", "tarifs", "devis", "cpm", "pricing", "combien facturer"],
  suivi: ["evolution", "suivi engagement", "courbe abonnes"],
  mails: ["mail", "email", "boite mail", "gmail"],
  templates: ["modele", "modeles", "template"],
  echeances: ["echeance", "echeances", "expiration", "renouvellement contrat", "fin de contrat"],
  exclusivites: ["exclu", "exclusivite", "exclusivites", "non concurrence", "concurrent", "clause"],
  diagnostique: ["diagnostic", "bug", "panne"],
  base: ["base", "base createurs", "base de createurs", "kolsquare", "annuaire", "liste pour une marque", "selection", "shortlist"],
  sourcing: ["sourcing", "radar", "trouver", "recruter", "marques instagram", "concurrents", "agences concurrentes", "veille"],
  messages: ["dm", "messages", "messagerie", "inbox", "instagram"],
  roster: ["createurs", "talents"],
  objectifs: ["objectif", "goal"],
  stats: ["statistiques", "analytics"],
  debrief: ["bilan", "rapport"],
  appels: ["appel", "call", "téléphone", "visio"],
  envois: ["suivi des documents", "reçu", "ouvert", "lien envoyé", "confirmation", "media kit ouvert", "ouvertures"],
  acces: ["mot de passe", "identifiants", "login"],
  agent: ["alfred", "agents", "ia", "assistant"],
  corbeille: ["poubelle", "supprime"],
};

/** Minuscules sans accents (comparaisons de recherche). */
export const normSearch = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
