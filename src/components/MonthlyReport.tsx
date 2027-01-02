import { Lettres } from "@/components/ui/lettres";
import { teinteDuNom } from "@/lib/teintes";
import { useEffect, useMemo, useState, type ReactNode } from "react";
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
import { JaugeObjectif } from "@/components/jauge-objectif";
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
const CARTE = "rounded-[24px] bg-surface px-5 py-4 md:border md:border-border md:py-5 md:shadow-card";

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
      <span aria-hidden className={`initiales-vives t-${teinteDuNom(nom)} grid h-10 w-10 shrink-0 place-items-center rounded-[13px] text-[13px]`}><Lettres>{initials(nom)}</Lettres></span>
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
 * Le haut du rapport, posé sur le fond de la page (Marc, 30 déc. 2026 : « sur fond gris ou blanc, mais pas une
 * photo ») : à qui il est, le mois et ses flèches, puis ce qui s'y est passé, en plus grand quand il n'y a pas d'argent à montrer.
 */
function EnTete({ r, nom, photo, grand, mois, lang, onMois, onPdf }: {
  r: Report | null; nom: string; photo?: string | null; grand: boolean; mois: string; lang: Lang; onMois: (m: string) => void; onPdf: () => void;
}) {
  const t = useT();
  const [nomMois, an] = monthLabel(mois, lang).split(" ");
  const [noir, gris] = !r ? ["", ""] : r.empty ? ["", t("Rien d'enregistré pour {month}.", { month: r.label })] : phraseDuMois(r, t);
  const fleche = "grid h-11 w-11 place-items-center rounded-full bg-surface text-foreground transition-opacity active:opacity-60 disabled:opacity-40 md:border md:border-border";
  return (
    <header className="px-1 pb-1.5 iphone:px-0 md:px-0">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <CreatorAvatar name={nom} photoUrl={photo} className="h-11 w-11 shrink-0 rounded-[14px] bg-surface text-[14px]" />
          <div className="min-w-0">
            <p className="truncate text-[17px] font-medium leading-tight tracking-[-0.01em] text-foreground">{nom}</p>
            <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{t("Rapport mensuel")}</p>
          </div>
        </div>
        <button type="button" data-haptic="nav" disabled={!r || r.empty} onClick={onPdf}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-primary px-4 text-[15px] font-medium text-primary-foreground transition-opacity hover:opacity-90 active:opacity-80 disabled:opacity-40">
          <Download className="h-4 w-4" /> PDF
        </button>
      </div>
      <div className="mt-6 flex items-center justify-between gap-3">
        <p aria-live="polite" className="min-w-0 truncate text-[30px] font-medium leading-[1.15] tracking-[-0.035em] text-foreground">{cap(nomMois)} <span className="text-muted-foreground">{an}</span></p>
        <div className="flex shrink-0 gap-2">
          <button type="button" data-haptic="nav" aria-label={t("Mois précédent")} onClick={() => onMois(shiftMonth(mois, -1))} className={fleche}><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" data-haptic="nav" aria-label={t("Mois suivant")} disabled={mois >= currentMonth()} onClick={() => onMois(shiftMonth(mois, 1))} className={fleche}><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
      {(noir || gris) && (
        <p className={cn("mt-2 text-balance text-foreground", grand ? "text-[24px] font-medium leading-[1.18] tracking-[-0.025em]" : "text-[15px] leading-snug")}>
          {noir}{gris && <span className="text-muted-foreground"> {gris}</span>}
        </p>
      )}
    </header>
  );
}

/** Sa part du mois : ce qui est encaissé en traits vifs, ce qui est attendu en traits pâles. Un mois où il a seulement été payé montre ce versement. */
function SaPart({ e }: { e: Report["earnings"] }) {
  const t = useT();
  const cadre = "md:border md:border-border md:py-5 md:shadow-card";
  if (!e.share) return <CarteTotal label={t("Versé ce mois")} valeur={formatEuro(e.paidOut)} className={cadre} />;
  const blocs = [
    { label: t("Encaissé"), n: e.cashed },
    { label: t("En attente"), n: e.pending },
    { label: t("Versé ce mois"), n: e.paidOut },
  ].filter((b) => b.n > 0).map((b) => ({ label: b.label, valeur: formatEuro(b.n) }));
  // Un seul bloc redirait le montant du dessus : une pastille au bout de la jauge dit s'il est encaissé ou attendu.
  const seul = blocs.length === 1;
  return (
    <CarteTotal label={t("Ta part, après commission")} valeur={formatEuro(e.share)} blocs={seul ? [] : blocs} className={cadre}
      note={e.billed > 0 ? t("sur {amount} facturés · commission {rate} %", { amount: formatEuro(e.billed), rate: e.rate }) : undefined}>
      <div className="mt-4 flex items-center gap-3 px-1 iphone:px-0">
        <JaugeObjectif signe={e.cashed} cible={e.share} haut={28} attendu className="min-w-0 flex-1" />
        {seul && <StatusPill tone={e.cashed > 0 ? "ok" : "wait"}>{e.cashed > 0 ? t("Encaissé") : t("En attente")}</StatusPill>}
      </div>
    </CarteTotal>
  );
}

/** L'année en douze barres : on touche un mois pour l'ouvrir. */
function Annee({ r, lang, onMois }: { r: Report; lang: Lang; onMois: (m: string) => void }) {
  const t = useT();
  const max = Math.max(1, ...r.annee.map((x) => x.share));
  const loc = lang === "en" ? "en-GB" : "fr-FR";
  return (
    <section className={CARTE}>
      <p className="text-[13px] text-muted-foreground">{t("Ta part facturée depuis janvier")}</p>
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
    <svg viewBox="0 0 300 76" preserveAspectRatio="none" aria-hidden className="mt-3 block h-[68px] w-full overflow-visible text-[var(--progres)]">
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
  const montre = !!r && argent && (r.earnings.share > 0 || r.earnings.paidOut > 0);

  return (
    <section className={cn("@container flex flex-col gap-3", !agencyView && "md:pt-4")}>
      {/* Côté créateur, le titre de la page suffit ; dans la feuille du téléphone, celui de la feuille. */}
      {agencyView && (
        <div className="mb-4 max-md:hidden">
          <h2 className="text-[17px] font-medium leading-tight text-foreground">{t("Rapport du mois")}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{t("Ce que {name} voit dans son espace", { name: titleCase(name) })}</p>
        </div>
      )}
      <EnTete r={r} nom={nom} photo={photo} grand={!!r && !r.empty && !montre} mois={month} lang={lang} onMois={setMonth}
        onPdf={() => r && printHtml(rapportPdf(r, nom, t, lang, { argent, photo: image }))} />
      {err ? (
        <div className={CARTE}><EmptyState bare title={t("Le rapport n'a pas pu être chargé")} action={{ label: t("Réessayer"), onClick: () => setRetry((n) => n + 1) }} /></div>
      ) : !r ? (
        <div className={CARTE}><LoadingRows label={t("Chargement du rapport")} /></div>
      ) : r.empty ? null : (
        /* Deux colonnes qui se remplissent l'une après l'autre : pas de trou sous une carte courte. */
        <div className="flex flex-col gap-3 @2xl:block @2xl:columns-2 @2xl:gap-3 @2xl:*:mb-3 @2xl:*:break-inside-avoid">
          {montre && <SaPart e={r.earnings} />}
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
                    <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-pill-ok text-white"><Check className="h-3.5 w-3.5" /></span>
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
