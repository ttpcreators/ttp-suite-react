import type { PluginListenerHandle } from "@capacitor/core";
import { estAppNative } from "./appNative";
import type { EtatWidgets } from "./widgetsApp";

/**
 * Le pont de l'app iPhone (`ios/App/App/TTPNatif.swift`) : widgets, notifications d'Apple,
 * pastille, barre de menu et vibrations. Sur le site, `natif()` rend null et rien n'est chargé.
 */
export type OuvertureNative = { url: string; action: string };
type Pont = {
  ecrireWidgets(o: { etat: string }): Promise<void>;
  effacerWidgets(): Promise<void>;
  tachesFaites(): Promise<{ ids: string[] }>;
  retirerFaites(o: { ids: string[] }): Promise<void>;
  etatNotifs(): Promise<{ etat: "granted" | "provisional" | "denied" | "default" }>;
  /** `discret` : sans question, iOS les range sans bruit dans le centre de notifications. */
  demanderNotifs(o: { lang: string; discret?: boolean }): Promise<{ etat: "granted" | "denied" }>;
  reglagesNotifs(): Promise<void>;
  jetonNotifs(): Promise<{ jeton: string; milieu: "test" | "prod"; simulateur: boolean }>;
  pastille(o: { nombre: number }): Promise<void>;
  fermerNotifs(o: { debut?: string; tags?: string[] }): Promise<void>;
  barre(o: {
    onglets: { id: string; titre: string; symbole: string | null; icone: string | null; pastille: string | null }[];
    rond?: { titre: string; symbole: string | null; icone: string | null; pastille: string | null; actif: boolean; actions: { id: string; titre: string; symbole: string | null; icone: string | null; photo: string | null }[] };
    actif: string; sombre: boolean; pastille: string;
  }): Promise<void>;
  barreVisible(o: { visible: boolean; anime: boolean }): Promise<void>;
  vibrer(o: { type: string }): Promise<void>;
  apercu(o: { url: string; nom: string }): Promise<{ ouvert: boolean }>;
  /** Un fichier fabriqué par l'app (base64) : visionneuse d'iOS, avec Partager, Enregistrer et Imprimer. */
  fichier(o: { nom: string; contenu: string }): Promise<{ ouvert: boolean }>;
  /** Un document HTML de l'app en PDF A4 (`contrat` : marges et paraphes des contrats ; `plein` : bord à bord, sans numéro de page), même visionneuse. */
  pdf(o: { html: string; nom: string; contrat: boolean; plein: boolean }): Promise<{ ouvert: boolean }>;
  prete(): Promise<void>;
  agenda(o: { titre: string; notes: string; debut: number; fin: number; journee: boolean; lien?: string }): Promise<{ ajoute: boolean }>;
  raccourcis(o: { actions: { id: string; titre: string; symbole: string }[] }): Promise<void>;
  symboles(o: { noms: string[]; cote: number; poids: "regular" | "medium" }): Promise<{ images: Record<string, string> }>;
  /** Le numéro installé (« 1.0 »). `essai` : version posée par câble, qui ne vient pas de l'App Store. */
  version(): Promise<{ version: string; essai: boolean }>;
  /** Un lien dans l'app du réseau (`app` : son adresse propre), dans Safari si elle n'est pas installée. */
  ouvrirLien(o: { lien: string; app?: string }): Promise<{ ouvert: boolean }>;
  /** La page de TTP Suite dans l'App Store. */
  ouvrirAppStore(): Promise<{ ouvert: boolean }>;
  /** Un fichier partagé vers l'app depuis une autre (Mail, Fichiers, WhatsApp), en base64. */
  addListener(e: "document", f: (o: { nom: string; type: string; contenu: string; lourd?: boolean }) => void): Promise<PluginListenerHandle>;
  addListener(e: "ouvrir", f: (o: OuvertureNative) => void): Promise<PluginListenerHandle>;
  /** Une notification arrivée pendant que l'app est ouverte (depuis la 1.1). */
  addListener(e: "recue", f: () => void): Promise<PluginListenerHandle>;
  /** Le doigt tire depuis le bord gauche de l'écran : le retour, suivi par iOS (`useEdgeSwipeBack.ts`). */
  addListener(e: "bord", f: (o: { phase: "debut" | "bouge" | "fin" | "annule"; x: number; y: number; vitesse: number }) => void): Promise<PluginListenerHandle>;
  addListener(e: "onglet" | "action", f: (o: { id: string }) => void): Promise<PluginListenerHandle>;
};

let pont: Promise<{ p: Pont }> | null = null;
/** Le pont est rendu dans un objet : une promesse qui rend un plugin Capacitor appellerait son « then ». */
function charger(): Promise<{ p: Pont }> {
  return (pont ??= import("@capacitor/core").then(({ registerPlugin }) => ({ p: registerPlugin<Pont>("TTPNatif") })));
}

/** Appelle le pont dans l'app iPhone ; null sur le site, ou si l'appel échoue. */
export async function natif<R>(f: (p: Pont) => Promise<R>): Promise<R | null> {
  if (!estAppNative()) return null;
  try {
    return await f((await charger()).p);
  } catch (e) {
    console.warn("Pont iPhone :", e);
    return null;
  }
}

let dernier = "";
/** Écrit l'état des widgets, seulement s'il a changé. */
export async function ecrireWidgets(etat: EtatWidgets): Promise<void> {
  const json = JSON.stringify(etat);
  if (json === dernier) return;
  dernier = json;
  await natif((p) => p.ecrireWidgets({ etat: json }));
}

/** Déconnexion : plus rien du compte sur l'écran d'accueil ni sur l'écran verrouillé. */
export async function effacerWidgets(): Promise<void> {
  dernier = "";
  await natif((p) => p.effacerWidgets());
}
