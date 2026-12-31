import SwiftUI
import Capacitor
import WebKit

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        // Avant la page : le film part pendant qu'elle se prépare.
        if let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first {
            TTPOuverture.jouer(sur: scene)
        }
        return TTPViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// La page, sans la barre « précédent, suivant, valider » que Safari pose au-dessus du clavier :
/// aucune app d'Apple ne l'a. Pour fermer le clavier, on touche ou on fait glisser la page
/// (`fermerClavierAuToucher`, src/lib/appNative.ts).
private final class PageSansBarreClavier: WKWebView {
    override var inputAccessoryView: UIView? { nil }
}

/// Le pont `TTPNatif` et deux réglages que le site ne peut pas faire lui-même.
final class TTPViewController: CAPBridgeViewController {
    private var suiviCouleur: NSKeyValueObservation?
    private var suiviClavier: NSKeyValueObservation?
    /// Quand le clavier pousse la page vers le haut, ses textes passeraient sous l'heure : ce voile,
    /// de la couleur de la page, les cache le temps de la frappe.
    private let voile = UIView()

    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        PageSansBarreClavier(frame: frame, configuration: configuration)
    }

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
        // Au lancement, le même fond blanc que l'écran de lancement, pour que l'animation
        // d'ouverture parte sans saut. Ensuite il prend la couleur de la page (balise theme-color,
        // tenue à jour par le site selon le thème) : il se voit sous le clavier.
        if let fond = UIColor(named: "Lancement") {
            webView?.backgroundColor = fond
            webView?.scrollView.backgroundColor = fond
        }
        suiviCouleur = webView?.observe(\.themeColor, options: [.new]) { [weak self] vue, _ in
            guard let couleur = vue.themeColor else { return }
            vue.backgroundColor = couleur
            vue.scrollView.backgroundColor = couleur
            self?.voile.backgroundColor = couleur
        }
        // Revenir en tirant depuis le bord gauche : le geste d'iOS lui-même. La page n'a plus besoin de
        // surveiller le doigt pour ça, donc iOS ne l'attend plus avant de faire défiler (useEdgeSwipeBack.ts).
        let bord = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(tirerDuBord))
        bord.edges = .left
        bord.delegate = self
        webView?.addGestureRecognizer(bord)
        voile.isHidden = true
        voile.isUserInteractionEnabled = false
        voile.backgroundColor = webView?.backgroundColor
        suiviClavier = webView?.scrollView.observe(\.contentOffset, options: [.new]) { [weak self] defilement, _ in
            guard let self else { return }
            let pousse = defilement.contentOffset.y > 0.5
            if self.voile.isHidden == pousse { self.voile.isHidden = !pousse }
        }
    }

    @objc private func tirerDuBord(_ geste: UIScreenEdgePanGestureRecognizer) {
        let phase: String
        switch geste.state {
        case .began: phase = "debut"
        case .changed: phase = "bouge"
        case .ended: phase = "fin"
        case .cancelled, .failed: phase = "annule"
        default: return
        }
        let doigt = geste.location(in: webView)
        TTPNatif.bord(phase: phase, x: doigt.x, y: doigt.y, vitesse: geste.velocity(in: webView).x / 1000)
    }

    /// Sur iPad, l'app s'ouvre dans une fenêtre dont les trois boutons (fermer, réduire, agrandir) se
    /// posent en haut à gauche, sur les titres et le bouton retour : la page commence sous eux. Le site
    /// n'a rien à savoir, il suit déjà le bord du haut (`safe-area-inset-top`). Jamais sur iPhone.
    private func laisserLaPlaceDesBoutonsIpad() {
        guard #available(iOS 26.0, *), UIDevice.current.model.hasPrefix("iPad"), let fenetre = view.window else { return }
        let boutons = fenetre.edgeInsets(for: .safeArea(cornerAdaptation: .vertical)).top
        let manque = max(0, boutons - fenetre.safeAreaInsets.top)
        if abs(additionalSafeAreaInsets.top - manque) > 0.5 { additionalSafeAreaInsets.top = manque }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        laisserLaPlaceDesBoutonsIpad()
        // La page est la vue du contrôleur : le voile se pose sur la fenêtre de la page, sous la barre.
        if voile.superview == nil { view.addSubview(voile) }
        voile.frame = CGRect(x: 0, y: 0, width: view.bounds.width, height: view.safeAreaInsets.top)
    }
}

extension TTPViewController: UIGestureRecognizerDelegate {
    /// Un doigt posé contre le bord : la page ne défile que si ce n'est pas un retour. Ailleurs, iOS écarte
    /// ce geste tout de suite et le défilement n'attend rien.
    func gestureRecognizer(_ geste: UIGestureRecognizer, shouldBeRequiredToFailBy autre: UIGestureRecognizer) -> Bool {
        geste is UIScreenEdgePanGestureRecognizer && autre is UIPanGestureRecognizer
    }
}
