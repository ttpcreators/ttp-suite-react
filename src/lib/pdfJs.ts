/** pdf.js, chargé à la demande (version « legacy » : les iPhone d'avant iOS 18 aussi). */
export async function chargerPdfJs() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
  return pdfjs;
}
