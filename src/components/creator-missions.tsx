import { LogoMarque } from "@/components/ui/logo-marque";
import { Ban, Check, ChevronRight, CircleCheck, Megaphone, Play } from "@/components/icons";
import type { LigneAccordeon } from "@/components/ui/accordeon";
import { PlatformIcon, platformKey } from "@/components/ui/platform-icon";
import { TexteRepliable } from "@/components/ui/texte-repliable";
import { NewDot } from "@/components/ui/new-dot";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { TONE_TEXT } from "@/lib/statusTone";
import { CREATOR_STAGES, missionAction, type Mission } from "@/lib/creatorMissions";
import { clip45 } from "@/lib/creatorTodos";
import type { BriefResume } from "@/lib/briefResume";
import { contenusDe, type Contenu } from "@/lib/briefCreateurPdf";

/*
 * Missions de l'espace créateur : une carte par collab (ou brief), dans l'esprit de la page
 * Collabs de l'agence mais en plus simple. Marque, livrable, date, frise en 5 étapes
 * créateur (src/lib/creatorMissions.ts : creatorStage) et UN bouton selon l'étape.
 */

/** Frise « Brief reçu → Contenu envoyé → Validé → Publié → Payé ». */
export function MissionStages({ stage, compact = false }: { stage: number; compact?: boolean }) {
  const t = useT();
  return (
    <ol className="grid grid-cols-5" aria-label={t("Où en est la mission")}>
      {CREATOR_STAGES.map((label, i) => {
        const done = i <= stage;
        const now = i === stage + 1;
        return (
          <li key={label} className="relative flex min-w-0 flex-col items-center gap-1.5" aria-current={now ? "step" : undefined}>
            {i < CREATOR_STAGES.length - 1 && (
              <span aria-hidden className={cn("absolute left-1/2 top-[9px] h-0.5 w-full", i < stage ? "bg-[var(--progres)]" : "bg-border iphone:bg-[var(--progres-vide)]")} />
            )}
            <span
              className={cn(
                "relative z-10 grid h-5 w-5 place-items-center rounded-full",
                done ? "bg-[var(--progres)] text-[var(--sur-progres)]" : now ? "border-2 border-primary [background:var(--surface)]" : "bg-field iphone:ring-1 iphone:ring-inset iphone:ring-foreground/20 iphone:[background:linear-gradient(var(--field),var(--field)),var(--surface)]",
              )}
            >
              {done ? <Check className="h-3 w-3" strokeWidth={3} /> : now ? <span className="h-1.5 w-1.5 rounded-full bg-primary" /> : null}
            </span>
            {!compact && (
              <span className={cn("px-0.5 text-center text-[11px] leading-tight", now ? "font-medium text-foreground" : done ? "text-foreground" : "text-muted-foreground")}>
                {t(label)}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Carte d'une mission : un clic ouvre la fiche, le bouton fait l'action du moment. */
export function MissionCard({ m, etape, dateText, whenText, late, briefRead = false, invoiceDue = true, onOpen, onAction, isNew }: {
  m: Mission;
  /** L'étape à montrer : « Payé » dès que l'argent est versé, même si l'agence n'a pas encore avancé la collab. */
  etape: number;
  /** Le brief a du nouveau de l'agence (repère « nouveau »). */
  isNew?: boolean;
  /** « 21 oct. », "" sans échéance. */
  dateText: string;
  /** « dans 3 j », « aujourd'hui »…, ou null. */
  whenText: string | null;
  late: boolean;
  /** « J'ai lu » déjà touché pour son brief : plus de « Lire le brief » (missionAction). */
  briefRead?: boolean;
  /** Sa facture est vraiment attendue (invoiceDepositDue) : sinon « Ouvrir » au lieu de « Déposer ma facture ». */
  invoiceDue?: boolean;
  onOpen: () => void;
  onAction: (key: NonNullable<ReturnType<typeof missionAction>>["key"]) => void;
}) {
  const t = useT();
  const action = m.done ? null : missionAction(m, briefRead, invoiceDue);
  const what = m.deliverables || m.title;
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-[20px] border border-border bg-surface p-4 shadow-card">
      <button type="button" onClick={onOpen} className="flex min-w-0 items-start gap-3 text-left">
        <LogoMarque marque={m.brand} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5 text-[16px] font-medium text-foreground">
            {isNew && <NewDot label={t("Du nouveau de ton agence")} />}
            <span className="truncate">{m.brand}</span>
          </span>
          {/* Livrables inconnus : rien (plus de « Livrables à préciser » répété sur chaque carte). */}
          {what && <span className="block truncate text-[13px] text-muted-foreground" title={what}>{clip45(what)}</span>}
        </span>
        {dateText && (
          <span className="flex shrink-0 flex-col items-end">
            <span className={cn("text-[14px] font-medium tabular-nums", late ? TONE_TEXT.late : "text-foreground")}>{dateText}</span>
            {whenText && <span className={cn("text-[12px]", late ? TONE_TEXT.late : "text-muted-foreground")}>{whenText}</span>}
          </span>
        )}
        <ChevronRight aria-hidden className="hidden h-[18px] w-[18px] shrink-0 self-center text-faint iphone:block" />
      </button>
      <MissionStages stage={etape} />
      {/* « Ouvrir » seul : dans l'app iPhone, toucher la carte suffit. */}
      {action && (
        <button
          type="button"
          onClick={() => onAction(action.key)}
          className={cn(
            "flex h-11 w-full items-center justify-center rounded-full px-4 text-[14px] font-medium transition-opacity hover:opacity-90",
            action.key === "open" ? "bg-field text-foreground iphone:hidden" : "bg-primary text-primary-foreground",
          )}
        >
          {t(action.label)}
        </button>
      )}
    </div>
  );
}

/** « 3 stories avec le lien » : ce qu'il publie en noir, la précision en dessous. */
const couperPhrase = (x: string): [string, string] => {
  const m = /^(\d+\s*(?:x\s*)?(?:sets? de )?[\p{L}-]+)\s*(.*)$/iu.exec(x);
  return m ? [m[1], m[2].replace(/^[,:·]\s*/, "").replace(/^\((.*)\)$/, "$1")] : [x, ""];
};
const RESEAU: Record<string, string> = { Reel: "instagram", Story: "instagram", Stories: "instagram", Carrousel: "instagram", TikTok: "tiktok", Short: "youtube" };

/** Un contenu à publier, dessiné à sa vraie forme avec sa photo ; plusieurs se superposent, comme un paquet de cartes. */
function ContenuDessine({ contenu, photo }: { contenu: Contenu; photo?: string | null }) {
  const [quoi, precision] = couperPhrase(contenu.phrase);
  const reseau = platformKey(contenu.phrase) ?? RESEAU[contenu.nom];
  const film = !/^(?:Stor|Post|Photo|Carrousel)/.test(contenu.nom);
  const cartes = Math.min(contenu.n, 3);
  const largeur = Math.round(76 * contenu.rapport);
  return (
    <li className="flex min-w-0 flex-1 basis-[136px] items-center gap-3">
      <span aria-hidden className="relative h-[76px] shrink-0" style={{ width: largeur + (cartes - 1) * 9 }}>
        {Array.from({ length: cartes }, (_, k) => cartes - 1 - k).map((k) => (
          <span key={k} className="absolute top-0 h-full overflow-hidden rounded-[9px] bg-surface ring-2 ring-[color:var(--surface)]" style={{ width: largeur, left: k * 9, transform: k ? `scale(${1 - k * 0.07})` : undefined }}>
            <span className={cn("absolute inset-0 bg-field", k > 0 && "opacity-60")}>
              {photo && <img src={photo} alt="" loading="lazy" className="h-full w-full object-cover" />}
            </span>
            {k === 0 && film && <Play className={cn("absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 fill-current", photo ? "text-white drop-shadow" : "text-muted-foreground")} />}
            {k === 0 && /^Stor/.test(contenu.nom) && (
              <span className="absolute inset-x-1.5 top-1.5 flex gap-0.5">
                {Array.from({ length: Math.max(2, cartes) }, (_, i) => <span key={i} className={cn("h-0.5 flex-1 rounded-full", photo ? (i ? "bg-white/50" : "bg-white") : i ? "bg-foreground/20" : "bg-foreground/60")} />)}
              </span>
            )}
          </span>
        ))}
        {reseau && <span className="absolute -bottom-1 -left-1 grid h-[22px] w-[22px] place-items-center rounded-[8px] bg-surface"><PlatformIcon platform={reseau} className="h-4 w-4" /></span>}
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] leading-snug text-foreground [overflow-wrap:anywhere]">{quoi}</span>
        {precision && <span className="line-clamp-3 block text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{precision}</span>}
      </span>
    </li>
  );
}

/** Ce qu'il doit publier, vu d'un coup d'œil ; ce que l'app ne sait pas dessiner reste écrit. */
export function BriefContenus({ livrables, photo, className }: { livrables: string[]; photo?: string | null; className?: string }) {
  const { contenus, reste } = contenusDe(livrables);
  if (!contenus.length && !reste.length) return null;
  return (
    <div className={className}>
      {contenus.length > 0 && <ul className="flex flex-wrap gap-x-4 gap-y-4">{contenus.map((c, i) => <ContenuDessine key={i} contenu={c} photo={photo} />)}</ul>}
      {reste.length > 0 && <TexteRepliable lignes={3} className={cn("text-[15px] leading-snug text-foreground", contenus.length > 0 && "mt-3")}>{reste.join("\n")}</TexteRepliable>}
    </div>
  );
}

/**
 * Les consignes du brief en lignes à ouvrir (Marc, 31 déc. 2026 : les quatre pavés gris faisaient « beaucoup de
 * texte »). Le résumé vient de `briefs.resume` (src/lib/briefResume.ts) ; le PDF complet est dessous.
 */
export function lignesConsignes(resume: BriefResume, t: ReturnType<typeof useT>): LigneAccordeon[] {
  const groupes: [string, string, LigneAccordeon["icone"], string[]][] = [
    ["faire", t("À faire"), CircleCheck, resume.faire],
    ["dire", t("À dire"), Megaphone, resume.mentions],
    ["eviter", t("À éviter"), Ban, resume.eviter],
  ];
  return groupes.filter(([, , , points]) => points.length > 0).map(([cle, titre, icone, points]) => ({
    cle, titre, icone,
    droite: points.length > 1 ? t("{n} points", { n: points.length }) : t("1 point"),
    contenu: (
      <ul className="flex flex-col gap-2.5 pl-9 md:pl-8">
        {points.map((x, i) => <li key={i} className="text-[15px] leading-snug text-foreground [overflow-wrap:anywhere]">{x}</li>)}
      </ul>
    ),
  }));
}
