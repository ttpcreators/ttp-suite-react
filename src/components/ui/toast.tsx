import { useEffect, useRef, useState } from "react";
import { Check, X } from "@/components/icons";
import type { AlertVariant } from "@/components/ui/alert";
import { AnneauLueur, type TonAnneau } from "@/components/ui/anneau-lueur";
import { enDict } from "@/lib/i18n";
import { haptic } from "@/lib/haptics";

/*
 * Messages du bas (agence + créateur) : une pastille (blanche dans le thème clair, sombre dans
 * les autres) et un anneau de lumière à gauche (Marc, 30/12/2026, d'après une image qu'il a montrée). L'anneau dit deux choses : sa couleur, le
 * résultat (vert réussi, rouge erreur, couleur principale pour une info) ; et, quand le message
 * propose « Annuler », le temps qu'il reste pour le faire. Un même message déjà affiché n'est pas
 * empilé une deuxième fois : il reste et son minuteur repart. Le type est déduit du message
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

/** `tour` change quand le minuteur repart : l'anneau repart avec lui. */
type Item = { id: number; message: string; variant: AlertVariant; action?: ToastAction; duree: number; tour: number };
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

const TON: Record<AlertVariant, TonAnneau> = { success: "ok", error: "erreur", warning: "calme", info: "encours", default: "encours" };

/** L'anneau du message : il se referme quand c'est fait, ou se vide tant qu'on peut annuler. */
function Anneau({ variant, compte }: { variant: AlertVariant; compte: number | null }) {
  return (
    <AnneauLueur ton={TON[variant]} etat={compte === null ? "ferme" : "compte"} duree={compte ?? 0}>
      {variant === "success" ? <Check className="h-4 w-4" /> : <span className="text-[16px] font-semibold leading-none">{variant === "info" || variant === "default" ? "i" : "!"}</span>}
    </AnneauLueur>
  );
}

/** La pastille de tous les messages (celui-ci, « Annuler », l'envoi d'un mail, hors connexion). Son texte suit le thème : jamais `text-white` dedans. */
export const PASTILLE_MESSAGE = "pastille-message pointer-events-auto flex min-h-[56px] w-fit max-w-[min(440px,100%)] items-center gap-3 rounded-[28px] py-2.5 pe-2.5 ps-3 text-foreground";
export const BOUTON_MESSAGE = "relative ms-1 h-9 shrink-0 rounded-full bg-foreground/10 px-4 text-[15px] font-medium text-foreground transition-colors after:absolute after:-inset-1.5 after:content-[''] hover:bg-foreground/15 active:bg-foreground/15";

export function Toaster() {
  const [items, setItems] = useState<Item[]>([]);
  const itemsRef = useRef<Item[]>([]);
  const timers = useRef(new Map<number, number>());
  itemsRef.current = items;

  useEffect(() => {
    const live = timers.current;
    const drop = (id: number) => {
      window.clearTimeout(live.get(id));
      live.delete(id);
      setItems((l) => l.filter((i) => i.id !== id));
    };
    const onToast = (e: Event) => {
      const d = (e as CustomEvent<string | ({ message: string } & ToastOpts)>).detail;
      const raw = typeof d === "string" ? d : d.message;
      const variant = (typeof d === "object" && d.variant) || inferVariant(raw);
      // La coche est portée par l'icône : on la retire du texte.
      const message = raw.replace(/\s*[✓✅]\s*$/, "").trim();
      const action = typeof d === "object" ? d.action : undefined;
      const duration = (typeof d === "object" && d.duration) || (variant === "error" ? 5000 : 3200);
      // Même message déjà à l'écran : on ne l'empile pas, son minuteur repart.
      const same = itemsRef.current.find((i) => i.message === message && i.variant === variant);
      const id = same ? same.id : ++seq;
      if (same) {
        window.clearTimeout(live.get(id));
        setItems((l) => l.map((i) => (i.id === id ? { ...i, action: action ?? i.action, duree: duration, tour: i.tour + 1 } : i)));
      } else {
        // 3 notifications max à l'écran : la plus ancienne laisse sa place.
        setItems((l) => {
          const next = [...l, { id, message, variant, action, duree: duration, tour: 0 }];
          for (const old of next.slice(0, -3)) {
            window.clearTimeout(live.get(old.id));
            live.delete(old.id);
          }
          return next.slice(-3);
        });
        // Double tic sec sur une erreur (sans effet hors téléphone ; voir haptics.ts).
        if (variant === "error") haptic("erreur");
      }
      live.set(id, window.setTimeout(() => drop(id), duration));
    };
    window.addEventListener("ttp-toast", onToast);
    return () => {
      window.removeEventListener("ttp-toast", onToast);
      for (const t of live.values()) window.clearTimeout(t);
      live.clear();
    };
  }, []);

  const close = (id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setItems((l) => l.filter((i) => i.id !== id));
  };

  return (
    <div
      aria-live="polite"
      className="ios-toasts pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[1300] flex flex-col items-center gap-2 px-4 md:bottom-6"
    >
      {items.map((i) => (
        <div
          key={i.id}
          role={i.variant === "error" ? "alert" : "status"}
          className={`${PASTILLE_MESSAGE} animate-[ttp-toast-in_.2s_ease]`}
        >
          <Anneau key={i.tour} variant={i.variant} compte={i.action ? i.duree : null} />
          <p className="min-w-0 flex-1 text-[15px] leading-snug">{i.message}</p>
          {i.action ? (
            <button
              type="button"
              onClick={() => {
                close(i.id);
                i.action?.onClick();
              }}
              className={BOUTON_MESSAGE}
            >
              {i.action.label}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => close(i.id)}
              aria-label="Fermer la notification"
              // Zone de toucher de 44 px (le rond visible reste de 28 px).
              className="relative grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors after:absolute after:-inset-2 after:content-[''] hover:bg-foreground/10 hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
