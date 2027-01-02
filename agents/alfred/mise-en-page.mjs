// La mise en page des messages d'Alfred sur Telegram (demandes de Marc, de novembre 2026 au 2 janvier
// 2027 : « titre en gras, titre en majuscule, les trucs sympas, que ça reste hyper cool »). Alfred écrit
// simplement, sans un emoji ; tout le reste est posé ici, pour que chaque message ait la même allure :
// un titre en capitales et son icône, le texte dessous, une ligne vide entre deux sujets, des cases
// devant les tâches, le @ d'un créateur à toucher. Des fonctions pures : aucun réseau, aucun fichier.
// Testé par tests/mise-en-page.test.ts et tests/telegram.test.ts. Les dernières (habiller) existent
// aussi dans supabase/functions/_shared/miseEnPageTelegram.ts, pour le groupe « TTP Validation » : le
// même test vérifie que les deux rendent la même chose.

/** HTML de Telegram : seuls &, < et > s'échappent. */
export const escapeHtml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Rubriques mises en gras toutes seules en début de ligne. */
export const RUBRIQUE = /^(À L['’]AGENDA|VIGILANCE|URGENT|ARGENT|À VALIDER|DANS L['’]APP|À VÉRIFIER|COUP D['’]AVANCE|TECHNIQUE|CÔTÉ GIANNI|POUR INFO)\b/;
/** « Détail : » seul sur sa ligne : la suite du message se replie. */
export const DETAIL = /^[\s*]*détails?[\s*]*:?[\s*]*$/i;
const PUCE = /^\s*[-•]\s+/;
/** Ce qui prolonge la ligne du dessus : la suite, une citation, une précision en italique, une phrase qui continue. */
const PROLONGE = /^(→|«|\(|\*[^*]|Ensuite\b|Contre :|[a-zà-ÿ])/;
/** Une question posée à Marc : seule sur sa ligne, finit par « ? », pas une citation ni un lien, 160 caractères au plus. */
const QUESTION = /^(?!\s*[«>"(]|.*https?:\/\/)(?=.{4,160}$)(?!.*» *\?$).*\?\s*$/;
export const TITRE_SEUL = /^\*\*[^*]+\*\*\s*:?\s*$/;
/** « Nova : … », « Zoé Test (@zoe.test) : … » : l'affaire en tête de ligne, 34 caractères au plus (un @ compte pour un), jamais une heure (14:30) ni un lien. */
export const AFFAIRE = /^((?:[-•☐]\s+|\p{Extended_Pictographic}\uFE0F?\s+|[1-9]\uFE0F\u20E3\s+)?)((?=[A-ZÀ-Ý0-9@][^:*«»\n.!?])(?:@[\w.]*\w(?!\w)|[^:*«»\n.!?@]){1,34}) : (?=\S)/u;
/** Une ligne de liste déjà marquée : une case à faire, une tâche faite, l'icône d'une heure, ou un numéro. */
const CASE = /^(?:☐|\p{Extended_Pictographic}\uFE0F?|[1-9]\uFE0F\u20E3) /u;
/** « À facturer : 3 collabs », « Il manque : » : la ligne annonce la liste qui suit, elles restent ensemble. */
const ANNONCE = /^\*\*[^*]+\*\* : |:\s*$/;
/** « Jour férié chargé », « Nouveau créateur, appel fait » : une phrase, pas le nom d'une affaire. */
const phrase = (nom) => /(?:^|\s)(?!(?:pour|avec|chez|dans|sans|entre)(?:\s|$))\p{Ll}{4,}/u.test(nom);

// ── Les icônes ───────────────────────────────────────────────────────────────
/**
 * Un repère par rubrique, toujours le même. « tous » : une icône par rubrique (choix de Marc sur image,
 * 17 décembre 2026) ; « sobre » : le point rouge d'une VIGILANCE ou d'un URGENT seulement.
 */
export const STYLE_REPERES = "tous";
const JOUR = /^(?:Aujourd['’]hui|Demain|Après[- ]demain|Ce (?:matin|soir|week[- ]end)|Cet après[- ]midi|(?:Cette|La) semaine|Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche)(?!\p{L})/iu;
const AGENDA = /^(?:À l['’]agenda|Agenda|Calendrier)(?!\p{L})/iu;
const debut = (mots) => new RegExp(`^(?:${mots})(?!\\p{L})`, "iu");
/** « 6 messages », « Un mail » : ce qui est compté, en tête d'un titre. */
const compte = (mots) => new RegExp(`^(?:\\d+|une?|deux|trois|les \\d+) (?:${mots})(?!\\p{L})`, "iu");
/** [ce que dit le titre, son icône, vrai si c'est une rubrique : elle se lit seule sur sa ligne, son texte dessous]. */
export const REPERES = [
  [debut("VIGILANCE|URGENT"), "🔴"],
  [debut("CRISE"), "🚨"],
  [/(?<!\p{L})priorités?(?!\p{L})/iu, "🎯", true],
  [debut("À toi|(?:(?:Reste|Encore) )?à faire"), "👉", true],
  [debut("Argent|Les 5 qui rapportent"), "💰", true],
  [debut("Ce qui avance"), "📈", true],
  [debut("Fait|Réparé|Mise? à jour|Déjà à jour"), "✅", true],
  [debut("Évité"), "🛡️", true],
  [debut("À valider"), "✍️", true],
  [debut("Ta (?:journée en clair|soirée)"), "🌙"],
  [debut("Ta journée"), "📅"],
  [debut("Point du matin|Bonjour"), "☀️"],
  [AGENDA, "📅"],
  [JOUR, "📅", true],
  [debut("(?:Côté |Chez )?Gianni"), "🤝", true],
  [debut("(?:Les |Tes )?créateurs"), "⭐️", true],
  [debut("Dans l['’]app"), "📱", true],
  [debut("À vérifier"), "🔎", true],
  [debut("Coup d['’]avance|Ma proposition|Le conseil"), "💡", true],
  [debut("En retard|Rappel"), "⏰", true],
  [debut("Pour info"), "ℹ️", true],
  [debut("Technique"), "🔧", true],
  [debut("Ce que je t['’]ai fait gagner"), "⏱️", true],
  [debut("Mon score"), "🏅", true],
  [debut("Tes questions"), "❓", true],
  [debut("En deux lignes|L['’]essentiel"), "📝", true],
  [debut("Décidé"), "✅", true],
  [debut("(?:Les |Tes )?chiffres(?: et dates)?"), "📊", true],
  [debut("Contre tes lignes rouges"), "🔴", true],
  [debut("WhatsApp rebranché|De nouveau en ligne"), "🟢", true],
  [debut("À surveiller|À voir|Veille"), "👀"],
  // Le message « L'argent » (argentSuivi.ts) : une ligne par rubrique.
  [debut("Nouveau depuis"), "🆕"],
  [debut("À facturer"), "🧾"],
  [debut("À envoyer"), "📤"],
  [debut("À encaisser"), "💶"],
  [debut("À reverser"), "💸"],
  [debut("À déclarer"), "🏛️"],
  [debut("Trésorerie"), "🏦"],
  [debut("(?:Ton |Ta |Tes )?(?:appels?|calls?|visios?)"), "📞"],
  [/^\d+ .*(?:pas|non) partis?(?!\p{L})/iu, "⚠️"],
  [compte("tâches?"), "📋"],
  [debut("Nouvelles tâches|Tâches|À ranger"), "📋"],
  [debut("Mails"), "✉️"],
  [compte("mails?|réponses?|relances?|brouillons?"), "✉️"],
  [compte("messages?|textes?|WhatsApp|DM"), "💬"],
  [compte("candidatures?|candidats?"), "🙋"],
  [compte("créateurs?|profils?"), "⭐️"],
  [compte("cartes?|validations?|propositions?"), "✍️"],
  [compte("idées?"), "💡"],
];
const repereDe = (nom, reperes = STYLE_REPERES) => (reperes === "tous" ? REPERES : REPERES.slice(0, 1)).find(([re]) => re.test(nom));

/** L'icône d'une heure : une visio, un appel, un tournage, sinon l'horloge à la bonne heure (14 h 30 → 🕝). */
const HEURE = /^(\d{1,2}) ?(?:h|:) ?(\d{2})?$/i;
export function iconeHeure(heure, texte = "") {
  if (/(?<!\p{L})(?:visio|meet|zoom|teams)(?!\p{L})/iu.test(texte)) return "🎥";
  if (/(?<!\p{L})(?:appel|call|téléphone|rappeler|appeler)(?!\p{L})/iu.test(texte)) return "📞";
  if (/(?<!\p{L})(?:tournage|shooting|shoot)(?!\p{L})/iu.test(texte)) return "🎬";
  const m = HEURE.exec(String(heure).trim());
  if (!m) return "🕐";
  const demie = Number(m[2] ?? 0) >= 15 && Number(m[2] ?? 0) < 45;
  const h = (Number(m[1]) + (Number(m[2] ?? 0) >= 45 ? 1 : 0) + 11) % 12;
  return String.fromCodePoint((demie ? 0x1f55c : 0x1f550) + h);
}

// ── Les titres ───────────────────────────────────────────────────────────────
/**
 * Les titres en capitales (demande de Marc, 22 décembre 2026) : une ligne en gras seule. Une question, une phrase
 * entière (finie par un point, ou plus de 60 caractères) et un lien gardent leur écriture ; un @compte, une
 * adresse mail, une durée (« 14 h », « 32 min ») et « 1er » aussi.
 */
export const enCapitales = (t) => String(t).replace(/([\w.+-]*@[\w.-]+|\d+ ?(?:h|min|k€|er)(?!\p{L}))|[\s\S]/gu, (m, garde) => garde ?? m.toUpperCase());
const titreEnCapitales = (l) => {
  const nu = l.replace(/\*\*/g, "").trim();
  return TITRE_SEUL.test(l) && nu.length <= 60 && !/[.!?…]$|https?:|\]\(/.test(nu) ? enCapitales(l).replace(/\s*:?\s*\*\*\s*:?\s*$/, "**") : l;
};

/** « **Argent** : … », « **Argent :** … », « **Fait** · … », « ARGENT : … » → { nom, sep, suite }, et l'icône qu'Alfred a écrite lui même. */
function etiquette(l) {
  const m = /^(\p{Extended_Pictographic}\uFE0F? ?)?\*\*(\p{Extended_Pictographic}\uFE0F? ?)?([^*\n]{2,60}?)(?:\s*:\s*\*\*|\s*\*\*\s*([:·]))\s+(\S.*)$/u.exec(l);
  if (m) return { icone: (m[1] ?? m[2] ?? "").trim(), nom: m[3], sep: m[4] ?? ":", suite: m[5] };
  const r = RUBRIQUE.exec(l)?.[0];
  const s = r ? /^\s*([:·])\s+(\S.*)$/.exec(l.slice(r.length)) : null;
  if (s) return { nom: r, sep: s[1], suite: s[2] };
  // « Lundi : … » sans gras : un jour parmi d'autres (`simple`), jamais un titre à lui seul.
  const j = /^([^:*\n]{5,24}) : (\S.*)$/.exec(l);
  return j && JOUR.test(j[1]) ? { nom: j[1], sep: ":", suite: j[2], simple: true } : null;
}
/** Le texte d'une rubrique commence sous elle : une majuscule, sauf une adresse ou un nom qui a sa propre écriture (« eNova »). */
const majuscule = (s) => s.replace(/^((?:\*\*)?)(?!\S*[@/])(\p{Ll})(?=\p{Ll}*(?![\p{L}\p{N}]))/u, (_, a, c) => `${a}${c.toUpperCase()}`);
/** Un titre dont Alfred a écrit l'icône lui même : la sienne laisse la place, jamais deux sur la même ligne. */
const sansIcone = (l) => {
  const nu = l.replace(/^(?:\p{Extended_Pictographic}\uFE0F? ?)?\*\*(?:\p{Extended_Pictographic}\uFE0F? ?)?(?=[^*]+\*\*\s*:?\s*$)/u, "**");
  return nu !== l && repereDe(nu.slice(2)) ? nu : l;
};
/** Plusieurs choses sur une ligne (« toi : … · Léa : … ») : une par ligne, quand la rubrique est une liste à faire. */
const EN_LISTE = debut("À toi|(?:(?:Reste|Encore) )?à faire|Tes questions");

/**
 * Chaque rubrique seule sur sa ligne, son texte dessous (2 janvier 2027) : « **Argent** : rien en retard »
 * devient un vrai titre. Une alerte, « À l'agenda : … » et une rubrique collée sous une autre ligne
 * (« ARGENT : … » en tête de « À toi ») se lisent d'un trait, et des jours qui se
 * suivent (« **Lundi** : … », « **Mardi** : … ») restent en liste, à puces sous leur titre. Une première ligne « **1 mail à
 * confirmer** · sans risque » : le titre, sa précision en italique ; pas un feu de couleur ni le début d'une
 * liste (« 🔴 **Léa** · … »). Rien ne change dans le détail replié.
 */
const COULEUR = /^[🔴🟠🟡🟢🔵⚪⚫]/u;
export function poserTitres(texte) {
  const lignes = String(texte ?? "").split("\n");
  const fin = lignes.findIndex((l) => DETAIL.test(l));
  const visibles = (fin < 0 ? lignes : lignes.slice(0, fin)).map(sansIcone);
  const noms = visibles.map(etiquette);
  const jour = (i, pas) => {
    for (let j = i + pas; j >= 0 && j < visibles.length; j += pas) if (visibles[j].trim()) return !!noms[j] && JOUR.test(noms[j].nom);
    return false;
  };
  /** Ces jours sont la liste d'un titre (« Cette semaine ») : son icône suffit, pas un 📅 par ligne. */
  const sousTitre = (i) => {
    for (let j = i - 1; j >= 0; j--) if (visibles[j].trim() && !(noms[j] && JOUR.test(noms[j].nom))) return TITRE_SEUL.test(visibles[j]);
    return false;
  };
  const premiere = visibles.findIndex((l) => l.trim());
  const out = [];
  for (const [i, brut] of visibles.entries()) {
    // « CÔTÉ GIANNI » seul sur sa ligne, sans gras : un titre comme les autres.
    const r0 = RUBRIQUE.exec(brut)?.[0];
    const l = r0 && /^(?::|)$/.test(brut.slice(r0.length).trim()) ? `**${r0}**` : brut;
    const e = noms[i];
    const r = e && !e.simple ? repereDe(e.nom) : null;
    const enSemaine = !!e && JOUR.test(e.nom) && (jour(i, -1) || jour(i, 1));
    const collee = RUBRIQUE.test(brut) && !!visibles[i - 1]?.trim();
    if (r?.[2] && !enSemaine && !collee) {
      const coupe = EN_LISTE.test(e.nom) ? e.suite.split(/\s+·\s+/) : [];
      const morceaux = coupe.every((x) => AFFAIRE.test(majuscule(x)) || GESTE.test(majuscule(x)) || /\?\s*$/.test(x)) && coupe.length ? coupe : [e.suite];
      out.push(`**${e.nom}**`, ...morceaux.map((x) => `${morceaux.length > 1 ? "- " : ""}${majuscule(x)}`));
    } else if (enSemaine && sousTitre(i)) {
      out.push(`- **${e.nom}** ${e.sep} ${e.suite}`);
    } else if (e && i === premiere && e.sep === "·" && !COULEUR.test(e.icone) && noms[i + 1]?.sep !== "·" && e.suite.length <= 60 && !/[*[\]]|https?:|[.!?…]$/.test(e.suite)) {
      out.push(`${e.icone && !repereDe(e.nom) ? `${e.icone} ` : ""}**${enCapitales(e.nom)}** · *${e.suite}*`);
    } else out.push(l);
  }
  return [...out, ...(fin < 0 ? [] : lignes.slice(fin))].join("\n");
}

// ── Les listes de tâches ─────────────────────────────────────────────────────
const LISTE = /(?<!\p{L})(?:tâches?|à faire|en retard)(?!\p{L})/iu;
const PRIORITES = /(?<!\p{L})(\d) priorités?(?!\p{L})/iu;
const VERBES = `
  accepter accorder acheter actualiser adapter ajouter ajuster aller améliorer analyser annoncer annuler
  appeler apporter approuver archiver arrêter assister attendre avancer bloquer boucler brancher briefer caler
  calculer changer chercher choisir classer clore clôturer cocher commander comparer compléter compter
  conclure confier confirmer connecter contacter contrôler convenir copier corriger créer débloquer débriefer
  décaler décider déclarer définir demander déplacer déposer dire discuter donner écouter écrire effacer
  encaisser encourager enlever enregistrer envoyer établir étudier évaluer examiner expliquer exporter
  facturer faire féliciter fermer filmer finaliser finir fixer fournir garder gérer importer imprimer informer
  inscrire installer insister inviter joindre laisser lancer lire lister livrer mettre modifier monter montrer
  négocier nettoyer noter obtenir organiser ouvrir parler partager passer payer planifier poser poster
  poursuivre pousser prendre préparer présenter prévenir prévoir programmer proposer prospecter publier ranger
  rappeler rassembler rassurer recadrer recevoir rechercher réclamer récupérer rédiger refaire refuser
  regarder régler relancer relier relire remercier remettre remplacer remplir rencontrer rendre renégocier
  renouveler renvoyer réparer répondre reporter reprendre réserver résilier résoudre retirer retourner
  retrouver réunir revenir reverser revoir saisir sauvegarder signaler signer solder sortir suivre supprimer
  surveiller télécharger tenir terminer tester tourner traiter trancher transférer transmettre trier trouver
  utiliser valider vendre vérifier verser virer visiter voir`;
/** « Relancer Nova », « Ne pas oublier le brief » : un geste, sans nom devant. « Super journée » et « Claire attend » n'en sont pas. */
const GESTE = new RegExp(`^(?=\\p{Lu})(?:Ne pas (?:oublier|\\p{Ll}+)|(?:Se |S['’]|Bien )?(?:${VERBES.trim().split(/\s+/).join("|")}))\\s`, "iu");
/** « 3 tâches terminées » : faites ; « pas encore terminées », « presque finies » : à faire ; « 3 faites, 2 en retard » : on ne sait pas. */
const FAITES = "(?:faites?|cochées?|terminées?|finies?|réglées?|closes?)(?!\\p{L})";
const SONT_FAITES = new RegExp(`(?<!\\p{L})${FAITES}`, "iu");
const PAS_FAITES = new RegExp(`(?<!\\p{L})(?:pas|non|jamais|presque|bientôt|moitié)(?: \\p{L}+){0,2} ${FAITES}`, "iu");
const MELEES = /(?<!\p{L})(?:à faire|en retard|en attente|rest(?:e|ent|ée?s?|antes?))(?!\p{L})/iu;
const caseDe = (titre, fait) => (SONT_FAITES.test(titre) ? (PAS_FAITES.test(titre) ? "☐" : MELEES.test(titre) ? "" : "✅") : fait ? "" : "☐");
/** « Aucune facture en retard » : rien à cocher. */
const AUCUNE = /^(?:aucune?|rien|plus (?:rien|aucune?)|zéro|0)(?!\p{L})/iu;
/** Dans « Fait seul aujourd'hui », un groupe (« Tâches », « Mails ») dit encore ce qui est fait ; tout autre titre ouvre un nouveau sujet. */
const GROUPE = /^(?:tâches?|mails?|messages?|WhatsApp|DM|agenda|calendrier|rendez[- ]vous|visios?|contacts?|fiches?|collabs?|créateurs?|marques?|cartes?|contrats?|factures?|argent|scouting|candidatures?|documents?|textes?|recherches?|(?:dans )?l['’]app)$/iu;
/** « Pourquoi maintenant : … », « Source : … » : une précision sur la tâche du dessus, pas une tâche de plus. */
const PRECISION = /^(?:Ensuite|Détails?|Pourquoi(?: maintenant)?|Source|Raison|Motif|Contexte|Total|Note|NB|Sinon|Attention|Objet|Échéance|Délai|Montant|Prix|Contact|Qui|Quand|Où|(?:Le |Un )?risque|(?:Mon |Le )?conseil|Mon avis|Ma proposition|Prochaine étape|Dernier (?:message|mail|échange|contact)|Dernière (?:relance|réponse)) : /iu;
/** Dans une journée ou une liste de tâches, « 14:30 : tournage » s'écrit « 14 h 30 : tournage ». Jamais le minutage d'une vidéo (« 0:03 : le logo est coupé »). */
const heureEcrite = (l) => l.replace(/^(\s*(?:[-•]\s+)?)(0?[6-9]|1\d|2[0-3]):([0-5]\d)(?= : )/, (_, p, h, m) => `${p}${Number(h)} h${m === "00" ? "" : ` ${m}`}`);
/** L'heure d'un rendez-vous écrit en toutes lettres : « visio à 10 h », « tournage vendredi 9 h » ; jamais une heure seulement proposée. */
const A_HEURE = /(?:(?<!\p{L})à|(?<!\p{L})(?:visio|meet|zoom|appel|call|tournage|shooting|rendez[- ]vous|rdv)(?!\p{L})[^.?!]*?) (\d{1,2} ?h(?: ?\d{2})?|\d{1,2}:\d{2})(?![\p{L}\d])(?! \(?(?:proposée?|à (?:confirmer|caler|valider)))/iu;
/** « Devis Kora à envoyer », « Stats de Léa avant 18 h » : une tâche sans verbe, entre deux gestes. Une phrase finit par un point, ou commence par « Elle », « On »… */
const SANS_VERBE = /^(?!(?:J|C|D|L|Qu)['’](?:ai|est|attend)|(?:Elles?|Ils?|On|Je|Tu|Ça|Leurs?|Son|Sa|Ses|Pas|Rien|Dis|Bonne?|Voilà|Merci|Tout|Toutes?|Et|Mais|Puis)(?!\p{L}))(?=[\p{Lu}\d])[^:]{2,80}[^.!?…:;,\s]$/u;
/** Une ligne qui se lit déjà seule : une flèche, une citation, une icône. */
const SEULE = /^(?:→|«|\(|\*|\p{Extended_Pictographic})/u;

const gras = (l) => /^\*\*([^*]+)\*\*/.exec(l)?.[1] ?? "";
const nue = (l) => l.replace(PUCE, "");
/** Une ligne de tâche : une puce, « Nom : … », « **Titre** · échéance », un geste, un numéro. Ni une question, ni un lien, ni une précision, ni une date du calendrier. */
const tache = (l) =>
  (PUCE.test(l) || /^\*\*[^*]+\*\* · /.test(l) || AFFAIRE.test(l) || GESTE.test(l) || /^[1-9][.)] /.test(l)) && !/\?\s*$|https?:/.test(l) && !PRECISION.test(nue(l)) && !LIGNE_CALENDRIER.test(nue(l));

/**
 * Une case devant chaque tâche, un numéro devant chaque priorité (2 janvier 2027). ✅ seulement si le titre
 * dit qu'elles sont faites : au moindre doute, rien, jamais un ✅ devant ce qui reste à faire.
 * Sous un titre de tâches seulement, ou sous un jour quand le message parle de tâches (`taches` : ses
 * boutons cochent des tâches) ; un rendez-vous porte l'icône de son heure, et un numéro écrit par Alfred
 * reste un numéro : Marc répond « fais la 2 ». Une phrase ou une question n'est pas une tâche.
 */
export function cocher(texte, { taches = false } = {}) {
  const lignes = String(texte ?? "").split("\n");
  const surTaches = taches || lignes.some((l) => /(?<!\p{L})(?:tâches?|priorités?)(?!\p{L})/iu.test(gras(l)));
  const out = [];
  let fait = false; // « Fait seul aujourd'hui », puis ses groupes : rien n'y est à faire, aucune case.
  for (let i = 0; i < lignes.length; i++) {
    if (DETAIL.test(lignes[i])) return [...out, ...lignes.slice(i)].join("\n");
    out.push(lignes[i]);
    const titre = TITRE_SEUL.test(lignes[i]) ? gras(lignes[i]).trim() : "";
    if (!titre) continue;
    const enJour = JOUR.test(titre) || AGENDA.test(titre);
    const nb = Number(PRIORITES.exec(titre)?.[1] ?? 0);
    fait = /^(?:Fait|Réparé)(?!\p{L})/iu.test(titre) || (fait && GROUPE.test(titre));
    if (AUCUNE.test(titre) || !(nb || enJour || LISTE.test(titre))) continue;

    // Le bloc sous le titre : jusqu'au prochain titre, ou à une ligne vide que ne suit pas une autre tâche.
    const bloc = [];
    for (let j = i + 1; j < lignes.length; j++) {
      const l = heureEcrite(lignes[j]);
      if (TITRE_SEUL.test(l) || DETAIL.test(l) || RUBRIQUE.test(l) || /^>/.test(l)) break;
      if (!l.trim() && !tache(heureEcrite(lignes[j + 1] ?? ""))) break;
      bloc.push(l);
    }
    i += bloc.length;
    const serre = bloc.filter((l) => l.trim());
    // Une liste de gestes (« Relancer Nova ») : une tâche écrite sans verbe en est une aussi, sauf si le compte y est déjà.
    const surs = serre.filter(tache);
    const gestes = !enJour && surs.length > 0 && surs.every((l) => GESTE.test(l)) && surs.length !== (nb || Number(/^\d+/.exec(titre)?.[0]));
    const item = (l) => tache(l) || (gestes && SANS_VERBE.test(l));
    const items = serre.filter(item).length;
    const laisser = !(LISTE.test(titre) || surTaches) || bloc.some((l) => /^\s*\d{2,}[.)] /.test(l));
    const marque = caseDe(titre, fait);
    // « Deux lignes chacune » : la seconde dit pourquoi. En italique, elle reste collée à sa tâche. Une phrase
    // seulement à la fin d'une liste (« Dis moi laquelle je prends. ») la conclut.
    const deux = !enJour && (items === 1 ? serre.length === 2 && item(serre[0]) : serre.some((l, k) => k > 0 && !item(l) && item(serre[k - 1]) && item(serre[k + 1] ?? "")));

    let n = 0;
    for (const [k, l] of serre.entries()) {
      if (!item(l)) {
        const [raison, source = ""] = l.trim().split(/(?= \*[^*]+\*$)/);
        const [pourquoi, ...suites] = raison.split(/(?<=[.!?»])\s+(?=Ensuite : )/);
        const heure = enJour && serre.length > 1 && /^\p{Lu}/u.test(l) && !AUCUNE.test(l) && !PRECISION.test(l) && !/\?\s*$/.test(l) ? A_HEURE.exec(l)?.[1] : null;
        if (heure) out.push(`${iconeHeure(heure, l)} ${l}`);
        else if (deux && item(serre[k - 1] ?? "") && raison.length <= PAVE && !SEULE.test(raison) && !/^Ensuite : |[*[\]]|\?\s*$/.test(raison)) {
          out.push(`*${pourquoi}*${suites.length ? "" : source}`, ...suites.map((x, j) => `→ ${x}${j === suites.length - 1 ? source : ""}`));
        } else out.push(l);
        continue;
      }
      n++;
      const nu = l.replace(/^\s*(?:[-•]|[1-9][.)])\s+/, "");
      const numero = /^\s*([1-9])[.)]\s/.exec(l)?.[1];
      const heure = HEURE.exec(AFFAIRE.exec(nu)?.[2] ?? "");
      // « Nova : visio à 10 h » : un rendez-vous, pas une tâche.
      const rdv = enJour && AFFAIRE.test(nu) && !GESTE.test(nu) ? A_HEURE.exec(nu)?.[1] : null;
      if (nb) out.push(nb > 1 && nb === items ? `${n}\uFE0F\u20E3 ${nu}` : l);
      else if (numero && marque !== "✅") out.push(laisser || !marque ? l : `${numero}\uFE0F\u20E3 ${nu}`);
      else if (heure) out.push(`${iconeHeure(heure[0], nu)} **${heure[0]}** : ${nu.slice(nu.indexOf(" : ") + 3)}`);
      else if (rdv) out.push(`${iconeHeure(rdv, nu)} ${nu}`);
      else if (laisser || !marque) out.push(l);
      else out.push(`${marque} ${nu}`);
    }
  }
  return out.join("\n");
}

// ── L'air ────────────────────────────────────────────────────────────────────
/**
 * Jamais un pavé (demande de Marc, 27 décembre 2026 : « joli, pas forcément des grands pavés ») : un
 * paragraphe de plus de 260 caractères garde ses premières phrases, la suite se déplie dessous d'un
 * toucher. Une alerte, une question à Marc et ce qui suit « Ensuite : » restent toujours visibles.
 */
const PAVE = 260;
const PHRASES = /(?<=[.!?»])(?<!\b(?:M|Mme|Mlle|Dr|St|Ste|env|av|art|etc|p|n°)\.)\s+(?=[A-ZÀ-Ý«0-9])/u;
export function alleger(texte) {
  const out = [];
  let replie = false;
  for (const l of String(texte ?? "").split("\n")) {
    if (DETAIL.test(l)) replie = true;
    if (replie || l.length <= PAVE || /^(>|\*{0,2}(VIGILANCE|URGENT))/.test(l) || /https?:/.test(l)) {
      out.push(l);
      continue;
    }
    const phrases = l.split(PHRASES);
    let n = 1;
    while (n < phrases.length && phrases.slice(0, n + 1).join(" ").length <= 180) n++;
    const visible = phrases.slice(0, n);
    const suite = [];
    for (const p of phrases.slice(n)) (/\?\s*$|^Ensuite\b/.test(p) ? visible : suite).push(p);
    const [haut, bas] = [visible.join(" "), suite.join(" ")];
    // Une mise en forme coupée en deux, ou presque rien à replier : la ligne reste entière.
    if (bas.length < 60 || haut.split("**").length % 2 === 0) out.push(l);
    else out.push(haut, `>> ${bas}`);
  }
  return out.join("\n");
}

/**
 * L'air entre les sujets (demande de Marc, 17 décembre 2026 : « que ça saute une ligne si ça parle
 * d'autre chose, sympa et agréable à l'œil »). Fait ici, pour chaque message, sans compter sur Alfred :
 * une ligne vide entre deux affaires, le nom de l'affaire en gras, la suite sur sa propre ligne.
 */
export function aerer(texte) {
  const entree = [];
  for (const l of String(texte ?? "").split("\n")) {
    if (DETAIL.test(l) || /^>/.test(l)) {
      entree.push(l);
      continue;
    }
    // « … Ensuite : … » au milieu d'une ligne : la prochaine étape se voit d'un coup d'œil. Deux affaires sur
    // la même ligne en ont chacune une : aucune ne se perd.
    const [avant, ...suites] = l.split(/(?<=[.!?»])\s+(?=Ensuite : )/);
    entree.push(avant, ...suites.map((x) => `→ ${x}`));
  }
  const out = [];
  let replie = false;
  for (const [i, brut] of entree.entries()) {
    if (DETAIL.test(brut)) replie = true;
    if (replie || /^>/.test(brut)) {
      out.push(brut);
      continue;
    }
    // Une question à Marc, seule sur sa ligne (demande de Marc, 18 décembre 2026) : en gras, il la voit d'un
    // coup d'œil. Une phrase la précède (« La tâche ne sert plus. Je la retire ? ») : la question seule l'est.
    if (QUESTION.test(brut)) {
      const [, puce, corps] = /^(\s*(?:[-•]\s+)?)(.*)$/.exec(brut);
      const phrases = corps.split(PHRASES);
      const avant = phrases.length > 1 && !phrases.slice(0, -1).some((p) => /\?\s*$/.test(p)) && corps.split("**").length === 1 ? phrases.slice(0, -1).join(" ") : "";
      // Une liste de questions reste une liste, collée à son titre.
      if (out.at(-1)?.trim() && !(puce && (TITRE_SEUL.test(out.at(-1)) || PUCE.test(out.at(-1))))) out.push("");
      out.push(`${puce ? "• " : ""}${avant ? `${avant} ` : ""}**${(avant ? phrases.at(-1) : corps).replace(/\*\*/g, "").trim()}**`);
      continue;
    }
    const prec = out.at(-1) ?? "";
    // La seule phrase sous un titre (« Jour férié chargé : 12 mails partis ») : le titre suffit, pas de second gras.
    const seule = TITRE_SEUL.test(prec) && !(entree[i + 1] ?? "").trim();
    const nommer = (_, p, nom) => (RUBRIQUE.test(nom) || (seule && phrase(nom)) ? `${p}${nom} : ` : `${p}**${nom}** : `);
    const l = brut.replace(/^Ensuite : /, "→ Ensuite : ").replace(AFFAIRE, nommer).replace(PUCE, "• ");
    if (prec.trim() && l.trim() && !PROLONGE.test(l) && !TITRE_SEUL.test(prec) && !/^>/.test(prec)) {
      // Une autre affaire, la fin d'une liste ou un pavé : une ligne vide. Une liste courte, des cases, ou
      // deux phrases courtes qui se suivent sur le même sujet, restent ensemble.
      const puces = PUCE.test(prec) && PUCE.test(l);
      const separer = (CASE.test(prec) && CASE.test(l)) || (ANNONCE.test(prec) && PUCE.test(l))
        ? false
        : puces
          ? Math.max(prec.length, l.length) >= 80
          : /^(•\s+)?\*\*/.test(l) || RUBRIQUE.test(l) || /^→/.test(prec) || (CASE.test(prec) ? !CASE.test(l) && !CASE.test(entree[i + 1] ?? "") : CASE.test(l)) || PUCE.test(prec) !== PUCE.test(l) || Math.max(prec.length, l.length) >= 90;
      if (separer) out.push("");
    }
    out.push(l);
  }
  return out.join("\n");
}

const avecRepere = (l, reperes) => {
  const m = /^\*\*([^*]+)\*\*(.*)$/s.exec(l);
  const nom = m?.[1] ?? RUBRIQUE.exec(l)?.[0];
  // Un titre : en gras, ou une rubrique en capitales. Une phrase qui commence par « Demain » n'en est pas un.
  if (!nom) return l;
  const titre = titreEnCapitales(l);
  // « **4 textes** où tu as touché Envoyer… » : une phrase, le gras suffit.
  if (/^ \p{Ll}/u.test(m?.[2] ?? "")) return titre;
  // Dans une liste de personnes (« Léa : … », « Gianni : … »), Gianni n'est pas une rubrique.
  if (!TITRE_SEUL.test(l) && /^(?:Gianni|Créateurs)$/i.test(nom)) return titre;
  const r = repereDe(nom, reperes);
  return r ? `${r[1]} ${titre}` : titre;
};

// ── Le HTML de Telegram ──────────────────────────────────────────────────────
const enLigne = (l) =>
  escapeHtml(l)
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
    // Un gras jamais refermé : le texte reste, ses étoiles ne se voient pas (une adresse garde les siennes).
    .replace(/(https?:\/\/[^\s<)]+)|\*\*/g, (_, adresse) => adresse ?? "")
    // *italique* (demande de Marc, 29/11/2026) : une précision ou une source ; jamais au milieu d'un mot.
    .replace(/(^|[\s(«])\*([^*\s][^*\n]*?)\*(?=$|[\s).,;:!?»])/g, "$1<i>$2</i>")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${u.replace(/"/g, "%22")}">${t}</a>`)
    .replace(/(^|[\s(])(https?:\/\/[^\s<]{50,})/g, (_, a, u) => `${a}<a href="${u.replace(/"/g, "%22")}">lien</a>`)
    .replace(/^((?:\S{1,3} )?)(.*)$/s, (tout, icone, reste) => (RUBRIQUE.test(reste) ? `${icone}${reste.replace(RUBRIQUE, "<b>$1</b>")}` : tout.replace(RUBRIQUE, "<b>$1</b>")));

/** Dans le détail replié : les titres en capitales et le nom de chaque affaire en gras, sans une ligne de plus. */
const dansLeDetail = (l) => {
  if (/^>/.test(l)) return enLigne(l.replace(/^>\s?/, ""));
  return enLigne(titreEnCapitales(l).replace(AFFAIRE, (tout, p, nom) => (RUBRIQUE.test(nom) || phrase(nom) ? tout : `${p}**${nom}** : `)));
};

/**
 * Mise en forme légère d'Alfred → HTML de Telegram : **gras**, rubriques en gras, lignes « > » en
 * citation (repliable au delà de 6 lignes), [texte](lien), les longues adresses raccourcies, et une
 * ligne vide avant chaque rubrique ou titre pour que le message respire. `serre` : une légende de
 * photo ou une carte, sans icône ni ligne de plus. `taches` : ses boutons cochent des tâches.
 */
export function enHtml(text, { serre = false, reperes = STYLE_REPERES, taches = false } = {}) {
  const lignes = (serre ? text : aerer(alleger(cocher(poserTitres(text), { taches })))).split("\n");
  const out = [];
  let cite = [];
  const fermer = () => {
    if (!cite.length) return;
    out.push(`<blockquote${cite.length > 6 ? " expandable" : ""}>${cite.join("\n")}</blockquote>`);
    cite = [];
  };
  // « Détail : » seul sur sa ligne (demande de Marc, 17 novembre 2026) : tout ce qui suit part
  // dans un bloc replié, ouvert d'un toucher. La réponse reste au dessus, en une ou deux lignes.
  let detail = null;
  let titreAvant = false;
  for (const l of lignes) {
    if (detail) {
      detail.push(serre ? enLigne(l.replace(/^>\s?/, "")) : dansLeDetail(l));
      continue;
    }
    if (DETAIL.test(l)) {
      fermer();
      detail = [];
      continue;
    }
    // « >> » : la suite d'un pavé, repliée (alleger).
    if (/^>> /.test(l)) {
      fermer();
      out.push(`<blockquote expandable>${enLigne(l.slice(3))}</blockquote>`);
      continue;
    }
    if (/^>\s?/.test(l)) {
      cite.push(enLigne(l.replace(/^>\s?/, "")));
      continue;
    }
    fermer();
    // Aéré (demande de Marc) : une ligne vide avant chaque rubrique ou titre en gras.
    const tete = RUBRIQUE.test(l) || (serre ? /^\*\*[^*]+\*\*/ : TITRE_SEUL).test(l);
    if (tete && out.length && out[out.length - 1].trim() && (serre || !titreAvant)) out.push("");
    titreAvant = TITRE_SEUL.test(l) && !!repereDe(gras(l))?.[2];
    out.push(enLigne(serre ? titreEnCapitales(l) : avecRepere(l, reperes)));
  }
  fermer();
  const corps = detail?.join("\n").trim();
  if (corps) out.push("", `<b>DÉTAIL</b>\n<blockquote expandable>${corps}</blockquote>`);
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

/**
 * Le message épinglé du jour (2 janvier 2027) : la date en titre, puis une ligne par sujet, son icône et
 * son nom en gras. Un nom sans icône connue (un créateur, une marque) porte un petit carré, pour que les
 * lignes restent alignées.
 */
export function epingleHtml(texte) {
  const out = [];
  for (const brut of String(texte ?? "").split("\n")) {
    // « 1. Nova : … » : le numéro prend la place de l'icône.
    const [, numero, reste] = /^(?:([1-9])[.)]\s+)?(.*)$/s.exec(heureEcrite(brut.trim()));
    const l = reste.replace(/^Ensuite : /, "→ Ensuite : ");
    const devant = numero ? `${numero}\uFE0F\u20E3 ` : "";
    if (!l) {
      if (out.at(-1)) out.push("");
      continue;
    }
    if (TITRE_SEUL.test(l)) {
      if (out.at(-1)) out.push("");
      out.push(enLigne(avecRepere(l, "tous")), "");
      continue;
    }
    const m = /^(?:[-•]\s+)?\**([^:*\n]{1,40}?)\**\s+:\s+(\S.*)$/.exec(l);
    if (!m || /^[→«(]/.test(l)) {
      out.push(`${devant}${enLigne(l)}`);
      continue;
    }
    const icone = devant || `${repereDe(m[1])?.[1] ?? (HEURE.test(m[1]) ? iconeHeure(m[1], m[2]) : "▫️")} `;
    const suite = m[2].split("**").length % 2 ? m[2] : m[2].replace(/\*\*/g, "");
    out.push(`${icone}<b>${escapeHtml(m[1])}</b> : ${enLigne(suite)}`);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * L'en-tête d'un texte prêt à envoyer : « 💬 POUR LÉA · WhatsApp ». Le fichier d'Alfred garde son « Pour Léa
 * sur WhatsApp » : c'est lui que les programmes relisent, jamais ce qui s'affiche.
 */
const CANAUX = [["WhatsApp", "💬"], ["Instagram", "📸"], ["LinkedIn", "💼"], ["TikTok", "🎵"]];
export function enteteCarte(label) {
  const t = String(label ?? "").trim();
  const canal = CANAUX.find(([c]) => new RegExp(`\\s+sur\\s+${c}$`, "i").test(t));
  const dit = canal ?? CANAUX.find(([c]) => new RegExp(`(?<!\\p{L})${c}(?!\\p{L})`, "iu").test(t));
  const nom = canal ? t.replace(new RegExp(`\\s+sur\\s+${canal[0]}$`, "i"), "") : t;
  return `${dit?.[1] ?? "📝"} <b>${escapeHtml(nom.length <= 60 ? enCapitales(nom) : nom)}</b>${canal ? ` · ${canal[0]}` : ""}`;
}

// ── Le calendrier ────────────────────────────────────────────────────────────
/**
 * 📅 en tête de ce qui touche au calendrier (demande de Marc, 21 décembre 2026) : la ligne qui l'annonce
 * (« Ajouté au calendrier : … », « À l'agenda : … »), et la première ligne d'un message dont tous les
 * boutons sont des boutons de calendrier. Posé sur le HTML fini ; jamais deux icônes sur une ligne.
 */
const LIGNE_CALENDRIER =
  /^(?:<b>)?(?:(?:Ajoutée?s?|Déplacée?s?|Modifiée?s?|Retirée?s?|Notée?s?|Mis|À ajouter|Déjà) (?:au|du|dans le|dans l['’]|à l['’]|de l['’]) ?(?:calendrier|agenda|planning)|(?:À l['’]|Au )?(?:agenda|calendrier) ?(?:<\/b>)? ?:(?!\s*(?:<\/b>)?\s*$)|Invitation envoyée)/iu;
const BOUTON_CALENDRIER = /^(?:agenda|meet|invite) :|^retire évènement /i;
/**
 * La couleur à côté du 📅 (demande de Marc, 21 décembre 2026 : « je sais que c'est le calendrier et si c'est bon
 * ou pas ») : 🔴 ça coince ou la date ne tient plus, 🟠 rien n'est encore calé. C'est fait : le 📅 seul, sans vert
 * (choix de Marc, même jour). Le pire l'emporte.
 */
const DATE_ROUGE = /conflit|même créneau|déjà pris|annul|refus|retirée?s?(?!\p{L})|supprim|impossible|échou|échec|pas pu|n['’]a pas marché/iu;
const DATE_ORANGE = /à (?:re)?(?:confirmer|valider|caler|vérifier|ajouter)|en attente|attend|pas encore|peut[ -]être|incertain|proposée?s?(?!\p{L})|\?/iu;
const DATE_FAITE = /^(?:<b>)?(?:Ajout|Déplac|Modifi|Not|Mis |Déjà|Invitation envoyée)/iu;
export function couleurDate(ligne) {
  const l = String(ligne).replace(/(?:pas de|sans|aucun) conflit/giu, "");
  if (DATE_ROUGE.test(l)) return "🔴";
  return !DATE_ORANGE.test(l) && DATE_FAITE.test(l) ? "" : "🟠";
}
export function avecCalendrier(html, actions = []) {
  const lignes = String(html).split("\n");
  const messages = actions.flat().map((a) => String(a?.callback_data ?? ""));
  const tout = messages.length > 0 && messages.every((m) => BOUTON_CALENDRIER.test(m));
  const premiere = tout ? lignes.findIndex((l) => l.trim()) : -1;
  return lignes
    .map((l, i) => {
      // Dans une liste, l'icône remplace la puce ; une ligne déjà marquée par enHtml n'en reçoit pas deux.
      const nu = l.replace(/^(?:• |📅 )/u, "");
      // La suite, passée à la ligne avec « → », compte aussi (« → Conflit avec Nova »).
      const repere = () => ["📅", couleurDate(`${nu}${/^→/.test(lignes[i + 1] ?? "") ? ` ${lignes[i + 1]}` : ""}`), nu].filter(Boolean).join(" ");
      if (LIGNE_CALENDRIER.test(nu)) return repere();
      if (i !== premiere || /^(?:<[^>]+>)*[🔴🟠🟢]/u.test(l)) return l;
      // Un message de calendrier : 📅 et sa couleur prennent la place de l'icône du titre, et le texte sous le titre compte.
      const tete = l.replace(/^(?:\p{Extended_Pictographic}\uFE0F? |• )/u, "");
      const dessous = /^<b>[^<]*<\/b>$/.test(tete) || /^→/.test(lignes[i + 1] ?? "") ? ` ${lignes[i + 1] ?? ""}` : "";
      return ["📅", couleurDate(`${tete}${dessous}`), tete].filter(Boolean).join(" ");
    })
    .join("\n");
}

// ── Au moment d'envoyer : le @ qui s'ouvre, les nombres entiers ──────────────
/**
 * Le @ d'un créateur ouvre son vrai profil (demande de Marc, 2 janvier 2027 : « que tu me mettes le
 * arrobase du créateur, comme ça je peux regarder rapidement qui c'est »). Sans ce lien, Telegram
 * ouvre l'utilisateur TELEGRAM du même nom : quelqu'un d'autre. Instagram d'office ; un autre réseau
 * quand le texte le dit juste avant (« TikTok : @zoe.test ») ou juste après (« @zoe.test (TikTok) »,
 * « @zoe.test sur YouTube »). Jamais une adresse mail, un nom de domaine, un bot, un @ coupé
 * (« @zoe.te… »), une adresse web ni un bloc à copier.
 */
const PROFIL = {
  instagram: (c) => `https://www.instagram.com/${c}/`,
  tiktok: (c) => `https://www.tiktok.com/@${c}`,
  youtube: (c) => `https://www.youtube.com/@${c}`,
  twitch: (c) => `https://www.twitch.tv/${c}`,
  snapchat: (c) => `https://www.snapchat.com/add/${c}`,
  threads: (c) => `https://www.threads.net/@${c}`,
  facebook: (c) => `https://www.facebook.com/${c}`,
  x: (c) => `https://x.com/${c}`,
};
const RESEAU = "instagram|insta|tiktok|youtube|twitch|snapchat|snap|linkedin|twitter|threads|telegram|facebook|(?<=sur )x|x(?=\\s*:)|(?<=[(,] ?)x(?=\\))";
const ALIAS = { insta: "instagram", snap: "snapchat", twitter: "x" };
// Le réseau écrit juste avant l'emporte (« TikTok : @zoe.test ») ; sinon celui d'après, sauf s'il présente un autre
// compte (« @zoe.test · TikTok : @zoe.tt »). Sur la même ligne seulement.
const RESEAU_AVANT = new RegExp(`(?<!\\p{L})(${RESEAU})["»”]?\\s*(?:[:=(→–-]|(?:de|est)(?!\\p{L}))?\\s*["«“]?\\s*$`, "iu");
const AUDIENCE = "(?:\\d[\\d\\s.,]*(?:k|M|millions?)?\\s*(?:d['’])?(?:abonnés|followers)\\s+)?"; // « @zoe.test, 12 400 abonnés sur TikTok »
const RESEAU_APRES = new RegExp(`^["»”]?(?:\\)(?= sur | · ))?\\s*[(,·/|[–-]?\\s*${AUDIENCE}(?:sur\\s+)?(${RESEAU})(?!\\p{L})(?!["»”]?\\s*(?:[:=→]|[(–-]?\\s*["«“]?@))`, "iu");
const RESEAU_VIRGULE = new RegExp(`(?<!\\p{L})(${RESEAU})\\s*[,·|]\\s*$`, "iu");
const ENTRE_COMPTES = /^\s*(?:,|&amp;|\/|et|ou)\s*$/i;
const DOMAINE = /\.(?:com|fr|net|org|io|pro|eu|uk|be|ch|ca|de|es|it|co|app|email)$/i;
const COMPTES = /<a\b[^>]*>[\s\S]*?<\/a>|<(pre|code)\b[^>]*>[\s\S]*?<\/\1>|<[^>]+>|https?:\/\/[^\s<]+|(?<![\p{L}\p{N}_.@/%+-])@([A-Za-z0-9_](?:[A-Za-z0-9._]{0,28}[A-Za-z0-9_])?)(?![\p{L}\p{N}_@…]|\.[A-Za-z0-9_…]|-[A-Za-z0-9])/gu;
export function comptesCliquables(html) {
  const s = String(html ?? "");
  let prec = { fin: -1, dit: undefined };
  return s.replace(COMPTES, (tout, _bloc, nom, pos) => {
    if (!nom || nom.length < 2 || DOMAINE.test(nom) || /bot$/i.test(nom)) return tout;
    const nu = (x) => x.replace(/<[^>]*>?/g, "");
    const avant = nu(s.slice(Math.max(0, pos - 30), pos)).split("\n").at(-1);
    const apres = nu(s.slice(pos + tout.length, pos + tout.length + 60)).split("\n")[0];
    // Plusieurs comptes de suite (« TikTok : @zoe.tt, @lea.tt ») ont le même réseau.
    const suite = prec.fin >= 0 && ENTRE_COMPTES.test(nu(s.slice(prec.fin, pos))) ? prec.dit : undefined;
    const dit = (RESEAU_AVANT.exec(avant) ?? RESEAU_APRES.exec(apres) ?? RESEAU_VIRGULE.exec(avant))?.[1].toLowerCase() ?? suite;
    prec = { fin: pos + tout.length, dit };
    const url = PROFIL[ALIAS[dit] ?? dit ?? "instagram"];
    return url ? `<a href="${url(nom)}">@${nom}</a>` : tout;
  });
}

/**
 * Un nombre ne quitte jamais son unité au bout d'une ligne (« 3 / février », « 2 400 / € »), ni un deux-points,
 * un « · » ou un point d'interrogation son mot : des espaces insécables, comme dans un texte imprimé. Le texte lu
 * est le même, et un bloc à copier ne change pas.
 */
const MOIS = "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre|janv\\.|févr\\.|avr\\.|juil\\.|sept\\.|oct\\.|nov\\.|déc\\.";
const UNITE = `(?:h|min|€|k€|M€|%|HT|TTC|mois|jours?|ans?|semaines?|heures?|minutes?|secondes?|abonnés|vues|${MOIS})`;
const GROUPES = new RegExp(`(\\d) (?=\\d{3}(?: \\d{3})*\\s?${UNITE}(?!\\p{L}))`, "gu");
const AVEC_UNITE = new RegExp(`(\\d(?:er)?) (?=${UNITE}(?!\\p{L}))`, "gu");
const serrer = (t) =>
  t
    .replace(/\u202f/g, "\u00a0")
    .replace(GROUPES, "$1\u00a0")
    .replace(AVEC_UNITE, "$1\u00a0")
    .replace(/(\d\u00a0h) (?=\d{2}(?!\d))/g, "$1\u00a0")
    .replace(/€ (?=(?:HT|TTC)(?!\p{L}))/gu, "€\u00a0")
    .replace(/« /g, "«\u00a0")
    .replace(/ (?=[:;?!»·](?:\s|$|[).,]))/g, "\u00a0");
export const insecables = (html) =>
  String(html ?? "")
    .split(/(<(?:pre|code)\b[\s\S]*?<\/(?:pre|code)>|<[^>]+>)/)
    .map((m, i) => (i % 2 ? m : serrer(m)))
    .join("");

/** La dernière main, juste avant l'envoi d'un message en HTML. */
export const habiller = (html) => insecables(comptesCliquables(html));

/** Un message du programme (un rappel, une panne) : la même allure que ceux d'Alfred, et son texte simple en secours. */
export const messageProgramme = (texte) => ({ text: enHtml(texte), html: true, plain: String(texte).replace(/\*\*/g, "") });
