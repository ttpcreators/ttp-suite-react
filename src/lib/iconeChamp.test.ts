import { describe, expect, it } from "vitest";
import { iconeChamp } from "./iconeChamp";

const attendu = (paires: Record<string, string>) => {
  for (const [titre, icone] of Object.entries(paires)) expect([titre, iconeChamp(titre)]).toEqual([titre, icone]);
};

describe("l'icône à côté du titre d'un champ", () => {
  it("« Mes informations » : chaque titre a la sienne", () => {
    attendu({
      Ville: "MapPin", Téléphone: "Phone", "Email perso": "Mail", "Email pro": "Mail", Instagram: "Instagram", TikTok: "TikTok",
      Adresse: "House", SIREN: "Building2", Naissance: "Cake", Abonnés: "Users", Engagement: "Heart", Portée: "Megaphone", Statistiques: "BarChart3",
    });
  });

  it("en anglais aussi, comme dans l'espace d'un créateur anglophone", () => {
    attendu({
      City: "MapPin", Phone: "Phone", "Work email": "Mail", Address: "House", "Company number (SIREN)": "Building2", "Date of birth": "Cake",
      Followers: "Users", Reach: "Megaphone", Brand: "Store", "Due date": "CalendarDays", Time: "Clock", Title: "Type", Priority: "Flag", Statistics: "BarChart3",
    });
  });

  it("le sens passe avant le premier mot venu", () => {
    attendu({
      "Adresse e-mail": "Mail", "Email de la marque": "Mail", "Marque / société": "Store", "Contact marque": "User", "Site de la marque (pour son logo)": "Globe",
      "Note (tarif, dispo, remarques…)": "StickyNote", "Durée de cession": "Timer", "Objectifs 90 jours": "Target", "Compte bancaire": "Landmark",
      "Commission (%)": "Percent", "Valable jusqu'au": "CalendarDays", "Valable jusqu’au": "CalendarDays", "Production simple": "Clapperboard", "Produit reçu": "Gift",
      "Titre du nouvel article": "Type", Titulaire: "Landmark", "Créateur : abonnés min": "Users", "La phrase dessous": "AlignLeft",
    });
  });

  it("la fiche d'une tâche : qui, où en est-on, quand", () => {
    attendu({
      Pour: "User", Avec: "User", "À faire par": "User", "Demandée par": "User", "Suivie par": "User", "Qui s'en charge": "User", "Asked by": "User", "Handled by": "User",
      Statut: "CircleDot", Priorité: "Flag", Échéance: "CalendarDays", "Créée le": "Clock", Created: "Clock", "Côté créateur": "Eye", Faite: "CheckCircle2", Collab: "Handshake",
      Notifications: "Bell", "Dernière relance": "Clock", "À proposer": "CalendarDays", Marques: "Store", "Sous-tâches": "ListChecks",
    });
  });

  it("une fiche qu'on lit : chaque ligne a la sienne", () => {
    attendu({
      "Reçu le": "CalendarDays", "Proposée le": "CalendarDays", "Contenu attendu": "Clapperboard", "Valeur estimée": "Euro", "Marque / expéditeur": "Store", Interlocuteur: "User",
      Proposition: "Euro", "Dernier mouvement": "Clock", "Suivi par": "User", Ouvertures: "Eye", Choix: "CheckCircle2", "Question du 21 déc.": "MessageSquare",
      Rythme: "Timer", "Dernier post": "Clapperboard", Agence: "Building2", Partenariats: "Handshake", "Marques citées": "Store", "Lu par TTP": "Eye", "Email (interne)": "Mail",
      Cachet: "Euro", Livrables: "Clapperboard", Budget: "Euro", Objectif: "Target", Détail: "AlignLeft", Deliverables: "Clapperboard", Details: "AlignLeft",
      Collabs: "Handshake", Contrat: "FileText", "Dernier échange": "MessageSquare", "Prochain point": "CalendarDays", Tâches: "ListChecks", "À lui verser": "Euro",
      "Fiche éditoriale": "FileText", "Suivi mensuel": "CalendarDays", "Rapport du mois": "BarChart3", "Contrat signé": "FileSignature", "Fin du contrat": "CalendarDays",
      Commission: "Percent", "Visible dans son espace": "Eye", "Media kit": "ImageIcon", Plateforme: "Smartphone", "Se termine le": "CalendarDays", "Langue de son espace": "Languages",
      "Ajouté par": "User", Origine: "Compass", Catégorie: "Tag",
    });
  });

  it("les titres des filtres", () => {
    attendu({
      Statut: "CircleDot", Phase: "CircleDot", Trier: "ListFilter", Ordre: "ListFilter", "Pour un créateur": "User", "Pour l'agence": "Building2", "Qui s'en charge": "User",
      Priorité: "Flag", "Engagement minimum": "Heart", "Prise de contact": "User",
    });
  });

  it("un titre inconnu garde une icône : un crayon où on écrit, des lignes de texte où on lit", () => {
    expect(iconeChamp("Truc jamais vu")).toBe("PenLine");
    expect(iconeChamp("")).toBe("PenLine");
    expect(iconeChamp("Truc jamais vu", true)).toBe("AlignLeft");
  });
});
