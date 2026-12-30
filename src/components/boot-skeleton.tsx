import type { CSSProperties } from "react";

/*
 * Squelette de lancement (22/12/2026, Marc : « une latence au chargement de quelques secondes ») :
 * la forme de l'app pendant la vérification de la session et du profil, au lieu d'un point qui
 * tourne sur un écran vide. Même dessin que celui écrit dans index.html (styles .boot-* là-bas),
 * qui s'affiche avant même le JavaScript : le passage de l'un à l'autre ne se voit pas.
 */

const bar = (style: CSSProperties) => <div className="boot-bar" style={style} />;
const icone = { width: 28, height: 28, borderRadius: 9 };

export function BootSkeleton() {
  return (
    <div className="boot" style={{ display: "flex" }} aria-busy="true" aria-label="Chargement">
      <div className="boot-side boot-pulse">
        {bar({ height: 40, borderRadius: 14 })}
        {bar({ height: 32, borderRadius: 12 })}
        {bar({ width: "70%" })}
        {bar({ width: "55%" })}
        {bar({ width: "62%" })}
        {bar({ width: "48%" })}
        {bar({ width: "66%" })}
      </div>
      <div className="boot-main boot-pulse">
        {bar({ width: 180, height: 34, borderRadius: 10 })}
        {bar({ width: "min(620px,92%)", height: 22 })}
        {bar({ width: "min(440px,70%)", height: 22 })}
        <div className="boot-card" style={{ flex: "none", height: 118 }} />
        <div className="boot-row" style={{ flex: 1, minHeight: 0 }}>
          <div className="boot-card" style={{ flex: 1.6, minHeight: 220 }} />
          <div className="boot-card boot-desk" />
        </div>
      </div>
      <div className="boot-tabs">
        {bar(icone)}
        {bar(icone)}
        {bar(icone)}
        {bar(icone)}
        {bar(icone)}
      </div>
    </div>
  );
}

/** La page seule (titre, phrase, cartes) : pendant le chargement d'un écran, menu déjà affiché. */
export function PageSkeleton() {
  return (
    <div className="boot-main boot-pulse" style={{ padding: 0, minHeight: "60vh" }} aria-busy="true" aria-label="Chargement">
      {bar({ width: 180, height: 34, borderRadius: 10 })}
      {bar({ width: "min(620px,92%)", height: 22 })}
      <div className="boot-card" style={{ flex: "none", height: 118 }} />
      <div className="boot-row" style={{ flex: 1, minHeight: 260 }}>
        <div className="boot-card" style={{ flex: 1.6, minHeight: 220 }} />
        <div className="boot-card boot-desk" />
      </div>
    </div>
  );
}
