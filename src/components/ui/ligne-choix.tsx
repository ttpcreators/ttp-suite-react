import { Check, ChevronsUpDown } from "@/components/icons";
import { ActionMenu } from "@/components/ui/action-menu";

/** Téléphone : un réglage à choix, sur une ligne, dans une carte qui a déjà sa marge. Le choix actuel est à droite ; toucher ouvre les autres. */
export function LigneChoix<V extends string>({ titre, valeur, choix, onChange, occupe }: {
  titre: string;
  valeur: V;
  choix: { value: V; label: string }[];
  onChange: (v: V) => void;
  occupe?: boolean;
}) {
  const actuel = choix.find((c) => c.value === valeur)?.label ?? "";
  return (
    <ActionMenu
      label={`${titre} : ${actuel}`}
      sheetTitle={titre}
      buttonClassName="flex min-h-[48px] w-full items-center gap-3 py-1 text-left transition-colors active:bg-muted"
      items={choix.map((c) => ({
        key: c.value,
        label: c.label,
        icon: c.value === valeur ? Check : undefined,
        onClick: () => { if (!occupe && c.value !== valeur) onChange(c.value); },
      }))}
    >
      <span className="min-w-0 flex-1 text-[15px] text-foreground">{titre}</span>
      <span className="min-w-0 truncate text-[15px] text-muted-foreground">{actuel}</span>
      <ChevronsUpDown aria-hidden className="h-4 w-4 shrink-0 text-faint" />
    </ActionMenu>
  );
}
