import Capacitor
import StoreKit
import UIKit
import UniformTypeIdentifiers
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
        CAPPluginMethod(name: "reglagesNotifs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pastille", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fermerNotifs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "barre", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "barreVisible", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vibrer", returnType: CAPPluginReturnNone),
        CAPPluginMethod(name: "apercu", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fichier", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pdf", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prete", returnType: CAPPluginReturnNone),
        CAPPluginMethod(name: "agenda", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "raccourcis", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "symboles", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "version", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ouvrirAppStore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ouvrirLien", returnType: CAPPluginReturnPromise),
    ]
    private var barreMenu: TTPBarre?

    /// Lien touché avant que la page soit prête (app fermée) : gardé, puis remis au pont.
    private static weak var actif: TTPNatif?
    private static var enAttente: [String: Any]?
    /// Fichier partagé vers l'app avant que la page soit prête : gardé de la même façon.
    private static var fichierEnAttente: [String: Any]?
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
        if let f = TTPNatif.fichierEnAttente {
            TTPNatif.fichierEnAttente = nil
            notifyListeners("document", data: f, retainUntilConsumed: true)
        }
    }

    private static func ouvrir(_ donnees: [String: Any]) {
        DispatchQueue.main.async { TTPOuverture.passer() }
        if let a = actif { a.notifyListeners("ouvrir", data: donnees, retainUntilConsumed: true) } else { enAttente = donnees }
    }

    /// Un widget a été touché (« ttpsuite://ouvrir?vers=/?open=…&action=raccourci:agence/todo:new »).
    /// Vrai si l'adresse est à nous.
    static func ouvrir(url: URL) -> Bool {
        if url.isFileURL {
            recevoir(fichier: url)
            return true
        }
        guard url.scheme == "ttpsuite" else { return false }
        let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
        let vers = q?.first { $0.name == "vers" }?.value
        // Seulement un raccourci (ouvrir un écran), jamais l'action d'une notification (« fait », « lu »).
        let geste = q?.first { $0.name == "action" }?.value.flatMap { $0.hasPrefix("raccourci:") ? $0 : nil } ?? ""
        if let vers, vers.hasPrefix("/") { ouvrir(["url": vers, "action": geste]) }
        return true
    }

    /// « Partager » › TTP Suite depuis Mail, Fichiers, WhatsApp… : le document part à la page
    /// (src/components/documents-recus.tsx), et la copie qu'iOS a posée dans l'app est effacée.
    private static func recevoir(fichier url: URL) {
        DispatchQueue.main.async { TTPOuverture.passer() }
        DispatchQueue.global(qos: .userInitiated).async {
            let ouvert = url.startAccessingSecurityScopedResource()
            defer { if ouvert { url.stopAccessingSecurityScopedResource() } }
            let taille = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
            // Au-delà de 25 Mo, l'app ne garde pas de document : la page le dit (contenu vide).
            let octets = taille <= 25 * 1024 * 1024 ? try? Data(contentsOf: url) : nil
            let type = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
            let donnees: [String: Any] = ["nom": url.lastPathComponent, "type": type, "contenu": octets?.base64EncodedString() ?? "", "lourd": octets == nil && taille > 0]
            if url.pathComponents.contains("Inbox") { try? FileManager.default.removeItem(at: url) }
            DispatchQueue.main.async {
                if let a = actif { a.notifyListeners("document", data: donnees, retainUntilConsumed: true) } else { fichierEnAttente = donnees }
            }
        }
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

    /// Le retour depuis le bord, raconté à la page (`src/lib/useEdgeSwipeBack.ts`).
    static func bord(phase: String, x: CGFloat, y: CGFloat, vitesse: CGFloat) {
        actif?.notifyListeners("bord", data: ["phase": phase, "x": Double(x), "y": Double(y), "vitesse": Double(vitesse)])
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

    /// Le premier écran est affiché : l'animation d'ouverture peut s'effacer.
    @objc func prete(_ call: CAPPluginCall) {
        DispatchQueue.main.async { TTPOuverture.prete() }
        call.resolve()
    }

    @objc func apercu(_ call: CAPPluginCall) {
        let url = call.getString("url") ?? "", nom = call.getString("nom") ?? "Document"
        DispatchQueue.main.async {
            guard let hote = self.bridge?.viewController else { return call.reject("Écran absent") }
            TTPApercu.ouvrir(url, nom: nom, depuis: hote) { $0 ? call.resolve(["ouvert": true]) : call.reject("Fichier illisible") }
        }
    }

    /// Un fichier fabriqué par l'app (`contenu` en base64), montré par la visionneuse d'iOS.
    @objc func fichier(_ call: CAPPluginCall) {
        guard let contenu = call.getString("contenu").flatMap({ Data(base64Encoded: $0) }), !contenu.isEmpty else { return call.reject("Fichier vide") }
        let nom = call.getString("nom") ?? "Document"
        DispatchQueue.main.async {
            guard let hote = self.bridge?.viewController else { return call.reject("Écran absent") }
            if TTPApercu.montrer(contenu, nom: nom, depuis: hote) { call.resolve(["ouvert": true]) } else { call.reject("Fichier illisible") }
        }
    }

    /// Un document de l'app (`html`) en PDF, ouvert dans la visionneuse.
    @objc func pdf(_ call: CAPPluginCall) {
        guard let html = call.getString("html"), !html.isEmpty else { return call.reject("Document vide") }
        let nom = call.getString("nom") ?? "Document.pdf", contrat = call.getBool("contrat") ?? false, plein = call.getBool("plein") ?? false
        DispatchQueue.main.async {
            guard let hote = self.bridge?.viewController else { return call.reject("Écran absent") }
            TTPPdf.fabriquer(html, contrat: contrat, plein: plein, depuis: hote) { contenu in
                guard let contenu, TTPApercu.montrer(contenu, nom: nom, depuis: hote) else { return call.reject("PDF non créé") }
                call.resolve(["ouvert": true])
            }
        }
    }

    /// « Ajouter à l'agenda » : `debut` et `fin` en millisecondes ; `ajoute` : enregistré par la personne.
    @objc func agenda(_ call: CAPPluginCall) {
        guard let debut = call.getDouble("debut"), let fin = call.getDouble("fin") else { return call.reject("Date absente") }
        let r = TTPAgenda.Rdv(titre: call.getString("titre") ?? "", notes: call.getString("notes") ?? "",
                              debut: Date(timeIntervalSince1970: debut / 1000), fin: Date(timeIntervalSince1970: fin / 1000),
                              journee: call.getBool("journee") ?? false, lien: call.getString("lien").flatMap(URL.init(string:)))
        DispatchQueue.main.async {
            guard let hote = self.bridge?.viewController else { return call.reject("Écran absent") }
            TTPAgenda.ouvrir(r, depuis: hote) { ok in
                if let ok { call.resolve(["ajoute": ok]) } else { call.reject("refuse") }
            }
        }
    }

    /// Le menu de l'icône (appui long sur l'écran d'accueil) : 4 actions au plus, selon l'espace.
    /// Les icônes des pages, dessinées par iOS (SF Symbols) : un carré transparent, le symbole en noir
    /// au centre, que la page teinte (`src/components/icons/symbolesApple.ts`). Un nom qu'iOS ne connaît
    /// pas est absent de la réponse.
    @objc func symboles(_ call: CAPPluginCall) {
        let noms = call.getArray("noms", String.self) ?? []
        let cote = CGFloat(min(max(call.getInt("cote") ?? 96, 24), 256))
        let poids: UIImage.SymbolWeight = call.getString("poids") == "medium" ? .medium : .regular
        DispatchQueue.global(qos: .userInitiated).async {
            let reglage = UIImage.SymbolConfiguration(pointSize: cote * 0.78, weight: poids)
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            format.opaque = false
            let dessin = UIGraphicsImageRenderer(size: CGSize(width: cote, height: cote), format: format)
            var images: [String: String] = [:]
            for nom in noms {
                autoreleasepool {
                    guard let s = UIImage(systemName: nom, withConfiguration: reglage)?.withTintColor(.black, renderingMode: .alwaysOriginal) else { return }
                    let k = min(1, cote / max(s.size.width, s.size.height))
                    let t = CGSize(width: s.size.width * k, height: s.size.height * k)
                    images[nom] = dessin.pngData { _ in
                        s.draw(in: CGRect(x: (cote - t.width) / 2, y: (cote - t.height) / 2, width: t.width, height: t.height))
                    }.base64EncodedString()
                }
            }
            call.resolve(["images": images])
        }
    }

    @objc func raccourcis(_ call: CAPPluginCall) {
        let liste = (call.getArray("actions") ?? []).compactMap { $0 as? JSObject }.compactMap { o -> UIApplicationShortcutItem? in
            guard let id = o["id"] as? String, let titre = o["titre"] as? String else { return nil }
            let icone = (o["symbole"] as? String).map { UIApplicationShortcutIcon(systemImageName: $0) }
            return UIApplicationShortcutItem(type: id, localizedTitle: titre, localizedSubtitle: nil, icon: icone)
        }
        DispatchQueue.main.async { UIApplication.shared.shortcutItems = liste }
        call.resolve()
    }

    static func ouvrir(raccourci: UIApplicationShortcutItem) {
        ouvrir(["url": "", "action": "raccourci:" + raccourci.type])
    }

    private static func ligne(_ o: JSObject, taille: CGFloat? = nil) -> TTPBarre.Ligne? {
        guard let id = o["id"] as? String, let titre = o["titre"] as? String else { return nil }
        return .init(id: id, titre: titre, icone: photo(o["photo"]) ?? symbole(o["symbole"], taille: taille) ?? image(o["icone"]), pastille: o["pastille"] as? String)
    }

    /// Une photo (la peluche d'Alfred) : iOS garde ses couleurs.
    private static func photo(_ v: Any?) -> UIImage? {
        image(v)?.withRenderingMode(.alwaysOriginal)
    }

    /// Icône dessinée par la page (PNG en base64, 3 pixels par point), teintée par iOS.
    /// Une icône d'iOS (SF Symbols) ; `taille` absente : la taille du système, pour un menu.
    private static func symbole(_ v: Any?, taille: CGFloat?) -> UIImage? {
        guard let nom = v as? String else { return nil }
        return UIImage(systemName: nom, withConfiguration: taille.map { UIImage.SymbolConfiguration(pointSize: $0, weight: .regular) })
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
            case .authorized, .ephemeral: call.resolve(["etat": "granted"])
            case .provisional: call.resolve(["etat": "provisional"])
            case .denied: call.resolve(["etat": "denied"])
            default: call.resolve(["etat": "default"])
            }
        }
    }

    @objc func demanderNotifs(_ call: CAPPluginCall) {
        TTPNatif.preparerActions(anglais: call.getString("lang") == "en")
        // `discret` : aucune question, iOS les range sans bruit en attendant le vrai accord.
        let options: UNAuthorizationOptions = call.getBool("discret") == true ? [.alert, .sound, .badge, .provisional] : [.alert, .sound, .badge]
        UNUserNotificationCenter.current().requestAuthorization(options: options) { oui, erreur in
            if let erreur { return call.reject(erreur.localizedDescription) }
            call.resolve(["etat": oui ? "granted" : "denied"])
        }
    }

    /// La page « Notifications » de l'app dans les Réglages de l'iPhone.
    @objc func reglagesNotifs(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openNotificationSettingsURLString) { UIApplication.shared.open(url) }
            call.resolve()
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

    /// Le numéro installé, comparé à celui de la dernière version publiée. « essai » : posée par câble.
    @objc func version(_ call: CAPPluginCall) {
        call.resolve([
            "version": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "",
            "essai": Bundle.main.bundleIdentifier?.hasSuffix(".test") ?? false,
        ])
    }

    /// Ouvre la page de TTP Suite dans l'App Store. L'app n'est pas répertoriée : son lien reste privé,
    /// donc écrit nulle part ici (le dépôt est public). Son numéro vient du reçu remis par Apple.
    @objc func ouvrirAppStore(_ call: CAPPluginCall) {
        Task { @MainActor in
            var adresse = "itms-apps://apps.apple.com"
            if case .verified(let recu)? = try? await AppTransaction.shared, let id = recu.appID, id > 0 {
                adresse += "/app/id\(id)"
            }
            guard let url = URL(string: adresse) else { return call.resolve(["ouvert": false]) }
            call.resolve(["ouvert": await UIApplication.shared.open(url)])
        }
    }

    /// Un lien Instagram dans l'app Instagram (Marc, 30/12/2026). iOS garde le dernier choix de la
    /// personne : après un passage par Safari, un lien « https » y retourne toujours. On demande donc
    /// d'abord l'app seule, puis son adresse propre ; Safari n'arrive que si elle n'est pas installée.
    @objc func ouvrirLien(_ call: CAPPluginCall) {
        guard let lien = URL(string: call.getString("lien") ?? ""), lien.scheme == "https" else {
            return call.resolve(["ouvert": false])
        }
        let app = URL(string: call.getString("app") ?? "").flatMap { $0.scheme == "instagram" ? $0 : nil }
        Task { @MainActor in
            if await UIApplication.shared.open(lien, options: [.universalLinksOnly: true]) {
                return call.resolve(["ouvert": true])
            }
            if let app, await UIApplication.shared.open(app) {
                return call.resolve(["ouvert": true])
            }
            call.resolve(["ouvert": await UIApplication.shared.open(lien)])
        }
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
        // App ouverte : la page affiche tout de suite ce que la notification annonce.
        notifyListeners("recue", data: [:])
        return [.banner, .list, .sound]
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
