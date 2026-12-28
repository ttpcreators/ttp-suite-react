import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        TTPViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Deux réglages que le site ne peut pas faire lui-même.
final class TTPViewController: CAPBridgeViewController {
    private var suiviCouleur: NSKeyValueObservation?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        // Depuis iOS 26, le système floute le haut et le bas des pages qui défilent et y mélange le
        // fond de l'app : une bande rosée derrière l'heure. Le site gère déjà ses bords, on l'enlève.
        if #available(iOS 26.0, *) {
            webView?.scrollView.topEdgeEffect.isHidden = true
            webView?.scrollView.bottomEdgeEffect.isHidden = true
        }
        // Le fond bordeaux ne sert qu'au lancement. Il se voyait ensuite sous le clavier : il prend
        // la couleur de la page (balise theme-color, tenue à jour par le site selon le thème).
        suiviCouleur = webView?.observe(\.themeColor, options: [.new]) { vue, _ in
            guard let couleur = vue.themeColor else { return }
            vue.backgroundColor = couleur
            vue.scrollView.backgroundColor = couleur
        }
    }
}
