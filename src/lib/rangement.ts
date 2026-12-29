/** Où ranger un document d'après son nom : type de la page Documents et créateur cité. */
const net = (s: string) => ` ${s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;

const TYPES: [string, RegExp][] = [
  ["facture", / (facture|invoice|avoir)s? /],
  ["contract", / (contrat|contract|convention|mandat|avenant|accord|agreement|nda|confidentialite|cession)s? /],
  ["mediakit", / (media ?kit)s? /],
  ["brief", / (brief|briefing)s? /],
];

export function devinerRangement(nom: string, createurs: string[]): { type: string; createur: string } {
  const n = net(nom.replace(/\.[a-z0-9]{2,5}$/i, ""));
  const cite = createurs.filter((c) => {
    const mots = net(c).trim().split(" ").filter((m) => m.length > 2);
    return mots.length > 0 && mots.every((m) => n.includes(` ${m} `));
  });
  return { type: TYPES.find(([, r]) => r.test(n))?.[0] ?? "autre", createur: cite.length === 1 ? cite[0] : "" };
}
