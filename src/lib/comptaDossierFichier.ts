import { strToU8, zipSync } from "fflate";
import { XLSX_MIME, xlsxFichiers } from "../../supabase/functions/_shared/xlsx.ts";
import { feuillesDossier, nomDossier } from "./comptaDossier";

/** Le classeur Excel du dossier de l'année (module chargé seulement au clic sur « Télécharger »). */
export function fichierDossier(x: Parameters<typeof feuillesDossier>[0]): File {
  const parties = Object.fromEntries(Object.entries(xlsxFichiers(feuillesDossier(x))).map(([chemin, xml]) => [chemin, strToU8(xml)]));
  return new File([zipSync(parties) as BlobPart], nomDossier(x.annee, x.jour), { type: XLSX_MIME });
}
