// ============================================================================
// _shared/texteFichier.ts : le texte d'un fichier (PDF, Word, page web, texte), pour l'outil
// `fichiers` du connecteur. Un scan ou une image rend un texte vide.
// Les deux bibliothèques ne sont chargées qu'au besoin.
// ============================================================================

const propre = (s: string): string => s.replace(/\u0000/g, "").replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

const ENTITES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decoder = (s: string): string =>
  s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (tout, c: string) => {
    if (c[0] !== "#") return ENTITES[c.toLowerCase()] ?? tout;
    const n = /^#x/i.test(c) ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
  });

/** Le corps d'un .docx (word/document.xml) : un paragraphe par ligne, les cellules séparées par « | ». */
export const texteWord = (xml: string): string =>
  propre(decoder(xml.replace(/<w:(tab|br|cr)\b[^>]*\/?>/g, " ").replace(/<\/w:tc>/g, " | ").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "")));

/** Une page web (les contrats faits dans l'app) : ni style ni script, un bloc par ligne. */
export const texteHtml = (html: string): string =>
  propre(decoder(html.replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, " ").replace(/<br\b[^>]*>|<\/(p|div|li|tr|h[1-6]|section)>/gi, "\n").replace(/<\/t[dh]>/gi, " | ").replace(/<[^>]+>/g, " ")));

export async function extraireTexte(octets: Uint8Array, nom: string, mime: string | null): Promise<string> {
  const ext = /\.([a-z0-9]+)$/i.exec(nom)?.[1]?.toLowerCase() ?? "";
  const type = (mime ?? "").toLowerCase();
  if (ext === "pdf" || type === "application/pdf") {
    const { extractText, getDocumentProxy } = await import("npm:unpdf@1.8.1");
    const { text } = await extractText(await getDocumentProxy(octets), { mergePages: true });
    return propre(Array.isArray(text) ? text.join("\n") : String(text));
  }
  if (ext === "docx" || type.endsWith("wordprocessingml.document")) {
    const { unzipSync, strFromU8 } = await import("npm:fflate@0.8.2");
    // Seul le corps est ouvert, et pas s'il est démesuré (un .docx est une archive).
    const xml = unzipSync(octets, { filter: (f: { name: string; originalSize: number }) => f.name === "word/document.xml" && f.originalSize < 20 * 1024 * 1024 })["word/document.xml"];
    return xml ? texteWord(strFromU8(xml)) : "";
  }
  if (/^html?$/.test(ext) || type.startsWith("text/html")) return texteHtml(new TextDecoder().decode(octets));
  if (/^(txt|csv)$/.test(ext) || type.startsWith("text/")) return propre(new TextDecoder().decode(octets));
  return "";
}
