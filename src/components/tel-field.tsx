import { WhatsAppGlyph } from "@/components/ui/canal-icons";
import { Copy, Phone } from "@/components/icons";
import { ActionMenu, type ActionItem } from "@/components/ui/action-menu";
import { toast } from "@/components/ui/toast";
import { TitreChamp } from "@/components/ui/titre-champ";
import { EMPTY } from "@/lib/dates";
import { filledValue, telHref, whatsappHref } from "@/lib/contactLinks";
import { cn } from "@/lib/utils";

/**
 * Ligne « Téléphone » d'une fiche (marque ou créateur) : toucher le numéro propose Appeler,
 * Ouvrir WhatsApp et Copier (feuille d'actions sur iPhone, menu sur ordinateur). Les
 * classes de la ligne viennent de la fiche, pour garder son allure.
 */
export function TelField({
  value,
  label = "Téléphone",
  onCall,
  onWhatsApp,
  className,
  labelClassName = "text-[11px] font-medium text-muted-foreground",
  valueClassName,
}: {
  value: string | null | undefined;
  label?: string;
  /** Remplace l'appel par défaut (ex. noter la touche) : doit ouvrir `tel:` lui-même. */
  onCall?: () => void;
  /** Remplace l'ouverture de WhatsApp par défaut (ex. WhatsApp Web, touche notée). */
  onWhatsApp?: () => void;
  className?: string;
  /** Classes du libellé (par défaut : 11 px, comme sur la fiche marque). */
  labelClassName?: string;
  valueClassName?: string;
}) {
  const v = filledValue(value);
  const tel = telHref(v);
  const wa = whatsappHref(v);
  const text = (
    <div className="min-w-0">
      <div className={labelClassName}><TitreChamp lecture>{label}</TitreChamp></div>
      <div className={cn("truncate", v ? "text-foreground" : "text-faint", valueClassName)}>{v || EMPTY}</div>
    </div>
  );
  if (!v) return <div className={className}>{text}</div>;

  const items: ActionItem[] = [
    ...(tel ? [{ key: "tel", label: "Appeler", icon: Phone, onClick: () => (onCall ? onCall() : window.open(tel, "_self")) }] : []),
    ...(wa ? [{ key: "wa", label: "Ouvrir WhatsApp", icon: WhatsAppGlyph, onClick: () => (onWhatsApp ? onWhatsApp() : window.open(wa, "_blank", "noopener")) }] : []),
    {
      key: "copy",
      label: "Copier",
      icon: Copy,
      onClick: () => {
        void navigator.clipboard?.writeText(v).then(
          () => toast(`${label} copié ✓`),
          () => toast("Copie impossible"),
        );
      },
    },
  ];
  return (
    <ActionMenu items={items} align="left" label={`${label} : ${v}`} sheetTitle={v} buttonClassName={cn("w-full text-left transition-colors hover:bg-rowhover", className)}>
      {text}
      <Phone className="h-4 w-4 shrink-0 text-faint" aria-hidden />
    </ActionMenu>
  );
}
