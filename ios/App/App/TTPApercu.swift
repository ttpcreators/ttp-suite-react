import QuickLook
import UIKit

/// Un fichier de l'agence (contrat, facture, brief, photo) ouvert dans l'app par la visionneuse
/// d'iOS, avec « Partager » et « Enregistrer », au lieu de partir dans Safari.
final class TTPApercu: NSObject, QLPreviewControllerDataSource, QLPreviewControllerDelegate {
    private let fichier: URL
    /// Gardé en vie tant que la visionneuse est ouverte : elle ne retient pas sa source.
    private static var ouvert: TTPApercu?
    private static var attente: UIView?

    private init(_ fichier: URL) { self.fichier = fichier }

    /// `adresse` : lien signé du stockage, ou « demo » pour le document d'exemple livré avec l'app.
    static func ouvrir(_ adresse: String, nom: String, depuis hote: UIViewController, fini: @escaping (Bool) -> Void) {
        let dossier = FileManager.default.temporaryDirectory.appendingPathComponent("apercu-\(UUID().uuidString)", isDirectory: true)
        let cible = dossier.appendingPathComponent(nom.replacingOccurrences(of: "/", with: "-"))
        func ranger(_ source: URL, copie: Bool) -> Bool {
            do {
                try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)
                if copie { try FileManager.default.copyItem(at: source, to: cible) } else { try FileManager.default.moveItem(at: source, to: cible) }
                return true
            } catch { return false }
        }
        func montrer() {
            presenter(cible, depuis: hote)
            fini(true)
        }
        if adresse == "demo" {
            guard let exemple = Bundle.main.url(forResource: "exemple", withExtension: "pdf", subdirectory: "public/demo"), ranger(exemple, copie: true) else { return fini(false) }
            return montrer()
        }
        guard let url = URL(string: adresse), url.scheme == "https" else { return fini(false) }
        patienter(sur: hote.view)
        URLSession.shared.downloadTask(with: url) { recu, reponse, _ in
            // Le fichier reçu disparaît à la fin de ce bloc : on le range tout de suite.
            let bon = (reponse as? HTTPURLResponse)?.statusCode == 200 && recu.map { ranger($0, copie: false) } == true
            DispatchQueue.main.async {
                finirAttente()
                if bon { montrer() } else { fini(false) }
            }
        }.resume()
    }

    /// Un fichier fabriqué par l'app (PDF d'une facture, export en tableau) : iOS n'imprime pas et ne
    /// télécharge pas depuis une page, la visionneuse sait faire les deux.
    static func montrer(_ contenu: Data, nom: String, depuis hote: UIViewController) -> Bool {
        let dossier = FileManager.default.temporaryDirectory.appendingPathComponent("apercu-\(UUID().uuidString)", isDirectory: true)
        let cible = dossier.appendingPathComponent(nom.replacingOccurrences(of: "/", with: "-"))
        do {
            try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)
            try contenu.write(to: cible, options: .completeFileProtection)
        } catch { return false }
        presenter(cible, depuis: hote)
        return true
    }

    private static func presenter(_ fichier: URL, depuis hote: UIViewController) {
        let source = TTPApercu(fichier)
        let v = QLPreviewController()
        v.dataSource = source
        v.delegate = source
        ouvert = source
        // La visionneuse d'iOS met parfois un instant à venir : une roue le dit, au lieu d'un écran figé.
        patienter(sur: (hote.presentedViewController ?? hote).view)
        (hote.presentedViewController ?? hote).present(v, animated: true) { finirAttente() }
    }

    static func finirAttente() {
        attente?.removeFromSuperview()
        attente = nil
    }

    static func patienter(sur vue: UIView?) {
        guard let vue, attente == nil else { return }
        // La roue sur un petit fond flouté : elle ne se mélange pas au texte de la page.
        let fond = UIVisualEffectView(effect: UIBlurEffect(style: .systemThickMaterial))
        fond.frame = CGRect(x: vue.bounds.midX - 38, y: vue.bounds.midY - 38, width: 76, height: 76)
        fond.layer.cornerRadius = 20
        fond.layer.cornerCurve = .continuous
        fond.clipsToBounds = true
        let roue = UIActivityIndicatorView(style: .large)
        roue.center = CGPoint(x: 38, y: 38)
        roue.startAnimating()
        fond.contentView.addSubview(roue)
        vue.addSubview(fond)
        attente = fond
    }

    func numberOfPreviewItems(in _: QLPreviewController) -> Int { 1 }
    func previewController(_: QLPreviewController, previewItemAt _: Int) -> QLPreviewItem { fichier as NSURL }
    func previewControllerDidDismiss(_: QLPreviewController) {
        try? FileManager.default.removeItem(at: fichier.deletingLastPathComponent())
        TTPApercu.ouvert = nil
    }
}
