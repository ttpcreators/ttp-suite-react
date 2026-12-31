import { useEffect, useMemo, useState } from "react";
import { ChevronRight, ExternalLink } from "@/components/icons";
import { controlerBiosKit } from "@/components/kit-check";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { supabase } from "@/lib/supabase";
import { StatusPill } from "@/components/ui/status-pill";
import { useIsPhone } from "@/lib/iosUi";
import type { StatusTone } from "@/lib/statusTone";
import { todayISO } from "@/lib/dates";
import { ilYAJours, ouverturesParCreateur, texteOuvertures, type Ouverture } from "@/lib/mediakitOuvertures";
import { lienInterne } from "@/lib/mediakitSlug";
import { cn, titleCase } from "@/lib/utils";
import { siteSlugFor, type MkRow } from "@/lib/mediakitSlug";
import { chiffresAnciens, derniersChiffres, kitEtat, type KitEtat } from "@/lib/mediakitRoster";
import type { CreatorLite } from "@/lib/useCreators";
import { jourCourt, type Mesure } from "../../supabase/functions/_shared/mediakitControle.ts";
import { LoadingRows } from "@/components/ui/loading";

type Blob = { id: string; mediakit: unknown; ig: unknown; tt: unknown; yt: unknown };

type Etat = { label: string; /** Téléphone : la pastille à droite. */ court: string; tone: StatusTone; dot: string; alerte?: boolean };
const ETAT: Record<KitEtat, Etat> = {
  rempli: { label: "Kit rempli", court: "Prêt", tone: "ok", dot: "bg-ok" },
  incomplet: { label: "À compléter", court: "À compléter", tone: "wait", dot: "bg-wait" },
  vide: { label: "Kit vide", court: "Vide", tone: "closed", dot: "bg-closed" },
};

/** État affiché : un kit rempli dont la bio est à revoir le dit à la place de « Kit rempli ». */
function etatAffiche(etat: KitEtat, mediakit: unknown): Etat {
  if (etat !== "rempli") return ETAT[etat];
  const bio = controlerBiosKit(mediakit);
  if (bio.perimes.length) return { label: "Abonnés à revoir dans la bio", court: "Bio à revoir", tone: "wait", dot: "bg-wait", alerte: true };
  if (bio.anglaiseManquante) return { label: "Bio anglaise manquante", court: "Sans anglais", tone: "wait", dot: "bg-wait" };
  return ETAT.rempli;
}

/**
 * Liste du roster dans l'onglet Media kit › Créateurs (avant de choisir un créateur) :
 * état du kit (ou bio à revoir), date des derniers chiffres réels (signalée au delà de 2 mois) et lien vers
 * la page publique. Un clic ouvre le kit, comme le menu « Choisir un créateur ».
 * Réutilise la liste des créateurs, les adresses publiques et les mesures déjà chargées
 * par l'éditeur ; seuls les blobs (kit et relevés) sont lus ici.
 */
export function MediakitRoster({
  creators,
  siteRows,
  mesures,
  onOpen,
}: {
  creators: CreatorLite[];
  siteRows: MkRow[] | null;
  mesures: Mesure[];
  onOpen: (id: string) => void;
}) {
  const phone = useIsPhone();
  const [blobs, setBlobs] = useState<Record<string, Blob> | null>(null);
  const [ouvertures, setOuvertures] = useState<Map<string, number> | null>(null);
  useEffect(() => {
    let alive = true;
    supabase
      .from("creators")
      .select("id, mediakit, ig, tt, yt")
      .then(({ data, error }) => {
        if (!alive || error) return;
        const m: Record<string, Blob> = {};
        for (const r of (data as Blob[] | null) ?? []) m[r.id] = r;
        setBlobs(m);
      });
    // Compteur anonyme du site, 7 derniers jours (null : table pas encore en place, rien d'affiché).
    supabase
      .from("mediakit_ouvertures")
      .select("creator_id,jour,n")
      .gte("jour", ilYAJours(todayISO(), 6))
      .then(({ data, error }) => {
        if (alive && !error) setOuvertures(ouverturesParCreateur((data as Ouverture[] | null) ?? []));
      });
    return () => {
      alive = false;
    };
  }, []);

  const rows = useMemo(() => {
    const list = creators.map((c) => {
      const b = blobs?.[c.id];
      const etat = b ? kitEtat(b.mediakit) : null;
      const date = b ? derniersChiffres({ name: c.name, mediakit: b.mediakit, ig: b.ig, tt: b.tt, yt: b.yt }, mesures) : null;
      const slugSaisi = (b?.mediakit as { slug?: string } | null)?.slug;
      const slug = siteRows ? siteSlugFor(siteRows, c.name, slugSaisi) : undefined;
      const inactif = (c.status ?? "actif") === "inactif";
      return { c, etat, affiche: etat && b ? etatAffiche(etat, b.mediakit) : null, date, inactif, url: slug && etat && etat !== "vide" ? `ttpcreators.pro/mediakit/${slug}` : null };
    });
    // Créateurs actifs d'abord, l'ordre du roster est gardé.
    return [...list.filter((r) => !r.inactif), ...list.filter((r) => r.inactif)];
  }, [creators, blobs, siteRows, mesures]);

  if (creators.length === 0) {
    return <LoadingRows label="Chargement" />;
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="lignes overflow-hidden rounded-2xl border border-border bg-surface">
        {rows.map(({ c, affiche, date, inactif, url }, i) => {
          const vieux = chiffresAnciens(date);
          return (
            <div
              key={c.id}
              role="button"
              tabIndex={0}
              onClick={() => onOpen(c.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpen(c.id);
                }
              }}
              className={cn("flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-rowhover iphone:[--retrait:68px]", i > 0 && "border-t border-border", inactif && "opacity-60")}
            >
              <CreatorAvatar name={c.name} photoUrl={c.photo_url} className="h-9 w-9 shrink-0 rounded-[32%] iphone:h-10 iphone:w-10" />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-[14px] font-semibold text-foreground iphone:text-[15px] iphone:font-normal">{titleCase(c.name)}</span>
                  {inactif && <span className="shrink-0 text-[11px] text-faint">inactif</span>}
                </div>
                {phone ? (
                  <span className="block truncate text-[13px] text-muted-foreground">
                    {!blobs ? "…" : [date ? (vieux ? `Chiffres du ${jourCourt(date)}, à revoir` : `Chiffres du ${jourCourt(date)}`) : "Aucun chiffre", ouvertures?.get(c.id) ? `${ouvertures.get(c.id)} vues en 7 j` : ""].filter(Boolean).join(" · ")}
                  </span>
                ) : (
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-muted-foreground">
                  {affiche ? (
                    <span className={cn("flex items-center gap-1.5", affiche.alerte && "font-medium text-wait")}>
                      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", affiche.dot)} />
                      {affiche.label}
                    </span>
                  ) : (
                    <span className="text-faint">…</span>
                  )}
                  {blobs && (
                    <span className={cn(vieux && "font-medium text-wait")}>
                      {date ? `Chiffres du ${jourCourt(date)}${vieux ? ", à mettre à jour" : ""}` : "Aucun chiffre relevé"}
                    </span>
                  )}
                  {url && (
                    <a
                      href={lienInterne(`https://${url}/`)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="flex min-w-0 items-center gap-1 text-primary hover:underline"
                    >
                      <ExternalLink className="h-3 w-3 shrink-0" />
                      <span className="truncate">{url}</span>
                    </a>
                  )}
                </div>
                )}
              </div>
              {phone && affiche && <StatusPill tone={affiche.tone} size="xs">{affiche.court}</StatusPill>}
              {!phone && ouvertures?.get(c.id) ? (
                <span className="shrink-0 text-right text-[12px] leading-tight tabular-nums text-foreground">
                  <span className="sm:hidden">{ouvertures.get(c.id)} ouv.</span>
                  <span className="hidden sm:inline">{texteOuvertures(ouvertures.get(c.id)!)}</span>
                  <span className="block text-[11px] text-faint">sur 7 j</span>
                </span>
              ) : null}
              <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
            </div>
          );
        })}
      </div>
    </div>
  );
}
