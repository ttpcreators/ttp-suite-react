import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, Download } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { cn, initials, titleCase } from "@/lib/utils";
import { formatEuro } from "@/lib/money";
import { fmtCompact } from "@/lib/timeSeries";
import { photoDocument } from "@/lib/photoDocument";
import { printHtml } from "@/lib/printPdf";
import { rapportPdf } from "@/lib/rapportPdf";
import { buildMonthlyReport, currentMonth, monthLabel, phraseDuMois, shiftMonth, type MonthlyReport as Report, type PlatformStat, type ReportData } from "@/lib/monthlyReport";
import { useLang, useT, type Lang } from "@/lib/i18n";
import { AnneauLueur } from "@/components/ui/anneau-lueur";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingRows } from "@/components/ui/loading";
import { CarteTotal } from "@/components/ui/carte-total";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { useIsPhone } from "@/lib/iosUi";
import { StatusPill } from "@/components/ui/status-pill";

/**
 * Rapport mensuel d'un créateur (espace créateur + fiche créateur côté agence) : sa part, son
 * année, ses collabs, son audience et ce que l'agence lui a apporté. L'écran et le PDF
 * (src/lib/rapportPdf.ts) racontent la même chose dans le même ordre. Données : fonction serveur
 * `creator-report`. Une partie sans rien n'apparaît pas.
 */
const cap = (s: string) => s.charAt(0).toLocaleUpperCase("fr") + s.slice(1);
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmtCompact(Math.abs(n))}`;
const CARTE = "rounded-[24px] bg-surface p-4 md:border md:border-border md:p-5 md:shadow-card";

function Partie({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <section className={CARTE}>
      <h3 className="mb-2 text-[17px] font-medium tracking-[-0.01em] text-foreground">{titre}</h3>
      {children}
    </section>
  );
}

/** Une marque : ses initiales, son nom, le détail, et à droite son état ou son montant. */
function Marque({ nom, detail, premiere, children }: { nom: string; detail?: string; premiere: boolean; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-field text-[13px] font-medium text-muted-foreground">{initials(nom)}</span>
      <div className={cn("flex min-h-[60px] min-w-0 flex-1 items-center justify-between gap-3 py-2.5", !premiere && "border-t border-border")}>
        <div className="min-w-0">
          <p className="truncate text-[16px] leading-snug text-foreground">{nom}</p>
          {detail && <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{detail}</p>}
        </div>
        {children}
      </div>
    </li>
  );
}

/**
 * La couverture, en verre liquide sur la photo du créateur (`.verre-liquide`, index.css) : le mois et
 * ses flèches, sa part, et l'anneau qui se referme à mesure que l'argent rentre. Un mois sans facture montre à la place ce qui s'y est passé : jamais une carte vide.
 */
function Couverture({ r, nom, photo, argent, mois, lang, onMois, onPdf, children }: {
  r: Report | null; nom: string; photo?: string | null; argent: boolean; mois: string; lang: Lang;
  onMois: (m: string) => void; onPdf: () => void; children?: ReactNode;
}) {
  const t = useT();
  const [nomMois, an] = monthLabel(mois, lang).split(" ");
  const e = r?.earnings;
  const part = e && e.share > 0 ? e.cashed / e.share : 0;
  const montre = !!e && argent && (e.share > 0 || e.paidOut > 0);
  const [noir, gris] = r && !r.empty ? phraseDuMois(r, t) : ["", ""];
  const lignes = !e ? [] : [
    e.cashed ? { l: t("Encaissé"), v: e.cashed } : null,
    e.pending ? { l: t("En attente"), v: e.pending } : null,
    e.paidOut ? { l: t("Versé ce mois"), v: e.paidOut } : null,
  ].filter((x): x is { l: string; v: number } => !!x);
  const fleche = "grid h-11 w-11 place-items-center vitre rounded-full text-foreground transition-opacity active:opacity-60 disabled:opacity-35";
  return (
    <section className="verre-liquide rounded-[28px] p-4 md:p-5" style={photo ? { "--photo": `url("${photo.replace(/["\\\n]/g, encodeURIComponent)}")` } as CSSProperties : undefined}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <CreatorAvatar name={nom} photoUrl={photo} className="vitre h-11 w-11 shrink-0 rounded-[14px] text-[14px] text-foreground!" />
          <div className="min-w-0">
            <p className="truncate text-[17px] font-medium leading-tight tracking-[-0.01em]">{nom}</p>
            <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{t("Rapport mensuel")}</p>
          </div>
        </div>
        <button type="button" data-haptic="nav" disabled={!r || r.empty} onClick={onPdf}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-primary px-4 text-[15px] font-medium text-primary-foreground transition-opacity hover:opacity-90 active:opacity-80 disabled:opacity-40">
          <Download className="h-4 w-4" /> PDF
        </button>
      </div>
      <div className="mt-9 flex items-end justify-between gap-3">
        <p aria-live="polite" className="min-w-0 text-[46px] font-medium leading-[0.96] tracking-[-0.045em] @sm:text-[54px]">{cap(nomMois)}<span className="block text-muted-foreground">{an}</span></p>
        <div className="flex shrink-0 gap-2">
          <button type="button" data-haptic="nav" aria-label={t("Mois précédent")} onClick={() => onMois(shiftMonth(mois, -1))} className={fleche}><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" data-haptic="nav" aria-label={t("Mois suivant")} disabled={mois >= currentMonth()} onClick={() => onMois(shiftMonth(mois, 1))} className={fleche}><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
      {montre && (
        <>
          <div className="vitre mt-6 flex items-center justify-between gap-4 rounded-[22px] p-4">
            <div className="min-w-0">
              <p className="text-[13px] text-muted-foreground">{t("Ta part, après commission")}</p>
              <p className="mt-1.5 truncate text-[40px] font-medium leading-none tracking-[-0.04em] tabular-nums">{formatEuro(e.share)}</p>
              {e.billed > 0 && <p className="mt-2 text-[13px] leading-snug text-muted-foreground">{t("sur {amount} facturés · commission {rate} %", { amount: formatEuro(e.billed), rate: e.rate })}</p>}
            </div>
            {e.share > 0 && (
              <AnneauLueur ton={part >= 1 ? "ok" : "encours"} etat={part >= 1 ? "ferme" : part} taille={80} trait={3.4}>
                {part >= 1 ? <Check className="h-7 w-7 text-foreground" /> : <span className="text-[17px] font-medium tabular-nums leading-none text-foreground">{Math.round(part * 100)} %</span>}
              </AnneauLueur>
            )}
          </div>
          {lignes.length > 0 && (
            <dl className="mt-2 flex gap-2">
              {lignes.map((x) => (
                <div key={x.l} className="min-w-0 flex-1 vitre rounded-[18px] px-3 py-2.5">
                  <dt className="truncate text-[12px] text-muted-foreground">{x.l}</dt>
                  <dd className="mt-0.5 truncate text-[17px] font-medium tabular-nums tracking-[-0.02em]">{formatEuro(x.v)}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
      {noir && <p className={cn("text-balance px-1 font-medium", montre ? "mb-1 mt-4 text-[17px] leading-snug tracking-[-0.01em]" : "mb-1 mt-7 text-[24px] leading-[1.18] tracking-[-0.025em]")}>{noir}{gris && <span className="text-muted-foreground"> {gris}</span>}</p>}
      {children}
    </section>
  );
}

/** L'année en douze barres : on touche un mois pour l'ouvrir. */
function Annee({ r, lang, onMois }: { r: Report; lang: Lang; onMois: (m: string) => void }) {
  const t = useT();
  const max = Math.max(1, ...r.annee.map((x) => x.share));
  const loc = lang === "en" ? "en-GB" : "fr-FR";
  return (
    <section className={CARTE}>
      <p className="text-[13px] text-muted-foreground">{t("Depuis janvier")}</p>
      <p className="mt-1.5 text-[34px] font-medium leading-none tracking-[-0.035em] tabular-nums text-foreground">{formatEuro(r.earnings.yearShare)}</p>
      <div className="mt-5 flex h-[132px] items-stretch gap-1.5">
        {r.annee.map((x) => {
          const ici = x.month === r.month;
          const futur = x.month > currentMonth();
          return (
            <button
              key={x.month}
              type="button"
              disabled={futur}
              data-haptic="nav"
              aria-current={ici || undefined}
              aria-label={`${cap(monthLabel(x.month, lang))}, ${formatEuro(x.share)}`}
              onClick={() => onMois(x.month)}
              className="group flex min-w-0 flex-1 flex-col justify-end gap-2 text-center"
            >
              <span aria-hidden className={cn("block w-full rounded-[7px] transition-[height,background-color] duration-300", ici ? "bg-primary" : x.share ? "bg-primary/25 group-hover:bg-primary/40" : "bg-field")} style={{ height: x.share ? `${Math.max(8, (x.share / max) * 100)}px` : "6px" }} />
              <span aria-hidden className={cn("text-[12px] leading-none", ici ? "font-medium text-foreground" : "text-muted-foreground")}>{new Date(`${x.month}-15T12:00:00`).toLocaleDateString(loc, { month: "narrow" })}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Trace({ points }: { points: PlatformStat["points"] }) {
  if (points.length < 2) return null;
  const v = points.map((p) => p.f);
  const bas = Math.min(...v);
  const ecart = Math.max(...v) - bas || 1;
  const xy = v.map((f, i) => [(i / (v.length - 1)) * 300, 6 + (1 - (f - bas) / ecart) * 58] as const);
  const d = xy.map(([x, y], i) => (i ? `C${(xy[i - 1][0] + x) / 2} ${xy[i - 1][1]} ${(xy[i - 1][0] + x) / 2} ${y} ${x} ${y}` : `M${x} ${y}`)).join("");
  return (
    <svg viewBox="0 0 300 76" preserveAspectRatio="none" aria-hidden className="mt-3 block h-[68px] w-full overflow-visible text-primary">
      <path d={`${d}L300 76L0 76Z`} fill="currentColor" opacity={0.12} />
      <path d={d} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Chiffre({ label, valeur, note }: { label: string; valeur: string; note?: string }) {
  return (
    <div className={cn(CARTE, "min-w-0")}>
      <p className="truncate text-[13px] text-muted-foreground">{label}</p>
      <p className="mt-1.5 truncate text-[26px] font-medium leading-none tracking-[-0.03em] tabular-nums text-foreground">{valeur}</p>
      {note && <p className="mt-1.5 truncate text-[13px] text-muted-foreground">{note}</p>}
    </div>
  );
}

export function MonthlyReport({ name, photo = null, agencyView = false }: { name: string; photo?: string | null; agencyView?: boolean }) {
  const t = useT();
  const lang = useLang();
  const telephone = useIsPhone();
  const [month, setMonth] = useState(() => currentMonth());
  const [data, setData] = useState<ReportData | null>(null);
  const [err, setErr] = useState(false);
  const [retry, setRetry] = useState(0);
  // La photo de la couverture, préparée d'avance : le PDF s'ouvre dans le geste.
  const [image, setImage] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    setErr(false);
    supabase.functions
      .invoke("creator-report", { body: { creator: name } })
      .then(({ data: d, error }) => {
        if (!alive) return;
        if (error || !d) return setErr(true);
        setData(d as ReportData);
      })
      .catch(() => alive && setErr(true));
    return () => {
      alive = false;
    };
  }, [name, retry]);

  useEffect(() => {
    let alive = true;
    void photoDocument(photo, 1240, 862).then((x) => alive && setImage(x));
    return () => {
      alive = false;
    };
  }, [photo]);

  const r = useMemo(() => (data ? buildMonthlyReport(data, month, new Date(), lang) : null), [data, month, lang]);
  const argent = data?.money !== false;
  const nom = titleCase(data?.creator.name || name);

  return (
    <section className={cn("@container flex flex-col gap-3", !agencyView && "md:pt-4")}>
      {/* Côté créateur, le titre de la page suffit ; dans la feuille du téléphone, celui de la feuille. */}
      {agencyView && (
        <div className="max-md:hidden">
          <h2 className="text-[17px] font-medium leading-tight text-foreground">{t("Rapport du mois")}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{t("Ce que {name} voit dans son espace", { name: titleCase(name) })}</p>
        </div>
      )}
      <Couverture r={r} nom={nom} photo={photo} argent={argent} mois={month} lang={lang} onMois={setMonth}
        onPdf={() => r && printHtml(rapportPdf(r, nom, t, lang, { argent, photo: image }))}>
        {r?.empty && <p className="mb-1 mt-7 px-1 text-[17px] text-muted-foreground">{t("Rien d'enregistré pour {month}.", { month: r.label })}</p>}
      </Couverture>
      {err ? (
        <div className={CARTE}><EmptyState bare title={t("Le rapport n'a pas pu être chargé")} action={{ label: t("Réessayer"), onClick: () => setRetry((n) => n + 1) }} /></div>
      ) : !r ? (
        <div className={CARTE}><LoadingRows label={t("Chargement du rapport")} /></div>
      ) : r.empty ? null : (
        /* Deux colonnes qui se remplissent l'une après l'autre : pas de trou sous une carte courte. */
        <div className="flex flex-col gap-3 @2xl:block @2xl:columns-2 @2xl:gap-3 @2xl:*:mb-3 @2xl:*:break-inside-avoid">
          {argent && r.annee.filter((x) => x.share > 0).length > 1 && <Annee r={r} lang={lang} onMois={setMonth} />}
          {argent && r.invoices.length > 0 && (
            <Partie titre={t("Tes factures")}>
              <ul className="-mb-2">
                {r.invoices.map((i, k) => (
                  <Marque key={k} nom={i.party || i.ref} detail={formatEuro(i.share)} premiere={!k}>
                    <StatusPill tone={i.status === "payee" ? "ok" : "wait"}>{i.status === "payee" ? t("Payée") : t("En attente")}</StatusPill>
                  </Marque>
                ))}
              </ul>
            </Partie>
          )}
          {r.marques.length > 0 && (
            <Partie titre={t("Tes collabs")}>
              <ul className="-mb-2">
                {r.marques.map((m, k) => (
                  <Marque key={k} nom={m.brand} detail={m.detail} premiere={!k}>
                    <StatusPill tone={m.publiee ? "ok" : "progress"}>{m.publiee ? t("Publiée") : t("Signée")}</StatusPill>
                  </Marque>
                ))}
              </ul>
            </Partie>
          )}
          {r.stats.map((s) => (
            <section key={s.label} className={CARTE}>
              <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><PlatformIcon platform={s.label} className="h-[18px] w-[18px]" />{t("Abonnés {platform}", { platform: s.label })}</p>
              <p className="mt-2 flex items-baseline gap-2.5">
                <span className="text-[34px] font-medium leading-none tracking-[-0.035em] tabular-nums text-foreground">{fmtCompact(s.end)}</span>
                {s.delta !== 0 && <span className={cn("text-[15px] font-medium tabular-nums", s.delta > 0 ? "text-ok" : "text-muted-foreground")}>{signed(s.delta)}</span>}
              </p>
              <Trace points={s.points} />
            </section>
          ))}
          {telephone && !!r.reach?.reach && (
            <CarteTotal
              label={t("Personnes touchées")}
              valeur={fmtCompact(r.reach.reach)}
              note={t("28 derniers jours")}
              blocs={[
                ...(r.reach.views ? [{ label: t("Vues"), valeur: fmtCompact(r.reach.views) }] : []),
                ...(r.engagement ? [{ label: t("Engagement {platform}", { platform: r.engagement.label }), valeur: r.engagement.er }] : []),
              ]}
            />
          )}
          {!(telephone && r.reach?.reach) && (r.reach || r.engagement) && (
            <div className="grid grid-cols-2 gap-3 [&>*:last-child:nth-child(odd)]:col-span-2">
              {!!r.reach?.reach && <Chiffre label={t("Personnes touchées")} valeur={fmtCompact(r.reach.reach)} note={t("28 derniers jours")} />}
              {!!r.reach?.views && <Chiffre label={t("Vues")} valeur={fmtCompact(r.reach.views)} note={t("28 derniers jours")} />}
              {r.engagement && <Chiffre label={t("Engagement {platform}", { platform: r.engagement.label })} valeur={r.engagement.er} note={r.engagement.prev ? t("avant : {er}", { er: r.engagement.prev }) : undefined} />}
            </div>
          )}
          {r.apports.length > 0 && (
            <Partie titre={t("Ce qu'on a fait pour toi")}>
              <ul className="flex flex-col gap-4 pt-1.5">
                {r.apports.map((a) => (
                  <li key={a.titre} className="flex items-start gap-3">
                    <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-foreground text-background"><Check className="h-3.5 w-3.5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[16px] leading-6 text-foreground">{a.titre}</p>
                      {a.texte && <p className="mt-0.5 text-pretty text-[14px] leading-snug text-muted-foreground">{a.texte}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </Partie>
          )}
        </div>
      )}
    </section>
  );
}
