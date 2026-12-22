import type { ReactNode } from "react";
import { Eye } from "@/components/icons";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { cn } from "@/lib/utils";

/**
 * Pièces communes des cartes « Instagram du jour », « TikTok du jour » et « YouTube du jour »
 * de la fiche créateur (agence) : la carte, son titre, les tuiles de chiffres, les boutons et
 * les vignettes de vidéos. Une seule allure pour les trois réseaux, rien sous 12 px.
 */

/** La carte : `@container`, pour que les tuiles passent de 2 à 4 par rangée quand elle est large. */
export const CARTE_RESEAU = "@container rounded-[20px] border border-border bg-surface p-4 shadow-card md:p-5";
/** Bouton clair de la carte (Connecter, Exporter, Copier le lien). */
export const BTN_RESEAU =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[12px] border border-input bg-surface px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover disabled:opacity-50";
/** Bouton discret, sans bord (Actualiser, Déconnecter). */
export const BTN_RESEAU_DISCRET =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[12px] px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground disabled:opacity-50";
/** Phrase d'explication quand il n'y a pas de chiffres. */
export const NOTE_RESEAU = "rounded-[12px] bg-field px-3.5 py-3 text-[13px] leading-snug text-muted-foreground";
/** Petite précision sous un bloc (source, date). */
export const PRECISION_RESEAU = "text-[12px] leading-snug text-muted-foreground";
/** Message brut renvoyé par la plateforme (pour comprendre un refus). */
export const BRUT_RESEAU = "break-words rounded-[12px] bg-field px-3 py-2 font-mono text-[12px] leading-snug text-muted-foreground";
/** Le bas de la carte : l'état de la connexion, sous un filet. */
export const PIED_RESEAU = "mt-4 border-t border-border pt-4";

/** Le titre de la carte (logo du réseau + nom), avec son action à droite. */
export function TitreReseau({ platform, children, action }: { platform: "instagram" | "tiktok" | "youtube"; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex min-h-9 items-center justify-between gap-2">
      <h2 className="flex min-w-0 items-center gap-2 text-[17px] font-medium leading-tight text-foreground">
        <PlatformIcon platform={platform} className="h-[18px] w-[18px] shrink-0 text-muted-foreground" /> <span className="truncate">{children}</span>
      </h2>
      {action}
    </div>
  );
}

/**
 * Les tuiles de chiffres : 2 par rangée, 4 quand la carte est large. Chaque tuile pose ses trois
 * lignes (libellé, valeur, précision) sur les rangées de la grille (`subgrid`) : dans une même
 * rangée les valeurs restent alignées, même quand un libellé passe sur deux lignes.
 */
export function Tuiles({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("-mb-2 grid grid-cols-2 gap-x-2 @xl:grid-cols-4", className)}>{children}</div>;
}

/** Un chiffre : son libellé, sa valeur, une précision. */
export function Tuile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="row-span-3 mb-2 grid min-w-0 grid-rows-subgrid rounded-[12px] bg-field px-3 py-2.5">
      <div className="text-[12px] leading-snug text-muted-foreground">{label}</div>
      <div className="truncate pt-0.5 text-[16px] font-medium tabular-nums tracking-tight text-foreground">{value}</div>
      <div className="text-[12px] leading-snug text-muted-foreground">{sub}</div>
    </div>
  );
}

/** Une vidéo récente : sa couverture, ses vues en bas, « Sponso » si c'est un contenu payé. */
export function VignetteVideo({ url, title, cover, views, paid, className }: { url: string; title?: string; cover?: string | null; views: string; paid?: boolean; className?: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" title={title} className={cn("relative h-[104px] shrink-0 overflow-hidden rounded-[12px] bg-field", className)}>
      {cover && <img src={cover} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />}
      {paid && <span className="absolute left-1 top-1 rounded-md bg-black/70 px-1 text-[12px] font-medium leading-[18px] text-white">Sponso</span>}
      <span className="absolute bottom-1 left-1 flex max-w-[calc(100%-8px)] items-center gap-0.5 rounded-md bg-black/70 px-1 text-[12px] font-medium leading-[18px] tabular-nums text-white">
        <Eye className="h-3 w-3 shrink-0" />{views}
      </span>
    </a>
  );
}
