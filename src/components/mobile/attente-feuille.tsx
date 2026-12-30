import { Check, X } from "@/components/icons";
import { Overlay } from "@/components/mobile/ios-sheet";
import { StatusPill } from "@/components/ui/status-pill";
import { TABLES_ATTENTE, enMots, type Operation } from "@/lib/attente";
import { abandonner, reprendre, type EtatAttente } from "@/lib/attenteDb";
import { STEPS } from "@/lib/collabs";
import { fmtDayTime } from "@/lib/dates";
import { useLocale, useT } from "@/lib/i18n";

/*
 * Ce qui attend le réseau, chose par chose (src/lib/attente.ts). Si un autre a changé la même chose
 * entre-temps, on montre les deux et on demande : jamais un écrasement en silence.
 */

const BOUTON = "h-11 flex-1 rounded-full px-4 text-[15px] font-medium transition-opacity active:opacity-80";

/** La première chose changée des deux côtés, en mots. */
function deuxVersions(o: Operation, t: (s: string) => string): { mien: string; autre: string } | null {
  const cle = Object.keys(o.maintenant ?? {})[0];
  if (!cle || Array.isArray(o.corps) || !o.corps) return null;
  const mot = (v: unknown) => (o.table === "collabs" && cle === "step" ? (STEPS.find((s) => s.n === Number(v))?.label ?? enMots(v)) : t(enMots(v)));
  return { mien: mot(o.corps[cle]), autre: mot(o.maintenant![cle]) };
}

function Souci({ o }: { o: Operation }) {
  const t = useT();
  const deux = o.souci === "conflit" ? deuxVersions(o, t) : null;
  const ecrit = o.souci === "disparu" && o.corps && !Array.isArray(o.corps) ? Object.values(o.corps).map(enMots).find((x) => x.length > 3 && x !== "Contenu modifié") : null;
  return (
    <li className="rounded-[24px] bg-surface p-4">
      <p className="text-[17px] font-medium leading-snug text-foreground [overflow-wrap:anywhere]">{o.titre || t(TABLES_ATTENTE[o.table].nom)}</p>
      <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
        {o.souci === "conflit" ? t("Changé par quelqu'un d'autre entre-temps") : o.souci === "disparu" ? t("Supprimé par quelqu'un d'autre entre-temps") : t("Pas accepté par l'app")}
      </p>
      {deux && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {[[t("Toi"), deux.mien], [t("Maintenant"), deux.autre]].map(([qui, quoi]) => (
            <div key={qui} className="min-w-0 rounded-[16px] bg-field px-3 py-2.5">
              <p className="text-[12px] text-muted-foreground">{qui}</p>
              <p className="mt-0.5 line-clamp-4 text-[15px] leading-snug text-foreground [overflow-wrap:anywhere]">{quoi}</p>
            </div>
          ))}
        </div>
      )}
      {ecrit && <p className="mt-3 rounded-[16px] bg-field px-3 py-2.5 text-[15px] leading-snug text-foreground [overflow-wrap:anywhere]">{ecrit}</p>}
      <div className="mt-3.5 flex gap-2">
        {o.souci !== "disparu" && (
          <button type="button" data-haptic="nav" onClick={() => void reprendre(o.id)} className={`${BOUTON} bg-primary text-primary-foreground`}>
            {o.souci === "conflit" ? t("Garder le mien") : t("Réessayer")}
          </button>
        )}
        <button type="button" data-haptic="nav" onClick={() => void abandonner(o.id)} className={`${BOUTON} bg-field text-foreground`}>
          {o.souci === "conflit" ? t("Garder l'autre") : t("Retirer")}
        </button>
      </div>
    </li>
  );
}

export function AttenteFeuille({ etat, onClose }: { etat: EtatAttente; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const soucis = etat.file.filter((o) => o.souci);
  // Une ligne par chose, la dernière fois qu'on y a touché.
  const attente = [...new Map(etat.file.filter((o) => !o.souci).map((o) => [`${o.table}:${o.cibles[0]}`, o])).values()].reverse();
  return (
    <Overlay className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/50 p-4" label={t("En attente")} onClose={onClose}>
      <div className="flex max-h-[80dvh] w-full max-w-md flex-col gap-5 overflow-y-auto rounded-[28px] bg-panel p-5 max-md:max-h-none max-md:rounded-none max-md:pb-8" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[22px] font-medium leading-tight tracking-[-0.02em] text-foreground">{etat.file.length ? t("En attente") : t("Tout est envoyé")}</h2>
            {attente.length > 0 && <p className="mt-1 text-[15px] leading-snug text-muted-foreground">{t("Gardé sur ton téléphone. Ça part tout seul dès que le réseau revient.")}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label={t("Fermer")} className="-mr-1 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-field text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        {!etat.file.length && (
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-field text-foreground"><Check className="h-7 w-7" /></span>
        )}
        {soucis.length > 0 && <ul className="flex flex-col gap-2.5">{soucis.map((o) => <Souci key={o.id} o={o} />)}</ul>}
        {attente.length > 0 && (
          <ul className="overflow-hidden rounded-[24px] bg-surface">
            {attente.map((o, i) => (
              <li key={o.id} className={`flex items-center justify-between gap-3 px-4 py-3 ${i ? "border-t border-border" : ""}`}>
                <div className="min-w-0">
                  <p className="truncate text-[16px] leading-snug text-foreground">{o.titre || t(TABLES_ATTENTE[o.table].nom)}</p>
                  <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{[t(TABLES_ATTENTE[o.table].nom), fmtDayTime(new Date(o.at).toISOString(), locale)].join(" · ")}</p>
                </div>
                <StatusPill tone="wait" size="xs">{o.genre === "ajout" ? t("Ajout") : o.genre === "retrait" ? t("Suppression") : t("Modif.")}</StatusPill>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Overlay>
  );
}
