import { toast } from "@/components/ui/toast";
import { estAppNative } from "./appNative";
import { natif } from "./natif";
import { APP_ORIGIN } from "./pdfDoc";
import { pdfAttachmentName } from "./pdfLayout";

const locaux = new Map<string, Promise<string>>();
const enDonnees = async (chemin: string) => {
  const blob = await (await fetch(`/${chemin}`)).blob();
  return new Promise<string>((ok, non) => {
    const f = new FileReader();
    f.onload = () => ok(String(f.result));
    f.onerror = non;
    f.readAsDataURL(blob);
  });
};
/** Les polices et le logo viennent de l'app, pas d'internet : le PDF s'ouvre vite, même sans réseau. */
async function avecFichiersLocaux(html: string): Promise<string> {
  const chemins = [...new Set([...html.matchAll(new RegExp(`${APP_ORIGIN}/((?:fonts/|proposition/)?[\\w.-]+\\.(?:woff2?|ttf|png|svg))`, "g"))].map((m) => m[1]))];
  for (const c of chemins) {
    if (!locaux.has(c)) locaux.set(c, enDonnees(c));
    try {
      html = html.replaceAll(`${APP_ORIGIN}/${c}`, await locaux.get(c)!);
    } catch {
      locaux.delete(c); // l'adresse en ligne reste dans le document
    }
  }
  return html;
}

let enCours = false;
async function pdfIphone(html: string): Promise<void> {
  if (enCours) return; // deux appuis de suite : un seul document
  enCours = true;
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const complet = await avecFichiersLocaux(html);
    const r = await natif((p) => p.pdf({ html: complet, nom: pdfAttachmentName(doc.title), contrat: !!doc.querySelector(".ct"), plein: doc.body.classList.contains("plein") }));
    if (!r?.ouvert) toast("PDF non créé, réessaie");
  } finally {
    enCours = false;
  }
}

/** Dit où choisir « PDF » dans la fenêtre d'impression (ordinateur ; l'app iPhone ouvre le PDF). */
export function aideImpression(): void {
  if (!estAppNative()) toast("Dans la fenêtre : choisis « Enregistrer au format PDF »");
}

/**
 * Ouvre la boîte d'impression du navigateur sur un document HTML → l'utilisateur
 * choisit « Enregistrer au format PDF » (destination PDF). 0 €, texte NET
 * (vectoriel, pas une image floue), pagination gérée par le CSS @media print.
 *
 * Utilise un iframe caché same-origin (pas de pop-up → jamais bloqué), retiré
 * après impression. Le nom de fichier proposé = le <title> du document HTML : Chrome
 * prend celui de la PAGE (pas de l'iframe), donc on le prête à la page le temps
 * d'imprimer, puis on remet l'ancien.
 *
 * App iPhone : iOS n'imprime pas depuis une page. `TTPPdf.swift` en fait un vrai PDF, ouvert
 * dans la visionneuse (partager, enregistrer, imprimer).
 */
export function printHtml(html: string): void {
  if (estAppNative()) return void pdfIphone(html);
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  // Bac à sable : aucun script du document ne s'exécute (un nom de marque ou un texte collé
  // ne peut rien faire dans l'app). allow-same-origin garde la lecture des polices et des
  // images depuis l'app, allow-modals garde la boîte d'impression.
  iframe.setAttribute("sandbox", "allow-same-origin allow-modals");
  iframe.srcdoc = html; // same-origin → contentWindow.print() autorisé

  let done = false;
  const pageTitle = document.title;
  const cleanup = () => {
    if (done) return;
    done = true;
    document.title = pageTitle;
    setTimeout(() => iframe.remove(), 1000); // laisse le dialogue s'ouvrir
  };

  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) {
      iframe.remove();
      return;
    }
    // Attendre les polices du document (Instrument Serif/Sans) et ses images, sinon la
    // boîte d'impression peut figer une police de repli ou un logo absent. 3 s au plus.
    const doc = win.document;
    const images = Array.from(doc.images).map((img) =>
      img.complete ? Promise.resolve() : new Promise<void>((r) => { img.onload = img.onerror = () => r(); }),
    );
    const ready = Promise.all([doc.fonts ? doc.fonts.ready.then(() => undefined) : Promise.resolve(), ...images]);
    const timeout = new Promise<void>((r) => setTimeout(r, 3000));
    void Promise.race([ready, timeout]).then(() => {
      try {
        if (doc.title.trim()) document.title = doc.title.trim();
        win.focus();
        win.addEventListener("afterprint", cleanup);
        win.print();
        setTimeout(cleanup, 60000); // filet si afterprint ne se déclenche pas
      } catch {
        document.title = pageTitle;
        iframe.remove();
      }
    });
  };

  document.body.appendChild(iframe);
}
