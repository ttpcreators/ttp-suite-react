import { useEffect, useRef } from "react";

/**
 * Demande d'ouverture d'un formulaire ou d'une fiche dans une autre page : « + »
 * d'Aujourd'hui, « Nouvelle tâche » / « Nouvelle collab » de la palette ⌘K, « Ouvrir »
 * d'une collab bloquée, fil de mail d'une notification (« mail:open », données
 * `{"thread","box"}` en JSON), conversation Instagram (« dm:open », id du fil), « Créer le brief »
 * d'une collab (« brief:new », `{"collabId","brand","creator"}` en JSON), modifier un brief (« brief:open », son id), fiche d'une facture
 * (« facture:open », id de la facture : lien du contrôle sur un brouillon échu), fiche d'une marque
 * (« contacts:marque », son nom), page de vente (« page-vente:open », son id) ou celle d'une négociation
 * (« page-vente:deal », id du prospect : ouverte, ou à créer). On pose l'intention (avec, au besoin, l'id visé), puis on
 * navigue : la page la consomme à son montage, ou tout de suite si elle est déjà montée
 * (onglets gardés en vie). Une intention ne sert qu'une fois.
 */
export type OpenIntent = "todo:new" | "todo:open" | "cs-todo:open" | "collab:new" | "collab:open" | "collab:recap" | "mail:open" | "collabs:tab" | "cs-missions:tab" | "dm:open" | "brief:new" | "brief:open" | "facture:open" | "contacts:chercher" | "contacts:marque" | "proposition:open" | "page-vente:open" | "page-vente:deal"
  // Le « + » de la barre du bas (téléphone) : ouvre le formulaire vide de la page.
  | "todo:qui" | "agents:valider" | "nouvelles:donner" | "mail:new" | "contact:new" | "event:new" | "roster:new"
  // Recherche de l'espace créateur : le mot tapé, à chercher dans sa boîte mail.
  | "cs-mails:chercher"
  // Un rendez-vous précis (widget de l'iPhone) : l'agenda se place sur son jour et ouvre sa fiche.
  | "event:open"
  // Notification touchée : la page montre cet objet (src/lib/viser.ts).
  | "idea:voir" | "brief:voir" | "document:voir" | "gift:voir" | "prospect:voir" | "contact:voir" | "mail:createur" | "envois:open" | "appels:open";

const EVENT = "ttp-intent";
let pending: OpenIntent | null = null;
let pendingData: string | undefined;

export function requestIntent(intent: OpenIntent, data?: string): void {
  pending = intent;
  pendingData = data;
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<OpenIntent>(EVENT, { detail: intent }));
}

/** Exécute `run` (avec l'id éventuel) quand `intent` est demandée (au montage si elle attendait déjà). */
export function useIntent(intent: OpenIntent, run: (data?: string) => void): void {
  const ref = useRef(run);
  ref.current = run;
  useEffect(() => {
    const consume = () => {
      const data = pendingData;
      pending = null;
      pendingData = undefined;
      ref.current(data);
    };
    if (pending === intent) consume();
    const on = (e: Event) => {
      if ((e as CustomEvent<OpenIntent>).detail !== intent || pending !== intent) return;
      consume();
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [intent]);
}
