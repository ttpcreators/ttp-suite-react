/**
 * L'icône à côté du titre d'un champ (« Ville », « Téléphone », « Échéance »…) : on reconnaît le
 * champ sans lire (Marc, 29 déc. 2026). Elle se déduit du titre, en français ou en anglais : un
 * nouveau champ a la sienne sans rien faire. Dessin : `src/components/ui/titre-champ.tsx`.
 */
export type NomIconeChamp =
  | "Instagram" | "TikTok" | "YouTube"
  | "AlignLeft" | "AtSign" | "Ban" | "BarChart3" | "Bell" | "Binoculars" | "Bookmark" | "BriefcaseBusiness"
  | "Building2" | "Cake" | "CalendarDays" | "Camera" | "CheckCircle2" | "CircleDot" | "Clapperboard" | "Clock"
  | "Compass" | "Dumbbell" | "Euro" | "Eye" | "FileSignature" | "FileText" | "Flag" | "Gauge" | "Gift" | "Globe"
  | "Handshake" | "Hash" | "Heart" | "HelpCircle" | "House" | "ImageIcon" | "KeyRound" | "Landmark" | "Languages"
  | "Lightbulb" | "Link2" | "ListChecks" | "ListFilter" | "Lock" | "Mail" | "MapPin" | "Megaphone" | "MessageSquare" | "Mic"
  | "MousePointerClick" | "Paperclip" | "PawPrint" | "PenLine" | "Percent" | "Phone" | "Share2" | "Smartphone"
  | "Star" | "StickyNote" | "Store" | "Tag" | "Target" | "Timer" | "TrendingUp" | "Type" | "User" | "Users";

/** Du plus précis au plus général : la première règle qui convient gagne. */
const REGLES: [RegExp, NomIconeChamp][] = [
  // Réseaux : le vrai logo
  [/instagram|\binsta\b/, "Instagram"],
  [/tik ?tok/, "TikTok"],
  [/you ?tube/, "YouTube"],
  // Le premier mot dit tout
  [/^notes?\b/, "StickyNote"],
  [/^description|^presentation|mot dans/, "AlignLeft"],
  [/^mentions\b/, "AtSign"],
  // Seulement lus dans une fiche
  [/^partenariats$|^partnerships$/, "Handshake"],
  [/^(pour l')?agences?$|^agency$/, "Building2"],
  [/^propositions?$/, "Euro"],
  [/^ouvertures?$|^lue? par\b/, "Eye"],
  [/^choix$/, "CheckCircle2"],
  [/^questions?\b/, "MessageSquare"],
  [/^dernier mouvement$/, "Clock"],
  [/^fiche\b/, "FileText"],
  [/^rapport\b|^bilan\b/, "BarChart3"],
  [/^contrat signe$/, "FileSignature"],
  [/^media ?kit$/, "ImageIcon"],
  [/^trier$|^ordre$|^sort$/, "ListFilter"],
  [/libelle gmail/, "Tag"],
  [/notification|\brappels?\b/, "Bell"],
  // Joindre quelqu'un
  [/\balias\b|pseudo|\bhandle\b|^@|\(@\)|\bcompte et univers\b/, "AtSign"],
  [/\be-?mails?\b|\bmails?\b|destinataire|recipient|envoyer depuis/, "Mail"],
  [/telephone|\bmobile\b|\btel\b|\bphone\b/, "Phone"],
  [/\blien\b|\blink\b|\burl\b/, "Link2"],
  [/mot de passe|password|\bcode\b/, "KeyRound"],
  [/\bsite\b|website/, "Globe"],
  // Société et banque
  [/\biban\b|\bbic\b|\bbanque\b|bancaire|titulaire|\bbank\b/, "Landmark"],
  [/siren|siret|\brcs\b|\bape\b|\bnaf\b|forme juridique|denomination/, "Building2"],
  // Fichiers et images
  [/photo|portrait|\bimage\b|capture|\blogo\b|picture/, "ImageIcon"],
  [/piece jointe|fichier|\bfile\b|attachment/, "Paperclip"],
  // Une personne
  [/naissance|birth|anniversaire|\bage\b/, "Cake"],
  [/\brole\b|\bqualite\b|fonction|\bpostes?\b/, "BriefcaseBusiness"],
  [/^cote createur|^visible\b|visible par/, "Eye"],
  [/^(cree|creee|created)\b|\brelances?\b/, "Clock"],
  [/^a proposer$/, "CalendarDays"],
  [/^(faite?|done|classee?)\b/, "CheckCircle2"],
  [/^(a faire|demandee?|suivie?|requested|asked|followed|handled|assigned|ajoutee?|added) (par|by|to)\b|^avec$|interlocuteur|\bcontacts?\b|personne\b|\bperson\b|\bprenom\b|nom de famille|nom affiche|avec qui|^with$|pour qui|^pour$|qui s'en charge|confier|porte par|\bgenre\b|represente/, "User"],
  [/nombre de createurs|un a trois createurs|invites|guests|participants|\bclub\b|\bequipe\b|\bteam\b/, "Users"],
  // Où
  [/adresse|\baddress\b|logement|housing/, "House"],
  [/\bville\b|\bcity\b|\bregion\b|territoire|\bpays\b|country|\bfrance\b|\blieu\b|location/, "MapPin"],
  // Les chiffres d'un post
  [/abonnes|followers|femmes|audience/, "Users"],
  [/\bvues\b|\bviews?\b|impressions/, "Eye"],
  [/\bpartages?\b|\bshares?\b/, "Share2"],
  [/enregistrements?|\bsaves?\b/, "Bookmark"],
  [/\bclics?\b|\bclicks?\b/, "MousePointerClick"],
  [/couverture|portee|\breach\b/, "Megaphone"],
  [/ventes|\bsales\b/, "TrendingUp"],
  // L'argent
  [/%|\bcommission\b|\btva\b|\bvat\b|\btaux\b/, "Percent"],
  [/j'aime|\blikes?\b|engagement/, "Heart"],
  [/budget|tarif|\bprix\b|\bprice\b|montant|amount|cachet|\bca\b|\bcpm\b|package|plancher|partenariat|valeur|\bvalue\b|acompte|devise|currency|paiement|payment|versement|\bverser\b|payout|gagner|€/, "Euro"],
  // Le travail
  [/objectif|\bgoals?\b|\bcible\b|\btarget\b/, "Target"],
  [/\bidees?\b|\bideas?\b|concept/, "Lightbulb"],
  [/points? (forts?|cles?)|faits marquants|highlights?/, "Star"],
  [/tache|\btask\b|a faire|actions? a suivre|\bto do\b/, "ListChecks"],
  [/decision|\brealise/, "CheckCircle2"],
  [/interdit|ne plus/, "Ban"],
  [/exclusivite|exclusivity/, "Lock"],
  [/concurrent|competitor/, "Binoculars"],
  [/duree|duration|cadence|rythme|retouches?|urgence/, "Timer"],
  [/\bdroits?\b|cession|\brights\b|signature|conformite/, "FileSignature"],
  [/priorite|priority/, "Flag"],
  // Quand
  [/\bheures?\b|^time$/, "Clock"],
  [/\bdates?\b|echeance|\bdue\b|\bdebut\b|\bfin\b|periode|\bperiod\b|jusqu'au|evenement|rendez-vous|\bmois\b|mensuel|\bmonths?\b|\bemise? le\b|prochain point|\bstart\b|\bend\b| le$/, "CalendarDays"],
  // De quoi il s'agit
  [/animaux|\bpets?\b/, "PawPrint"],
  [/\bsports?\b|activites/, "Dumbbell"],
  [/materiel|\bgear\b|equipment/, "Camera"],
  [/\blangue\b|language/, "Languages"],
  [/\bton\b|tonalite|\btone\b/, "Mic"],
  [/plateforme|platform/, "Smartphone"],
  [/\bstatut\b|\bstatus\b|\bphase\b|\betape\b|\bstage\b|avancement/, "CircleDot"],
  [/niveau|\blevel\b|credibilite|mesure/, "Gauge"],
  [/\btitre\b|\btitle\b|libelle|intitule|partie (fine|grasse)|\bobjet\b|\bsubject\b|\bsujet\b|accroche/, "Type"],
  [/\bproduits?\b|cadeau|\bproducts?\b|\bgift\b/, "Gift"],
  [/\bmarques?\b|\bbrand\b|\bclient\b/, "Store"],
  [/societe|entreprise|\bcompany\b|partenaire/, "Building2"],
  [/createur|createurs|creator|talent|\bnom\b|\bname\b/, "User"],
  [/\bnotes?\b|retenir|lecon/, "StickyNote"],
  [/commentaires?|\bcomments?\b|message|reponse|\breply\b|un mot|mot perso|anything to add|remarque|echange/, "MessageSquare"],
  [/pourquoi|raison|\bwhy\b|\breason\b/, "HelpCircle"],
  [/origine|\bsource\b|\borigin\b/, "Compass"],
  [/statisti(que|c)|indicateur|chiffre|\bstats?\b|\bfigures?\b/, "BarChart3"],
  [/livrable|deliverable|production|contenu|\bcontents?\b|publications?|\bposts?\b|\bformat\b|\bvideos?\b/, "Clapperboard"],
  [/\bscript\b|\bbrief\b|facture|\bdevis\b|contrat|\barticle\b|reference|\btpo\b|document/, "FileText"],
  [/\btype\b|categorie|\bniche\b|etiquette|univers|secteur|category|\btags?\b/, "Tag"],
  [/collab|accompagne/, "Handshake"],
  [/\bn°|numero|\bnumber\b|^#|\bmax\b/, "Hash"],
  [/description|\btexte?s?\b|detail|phrase|presentation|resume|synthese|\bcorps\b|mention|conditions|precision|legende|\bcaption\b|ce qui se passe|ce qu'elle contient/, "AlignLeft"],
];

const simple = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

/** Titre inconnu : un crayon, « on écrit ici ». `lecture` : une fiche qu'on lit, des lignes de texte à la place. */
export function iconeChamp(titre: string, lecture = false): NomIconeChamp {
  const t = simple(titre);
  return REGLES.find(([re]) => re.test(t))?.[1] ?? (lecture ? "AlignLeft" : "PenLine");
}
