import { useRef, useState } from "react";
import { tailleEn, useLang } from "@/lib/i18n";
import { Check, Paperclip, Pencil, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { ATTACH_MAX_BYTES, ATTACH_MAX_LABEL, type OutAttachment } from "@/lib/mailSend";
import { isPdfAttachment } from "@/lib/docMail";
import { decouperNom } from "@/lib/nomPiece";

const fmtSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);

/**
 * Garde seulement les fichiers qui tiennent sous la limite (18 Mo bruts au total,
 * comme Gmail côté serveur) ; prévient pour les autres.
 */
function withinLimit(list: FileList, total: number): FileList {
  let sum = total;
  const keep = new DataTransfer();
  for (const f of Array.from(list)) {
    if (sum + f.size > ATTACH_MAX_BYTES) {
      toast(`« ${f.name} » dépasse la limite de ${ATTACH_MAX_LABEL} au total`);
      continue;
    }
    sum += f.size;
    keep.items.add(f);
  }
  return keep.files;
}

/**
 * Bouton trombone : ouvre le sélecteur de fichiers (plusieurs à la fois).
 * `total` (octets déjà joints) : les fichiers au-delà de la limite sont écartés ici.
 */
export function AttachButton({ onFiles, label = "Joindre", className, tuile, total }: { onFiles: (f: FileList | null) => void; label?: string; className?: string; /** Classe de la tuile « icône au-dessus du mot » (réponse sur téléphone). */ tuile?: string; total?: number }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        className={tuile ?? cn("flex items-center gap-1 font-medium hover:text-foreground", className)}
      >
        <Paperclip className={tuile ? "h-5 w-5" : "h-3.5 w-3.5"} /> {label}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const files = e.target.files;
          let picked: FileList | null = files;
          if (files && total != null && typeof DataTransfer !== "undefined") {
            try {
              picked = withinLimit(files, total);
            } catch {
              picked = files; // DataTransfer indisponible : la limite reste vérifiée à l'ajout
            }
          }
          onFiles(picked);
          e.target.value = "";
        }}
      />
    </>
  );
}

const PUCE_BOUTON = "grid h-5 w-5 shrink-0 place-items-center rounded text-faint hover:bg-rowhover hover:text-foreground";

/**
 * Fichiers joints, chacun retirable. `onOpen` : le nom d'un PDF l'ouvre (le relire avant
 * d'envoyer) ; les autres fichiers ne s'ouvrent jamais depuis l'app (HTML, SVG : faille).
 * `onRename` : le crayon donne un titre au fichier (une capture, un PDF), c'est le nom que
 * lira le destinataire ; l'extension reste. Entrée valide, Échap annule.
 */
export function AttachChips({ files, onRemove, onOpen, onRename }: {
  files: OutAttachment[];
  onRemove: (i: number) => void;
  onOpen?: (i: number) => void;
  onRename?: (i: number, titre: string) => void;
}) {
  const lang = useLang();
  const [edit, setEdit] = useState<{ i: number; titre: string } | null>(null);
  // Saisie terminée (validée ou annulée) : un seul renommage, même si le champ perd aussi
  // le focus en disparaissant.
  const clos = useRef(true);
  const ouvrir = (i: number, titre: string) => {
    clos.current = false;
    setEdit({ i, titre });
  };
  const fermer = () => {
    clos.current = true;
    setEdit(null);
  };
  const valider = (i: number, titre: string) => {
    if (clos.current) return;
    fermer();
    onRename?.(i, titre);
  };
  if (!files.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {files.map((f, i) => edit?.i === i ? (
        // Clé à part : la puce en cours de saisie est refaite, aucun bouton n'est repris de l'autre état.
        <span key={`titre-${i}`} className="flex max-w-full items-center gap-1.5 rounded-lg border border-primary bg-surface py-1 pl-2.5 pr-1 text-[12px]">
          <Paperclip className="h-3 w-3 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={edit.titre}
            onChange={(e) => setEdit({ i, titre: e.target.value })}
            onFocus={(e) => e.target.select()}
            onBlur={(e) => valider(i, e.currentTarget.value)}
            onKeyDown={(e) => {
              // Ni l'un ni l'autre ne remonte : Entrée n'envoie pas le mail, Échap ne ferme pas la fenêtre.
              if (e.key !== "Enter" && e.key !== "Escape") return;
              e.preventDefault();
              e.stopPropagation();
              if (e.key === "Enter") valider(i, e.currentTarget.value);
              else fermer();
            }}
            aria-label={`Titre de ${f.filename}`}
            maxLength={120}
            size={Math.max(10, Math.min(36, edit.titre.length + 1))}
            className="min-w-0 flex-1 bg-transparent font-medium text-foreground outline-none max-md:text-[16px]"
          />
          <span className="shrink-0 text-faint">{decouperNom(f.filename).ext}</span>
          {/* mousedown sans effet : le champ garde le focus, le clic valide une seule fois. */}
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => valider(i, edit.titre)} title="Valider" aria-label="Valider le titre" className={PUCE_BOUTON}>
            <Check className="h-3 w-3" />
          </button>
        </span>
      ) : (
        <span key={`${f.filename}-${i}`} className="flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-muted/50 py-1 pl-2.5 pr-1 text-[12px]">
          <Paperclip className="h-3 w-3 shrink-0 text-muted-foreground" />
          {onOpen && isPdfAttachment(f) ? (
            <button type="button" onClick={() => onOpen(i)} title={`Ouvrir ${f.filename}`} className="relative min-w-0 truncate text-left font-medium text-foreground underline-offset-2 before:absolute before:inset-x-0 before:-inset-y-3 before:content-[''] hover:underline">
              {f.filename}
            </button>
          ) : (
            <span className="min-w-0 truncate font-medium text-foreground">{f.filename}</span>
          )}
          <span className="shrink-0 text-faint">{tailleEn(lang, fmtSize(f.size))}</span>
          {onRename && (
            <button type="button" onClick={() => ouvrir(i, decouperNom(f.filename).base)} title="Renommer" aria-label={`Renommer ${f.filename}`} className={PUCE_BOUTON}>
              <Pencil className="h-3 w-3" />
            </button>
          )}
          <button type="button" onClick={() => onRemove(i)} aria-label={`Retirer ${f.filename}`} className={PUCE_BOUTON}>
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
    </div>
  );
}
