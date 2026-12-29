import { cn } from "@/lib/utils";

/**
 * FR | EN de l'espace créateur : dans Paramètres et toujours visible en haut de l'écran
 * (demande de Marc, 2026-12-01). `compact` : la version de la barre du haut.
 */
export function LangSwitch({
  lang,
  onChange,
  disabled,
  compact,
}: {
  lang: "fr" | "en";
  onChange: (l: "fr" | "en") => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      role="group"
      data-piste
      aria-label={lang === "en" ? "Language" : "Langue"}
      className={cn("inline-flex shrink-0 items-center rounded-full bg-field p-0.5", compact ? "h-8" : "h-11")}
    >
      {(["fr", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          data-pouce={lang === l ? "" : undefined}
          disabled={disabled}
          onClick={() => lang !== l && onChange(l)}
          className={cn(
            "h-full rounded-full font-semibold transition-colors disabled:opacity-50",
            compact ? "px-2.5 text-[12px]" : "px-4 text-[15px]",
            lang === l ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {compact ? l.toUpperCase() : l === "fr" ? "Français" : "English"}
        </button>
      ))}
    </div>
  );
}
