import Capacitor
import UIKit
import UserNotifications
import WidgetKit

/// Le pont propre à TTP Suite (côté web : `src/lib/natif.ts`) : l'état des widgets, les
/// notifications d'Apple et la pastille de l'icône. Rien ici ne parle au réseau.
@objc(TTPNatif)
final class TTPNatif: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TTPNatif"
    let jsName = "TTPNatif"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "ecrireWidgets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "effacerWidgets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "tachesFaites", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "retirerFaites", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "etatNotifs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "demanderNotifs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "jetonNotifs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pastille", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fermerNotifs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "barre", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "barreVisible", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vibrer", returnType: CAPPluginReturnNone),
        CAPPluginMethod(name: "apercu", returnType: CAPPluginReturnPromise),
    ]
    private var barreMenu: TTPBarre?

    /// Lien touché avant que la page soit prête (app fermée) : gardé, puis remis au pont.
    private static weak var actif: TTPNatif?
    private static var enAttente: [String: Any]?
    private var demandesJeton: [CAPPluginCall] = []

    override func load() {
        TTPNatif.actif = self
        bridge?.notificationRouter.pushNotificationHandler = self
        TTPNatif.preparerActions(anglais: false)
        NotificationCenter.default.addObserver(self, selector: #selector(jetonRecu(_:)), name: .capacitorDidRegisterForRemoteNotifications, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(jetonRefuse(_:)), name: .capacitorDidFailToRegisterForRemoteNotifications, object: nil)
        if let l = TTPNatif.enAttente {
            TTPNatif.enAttente = nil
            notifyListeners("ouvrir", data: l, retainUntilConsumed: true)
        }
    }

    private static func ouvrir(_ donnees: [String: Any]) {
        if let a = actif { a.notifyListeners("ouvrir", data: donnees, retainUntilConsumed: true) } else { enAttente = donnees }
    }

    /// Un widget a été touché (« ttpsuite://ouvrir?vers=/?open=… »). Vrai si l'adresse est à nous.
    static func ouvrir(url: URL) -> Bool {
        guard url.scheme == "ttpsuite" else { return false }
        let vers = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "vers" }?.value
        if let vers, vers.hasPrefix("/") { ouvrir(["url": vers, "action": ""]) }
        return true
    }

    // MARK: Widgets

    @objc func ecrireWidgets(_ call: CAPPluginCall) {
        guard let etat = call.getString("etat") else { return call.reject("etat manquant") }
        Magasin.ecrire(etat: etat)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func effacerWidgets(_ call: CAPPluginCall) {
        Magasin.effacer()
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func tachesFaites(_ call: CAPPluginCall) {
        call.resolve(["ids": Magasin.faites])
    }

    @objc func retirerFaites(_ call: CAPPluginCall) {
        Magasin.retirer(faites: call.getArray("ids", String.self) ?? [])
        call.resolve()
    }

    // MARK: Barre de menu et vibrations

    @objc func barre(_ call: CAPPluginCall) {
        let onglets = (call.getArray("onglets", JSObject.self) ?? []).compactMap { TTPNatif.ligne($0, taille: 19) }
        let rond = call.getObject("rond").map { r in
            TTPBarre.Rond(titre: r["titre"] as? String ?? "", icone: TTPNatif.symbole(r["symbole"], taille: 21) ?? TTPNatif.image(r["icone"]), pastille: r["pastille"] as? String, actif: r["actif"] as? Bool ?? false,
                          actions: (r["actions"] as? [JSObject] ?? []).compactMap { TTPNatif.ligne($0) })
        }
        guard !onglets.isEmpty else { return call.reject("onglets manquants") }
        DispatchQueue.main.async {
            guard let vue = self.bridge?.viewController?.view else { return call.reject("vue absente") }
            let b = self.barreMenu ?? {
                let b = TTPBarre()
                b.surOnglet = { [weak self] id in self?.notifyListeners("onglet", data: ["id": id]) }
                b.surAction = { [weak self] id in self?.notifyListeners("action", data: ["id": id]) }
                b.poser(dans: vue)
                self.barreMenu = b
                return b
            }()
            b.montrer(onglets, actif: call.getString("actif"), rond: rond, sombre: call.getBool("sombre") ?? false, pastille: TTPNatif.couleur(call.getString("pastille")))
            call.resolve()
        }
    }

    @objc func barreVisible(_ call: CAPPluginCall) {
        let oui = call.getBool("visible") ?? false
        let anime = call.getBool("anime") ?? true
        DispatchQueue.main.async {
            self.barreMenu?.afficher(oui, anime: anime)
            call.resolve()
        }
    }

    @objc func vibrer(_ call: CAPPluginCall) {
        let type = call.getString("type") ?? ""
        DispatchQueue.main.async { TTPVibration.jouer(type) }
    }

    @objc func apercu(_ call: CAPPluginCall) {
        let url = call.getString("url") ?? "", nom = call.getString("nom") ?? "Document"
        DispatchQueue.main.async {
            guard let hote = self.bridge?.viewController else { return call.reject("Écran absent") }
            TTPApercu.ouvrir(url, nom: nom, depuis: hote) { $0 ? call.resolve(["ouvert": true]) : call.reject("Fichier illisible") }
        }
    }

    private static func ligne(_ o: JSObject, taille: CGFloat? = nil) -> TTPBarre.Ligne? {
        guard let id = o["id"] as? String, let titre = o["titre"] as? String else { return nil }
        return .init(id: id, titre: titre, icone: symbole(o["symbole"], taille: taille) ?? image(o["icone"]), pastille: o["pastille"] as? String)
    }

    /// Icône dessinée par la page (PNG en base64, 3 pixels par point), teintée par iOS.
    /// Une icône d'iOS (SF Symbols) ; `taille` absente : la taille du système, pour un menu.
    private static func symbole(_ v: Any?, taille: CGFloat?) -> UIImage? {
        guard let nom = v as? String else { return nil }
        return UIImage(systemName: nom, withConfiguration: taille.map { UIImage.SymbolConfiguration(pointSize: $0, weight: .medium) })
    }

    private static func image(_ v: Any?) -> UIImage? {
        guard let t = v as? String, let d = Data(base64Encoded: t) else { return nil }
        return UIImage(data: d, scale: 3)?.withRenderingMode(.alwaysTemplate)
    }

    private static func couleur(_ hex: String?) -> UIColor? {
        guard let hex, hex.count == 7, let n = UInt32(hex.dropFirst(), radix: 16) else { return nil }
        return UIColor(red: CGFloat(n >> 16 & 255) / 255, green: CGFloat(n >> 8 & 255) / 255, blue: CGFloat(n & 255) / 255, alpha: 1)
    }

    // MARK: Notifications

    @objc func etatNotifs(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { r in
            switch r.authorizationStatus {
            case .authorized, .provisional, .ephemeral: call.resolve(["etat": "granted"])
            case .denied: call.resolve(["etat": "denied"])
            default: call.resolve(["etat": "default"])
            }
        }
    }

    @objc func demanderNotifs(_ call: CAPPluginCall) {
        TTPNatif.preparerActions(anglais: call.getString("lang") == "en")
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { oui, erreur in
            if let erreur { return call.reject(erreur.localizedDescription) }
            call.resolve(["etat": oui ? "granted" : "denied"])
        }
    }

    /// Demande à Apple l'adresse de cet iPhone. `simulateur` : ne jamais l'enregistrer.
    @objc func jetonNotifs(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.demandesJeton.append(call)
            UIApplication.shared.registerForRemoteNotifications()
        }
    }

    @objc private func jetonRecu(_ n: Notification) {
        guard let d = n.object as? Data else { return }
        #if targetEnvironment(simulator)
        let simulateur = true
        #else
        let simulateur = false
        #endif
        #if DEBUG
        let milieu = "test"
        #else
        let milieu = "prod"
        #endif
        let jeton = d.map { String(format: "%02x", $0) }.joined()
        demandesJeton.forEach { $0.resolve(["jeton": jeton, "milieu": milieu, "simulateur": simulateur]) }
        demandesJeton = []
    }

    @objc private func jetonRefuse(_ n: Notification) {
        let raison = (n.object as? Error)?.localizedDescription ?? "refus"
        demandesJeton.forEach { $0.reject(raison) }
        demandesJeton = []
    }

    @objc func pastille(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().setBadgeCount(max(0, call.getInt("nombre") ?? 0))
        call.resolve()
    }

    /// Retire de l'écran les notifications d'un groupe (« mail: ») ou de fils précis (« mail:<id> »).
    @objc func fermerNotifs(_ call: CAPPluginCall) {
        let debut = call.getString("debut")
        let exacts = Set(call.getArray("tags", String.self) ?? [])
        let centre = UNUserNotificationCenter.current()
        centre.getDeliveredNotifications { liste in
            let ids = liste.filter { n in
                guard let tag = n.request.content.userInfo["tag"] as? String else { return false }
                return exacts.contains(tag) || (debut.map { !$0.isEmpty && tag.hasPrefix($0) } ?? false)
            }.map(\.request.identifier)
            centre.removeDeliveredNotifications(withIdentifiers: ids)
            call.resolve()
        }
    }

    /// Les boutons de l'appui long. Ils ouvrent l'app, qui fait l'action : elle a la session.
    private static func preparerActions(anglais: Bool) {
        func a(_ id: String, _ fr: String, _ en: String, _ icone: String) -> UNNotificationAction {
            UNNotificationAction(identifier: id, title: anglais ? en : fr, options: [.foreground], icon: UNNotificationActionIcon(systemImageName: icone))
        }
        func c(_ id: String, _ actions: [UNNotificationAction]) -> UNNotificationCategory {
            UNNotificationCategory(identifier: id, actions: actions, intentIdentifiers: [])
        }
        UNUserNotificationCenter.current().setNotificationCategories([
            c("TTP_MAIL", [a("repondre", "Répondre", "Reply", "arrowshape.turn.up.left"), a("lu", "Marquer lu", "Mark as read", "envelope.open"), a("archiver", "Archiver", "Archive", "archivebox")]),
            c("TTP_CONTENU", [a("voir", "Voir", "View", "eye"), a("valider", "Valider", "Approve", "checkmark")]),
            c("TTP_TACHE", [a("fait", "C'est fait", "Done", "checkmark.circle"), a("demain", "Demain", "Tomorrow", "clock")]),
        ])
    }
}

extension TTPNatif: NotificationHandlerProtocol {
    func willPresent(notification: UNNotification) -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    func didReceive(response: UNNotificationResponse) {
        TTPNatif.recevoir(response)
    }

    /// Notification touchée, ou un de ses boutons : gardée si la page n'est pas encore prête.
    static func recevoir(_ response: UNNotificationResponse) {
        guard response.actionIdentifier != UNNotificationDismissActionIdentifier else { return }
        let url = response.notification.request.content.userInfo["url"] as? String ?? "/"
        let action = response.actionIdentifier == UNNotificationDefaultActionIdentifier ? "" : response.actionIdentifier
        ouvrir(["url": url, "action": action])
    }
}
