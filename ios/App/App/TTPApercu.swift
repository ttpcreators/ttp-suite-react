import QuickLook
import UIKit

/// Un fichier de l'agence (contrat, facture, brief, photo) ouvert dans l'app par la visionneuse
/// d'iOS, avec « Partager » et « Enregistrer », au lieu de partir dans Safari.
final class TTPApercu: NSObject, QLPreviewControllerDataSource, QLPreviewControllerDelegate {
    private let fichier: URL
    /// Gardé en vie tant que la visionneuse est ouverte : elle ne retient pas sa source.
    private static var ouvert: TTPApercu?
    private static var attente: UIActivityIndicatorView?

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
            let source = TTPApercu(cible)
            let v = QLPreviewController()
            v.dataSource = source
            v.delegate = source
            ouvert = source
            (hote.presentedViewController ?? hote).present(v, animated: true)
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
                attente?.removeFromSuperview()
                attente = nil
                if bon { montrer() } else { fini(false) }
            }
        }.resume()
    }

    private static func patienter(sur vue: UIView?) {
        guard let vue, attente == nil else { return }
        let roue = UIActivityIndicatorView(style: .large)
        roue.center = CGPoint(x: vue.bounds.midX, y: vue.bounds.midY)
        roue.startAnimating()
        vue.addSubview(roue)
        attente = roue
    }

    func numberOfPreviewItems(in _: QLPreviewController) -> Int { 1 }
    func previewController(_: QLPreviewController, previewItemAt _: Int) -> QLPreviewItem { fichier as NSURL }
    func previewControllerDidDismiss(_: QLPreviewController) {
        try? FileManager.default.removeItem(at: fichier.deletingLastPathComponent())
        TTPApercu.ouvert = nil
    }
}
