import { StrictMode } from 'react'
import { startUpdateWatch, takeUpdateDone } from './lib/appUpdate'
import { installNavHaptics } from './lib/haptics'
import { toast } from './components/ui/toast'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary, recoverStaleApp } from './components/ErrorBoundary.tsx'
import { initAccent } from './lib/accent'
import { installerAppui } from './lib/appuiDoigt'
import { initIosUi } from './lib/iosUi'
import { installGlobalErrorReporting } from './lib/errorReport'
import { initDeepLinks } from './lib/deepLink'
import { estAppNative, initAppNative } from './lib/appNative'
import { initBarreNative } from './lib/barreNative'
import { Tooltips } from './components/ui/tooltips'
import { initDemo } from './lib/demo/etat'
import { lectures } from './lib/supabase'
import { brancherNouveau } from './lib/useLive'
import { poserInsecables } from './lib/typographie'

// Police de secours (Windows, Android) chargée sans bloquer l'affichage : Mac et iPhone ont
// Helvetica Neue et n'en ont pas besoin (avant : feuille Google bloquante dans index.html).
if (!/Mac|iPhone|iPad|iPod/.test(navigator.userAgent)) {
  const l = document.createElement('link')
  l.rel = 'stylesheet'
  l.href = 'https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600&display=swap'
  document.head.appendChild(l)
}

// Couleur d'accent personnalisée (localStorage) posée AVANT le rendu → pas de flash.
initAccent()
// Mode iPhone (bêta, propre à l'appareil) : classe `ios-ui` posée avant le rendu.
initIosUi()
// iOS n'applique l'état :active (retour visuel au toucher) que si la page écoute les touchers.
document.addEventListener('touchstart', () => {}, { passive: true })
installerAppui()

// Tout bug non rattrapé (JS, action qui échoue) est remonté : journal + alerte agence.
installGlobalErrorReporting()

// Lien d'ouverture d'une notification (« /?open=mails&thread=… ») : lu une fois, retiré
// de l'adresse ; ceux qui arrivent app ouverte passent par le service worker.
initDeepLinks()
// App iPhone seulement : les liens externes passent par iOS.
initAppNative()
initBarreNative()
// Ne redessiner et ne relire que ce qui a changé (src/lib/lectures.ts).
brancherNouveau(lectures)
// Démonstration ouverte depuis l'écran de connexion : données inventées, rien ne part au serveur.
initDemo()
if (estAppNative()) import('./lib/notifNative').then((m) => m.initNotifsNatives()).catch(() => {})
// L'animation d'ouverture (iOS, TTPOuverture.swift) s'efface dès que le premier écran est là.
if (estAppNative()) import('./lib/premierEcran').then((m) => m.signalerPremierEcran()).catch(() => {})

// Après un déploiement, l'app restée ouverte peut demander un ancien chunk (hash
// remplacé) → Vite émet `vite:preloadError`. On remet l'app à jour automatiquement ;
// si ça ne suffit pas, l'erreur suit son cours et l'écran propose un bouton.
window.addEventListener('vite:preloadError', (e) => {
  if (recoverStaleApp()) e.preventDefault()
})
// Nouvelle version en ligne : repérée à l'avance, installée toute seule au retour dans
// l'app ou en arrière-plan (sans écran d'erreur, sans fermer l'app sur le téléphone).
startUpdateWatch()
// Un petit tic du téléphone à chaque changement de page ou d'onglet (Paramètres › Vibrations).
installNavHaptics()
if (takeUpdateDone()) window.setTimeout(() => toast("App mise à jour ✓", { variant: "success" }), 1200)

// Service worker dès le démarrage (avant : seulement en activant les notifications) :
// il garde les fichiers de l'app sur l'appareil → ouverture rapide, même sans réseau.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

// « € », « % », « ? » : jamais seuls au début d'une ligne.
poserInsecables()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary variant="full">
      <App />
      {/* Bulles d'aide aux couleurs de l'app pour tous les `title` (agence et créateur). */}
      <Tooltips />
    </ErrorBoundary>
  </StrictMode>,
)
