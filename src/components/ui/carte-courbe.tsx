import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { HelpTip } from "@/components/ui/help-tip";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { useLang, useLocale, useT } from "@/lib/i18n";
import { debutPeriode, echelle, periodesUtiles, pointSous, propre, resumer, type Periode, type PointCourbe } from "@/lib/courbe";

/*
 * La carte à courbe de l'app (modèle donné par Marc, 29 déc. 2026) : un libellé, un gros chiffre et son
 * évolution, une ligne fine, les périodes en dessous. Le doigt glisse sur la courbe pour lire chaque
 * point ; le chiffre du haut suit. Tracée en SVG, sans bibliothèque de graphiques.
 *   - CarteCourbe : la carte complète ;
 *   - Courbe      : le tracé seul, pour une carte qui a déjà ses chiffres.
 * Vert : ça monte. Rouge : ça baisse. Calculs : src/lib/courbe.ts.
 */

const LIGNE = "color-mix(in srgb, var(--foreground) 9%, transparent)";
const MARGE = 8;
/** Au-dessus de la courbe : la place de la bulle, qui ne cache jamais le point touché. */
const HAUT = 26;

const LIBELLES: Record<Periode, { court: string; long: string }> = {
  "1M": { court: "1 M", long: "Dernier mois" },
  "3M": { court: "3 M", long: "3 derniers mois" },
  "6M": { court: "6 M", long: "6 derniers mois" },
  "1A": { court: "1 A", long: "12 derniers mois" },
  tout: { court: "Tout", long: "Tout l'historique" },
};

export function Courbe({ points, mode = "niveau", couleur = "var(--chart-3)", hauteur = 150, noms, actif, onActif, bulle, label }: {
  points: readonly PointCourbe[];
  mode?: "niveau" | "somme";
  couleur?: string;
  hauteur?: number;
  /** Noms des deux courbes : affiche la légende. */
  noms?: [string, string];
  actif: number | null;
  onActif: (i: number | null) => void;
  /** Texte de la bulle au-dessus du point touché (par défaut, sa date). */
  bulle?: (i: number) => string;
  label: string;
}) {
  const boite = useRef<HTMLDivElement>(null);
  const [largeur, setLargeur] = useState(0);
  useLayoutEffect(() => {
    const n = boite.current;
    if (!n) return;
    const mesurer = () => setLargeur(n.clientWidth);
    mesurer();
    const o = new ResizeObserver(mesurer);
    o.observe(n);
    return () => o.disconnect();
  }, []);

  const n = points.length;
  const { min, max } = echelle(points, mode);
  const x = (i: number) => (n < 2 ? largeur / 2 : MARGE + (i / (n - 1)) * (largeur - 2 * MARGE));
  const y = (v: number) => HAUT + (1 - (v - min) / (max - min || 1)) * (hauteur - HAUT - MARGE);
  const trace = (k: "value" | "second") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p[k] ?? 0).toFixed(1)}`).join(" ");
  const avecSecond = points.some((p) => p.second != null);
  const vu = actif != null && actif < n ? actif : null;
  // Le tracé se dessine une fois par période, jamais quand la carte change seulement de largeur.
  const cle = `${n}|${points[0]?.label ?? ""}|${points[0]?.value ?? 0}|${points[n - 1]?.value ?? 0}`;

  const viser = (e: PointerEvent<HTMLDivElement>) => {
    const b = boite.current?.getBoundingClientRect();
    if (!b || !n) return;
    const i = pointSous(e.clientX - b.left, b.width, MARGE, n);
    if (i === actif) return;
    if (e.pointerType !== "mouse") haptic("seuil");
    onActif(i);
  };
  const clavier = (e: KeyboardEvent) => {
    if (e.key === "Escape") return onActif(null);
    const pas = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!pas || !n) return;
    e.preventDefault();
    onActif(Math.max(0, Math.min(n - 1, (actif ?? n - 1) + pas)));
  };

  return (
    <div>
      {/* Le doigt lit la courbe de gauche à droite ; de haut en bas, la page défile toujours. */}
      <div
        ref={boite}
        data-courbe
        role="img"
        aria-label={label}
        tabIndex={0}
        className="relative cursor-crosshair touch-pan-y select-none rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary"
        style={{ height: hauteur }}
        onPointerDown={viser}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons || e.pressure) && viser(e)}
        onPointerUp={(e) => e.pointerType !== "mouse" && onActif(null)}
        onPointerCancel={() => onActif(null)}
        onPointerLeave={() => onActif(null)}
        onKeyDown={clavier}
        onBlur={() => onActif(null)}
      >
        {largeur > 0 && (
          <svg width={largeur} height={hauteur} className="block overflow-visible" aria-hidden>
            {[1 / 3, 2 / 3].map((p) => (
              <line key={p} x1={MARGE} x2={largeur - MARGE} y1={HAUT + (hauteur - HAUT - MARGE) * p} y2={HAUT + (hauteur - HAUT - MARGE) * p} stroke={LIGNE} strokeDasharray="2 5" />
            ))}
            {mode === "somme" && <line x1={MARGE} x2={largeur - MARGE} y1={y(0)} y2={y(0)} stroke={LIGNE} />}
            {n > 1 && avecSecond && <path d={trace("second")} fill="none" stroke="var(--faint)" strokeWidth="1.6" strokeDasharray="3 4" strokeLinecap="round" strokeLinejoin="round" />}
            {n > 1 && (
              <path key={cle} className="courbe-trace" pathLength={1} d={trace("value")} fill="none" stroke={couleur} strokeWidth="2" strokeLinejoin="round" />
            )}
            {vu != null && <line x1={x(vu)} x2={x(vu)} y1={HAUT - 4} y2={hauteur - MARGE} stroke="color-mix(in srgb, var(--foreground) 22%, transparent)" />}
            {vu != null && avecSecond && <circle cx={x(vu)} cy={y(points[vu].second ?? 0)} r="3.5" fill="var(--faint)" stroke="var(--surface)" strokeWidth="2" />}
            {(vu != null || n === 1) && <circle cx={x(vu ?? 0)} cy={y(points[vu ?? 0].value)} r="4.5" fill={couleur} stroke="var(--surface)" strokeWidth="2" />}
          </svg>
        )}
        {vu != null && largeur > 0 && (
          <span
            role="status"
            className="pointer-events-none absolute -top-1.5 z-10 whitespace-nowrap rounded-lg bg-foreground px-2 py-1 text-[12px] font-medium tabular-nums text-background"
            style={{ left: x(vu), transform: `translateX(-${Math.round((x(vu) / largeur) * 100)}%)` }}
          >
            {bulle ? bulle(vu) : points[vu].label}
          </span>
        )}
      </div>
      {n > 1 && (
        <div className="mt-1 flex justify-between gap-3 px-2 text-[12px] tabular-nums text-muted-foreground" aria-hidden>
          <span>{points[0].label}</span>
          <span>{points[n - 1].label}</span>
        </div>
      )}
      {noms && avecSecond && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-2 text-[13px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full" style={{ background: couleur }} aria-hidden /> {noms[0]}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dotted border-faint" aria-hidden /> {noms[1]}
          </span>
        </div>
      )}
    </div>
  );
}

export default function CarteCourbe({ titre, aide, droite, points: bruts, mode = "niveau", format: formatProp, ecartFormat, noms, hauteur = 164, className }: {
  titre: string;
  /** Explication, derrière le « ? ». */
  aide?: string;
  /** En haut à droite : le réseau, un record… */
  droite?: ReactNode;
  points: readonly PointCourbe[];
  mode?: "niveau" | "somme";
  format?: (n: number) => string;
  /** Écart dans une autre unité que la valeur (des points de pourcentage) : le « % » n'est alors pas ajouté. */
  ecartFormat?: (n: number) => string;
  noms?: [string, string];
  hauteur?: number;
  className?: string;
}) {
  const t = useT();
  const lang = useLang();
  const locale = useLocale();
  const reduce = useReducedMotion();
  const id = useId();
  const format = formatProp ?? ((v: number) => v.toLocaleString(locale));
  const points = useMemo(() => propre(bruts), [bruts]);
  const periodes = useMemo(() => periodesUtiles(points), [points]);
  const [choix, setChoix] = useState<Periode | null>(null);
  const [actif, setActif] = useState<number | null>(null);
  const defaut: Periode = mode === "somme" && periodes.includes("1A") ? "1A" : "tout";
  const periode = choix && periodes.includes(choix) ? choix : defaut;
  const debut = debutPeriode(points, periode);
  const vue = useMemo(() => points.slice(debut), [points, debut]);
  const r = resumer(points, debut, mode);
  const touche = actif != null ? vue[actif] : undefined;
  const valeur = touche ? touche.value : r.valeur;
  const second = touche ? touche.second : r.second;
  const baisse = r.ecart != null && r.ecart < 0;
  const signe = (n: number, texte: string) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${texte}`;
  const pct = r.pct == null || ecartFormat ? "" : ` (${signe(r.pct, `${Math.abs(r.pct).toLocaleString(locale, { maximumFractionDigits: 1 })}${lang === "en" ? "%" : " %"}`)})`;
  const ecart = r.ecart == null ? "" : `${signe(r.ecart, (ecartFormat ?? format)(Math.abs(r.ecart)))}${pct}`;

  return (
    <section aria-label={titre} className={cn("min-w-0 rounded-[24px] bg-surface pb-4 pt-[18px]", className)}>
      <div className="flex items-start justify-between gap-3 px-5">
        <h3 className="flex min-w-0 items-center gap-2 text-[15px] font-normal leading-snug text-muted-foreground">
          <span className="min-w-0 truncate">{titre}</span>
          {aide && <HelpTip title={titre}>{aide}</HelpTip>}
        </h3>
        {droite && <span className="shrink-0 text-[15px] font-medium leading-snug text-foreground">{droite}</span>}
      </div>
      <div className="mt-0.5 px-5">
        <div className="relative h-[38px] overflow-hidden text-[30px] font-medium leading-[38px] tracking-[-0.03em] tabular-nums text-foreground">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={format(valeur)} className="block truncate" initial={reduce ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
              {points.length ? format(valeur) : "—"}
            </motion.span>
          </AnimatePresence>
        </div>
        {/* Une seule ligne, toujours là : la courbe ne bouge pas quand le doigt la parcourt. */}
        <p className="flex min-h-5 flex-wrap gap-x-2 text-[14px] leading-5 tabular-nums text-muted-foreground">
          {!touche && ecart && <span className={cn("font-medium", baisse ? "text-dangertext" : "text-signaltext")}>{ecart}</span>}
          {noms && second != null && <span>{noms[1]} : {format(second)}</span>}
        </p>
      </div>

      <div className="mt-1 px-3">
        {vue.length < 2 ? (
          <p className="grid place-items-center px-6 text-center text-[14px] text-muted-foreground" style={{ height: Math.min(hauteur, 96) }}>
            {points.length ? t("La courbe apparaît au deuxième relevé.") : t("Pas encore de données, la courbe apparaîtra ici.")}
          </p>
        ) : (
          <Courbe
            points={vue}
            mode={mode}
            couleur={baisse ? "var(--danger)" : undefined}
            hauteur={hauteur}
            noms={noms}
            actif={actif}
            onActif={setActif}
            label={`${titre} : ${format(r.valeur)}${ecart ? `, ${ecart}` : ""}`}
          />
        )}
      </div>

      {periodes.length > 0 && (
        <div role="tablist" aria-label={t("Période du graphique")} className="mt-3 flex items-stretch justify-between gap-1 border-t px-3 pt-2" style={{ borderColor: LIGNE }}>
          {periodes.map((p) => {
            const choisi = p === periode;
            return (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={choisi}
                aria-label={t(LIBELLES[p].long)}
                data-haptic="nav"
                onClick={() => {
                  setChoix(p);
                  setActif(null);
                }}
                className={cn("relative h-11 min-w-0 flex-1 rounded-xl text-[14px] font-medium transition-colors", choisi ? "text-foreground" : "text-muted-foreground")}
              >
                {t(LIBELLES[p].court)}
                {choisi && (
                  <motion.span
                    layoutId={reduce ? undefined : `periode-${id}`}
                    className="absolute inset-x-0 bottom-1 mx-auto h-[3px] w-6 rounded-full"
                    style={{ background: baisse ? "var(--danger)" : "var(--chart-3)" }}
                    transition={{ type: "spring", stiffness: 400, damping: 34 }}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* La même information en tableau, pour VoiceOver. */}
      {vue.length > 1 && (
        <table className="sr-only">
          <caption>{titre}</caption>
          <tbody>
            {vue.map((p, i) => (
              <tr key={i}>
                <th scope="row">{p.label}</th>
                <td>{format(p.value)}</td>
                {noms && <td>{p.second == null ? "" : `${noms[1]} : ${format(p.second)}`}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
