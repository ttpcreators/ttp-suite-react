import { useEffect, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "@/components/icons";
import type { AlertVariant } from "@/components/ui/alert";
import { enDict } from "@/lib/i18n";
import { haptic } from "@/lib/haptics";

/*
 * Notifications du bas (agence + créateur) : pilule pleine et monochrome (noire en
 * clair, blanche en noir), comme le menu de gauche (décembre 2026, demandé par Marc),
 * icône discrète à gauche, croix pour fermer ; seule une erreur garde un point rouge. Le type est déduit du message
 * (✓ → réussi, « erreur / impossible / échec… » → erreur, « attention / aucun… » →
 * avertissement), ou forcé via toast(message, { variant }).
 */
/** `action` : un bouton dans la pilule (ex. « Annuler » après une mise à la corbeille). */
export type ToastAction = { label: string; onClick: () => void };
type ToastOpts = { variant?: AlertVariant; duration?: number; action?: ToastAction };

/** Affiche une notification. Utilisable depuis n'importe où (pas de contexte requis). */
export function toast(message: string, opts?: ToastOpts) {
  window.dispatchEvent(new CustomEvent("ttp-toast", { detail: { message, ...opts } }));
}

type Item = { id: number; message: string; variant: AlertVariant; action?: ToastAction };
let seq = 0;

const ERROR_RE = /erreur|impossible|échou|échec|indisponible|refus|invalide|introuvable|bloqu|non enregistr|n'a pas (pu|été)/i;
const WARN_RE = /attention|d'abord|aucun|déjà|trop lourd|max\b|requis|manquant|choisis|ajoute au moins/i;

/**
 * Espace créateur en anglais : les messages arrivent traduits. Pour garder la même
 * couleur qu'en français, on retrouve le texte français d'origine (clé du dictionnaire,
 * y compris les modèles à variables « {x} ») avant d'appliquer les motifs ci-dessus.
 * Un message français n'est jamais une valeur anglaise du dictionnaire : rien ne change
 * côté agence.
 */
let enToFr: { exact: Map<string, string>; templates: [RegExp, string][] } | null = null;
function frenchOf(message: string): string {
  const EN = enDict();
  if (!EN) return message; // textes anglais pas encore chargés : le message est en français
  if (!enToFr) {
    const exact = new Map<string, string>();
    const templates: [RegExp, string][] = [];
    for (const [fr, en] of Object.entries(EN)) {
      if (en === fr) continue;
      exact.set(en, fr);
      const parts = en.split(/\{\w+\}/);
      // Modèle à variables, seulement s'il garde assez de texte fixe pour être sûr.
      if (parts.length > 1 && parts.join("").replace(/[^A-Za-z]/g, "").length >= 6) {
        const src = parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\S]*?");
        templates.push([new RegExp(`^${src}$`), fr]);
      }
    }
    enToFr = { exact, templates };
  }
  const hit = enToFr.exact.get(message);
  if (hit) return hit;
  for (const [re, fr] of enToFr.templates) if (re.test(message)) return fr;
  return message;
}

function inferVariant(raw: string): AlertVariant {
  const message = frenchOf(raw);
  if (ERROR_RE.test(message)) return "error";
  if (/✓|✅/.test(message)) return "success";
  if (WARN_RE.test(message)) return "warning";
  return "info";
}

const ICONS: Record<AlertVariant, ReactNode> = {
  success: <CircleCheck className="shrink-0 text-background/70" size={16} strokeWidth={2} />,
  error: <CircleAlert className="shrink-0 text-badge" size={16} strokeWidth={2.25} />,
  warning: <TriangleAlert className="shrink-0 text-background/70" size={16} strokeWidth={2} />,
  info: <Info className="shrink-0 text-background/70" size={16} strokeWidth={2} />,
  default: <Info className="shrink-0 text-background/70" size={16} strokeWidth={2} />,
};

export function Toaster() {
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    const onToast = (e: Event) => {
      const d = (e as CustomEvent<string | ({ message: string } & ToastOpts)>).detail;
      const raw = typeof d === "string" ? d : d.message;
      const variant = (typeof d === "object" && d.variant) || inferVariant(raw);
      // La coche est portée par l'icône : on la retire du texte.
      const message = raw.replace(/\s*[✓✅]\s*$/, "").trim();
      const id = ++seq;
      const action = typeof d === "object" ? d.action : undefined;
      // 3 notifications max à l'écran : la plus ancienne laisse sa place.
      setItems((l) => [...l, { id, message, variant, action }].slice(-3));
      // Double tic sec sur une erreur (sans effet hors téléphone ; voir haptics.ts).
      if (variant === "error") haptic("erreur");
      const duration = (typeof d === "object" && d.duration) || (variant === "error" ? 5000 : 3200);
      window.setTimeout(() => setItems((l) => l.filter((i) => i.id !== id)), duration);
    };
    window.addEventListener("ttp-toast", onToast);
    return () => window.removeEventListener("ttp-toast", onToast);
  }, []);

  const close = (id: number) => setItems((l) => l.filter((i) => i.id !== id));

  return (
    <div
      aria-live="polite"
      className="ios-toasts pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[1300] flex flex-col items-center gap-2 px-4 md:bottom-6"
    >
      {items.map((i) => (
        <div
          key={i.id}
          role={i.variant === "error" ? "alert" : "status"}
          className="pointer-events-auto flex max-w-full items-center gap-2.5 rounded-full bg-foreground py-2 pe-2 ps-4 text-background shadow-[var(--shadow-float)] animate-[ttp-toast-in_.2s_ease] sm:max-w-[520px]"
        >
          {ICONS[i.variant]}
          <p className="min-w-0 flex-1 text-[13.5px] font-medium leading-snug">{i.message}</p>
          {i.action && (
            <button
              type="button"
              onClick={() => {
                close(i.id);
                i.action?.onClick();
              }}
              className="relative shrink-0 rounded-full px-2.5 py-1 text-[13.5px] font-semibold text-background transition-colors after:absolute after:-inset-1.5 after:content-[''] hover:bg-background/15"
            >
              {i.action.label}
            </button>
          )}
          <button
            type="button"
            onClick={() => close(i.id)}
            aria-label="Fermer la notification"
            // Zone de toucher de 44 px (le rond visible reste de 28 px).
            className="relative grid h-7 w-7 shrink-0 place-items-center rounded-full text-background/55 transition-colors after:absolute after:-inset-2 after:content-[''] hover:bg-background/15 hover:text-background"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
