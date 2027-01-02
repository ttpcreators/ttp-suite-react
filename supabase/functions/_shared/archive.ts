// ============================================================================
// _shared/archive.ts : une archive .zip écrite fichier par fichier, sans garder les fichiers.
// Logique pure, testée par archive.test.ts.
// ----------------------------------------------------------------------------
// La sauvegarde du mois gardait tous ses fichiers en mémoire, puis les compressait d'un coup :
// avec les media kits (197 Mo de PDF), elle dépassait la mémoire d'une fonction (256 Mo) et
// s'arrêtait net, les 1er décembre 2026 et 1er janvier 2027. Ici, chaque fichier est compressé
// dès qu'il arrive, par morceaux, puis oublié : il ne reste que l'archive.
// La bibliothèque (fflate) est donnée par l'appelant : « npm: » côté Deno, node_modules en test.
// ============================================================================

type Flux = { push(octets: Uint8Array, fin?: boolean): void };
type Sortie = (erreur: unknown, octets: Uint8Array, fin: boolean) => void;
export type OutilsZip = {
  Zip: new (sortie: Sortie) => { add(f: never): void; end(): void };
  ZipDeflate: new (nom: string, o: { level: 3; mem: 4 }) => Flux;
};

/** Morceau donné à la compression : en dessous de sa fenêtre, elle n'agrandit jamais son tampon. */
const MORCEAU = 128 * 1024;

export class Archive {
  #zip: InstanceType<OutilsZip["Zip"]>;
  #morceaux: Uint8Array[] = [];
  #erreur: unknown = null;
  #outils: OutilsZip;
  /** Les fichiers déjà dans l'archive, dans l'ordre. */
  readonly noms: string[] = [];

  constructor(outils: OutilsZip) {
    this.#outils = outils;
    this.#zip = new outils.Zip((erreur, octets) => {
      if (erreur) this.#erreur ??= erreur;
      else this.#morceaux.push(octets);
    });
  }

  /** Compresse un fichier tout de suite. Après l'appel, `octets` n'est plus gardé ici. */
  ajouter(nom: string, octets: Uint8Array): void {
    // mem 4 : l'archive garde le compresseur de chaque fichier jusqu'à la fin, et sa table pèse 2 Mo sans ce
    // réglage. À 60 tables, la mémoire d'une fonction était pleine ; ainsi, elle ne bouge plus avec leur nombre.
    // Niveau 3 : deux fois moins de calcul que le 6, pour une archive à peine plus grosse (2 secondes permises d'après
    // la documentation ; le 1er janvier 2027, 4,2 secondes sont passées : c'est la mémoire qui avait arrêté la fonction).
    const f = new this.#outils.ZipDeflate(nom, { level: 3, mem: 4 });
    this.#zip.add(f as never);
    let i = 0;
    do {
      const fin = i + MORCEAU >= octets.length;
      f.push(octets.subarray(i, i + MORCEAU), fin);
      i += MORCEAU;
    } while (i < octets.length);
    this.noms.push(nom);
  }

  /** Ferme l'archive et rend ses octets. Une erreur de compression sort ici, jamais une archive abîmée. */
  finir(): Uint8Array {
    this.#zip.end();
    if (this.#erreur) throw this.#erreur;
    const total = this.#morceaux.reduce((n, m) => n + m.length, 0);
    const zip = new Uint8Array(total);
    let i = 0;
    for (const m of this.#morceaux) {
      zip.set(m, i);
      i += m.length;
    }
    this.#morceaux = [];
    return zip;
  }
}
