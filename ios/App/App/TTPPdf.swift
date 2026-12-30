import UIKit
import WebKit

/// Un document de l'app (contrat, facture, brief, bilan) en vrai PDF A4. iOS n'imprime pas depuis
/// une page : le même HTML est mis en page ici, avec les règles d'impression du document.
final class TTPPdf: NSObject, WKNavigationDelegate {
    private static var enCours: TTPPdf?
    private let page: WKWebView
    private let contrat: Bool
    private let plein: Bool
    private let fini: (Data?) -> Void
    private var rendu = false

    private init(contrat: Bool, plein: Bool, fini: @escaping (Data?) -> Void) {
        let reglages = WKWebViewConfiguration()
        // Un nom de marque ou un texte collé ne peut rien exécuter.
        reglages.defaultWebpagePreferences.allowsContentJavaScript = false
        page = WKWebView(frame: CGRect(x: 0, y: 0, width: 595, height: 842), configuration: reglages)
        self.contrat = contrat
        self.plein = plein
        self.fini = fini
        super.init()
        page.navigationDelegate = self
    }

    static func fabriquer(_ html: String, contrat: Bool, plein: Bool = false, depuis hote: UIViewController, fini: @escaping (Data?) -> Void) {
        let t = TTPPdf(contrat: contrat, plein: plein, fini: fini)
        enCours = t
        TTPApercu.patienter(sur: hote.view)
        // Dans la fenêtre, derrière l'app : une page hors écran est mise en veille par iOS.
        t.page.isUserInteractionEnabled = false
        t.page.accessibilityElementsHidden = true
        hote.view.insertSubview(t.page, at: 0)
        t.page.loadHTMLString(html, baseURL: URL(string: "https://app.ttpcreators.pro/"))
        // Hors ligne, une image ou une police qui ne vient pas ne bloque pas le document.
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak t] in t?.rendre() }
    }

    func webView(_: WKWebView, didFinish _: WKNavigation!) {
        // Les polices du document finissent d'arriver juste après la page.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in self?.rendre() }
    }

    func webView(_: WKWebView, didFail _: WKNavigation!, withError _: Error) { terminer(nil) }
    func webView(_: WKWebView, didFailProvisionalNavigation _: WKNavigation!, withError _: Error) { terminer(nil) }

    /// Seul le document s'affiche : un lien ne mène nulle part.
    func webView(_: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.navigationType == .other ? .allow : .cancel)
    }

    private func terminer(_ contenu: Data?) {
        guard !rendu else { return }
        rendu = true
        page.removeFromSuperview()
        TTPApercu.finirAttente()
        fini(contenu)
        TTPPdf.enCours = nil
    }

    /// Un titre ne reste jamais seul en bas de page. Safari ignore `break-after: avoid` à l'impression :
    /// le titre réserve sous lui la place de deux lignes, reprise par une marge négative.
    private static let titres = """
    document.querySelectorAll('h1,h2,h3,h4').forEach(t => { const c = getComputedStyle(t);
      if (c.breakAfter !== 'avoid' && c.pageBreakAfter !== 'avoid') return;
      t.style.marginBottom = (parseFloat(c.marginBottom) - 60) + 'px'; t.style.paddingBottom = (parseFloat(c.paddingBottom) + 60) + 'px'; t.style.breakInside = 'avoid'; });
    """

    private func rendre() {
        guard !rendu else { return }
        page.evaluateJavaScript(Self.titres) { [weak self] _, _ in self?.imprimer() }
    }

    private func imprimer() {
        guard !rendu else { return }
        let feuille = Feuille(contrat: contrat, plein: plein)
        let miseEnPage = page.viewPrintFormatter()
        miseEnPage.perPageContentInsets = .zero // les marges viennent de la feuille
        feuille.addPrintFormatter(miseEnPage, startingAtPageAt: 0)
        let sortie = NSMutableData()
        UIGraphicsBeginPDFContextToData(sortie, feuille.paperRect, nil)
        feuille.prepare(forDrawingPages: NSRange(location: 0, length: feuille.numberOfPages))
        for i in 0 ..< feuille.numberOfPages {
            UIGraphicsBeginPDFPage()
            feuille.drawPage(at: i, in: UIGraphicsGetPDFContextBounds())
        }
        UIGraphicsEndPDFContext()
        terminer(feuille.numberOfPages > 0 ? sortie as Data : nil)
    }

    /// La page A4 : marges et bas de page des documents (`@page` de src/lib/pdfDoc.ts).
    private final class Feuille: UIPrintPageRenderer {
        private let contrat: Bool
        /// Bord à bord : le document (le rapport du mois) porte ses propres marges et n'a pas de numéro.
        private let plein: Bool
        private static let mm: CGFloat = 72 / 25.4

        init(contrat: Bool, plein: Bool) {
            self.contrat = contrat
            self.plein = plein
            super.init()
            footerHeight = 0
        }

        override var paperRect: CGRect { CGRect(x: 0, y: 0, width: 210 * Self.mm, height: 297 * Self.mm) }
        override var printableRect: CGRect {
            if plein { return paperRect }
            let cote = (contrat ? 17 : 14) * Self.mm, haut = (contrat ? 16 : 14) * Self.mm, bas = (contrat ? 18 : 16) * Self.mm
            return CGRect(x: cote, y: haut, width: paperRect.width - 2 * cote, height: paperRect.height - haut - bas)
        }

        override func drawPage(at i: Int, in r: CGRect) {
            super.drawPage(at: i, in: r)
            if plein { return }
            let gris = UIColor(white: 0.62, alpha: 1)
            let police = contrat ? UIFont(name: "IowanOldStyle-Roman", size: 7.5) ?? .systemFont(ofSize: 7.5) : .systemFont(ofSize: 7)
            let style: [NSAttributedString.Key: Any] = [.font: police, .foregroundColor: gris]
            let y = printableRect.maxY + 7 * Self.mm
            let numero = NSAttributedString(string: contrat ? "Page \(i + 1) sur \(numberOfPages)" : "\(i + 1) / \(numberOfPages)", attributes: style)
            numero.draw(at: CGPoint(x: printableRect.maxX - numero.size().width, y: y))
            if contrat {
                NSAttributedString(string: "Paraphes :   _______________   _______________", attributes: style).draw(at: CGPoint(x: printableRect.minX, y: y))
            }
        }
    }
}
