import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        TTPViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Le pont `TTPNatif` et deux réglages que le site ne peut pas faire lui-même.
final class TTPViewController: CAPBridgeViewController {
    private var suiviCouleur: NSKeyValueObservation?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(TTPNatif())
        // Une app, pas une page : rien ne rebondit autour des écrans (chaque liste a son propre
        // défilement) et un appui long sur un lien n'ouvre pas l'aperçu de Safari.
        webView?.scrollView.bounces = false
        webView?.scrollView.contentInsetAdjustmentBehavior = .never
        webView?.allowsLinkPreview = false
        // Depuis iOS 26, le système floute le haut et le bas des pages qui défilent et y mélange le
        // fond de l'app : une bande rosée derrière l'heure. Le site gère déjà ses bords, on l'enlève.
        if #available(iOS 26.0, *) {
            webView?.scrollView.topEdgeEffect.isHidden = true
            webView?.scrollView.bottomEdgeEffect.isHidden = true
        }
        // Au lancement, le même fond que l'écran de lancement (clair ou sombre), pour que l'animation
        // d'ouverture parte sans saut. Ensuite il prend la couleur de la page (balise theme-color,
        // tenue à jour par le site selon le thème) : il se voit sous le clavier.
        if let fond = UIColor(named: "Lancement") {
            webView?.backgroundColor = fond
            webView?.scrollView.backgroundColor = fond
        }
        suiviCouleur = webView?.observe(\.themeColor, options: [.new]) { vue, _ in
            guard let couleur = vue.themeColor else { return }
            vue.backgroundColor = couleur
            vue.scrollView.backgroundColor = couleur
        }
    }
}
