// ============================================================================
// _shared/cciGarde.ts : un créateur n'est jamais en copie d'un mail qui parle d'un autre.
// ----------------------------------------------------------------------------
// Constat du 27/12/2026 : l'alias d'un créateur avait été mis en Cci de trois mails qui
// proposaient d'autres créateurs. Son espace lui montre chaque mail où son adresse apparaît
// (creator-mail) : il lisait donc les mails des autres. La règle, pour chaque créateur en Cc ou Cci
// (adresse de sa fiche, adresse pro, alias et adresses en plus de creator_mail_settings) :
//   • il est nommé dans l'appel (`createur`, `concerne`), ou cité dans l'objet ou le texte
//     (nom, @, lien de media kit) : il a le droit d'être en copie ;
//   • le mail concerne quelqu'un d'autre et pas lui : le mail n'est ni préparé ni envoyé ;
//   • rien ne dit qui le mail concerne : refus à la préparation (il faut le dire avec `concerne`),
//     mais pas à l'envoi, où ce que l'appel avait indiqué n'est plus connu ;
//   • une réponse dont l'objet nomme d'autres créateurs et pas lui : refus aussi, car il verrait
//     l'objet de leur échange. Il faut un nouveau mail.
// Règles PURES, testées par cciGarde.test.ts ; lectures dans ttp-mcp/kitGarde.ts.
// ============================================================================

/** Un créateur et toutes ses adresses connues. */
export type AdressesCreateur = { nom: string; adresses: readonly unknown[] };

const adresse = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/^.*<([^>]+)>.*$/, "$1").trim();
const cle = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** Les créateurs dont une adresse figure dans ces copies (nom, adresse trouvée). */
export function createursEnCopie(copies: readonly unknown[], annuaire: readonly AdressesCreateur[]): { nom: string; adresse: string }[] {
  const vues = [...new Set(copies.map(adresse).filter((x) => x.includes("@")))];
  const out: { nom: string; adresse: string }[] = [];
  for (const x of vues) {
    for (const c of annuaire) if (c.adresses.some((y) => adresse(y) === x)) out.push({ nom: c.nom, adresse: x });
  }
  return out;
}

/** Pourquoi ce mail ne peut pas partir avec ces copies ; null : rien à redire. */
export function refusCopies(o: {
  enCopie: readonly { nom: string; adresse: string }[];
  /** Créateurs nommés dans l'appel (`createur`, `concerne`, alias d'envoi). */
  nommes: readonly string[];
  /** Créateurs cités dans l'objet ou le texte. */
  cites: readonly string[];
  /** Créateurs cités dans l'objet seul. */
  citesObjet: readonly string[];
  reponse: boolean;
  /** À l'envoi d'un brouillon : ce que l'appel de préparation avait indiqué n'est plus connu. */
  envoi: boolean;
}): string | null {
  const concernes = new Set([...o.nommes, ...o.cites].map(cle));
  const objet = new Set(o.citesObjet.map(cle));
  const debut = o.envoi ? "Rien n'est envoyé" : "Rien n'est préparé ni envoyé";
  const autres = (nom: string, liste: readonly string[]) => [...new Set(liste)].filter((n) => cle(n) !== cle(nom)).join(", ");
  for (const c of o.enCopie) {
    const k = cle(c.nom);
    if (!concernes.has(k)) {
      if (concernes.size) return `${debut} : ${c.nom} (${c.adresse}) est en copie d'un mail qui concerne ${autres(c.nom, [...o.nommes, ...o.cites])}. Un créateur ne voit que ses mails : retire son adresse de la copie.`;
      if (!o.envoi) return `${debut} : ${c.nom} (${c.adresse}) est en copie, mais rien ne dit que ce mail le concerne. S'il parle bien de lui, donne son nom avec \`createur\` ou \`concerne\` ; sinon, retire son adresse de la copie.`;
      continue;
    }
    if (o.reponse && objet.size && !objet.has(k)) {
      return `${debut} : ${c.nom} (${c.adresse}) est en copie d'une réponse dont l'objet nomme ${autres(c.nom, o.citesObjet)}. Il verrait leur échange : écris un nouveau mail, avec un objet à son nom, ou retire son adresse de la copie.`;
    }
  }
  return null;
}
