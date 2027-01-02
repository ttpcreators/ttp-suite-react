// ============================================================================
// _shared/mailModels.ts : modèles de mails fournis d'office par l'app (page « Modèles »).
// COPIE de DEFAULT_TEMPLATES (src/lib/mailModels.ts), pour que le connecteur Claude les
// voie : ils ne sont jamais enregistrés en base (seuls les modèles de l'agence le sont,
// clé `customTemplates`). src/lib/mailModelsSync.test.ts vérifie que les deux restent égaux.
// ============================================================================

export const DEFAULT_MAIL_MODELS: { category: string; title: string; body: string }[] = [
  {
    category: "Prospection",
    title: "DM marque à froid",
    body:
      "Bonjour {marque},\n\n" +
      "Je m'occupe des collabs de {créateur} chez TTP Creators. Je pense à vous pour [l'idée en une phrase : un lancement, un temps fort, un format].\n\n" +
      "Je vous envoie son media kit par mail ?\n\n" +
      "Marc",
  },
  {
    category: "Prospection",
    title: "Relance après devis",
    body:
      "Bonjour {marque},\n\n" +
      "Vous avez pu regarder le devis pour {créateur} ?\n\n" +
      "Si le format ou le budget coince, dites-moi ce qui vous irait et je l'ajuste.\n\n" +
      "Marc",
  },
  {
    category: "Négociation",
    title: "Contre-proposition tarif",
    body:
      "Bonjour {marque},\n\n" +
      "Merci pour votre retour. Pour ce format, {créateur} est à [Montant].\n\n" +
      "Si c'est trop pour cette fois, on peut partir sur plus petit : une seule vidéo avec ses stories, ou des vidéos que {créateur} tourne pour vous et que vous publiez vous-même. Dites-moi ce qui vous parle le plus.\n\n" +
      "Marc",
  },
  {
    category: "Suivi",
    title: "Brief validé",
    body:
      "Bonjour {marque},\n\n" +
      "{créateur} valide le brief, on lance la production.\n\n" +
      "Vous aurez les premiers contenus le [Date] pour relecture.\n\n" +
      "Marc",
  },
  {
    category: "Suivi",
    title: "Rappel deadline",
    body:
      "Bonjour {marque},\n\n" +
      "Pour livrer les contenus de {créateur} le [Date], il nous manque encore [élément manquant].\n\n" +
      "Vous pouvez nous l'envoyer d'ici [Date] ?\n\n" +
      "Merci,\nMarc",
  },
  {
    category: "Facturation",
    title: "Envoi de facture",
    body:
      "Bonjour {marque},\n\n" +
      "Voici la facture #[Réf] pour la collab avec {créateur} : [Montant], à régler sous [30] jours.\n\n" +
      "Merci encore pour cette collab !\n\n" +
      "Marc",
  },
  {
    category: "Facturation",
    title: "Relance impayé",
    body:
      "Bonjour {marque},\n\n" +
      "La facture #[Réf] de [Montant] était à régler le [Date], et je ne vois pas encore le paiement.\n\n" +
      "Vous pouvez me dire quand il part ? S'il est déjà fait, oubliez ce mail.\n\n" +
      "Marc",
  },
];
