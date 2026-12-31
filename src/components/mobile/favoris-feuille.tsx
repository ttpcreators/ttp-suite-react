import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Reorder, motion, useDragControls } from "motion/react";
import { Menu, Minus, Plus } from "@/components/icons";
import { IconeLigne } from "@/components/ui/icone-ligne";
import { TitreGroupe } from "@/components/ui/ligne-reglage";
import { TitreFeuille } from "@/components/ui/titre-feuille";
import { IosSheet } from "@/components/mobile/ios-sheet";
import type { MoreItem } from "@/components/mobile/more-screen";
import { cn } from "@/lib/utils";

/** Une carte blanche par liste, un filet qui part du texte, comme dans la feuille « Filtres ». */
const LISTE = "rounded-[20px] bg-surface";
const LIGNE = "relative flex min-h-[54px] w-full items-center gap-3.5 pl-4 pr-1 text-left before:absolute before:left-[60px] before:right-4 before:top-0 before:h-[0.5px] before:bg-[var(--filet,var(--border))] first:before:hidden";
const ROND = "grid h-11 w-11 shrink-0 place-items-center text-muted-foreground";
const PETIT_ROND = "grid h-6 w-6 place-items-center rounded-full border-[1.5px] border-current";

/** Une page favorite : on la tire par ses trois traits (ou les flèches du clavier), le « − » la retire. */
function Ligne({ item, fixe, onRetirer, onDeplacer, onPose }: {
  item: MoreItem;
  fixe: boolean;
  onRetirer: () => void;
  onDeplacer: (sens: -1 | 1) => void;
  onPose: () => void;
}) {
  const prise = useDragControls();
  const [tenue, setTenue] = useState(false);
  const touche = (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    onDeplacer(e.key === "ArrowUp" ? -1 : 1);
  };
  return (
    <Reorder.Item value={item.id} dragListener={false} dragControls={prise} onDragStart={() => setTenue(true)} onDragEnd={() => { setTenue(false); onPose(); }} whileDrag={{ scale: 1.02, zIndex: 5 }} className={cn(LIGNE, tenue && "rounded-[20px] bg-surface shadow-lg")}>
      <IconeLigne icon={item.icon} />
      <span className="min-w-0 flex-1 truncate text-[16px] text-foreground">{item.label}</span>
      {!fixe && (
        <button type="button" onClick={onRetirer} aria-label={`Retirer ${item.label}`} className={ROND}>
          <span className={PETIT_ROND}><Minus className="h-3.5 w-3.5" strokeWidth={2.4} /></span>
        </button>
      )}
      <button type="button" aria-label={`Déplacer ${item.label}`} onPointerDown={(e) => prise.start(e)} onKeyDown={touche} className={cn(ROND, "touch-none cursor-grab text-faint active:cursor-grabbing")}>
        <Menu className="h-5 w-5" />
      </button>
    </Reorder.Item>
  );
}

/**
 * Choisir et ranger ses favoris au téléphone (Marc, 31/12/2026) : les mêmes que sur l'ordinateur, dans le même ordre.
 * `fixes` : les pages que l'app y met d'office, on les déplace sans pouvoir les retirer.
 */
export function FavorisFeuille({ favoris, fixes, autres, reste, onOrdre, onBascule, onClose }: {
  favoris: MoreItem[];
  fixes: ReadonlySet<string>;
  /** Les pages qu'on peut encore ajouter. */
  autres: MoreItem[];
  /** Places libres. */
  reste: number;
  onOrdre: (ids: string[]) => void;
  onBascule: (id: string) => void;
  onClose: () => void;
}) {
  const [ids, setIds] = useState(() => favoris.map((f) => f.id));
  const actuel = useRef(ids);
  const recus = favoris.map((f) => f.id).join("|");
  useEffect(() => {
    setIds(recus ? recus.split("|") : []);
  }, [recus]);
  useEffect(() => {
    actuel.current = ids;
  }, [ids]);
  const ranger = (suite: string[]) => {
    if (suite.join("|") !== recus) onOrdre(suite);
  };
  const deplacer = (id: string, sens: -1 | 1) => {
    const i = ids.indexOf(id);
    const j = i + sens;
    if (j < 0 || j >= ids.length) return;
    const suite = [...ids];
    [suite[i], suite[j]] = [suite[j], suite[i]];
    setIds(suite);
    ranger(suite);
  };
  const parId = new Map(favoris.map((f) => [f.id, f]));
  return (
    <IosSheet onClose={onClose} label="Favoris">
      <motion.div layoutScroll className="bg-panel">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-5 bg-panel px-4 pb-3 pt-7">
          <TitreFeuille className="flex-1">Favoris</TitreFeuille>
          <button type="button" onClick={onClose} className="text-[17px] font-semibold text-primary">OK</button>
        </div>
        <div className="flex flex-col gap-7 px-4 pb-4">
          <Reorder.Group as="div" axis="y" values={ids} onReorder={setIds} className={LISTE}>
            {ids.map((id) => {
              const item = parId.get(id);
              return item && <Ligne key={id} item={item} fixe={fixes.has(id)} onRetirer={() => onBascule(id)} onDeplacer={(s) => deplacer(id, s)} onPose={() => ranger(actuel.current)} />;
            })}
          </Reorder.Group>
          <section aria-label="Ajouter">
            <TitreGroupe>Ajouter</TitreGroupe>
            <div className={cn(LISTE, "mt-2", reste <= 0 && "opacity-45")}>
              {autres.map((a) => (
                <button key={a.id} type="button" disabled={reste <= 0} onClick={() => onBascule(a.id)} aria-label={`Ajouter ${a.label}`} className={LIGNE}>
                  <IconeLigne icon={a.icon} />
                  <span className="min-w-0 flex-1 truncate text-[16px] text-foreground">{a.label}</span>
                  <span className={ROND}><span className={PETIT_ROND}><Plus className="h-3.5 w-3.5" strokeWidth={2.4} /></span></span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </motion.div>
    </IosSheet>
  );
}
