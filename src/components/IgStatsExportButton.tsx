/**
 * Bouton « Exporter les stats » de la carte « Instagram du jour » (fiche créateur, agence) :
 * le document de preuve des statistiques Instagram privées, à envoyer à une marque.
 * Données et HTML : src/lib/igStatsExport.ts. Fichier PDF : htmlToPdfAttachment
 * (repli : boîte d'impression « Enregistrer en PDF »).
 *
 * Ordinateur : le PDF se télécharge. Téléphone qui sait partager un fichier (iPhone) : le
 * PDF est préparé, puis « Partager » ouvre le menu du téléphone DANS le clic (iPhone
 * refuse le menu après une attente) ; « Télécharger » reste possible.
 * Rien ne s'affiche sans statistiques privées.
 */
import { useMemo, useState } from "react";
import { Download, FileDown, Share } from "@/components/icons";
import { Spin } from "@/components/ui/loader";
import { toast } from "@/components/ui/toast";
import { supabase } from "@/lib/supabase";
import { buildIgStatsDoc, igStatsHtml, type IgStatsPost } from "@/lib/igStatsExport";
import { htmlToPdfAttachment } from "@/lib/htmlPdf";
import { printHtml } from "@/lib/printPdf";
import { envFichierNavigateur, partagerFichier, peutPartagerFichier } from "@/lib/partage";
import type { IgCreator } from "@/lib/instagram";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const btn =
  "flex min-h-9 items-center gap-1.5 rounded-full border border-border px-3 text-[11px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:opacity-50";

function coarsePointer(): boolean {
  try {
    return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

/** Image d'un post en data URL (le PDF ne lit pas les images d'une autre origine). null si elle ne charge pas. */
async function thumbDataUrl(path: string): Promise<string | null> {
  const url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  if (!url) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) return null;
    return await new Promise<string | null>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(typeof r.result === "string" ? r.result : null);
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function base64ToFile(b64: string, name: string, type: string): File {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], name, { type });
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function IgStatsExportButton({ name, ig, big }: { name: string; ig: IgCreator | null | undefined; /** Espace créateur : gros bouton. */ big?: boolean }) {
  const t = useT();
  const cls = big ? "flex h-11 items-center gap-2 rounded-full bg-foreground px-5 text-[15px] font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50" : btn;
  const doc = useMemo(() => buildIgStatsDoc({ name, ig }), [name, ig]);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<File | null>(null);
  if (!doc) return null;

  const exporter = async () => {
    setBusy(true);
    setReady(null);
    const thumbs = new Map<string, string>();
    await Promise.all(
      doc.posts.map(async (p) => {
        const src = p.thumb ? await thumbDataUrl(p.thumb) : null;
        if (src) thumbs.set(p.id, src);
      }),
    );
    const html = igStatsHtml(doc, (p: IgStatsPost) => thumbs.get(p.id) ?? null);
    try {
      const att = await htmlToPdfAttachment(html);
      const file = base64ToFile(att.contentBase64, att.filename, att.mimeType);
      if (coarsePointer() && peutPartagerFichier(file, envFichierNavigateur())) {
        setReady(file);
      } else {
        download(file);
        toast(t("PDF téléchargé ✓"));
      }
    } catch {
      // Fichier impossible (polices, réseau) : la boîte d'impression, « Enregistrer en PDF ».
      printHtml(html);
      toast(t("Choisis « Enregistrer en PDF »"));
    } finally {
      setBusy(false);
    }
  };

  // Dans le clic, sans attente : sinon l'iPhone refuse d'ouvrir le menu de partage.
  const partager = (file: File) => {
    void partagerFichier(file, doc.fileTitle, envFichierNavigateur()).then((r) => {
      if (r === "echec") {
        download(file);
        toast(t("PDF téléchargé ✓"));
      }
    });
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-2", !big && "mt-3")}>
      <button
        type="button"
        onClick={exporter}
        disabled={busy}
        title={t("Document de preuve pour une marque : chiffres clés, audience et meilleurs posts (statistiques privées données par Meta)")}
        className={cls}
      >
        {busy ? <Spin size={14} /> : <FileDown className={big ? "h-4 w-4" : "h-3.5 w-3.5"} />} {big ? t("Exporter mes stats en PDF") : t("Exporter les stats")}
      </button>
      {ready && (
        <>
          <button type="button" onClick={() => partager(ready)} className={btn}>
            <Share className="h-3.5 w-3.5" /> {t("Partager")}
          </button>
          <button type="button" onClick={() => download(ready)} className={btn}>
            <Download className="h-3.5 w-3.5" /> {t("Télécharger")}
          </button>
        </>
      )}
    </div>
  );
}
