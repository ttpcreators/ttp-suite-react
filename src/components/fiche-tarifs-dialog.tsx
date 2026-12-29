/**
 * « Fiche PDF » de la page Tarifs : la fiche de prix d'un créateur du roster, à envoyer à
 * une marque qui demande ses tarifs. On coche ce qu'elle doit voir et on nomme le fichier,
 * puis le PDF se télécharge (téléphone : « Partager ») ou part déjà joint dans le rédacteur
 * de mails de l'app.
 * Contenu et HTML : src/lib/ficheTarifs.ts. Fichier PDF : htmlToPdfAttachment (repli : la
 * boîte d'impression, « Enregistrer en PDF »). Le prix plancher n'entre jamais dans la fiche.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Mail, Share, X } from "@/components/icons";
import { Overlay } from "@/components/mobile/ios-sheet";
import { Spin } from "@/components/ui/loader";
import { toast } from "@/components/ui/toast";
import { TitreChamp } from "@/components/ui/titre-champ";
import { construireFiche, ficheTarifsHtml, lignesFiche, titreFiche, type FicheTarifs } from "@/lib/ficheTarifs";
import { base64EnFichier, pointeurTactile, telechargerFichier } from "@/lib/fichierNavigateur";
import { htmlToPdfAttachment } from "@/lib/htmlPdf";
import type { OutAttachment } from "@/lib/mailSend";
import { formatEuro } from "@/lib/money";
import { envFichierNavigateur, partagerFichier, peutPartagerFichier } from "@/lib/partage";
import { docToday } from "@/lib/pdfDoc";
import { printHtml } from "@/lib/printPdf";
import type { Grille } from "@/lib/prixGrille";
import { cn } from "@/lib/utils";

const CHAMP =
  "h-10 w-full min-w-0 rounded-[14px] border border-border bg-surface px-3 text-[14px] text-foreground outline-none placeholder:text-faint focus:border-primary max-md:h-11 max-md:text-[16px]";
const ETIQUETTE = "mb-1 block text-[12px] text-muted-foreground";
const PRIMAIRE =
  "flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40";
const SECONDAIRE =
  "flex h-11 items-center justify-center gap-2 rounded-full bg-surface px-4 text-[14px] font-medium text-foreground ring-1 ring-border transition-colors hover:bg-rowhover disabled:opacity-40";

/**
 * Photo du créateur recadrée au carré, en data URL : le fichier PDF ne lit pas une image
 * d'une autre origine, et il étire une image qui n'a pas la forme de sa case. null si elle
 * ne charge pas (la fiche montre alors ses initiales).
 */
async function photoCarree(url: string, cote = 480): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  let objet = "";
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) return null;
    objet = URL.createObjectURL(blob);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("image illisible"));
      i.src = objet;
    });
    const c = Math.min(img.naturalWidth, img.naturalHeight);
    if (!c) return null;
    const toile = document.createElement("canvas");
    toile.width = toile.height = Math.min(cote, c);
    const ctx = toile.getContext("2d");
    if (!ctx) return null;
    // Fond blanc : une photo à fond transparent ne devient pas noire en JPEG.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, toile.width, toile.height);
    ctx.drawImage(img, (img.naturalWidth - c) / 2, (img.naturalHeight - c) / 2, c, c, 0, 0, toile.width, toile.height);
    return toile.toDataURL("image/jpeg", 0.9);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    if (objet) URL.revokeObjectURL(objet);
  }
}

function Ligne({ coche, onChange, titre, detail, prix }: { coche: boolean; onChange: (v: boolean) => void; titre: string; detail: string; prix: string }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
      <input type="checkbox" checked={coche} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 shrink-0 accent-[var(--primary)] max-md:h-5 max-md:w-5" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] text-foreground">{titre}</span>
        <span className="block text-[12px] leading-snug text-muted-foreground">{detail}</span>
      </span>
      <span className={cn("shrink-0 text-[14px] font-semibold tabular-nums", coche ? "text-foreground" : "text-muted-foreground")}>{prix}</span>
    </label>
  );
}

export function FicheTarifsDialog({ profil, g, franchise, onMail, onClose }: {
  profil: { nom: string; handle: string | null; photo: string | null; abonnes: number | null };
  g: Grille;
  /** Agence en franchise de TVA : la fiche le rappelle. */
  franchise: boolean;
  /** « Envoyer par mail » : le PDF prêt, à joindre dans le rédacteur de l'app. */
  onMail: (pdf: OutAttachment, fiche: FicheTarifs) => void;
  onClose: () => void;
}) {
  const dispo = useMemo(() => lignesFiche(g), [g]);
  const [garde, setGarde] = useState<ReadonlySet<string>>(() => new Set([...dispo.formats, ...dispo.packs].map((x) => x.id)));
  const [marque, setMarque] = useState("");
  // null : le nom d'office, qui suit la marque ; sinon ce que la personne a écrit.
  const [titre, setTitre] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<"pdf" | "mail" | null>(null);
  const [date] = useState(() => docToday());
  const fiche = useMemo(
    () => construireFiche({ nom: profil.nom, handle: profil.handle, abonnes: profil.abonnes, g, garder: [...garde], marque, titre, franchise, date }),
    [profil.nom, profil.handle, profil.abonnes, g, garde, marque, titre, franchise, date],
  );
  // Téléphone : le PDF prêt de CETTE fiche, à partager dans le clic (l'iPhone refuse le menu
  // de partage après une attente). Une case ou un nom changé : il est à refaire.
  const [pret, setPret] = useState<{ fichier: File; pour: FicheTarifs } | null>(null);
  const fichierPret = pret && pret.pour === fiche ? pret.fichier : null;
  const vide = fiche.formats.length + fiche.packs.length === 0;

  const cocher = (id: string, oui: boolean) =>
    setGarde((cur) => {
      const s = new Set(cur);
      if (oui) s.add(id);
      else s.delete(id);
      return s;
    });

  const fabriquer = async (): Promise<{ html: string; pdf: OutAttachment | null }> => {
    const photo = profil.photo ? await photoCarree(profil.photo) : null;
    const html = ficheTarifsHtml(fiche, photo);
    return { html, pdf: await htmlToPdfAttachment(html).catch(() => null) };
  };

  const telecharger = async () => {
    if (occupe || vide) return;
    setOccupe("pdf");
    try {
      const { html, pdf } = await fabriquer();
      if (!pdf) {
        // Fichier impossible (polices, réseau) : la boîte d'impression, « Enregistrer en PDF ».
        printHtml(html);
        return toast("Choisis « Enregistrer en PDF »");
      }
      const fichier = base64EnFichier(pdf.contentBase64, pdf.filename, pdf.mimeType);
      if (pointeurTactile() && peutPartagerFichier(fichier, envFichierNavigateur())) return setPret({ fichier, pour: fiche });
      telechargerFichier(fichier);
      toast("PDF téléchargé ✓");
      onClose();
    } finally {
      setOccupe(null);
    }
  };

  const envoyer = async () => {
    if (occupe || vide) return;
    setOccupe("mail");
    try {
      const { pdf } = await fabriquer();
      if (!pdf) return toast("Le PDF n'a pas pu se joindre. Clique sur « Télécharger le PDF », puis joins le fichier au mail.", { variant: "warning" });
      onMail(pdf, fiche);
    } finally {
      setOccupe(null);
    }
  };

  // Dans le clic, sans attente : sinon l'iPhone refuse d'ouvrir le menu de partage.
  const partager = (fichier: File) => {
    void partagerFichier(fichier, fiche.titre, envFichierNavigateur()).then((r) => {
      if (r === "echec") {
        telechargerFichier(fichier);
        toast("PDF téléchargé ✓");
      }
    });
  };

  // Clavier : la fenêtre prend le focus à l'ouverture, Échap la ferme (et elle seule, même
  // si un mail est ouvert derrière).
  const boite = useRef<HTMLDivElement>(null);
  useEffect(() => {
    boite.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const titreFenetre = `Fiche tarifs de ${profil.nom}`;
  return (
    <Overlay className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClose={onClose} label={titreFenetre}>
      <div
        ref={boite}
        role="dialog"
        aria-modal="true"
        aria-label={titreFenetre}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full flex-col gap-4 overflow-y-auto rounded-t-[24px] bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] outline-none sm:max-w-[640px] sm:rounded-[24px]"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-[16px] font-semibold text-foreground">{titreFenetre}</div>
            <div className="text-[13px] text-muted-foreground">Un PDF pour une marque. Coche ce qu'elle doit voir.</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="min-w-0">
            <span className={ETIQUETTE}><TitreChamp>Marque, si la fiche est pour elle</TitreChamp></span>
            <input value={marque} onChange={(e) => setMarque(e.target.value)} placeholder="Nom de la marque" maxLength={60} className={CHAMP} />
          </label>
          <label className="min-w-0">
            <span className={ETIQUETTE}>Nom du fichier</span>
            <span className="relative block">
              <input value={titre ?? titreFiche(profil.nom, marque)} onChange={(e) => setTitre(e.target.value)} placeholder={titreFiche(profil.nom, marque)} maxLength={120} className={cn(CHAMP, "pr-12")} />
              <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground">.pdf</span>
            </span>
            {/* Signes qu'un nom de fichier refuse (/ : ? …) : le nom réellement donné au fichier. */}
            {titre !== null && titre.trim() !== "" && titre.trim() !== fiche.titre && (
              <span className="mt-1 block text-[12px] text-muted-foreground">Enregistré sous « {fiche.titre}.pdf »</span>
            )}
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Deux listes de même hauteur, même si une ligne passe sur deux lignes. */}
          <div role="group" aria-labelledby="fiche-tarifs-unite" className="flex min-w-0 flex-col">
            <div id="fiche-tarifs-unite" className="mb-1.5 text-[13px] font-semibold text-foreground">Tarifs à l'unité</div>
            <div className="flex-1 divide-y divide-border rounded-[20px] bg-panel px-3.5">
              {dispo.formats.map((f) => (
                <Ligne key={f.id} coche={garde.has(f.id)} onChange={(v) => cocher(f.id, v)} titre={f.libelle} detail={f.detail} prix={formatEuro(f.prix)} />
              ))}
            </div>
          </div>
          <div role="group" aria-labelledby="fiche-tarifs-packs" className="flex min-w-0 flex-col">
            <div id="fiche-tarifs-packs" className="mb-1.5 text-[13px] font-semibold text-foreground">Packs</div>
            <div className="flex-1 divide-y divide-border rounded-[20px] bg-panel px-3.5">
              {dispo.packs.map((p) => (
                <Ligne key={p.id} coche={garde.has(p.id)} onChange={(v) => cocher(p.id, v)} titre={p.nom} detail={p.contenu} prix={formatEuro(p.prix)} />
              ))}
            </div>
          </div>
        </div>

        {g.aVerifier.length > 0 && (
          <div className="rounded-xl bg-[var(--st-wait-bg)] p-3 text-[12px] text-[var(--st-wait)]">
            <div className="font-medium">À vérifier avant d'envoyer</div>
            <ul className="mt-1 flex flex-col gap-0.5">
              {g.aVerifier.map((x) => <li key={x}>{x}</li>)}
            </ul>
          </div>
        )}

        <p className="text-[12px] text-muted-foreground">
          {vide ? "Coche au moins une ligne. " : ""}Le prix plancher et le calcul ne sont pas dans la fiche. Aucun prix ne part vers une marque sans la validation de Marc.
        </p>

        {fichierPret ? (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => partager(fichierPret)} className={PRIMAIRE}>
              <Share className="h-4 w-4" /> Partager
            </button>
            <button type="button" onClick={() => { telechargerFichier(fichierPret); toast("PDF téléchargé ✓"); }} className={SECONDAIRE}>
              <Download className="h-4 w-4" /> Télécharger
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => void telecharger()} disabled={vide || !!occupe} className={cn(PRIMAIRE, "sm:order-2")}>
              {occupe === "pdf" ? <Spin size={14} /> : <Download className="h-4 w-4" />} Télécharger le PDF
            </button>
            <button type="button" onClick={() => void envoyer()} disabled={vide || !!occupe} className={SECONDAIRE}>
              {occupe === "mail" ? <Spin size={14} /> : <Mail className="h-4 w-4" />} Envoyer par mail
            </button>
          </div>
        )}
      </div>
    </Overlay>
  );
}
