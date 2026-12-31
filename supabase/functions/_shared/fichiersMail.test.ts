import { describe, expect, it } from "vitest";
import { fichiersDuMessage, imagesEnLigne, liensDeFichiers, vraiLien } from "./fichiersMail.ts";

const h = (o: Record<string, string>) => Object.entries(o).map(([name, value]) => ({ name, value }));

describe("tout ce qu'on peut sortir d'un mail", () => {
  it("voit la photo collée dans le texte, même sans nom, et met les logos à part", () => {
    const f = fichiersDuMessage({ mimeType: "multipart/mixed", parts: [
      { mimeType: "multipart/related", parts: [
        { mimeType: "text/html", body: { data: "PGI-", size: 3 } },
        { mimeType: "image/jpeg", headers: h({ "Content-ID": "<a1>" }), body: { attachmentId: "A1", size: 900_000 } },
        { mimeType: "image/png", filename: "image001.png", headers: h({ "Content-ID": "<l>" }), body: { attachmentId: "L1", size: 9_000 } },
        { mimeType: "image/png", filename: "image002.png", headers: h({ "Content-ID": "<k>" }), body: { attachmentId: "K1", size: 640_000 } },
      ] },
      { mimeType: "application/pdf", filename: "Brief Nova.pdf", headers: h({ "Content-Disposition": "attachment" }), body: { attachmentId: "P1", size: 50_000 } },
    ] });
    expect(f.map((x) => [x.nom, x.genre, x.piece])).toEqual([["photo-1.jpg", "photo", "A1"], ["image001.png", "decor", "L1"], ["image002.png", "photo", "K1"], ["Brief Nova.pdf", "joint", "P1"]]);
  });
  it("une petite image vraiment jointe n'est pas un logo ; un petit fichier arrive déjà dans le mail", () => {
    expect(fichiersDuMessage({ mimeType: "image/png", filename: "qr.png", headers: h({ "Content-Disposition": "attachment; filename=qr.png", "Content-ID": "<x>" }), body: { data: "AAAA", size: 3 } })).toMatchObject([{ nom: "qr.png", genre: "joint", data: "AAAA" }]);
  });
  it("le texte du mail et une signature chiffrée ne sont pas des fichiers ; ceux d'un mail transféré en sont", () => {
    const f = fichiersDuMessage({ mimeType: "multipart/mixed", parts: [
      { mimeType: "text/plain", body: { data: "YQ", size: 1 } },
      { mimeType: "application/pgp-signature", filename: "signature.asc", body: { attachmentId: "S", size: 300 } },
      { mimeType: "message/rfc822", filename: "Contrat.eml", body: { attachmentId: "E", size: 9000 }, parts: [{ mimeType: "application/pdf", filename: "Contrat.pdf", body: { attachmentId: "D", size: 8000 } }] },
    ] });
    expect(f.map((x) => x.nom)).toEqual(["Contrat.eml", "Contrat.pdf"]);
  });
  it("trouve les liens de transfert et les boutons « Télécharger », pas les autres liens", () => {
    const html = `<a href="https://we.tl/t-abc?x=1&amp;y=2"><b>Vos photos</b></a> <a href="https://nova.test/collection">Le site</a>
      <a class="b" href='https://cdn.nova.test/f/123'>Télécharger le brief</a> <a href="https://nova.test/download/unsubscribe">Download</a>
      <a href="https://docs.google.com/forms/d/e/1/viewform">Formulaire</a><a href="http://nova.test/a.pdf">vieux</a>`;
    expect(liensDeFichiers(html, "Ici : https://drive.google.com/file/d/abcdefghij/view.")).toEqual([
      { nom: "Vos photos", url: "https://we.tl/t-abc?x=1&y=2" }, { nom: "Télécharger le brief", url: "https://cdn.nova.test/f/123" }, { nom: "drive.google.com", url: "https://drive.google.com/file/d/abcdefghij/view" },
    ]);
  });
  it("déballe un lien passé par Outlook ou Google, sans suivre autre chose que du https", () => {
    expect(vraiLien("https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fwe.tl%2Ft-1&amp;data=z")).toBe("https://we.tl/t-1");
    expect(vraiLien("https://www.google.com/url?q=https://we.tl/t-2&sa=D")).toBe("https://we.tl/t-2");
    for (const l of ["javascript:alert(1)", "http://a.fr", "https://www.google.com/url?q=file:///etc/passwd", "https://u:p@a.fr/x", "cid:1"]) expect(vraiLien(l)).toBeNull();
  });
  it("les images d'un site, sans pixel espion ni icône", () => {
    expect(imagesEnLigne(`<img src="https://a.fr/moodboard.jpg" width="600"><img width="1" height="1" src="https://a.fr/x.gif"><img src="https://a.fr/open/track.png"><img src="cid:z"><img src="https://a.fr/i.png" style="width:24px">`)).toEqual(["https://a.fr/moodboard.jpg"]);
  });
});
