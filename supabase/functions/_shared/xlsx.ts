// ============================================================================
// _shared/xlsx.ts : un classeur Excel (.xlsx) écrit à la main, sans bibliothèque.
// Logique pure, testée par xlsx.test.ts.
// ----------------------------------------------------------------------------
// Un .xlsx est une archive zip de fichiers XML. Ce module écrit ces fichiers (texte) ;
// l'appelant les zippe (fflate, `zipSync`). Utilisé par la sauvegarde lisible de la
// semaine (fonction sauvegarde-semaine). Choix :
//   • textes « en ligne » (inlineStr) : pas de table de textes partagés, et un texte qui
//     commence par « = » reste un texte (jamais une formule) ;
//   • ligne de titres en gras et figée, largeur de colonne choisie ;
//   • une colonne « euros » affiche 1 500,00 € dans Excel en français, une colonne « date »
//     une vraie date (triable), au format court du poste ;
//   • une valeur qui ne se lit pas dans le type de sa colonne est écrite telle quelle, en
//     texte : rien ne se perd.
// ============================================================================

export type TypeColonne = "texte" | "nombre" | "euros" | "date";
export type Colonne = { titre: string; type?: TypeColonne; largeur?: number };
export type Cellule = string | number | null | undefined;
export type Feuille = { nom: string; colonnes: Colonne[]; lignes: Cellule[][] };

/** Styles de styles.xml, dans l'ordre de cellXfs. */
const STYLE = { normal: 0, titre: 1, date: 2, euros: 3 } as const;
/** Excel refuse une cellule de plus de 32 767 caractères. */
const TEXTE_MAX = 32_767;

/** Retire ce que XML interdit (caractères de contrôle, moitiés d'emoji isolées). */
function nettoyer(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
}

export function echapper(s: string): string {
  return nettoyer(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Lettres d'une colonne : 0 → A, 25 → Z, 26 → AA. */
export function lettres(i: number): string {
  let n = i + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Nom d'onglet accepté par Excel : 31 caractères au plus, sans [ ] : * ? / \. */
export function nomOnglet(nom: string, deja: readonly string[] = []): string {
  const base = nettoyer(nom).replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Feuille";
  let n = base;
  for (let i = 2; deja.some((d) => d.toLowerCase() === n.toLowerCase()); i++) n = `${base.slice(0, 31 - String(i).length - 1)} ${i}`;
  return n;
}

const pad = (n: number | string) => String(n).padStart(2, "0");

/** « AAAA-MM-JJ » (jour à Paris pour un horodatage), ou null si la valeur n'est pas une date. */
export function jourDe(v: string): string | null {
  const s = v.trim();
  let y: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (fr) [y, m, d] = [Number(fr[3]), Number(fr[2]), Number(fr[1])];
  else {
    if (!/^\d{4}-\d{2}-\d{2}T/.test(s)) return null;
    const t = new Date(s);
    if (Number.isNaN(t.getTime())) return null;
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
  }
  const ok = new Date(Date.UTC(y, m - 1, d));
  if (ok.getUTCFullYear() !== y || ok.getUTCMonth() !== m - 1 || ok.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Numéro de série Excel d'un jour « AAAA-MM-JJ » (1 = 1er janvier 1900, système 1900). */
export function serieExcel(jour: string): number {
  const [y, m, d] = jour.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

function cellule(ref: string, v: Cellule, type: TypeColonne): string {
  if (v == null || v === "") return "";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "";
    const s = type === "euros" ? ` s="${STYLE.euros}"` : "";
    return `<c r="${ref}"${s}><v>${v}</v></c>`;
  }
  if (type === "date") {
    const jour = jourDe(v);
    if (jour) return `<c r="${ref}" s="${STYLE.date}"><v>${serieExcel(jour)}</v></c>`;
  }
  const t = echapper(v.slice(0, TEXTE_MAX));
  if (!t) return "";
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${t}</t></is></c>`;
}

function feuilleXml(f: Feuille): string {
  const cols = f.colonnes
    .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largeur ?? 18}" customWidth="1"/>`)
    .join("");
  const titres = f.colonnes
    .map((c, i) => `<c r="${lettres(i)}1" t="inlineStr" s="${STYLE.titre}"><is><t xml:space="preserve">${echapper(c.titre)}</t></is></c>`)
    .join("");
  const lignes = f.lignes.map((l, j) => {
    const r = j + 2;
    const cells = f.colonnes.map((c, i) => cellule(`${lettres(i)}${r}`, l[i], c.type ?? "texte")).join("");
    return `<row r="${r}">${cells}</row>`;
  });
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    (cols ? `<cols>${cols}</cols>` : "") +
    `<sheetData><row r="1">${titres}</row>${lignes.join("")}</sheetData>` +
    `</worksheet>`
  );
}

const STYLES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/></numFmts>` +
  `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
  `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
  `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="4">` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  `<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `</cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
  `</styleSheet>`;

/**
 * Les fichiers du classeur, chemin → contenu XML, dans l'ordre où les zipper
 * ([Content_Types].xml en premier). Au moins une feuille.
 */
export function xlsxFichiers(feuilles: readonly Feuille[]): Record<string, string> {
  const fs = feuilles.length ? feuilles : [{ nom: "Feuille", colonnes: [], lignes: [] }];
  const noms: string[] = [];
  for (const f of fs) noms.push(nomOnglet(f.nom, noms));
  const entete = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
  const out: Record<string, string> = {};
  out["[Content_Types].xml"] =
    entete +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
    fs.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") +
    `</Types>`;
  out["_rels/.rels"] =
    entete +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;
  out["xl/workbook.xml"] =
    entete +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets>${noms.map((n, i) => `<sheet name="${echapper(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>` +
    `</workbook>`;
  out["xl/_rels/workbook.xml.rels"] =
    entete +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    fs.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
    `<Relationship Id="rId${fs.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;
  out["xl/styles.xml"] = STYLES;
  fs.forEach((f, i) => {
    out[`xl/worksheets/sheet${i + 1}.xml`] = feuilleXml(f);
  });
  return out;
}

/** Type MIME d'un .xlsx (Drive, téléchargement). */
export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
