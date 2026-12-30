/**
 * Contrat d'apporteur d'affaires : le modèle (réglages, articles, texte) vit dans
 * supabase/functions/_shared/apporteur.ts, partagé avec le connecteur d'Alfred ; ici, le PDF.
 */
import { CONTRACT_CSS, contractArtTitle, contractHead, contractTitle, docHead, docToday, esc, pdfFileTitle } from "./pdfDoc";
import { sigImgHtml } from "./agencySignature";
import { nbspFr } from "./representationContract";
export * from "../../supabase/functions/_shared/apporteur.ts";
import { AP_PREAMBULE, AP_TITLE, apArticles, apDate, apOr, apParties, apAgence, apRef, apTerms, apValue, type ApCfg } from "../../supabase/functions/_shared/apporteur.ts";
import type { ContractSettings } from "../../supabase/functions/_shared/contractSettings.ts";

const v = apValue;
const or = apOr;

function body(text: string): string {
  return nbspFr(text)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (l.startsWith("• ") || l.startsWith("- ") ? `<li>${esc(l.slice(2))}</li>` : `<p>${esc(l)}</p>`))
    .join("")
    .replace(/(<li>.*?<\/li>)+/g, (m) => `<ul>${m}</ul>`);
}

/** Le contrat imprimable (PDF) : même mise en page que les autres contrats (CONTRACT_CSS). */
export function apporteurHTML(c: ApCfg, reglages?: ContractSettings | null): string {
  const ag = apAgence(c, reglages);
  const ref = apRef(c);
  const nom = v(c, "apporteurNom");
  const { agence, apporteur } = apParties(c, reglages);
  const terms = apTerms(c).map((t) => `<div><dt>${esc(t.l)}</dt><dd>${esc(nbspFr(t.v))}</dd></div>`).join("");
  const arts = apArticles(c, reglages)
    .map((a, i) => `<section class="ct-art">${contractArtTitle(String(i + 1), a.title)}${body(a.body)}</section>`)
    .join("");
  const lieu = or(ag.villeSignature, "________________");
  const date = apDate(v(c, "dateSignature")) || "________________";
  const agenceSig = [ag.entrepreneur ? `${ag.entrepreneur} EI` : "", ag.nomCommercial].filter(Boolean).join("\n");
  return `${docHead(pdfFileTitle("Contrat apporteur d'affaires", nom), CONTRACT_CSS)}<body><div class="wrap ct">
${contractHead(ag.nomCommercial, ag.accroche, ["<b>Apport d'affaires</b>", `Réf. ${esc(ref)} · ${esc(docToday())}`, "Confidentiel"])}
${contractTitle(AP_TITLE, `${ag.nomCommercial} × ${nom || "[Apporteur]"}`)}
<section class="ct-art" style="margin-top:9mm"><h2>Entre les soussignés</h2>${body(agence)}<p>Ci-après « l'Agence »,</p><p>ET</p>${body(apporteur)}<p>Ci-après « l'Apporteur ». Ensemble « les Parties ».</p></section>
<section class="ct-art"><h2>Préambule</h2>${body(AP_PREAMBULE)}</section>
<section class="ct-art"><h2>L'essentiel</h2><dl class="ct-terms">${terms}</dl></section>
${arts}
<div class="ct-sign"><p class="place">${esc(`Fait à ${lieu}, le ${date}, en deux exemplaires.`)}</p><div class="cols">
  <div><div class="who">Pour l'Agence</div><div class="det">${esc(agenceSig)}</div><div class="box">${sigImgHtml()}</div></div>
  <div><div class="who">Pour l'Apporteur</div><div class="det">${esc(nom || "")}</div><div class="box"></div><div class="cap">Date et signature, précédées de « Lu et approuvé »</div></div>
</div></div>
<div class="ct-legal">Contrat d'apport d'affaires régi par le droit français · Conforme RGPD (UE 2016/679) · Document généré par TTP Suite.</div>
</div></body></html>`;
}

