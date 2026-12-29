// ============================================================================
// _shared/montant.ts : un texte contient-il un montant ? (règle pure, testée)
// ----------------------------------------------------------------------------
// Une notification et le mail du soir ne montrent jamais un montant : l'une se lit sur un écran
// verrouillé, l'autre dans une boîte personnelle. « 10k » et « 4K » tout court ne comptent pas :
// ce sont aussi des abonnés et une qualité de vidéo.
// ============================================================================

const DEVISE = "€|£|\\$|(?:eur|euros?|usd|dollars?)(?![\\p{L}\\d])";
const MONTANT = new RegExp(`\\d[\\d\\s.,]*(?:k\\s?)?(?:${DEVISE})|[€£$]\\s?\\d|(?<![\\p{L}\\d])(?:eur|usd)\\s?\\d`, "iu");

/** « 500 € », « 1 200€ », « 500 euros », « 2k€ », « $300 », « EUR 500 ». */
export const contientMontant = (texte: unknown): boolean => MONTANT.test(String(texte ?? ""));
