import UIKit

/// La barre de menu du bas (Marc, 29/12/2026, sur un modèle qu'il a choisi) : une capsule de verre
/// avec les onglets, l'onglet ouvert dans sa propre capsule, et un rond à part qui ouvre un menu
/// d'iOS. La page web dit quoi montrer (`src/lib/barreNative.ts`) et reçoit ce qui est touché ; sa
/// propre barre reste dessous, invisible, et reprend la main si celle-ci ne peut pas s'afficher.
final class TTPBarre {
    struct Ligne: Equatable {
        let id: String, titre: String, icone: UIImage?, pastille: String?
        /// Les images sont refaites à chaque appel : seuls les textes disent si la barre a changé.
        static func == (a: Ligne, b: Ligne) -> Bool { a.id == b.id && a.titre == b.titre && (a.icone == nil) == (b.icone == nil) }
    }
    struct Rond { let titre: String, icone: UIImage?, pastille: String?, actif: Bool, actions: [Ligne] }

    static let hauteur: CGFloat = 64
    var surOnglet: ((String) -> Void)?
    /// Une ligne du menu du rond ; vide : le rond lui-même (il n'a pas de menu).
    var surAction: ((String) -> Void)?

    private let support = Support()
    private let capsule = UIVisualEffectView(effect: TTPBarre.matiere(interactif: false))
    private let piste = Piste()
    /// Le même bord fin que le rond : la capsule se détache aussi d'une carte blanche.
    private let bord = UIView()
    private let rond = UIButton(type: .custom)
    private let pastilleRond = Pastille()
    private var actions: [Ligne]?
    private var visible = false

    /// Un voile dans le verre : les libellés restent lisibles au-dessus d'une liste de textes.
    private static let voile = UIColor { $0.userInterfaceStyle == .dark ? UIColor(white: 0.11, alpha: 0.62) : UIColor(white: 1, alpha: 0.62) }

    /// Le verre d'iOS 26 ; avant, le flou du système avec un bord fin.
    private static func matiere(interactif: Bool) -> UIVisualEffect {
        if #available(iOS 26.0, *) {
            let v = UIGlassEffect(style: .regular)
            v.isInteractive = interactif
            v.tintColor = voile
            return v
        }
        return UIBlurEffect(style: .systemThinMaterial)
    }

    func poser(dans vue: UIView) {
        support.translatesAutoresizingMaskIntoConstraints = false
        support.alpha = 0
        support.isHidden = true
        vue.addSubview(support)
        arrondir(capsule)
        piste.translatesAutoresizingMaskIntoConstraints = false
        capsule.contentView.addSubview(piste)
        piste.surChoix = { [weak self] id in self?.surOnglet?(id) }

        if #available(iOS 26.0, *) {
            rond.configuration = .glass()
            rond.configuration?.background.backgroundColor = Self.voile
        } else {
            var c = UIButton.Configuration.plain()
            c.background.visualEffect = Self.matiere(interactif: true)
            c.background.strokeColor = UIColor.separator.withAlphaComponent(0.4)
            c.background.strokeWidth = 0.5
            rond.configuration = c
        }
        rond.configuration?.cornerStyle = .capsule
        rond.tintColor = .label
        rond.addAction(UIAction { [weak self] _ in
            guard let self, self.actions?.isEmpty != false else { return }
            TTPVibration.jouer("nav")
            self.surAction?("")
        }, for: .touchUpInside)
        rond.addAction(UIAction { _ in TTPVibration.jouer("touche") }, for: .menuActionTriggered)
        pastilleRond.translatesAutoresizingMaskIntoConstraints = false
        rond.addSubview(pastilleRond)

        bord.isUserInteractionEnabled = false
        bord.layer.cornerRadius = Self.hauteur / 2
        bord.layer.cornerCurve = .continuous
        bord.layer.borderWidth = 0.5
        for v in [capsule, bord, rond] as [UIView] {
            v.translatesAutoresizingMaskIntoConstraints = false
            support.addSubview(v)
        }
        support.capsuleSeule = capsule.trailingAnchor.constraint(equalTo: support.trailingAnchor)
        support.capsuleEtRond = capsule.trailingAnchor.constraint(equalTo: rond.leadingAnchor, constant: -10)
        let bas = support.bottomAnchor.constraint(equalTo: vue.bottomAnchor)
        support.bas = bas
        let large = support.widthAnchor.constraint(equalTo: vue.widthAnchor, constant: -32)
        large.priority = .defaultHigh
        NSLayoutConstraint.activate([
            bas, large,
            support.centerXAnchor.constraint(equalTo: vue.centerXAnchor),
            support.widthAnchor.constraint(lessThanOrEqualToConstant: 460),
            support.heightAnchor.constraint(equalToConstant: Self.hauteur),
            capsule.leadingAnchor.constraint(equalTo: support.leadingAnchor),
            capsule.topAnchor.constraint(equalTo: support.topAnchor),
            capsule.bottomAnchor.constraint(equalTo: support.bottomAnchor),
            bord.leadingAnchor.constraint(equalTo: capsule.leadingAnchor),
            bord.trailingAnchor.constraint(equalTo: capsule.trailingAnchor),
            bord.topAnchor.constraint(equalTo: capsule.topAnchor),
            bord.bottomAnchor.constraint(equalTo: capsule.bottomAnchor),
            rond.trailingAnchor.constraint(equalTo: support.trailingAnchor),
            rond.topAnchor.constraint(equalTo: support.topAnchor),
            rond.bottomAnchor.constraint(equalTo: support.bottomAnchor),
            rond.widthAnchor.constraint(equalTo: rond.heightAnchor),
            piste.leadingAnchor.constraint(equalTo: capsule.leadingAnchor),
            piste.trailingAnchor.constraint(equalTo: capsule.trailingAnchor),
            piste.topAnchor.constraint(equalTo: capsule.topAnchor),
            piste.bottomAnchor.constraint(equalTo: capsule.bottomAnchor),
            pastilleRond.leadingAnchor.constraint(equalTo: rond.centerXAnchor, constant: 7),
            pastilleRond.topAnchor.constraint(equalTo: rond.topAnchor, constant: 13),
        ])
        support.placer()
    }

    private func arrondir(_ v: UIVisualEffectView) {
        if #available(iOS 26.0, *) {
            v.cornerConfiguration = .capsule()
        } else {
            v.layer.cornerRadius = Self.hauteur / 2
            v.layer.cornerCurve = .continuous
            v.clipsToBounds = true
        }
    }

    func montrer(_ onglets: [Ligne], actif: String?, rond r: Rond?, sombre: Bool, pastille: UIColor?) {
        support.overrideUserInterfaceStyle = sombre ? .dark : .light
        bord.layer.borderColor = UIColor(white: sombre ? 1 : 0, alpha: sombre ? 0.16 : 0.14).cgColor
        piste.montrer(onglets, actif: actif, pastille: pastille)
        rond.isHidden = r == nil
        support.capsuleEtRond?.isActive = false
        support.capsuleSeule?.isActive = false
        (r == nil ? support.capsuleSeule : support.capsuleEtRond)?.isActive = true
        guard let r else { return }
        rond.configuration?.image = r.icone
        rond.configuration?.baseForegroundColor = r.actif || !r.actions.isEmpty ? .label : .secondaryLabel
        rond.accessibilityLabel = r.titre
        pastilleRond.dire(r.pastille, couleur: pastille)
        guard actions != r.actions else { return }
        actions = r.actions
        rond.showsMenuAsPrimaryAction = !r.actions.isEmpty
        // « Menu » au plus près du pouce, séparé d'un trait de ce qu'on peut créer.
        let groupes = [r.actions.filter { $0.id == "menu" }, r.actions.filter { $0.id != "menu" }].filter { !$0.isEmpty }
        rond.menu = groupes.isEmpty ? nil : UIMenu(title: r.titre, children: groupes.map { g in
            UIMenu(title: "", options: .displayInline, children: g.map { a in
                UIAction(title: a.titre, image: a.icone) { [weak self] _ in
                    TTPVibration.jouer("nav")
                    self?.surAction?(a.id)
                }
            })
        })
    }

    /// La barre s'efface sous une feuille, une fenêtre ou le clavier, comme dans une app d'Apple.
    func afficher(_ oui: Bool, anime: Bool) {
        guard oui != visible else { return }
        visible = oui
        if oui { support.isHidden = false }
        support.isUserInteractionEnabled = oui
        let calme = UIAccessibility.isReduceMotionEnabled
        let etat = {
            self.support.alpha = oui ? 1 : 0
            self.support.transform = oui || calme ? .identity : CGAffineTransform(translationX: 0, y: 28)
        }
        guard anime else { etat(); support.isHidden = !oui; return }
        UIView.animate(withDuration: oui ? 0.32 : 0.18, delay: 0, usingSpringWithDamping: 0.9, initialSpringVelocity: 0, options: [.beginFromCurrentState, .allowUserInteraction], animations: etat) { _ in
            if !self.visible { self.support.isHidden = true }
        }
    }
}

/// Le cadre de la barre : il laisse passer les touches entre la capsule et le rond, et garde la
/// barre à la bonne hauteur (juste au-dessus du trait d'accueil, ou à 12 points du bord).
private final class Support: UIView {
    var bas: NSLayoutConstraint?
    var capsuleSeule: NSLayoutConstraint?
    var capsuleEtRond: NSLayoutConstraint?

    func placer() {
        bas?.constant = -max(12, (window?.safeAreaInsets.bottom ?? superview?.safeAreaInsets.bottom ?? 0) - 10)
    }
    override func didMoveToWindow() { super.didMoveToWindow(); placer() }
    override func safeAreaInsetsDidChange() { super.safeAreaInsetsDidChange(); placer() }
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let v = super.hitTest(point, with: event)
        return v === self ? nil : v
    }
}

/// Le nombre de nouveautés.
private final class Pastille: UILabel {
    override init(frame: CGRect) {
        super.init(frame: frame)
        font = .systemFont(ofSize: 11, weight: .semibold)
        textColor = .white
        textAlignment = .center
        layer.cornerRadius = 8.5
        clipsToBounds = true
        isHidden = true
    }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }
    override var intrinsicContentSize: CGSize {
        CGSize(width: max(17, super.intrinsicContentSize.width + 8), height: 17)
    }
    func dire(_ t: String?, couleur: UIColor?) {
        isHidden = t == nil
        guard let t else { return }
        text = t
        backgroundColor = couleur ?? .systemRed
        invalidateIntrinsicContentSize()
    }
}

/// Les onglets. On touche, ou on glisse le doigt d'un onglet à l'autre : la capsule suit, avec un
/// tic à chaque onglet, et le choix part quand le doigt se lève.
private final class Piste: UIControl, UILargeContentViewerInteractionDelegate {
    private var lignes: [TTPBarre.Ligne] = []
    private var cases: [Case] = []
    private let choix = UIView()
    private var actif: Int?
    private var sous: Int?
    var surChoix: ((String) -> Void)?

    override init(frame: CGRect) {
        super.init(frame: frame)
        choix.backgroundColor = UIColor { $0.userInterfaceStyle == .dark ? UIColor(white: 1, alpha: 0.14) : UIColor(white: 0, alpha: 0.08) }
        choix.isUserInteractionEnabled = false
        choix.isHidden = true
        addSubview(choix)
        addInteraction(UILargeContentViewerInteraction(delegate: self))
        accessibilityTraits = .tabBar
    }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }

    func montrer(_ l: [TTPBarre.Ligne], actif id: String?, pastille: UIColor?) {
        if l != lignes {
            cases.forEach { $0.removeFromSuperview() }
            cases = l.map { o in
                let c = Case(o)
                c.surActivation = { [weak self] in self?.surChoix?(o.id) }
                addSubview(c)
                return c
            }
        }
        lignes = l
        for (i, o) in l.enumerated() { cases[i].pastille.dire(o.pastille, couleur: pastille) }
        let voulu = l.firstIndex { $0.id == id }
        let bouge = voulu != actif
        let premier = actif == nil
        actif = voulu
        guard sous == nil else { return }
        peindre(anime: bouge && !premier && window != nil)
    }

    private var pas: CGFloat { cases.isEmpty ? 0 : (bounds.width - 8) / CGFloat(cases.count) }
    override func layoutSubviews() {
        super.layoutSubviews()
        for (i, c) in cases.enumerated() { c.frame = CGRect(x: 4 + CGFloat(i) * pas, y: 4, width: pas, height: bounds.height - 8) }
        peindre(anime: false)
    }

    private func peindre(anime: Bool) {
        let i = sous ?? actif
        let etat = {
            for (k, c) in self.cases.enumerated() { c.allumer(k == i) }
            guard let i, i < self.cases.count else { return }
            let presse = self.sous != nil && !UIAccessibility.isReduceMotionEnabled
            self.choix.frame = self.cases[i].frame.insetBy(dx: presse ? -2 : 0, dy: presse ? -2 : 0)
            self.choix.layer.cornerRadius = self.choix.frame.height / 2
        }
        choix.layer.cornerCurve = .continuous
        choix.isHidden = i == nil
        guard anime, !UIAccessibility.isReduceMotionEnabled else { return UIView.performWithoutAnimation(etat) }
        UIView.animate(withDuration: 0.38, delay: 0, usingSpringWithDamping: 0.82, initialSpringVelocity: 0.4, options: [.beginFromCurrentState, .allowUserInteraction], animations: etat)
    }

    // MARK: Le doigt

    private func case_(_ t: UITouch) -> Int? {
        guard pas > 0 else { return nil }
        let p = t.location(in: self)
        guard p.y > -40, p.y < bounds.height + 40 else { return nil }
        return min(cases.count - 1, max(0, Int((p.x - 4) / pas)))
    }
    override func beginTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
        guard let i = case_(touch) else { return false }
        sous = i
        TTPVibration.jouer("nav")
        peindre(anime: true)
        return true
    }
    override func continueTracking(_ touch: UITouch, with event: UIEvent?) -> Bool {
        let i = case_(touch)
        guard i != sous else { return true }
        if i != nil { TTPVibration.jouer("nav") }
        sous = i
        peindre(anime: true)
        return true
    }
    override func endTracking(_ touch: UITouch?, with event: UIEvent?) {
        let i = sous
        sous = nil
        // La page confirme juste après : d'ici là, l'onglet choisi reste allumé.
        if let i, i < lignes.count { actif = i }
        peindre(anime: true)
        if let i, i < lignes.count { surChoix?(lignes[i].id) }
    }
    override func cancelTracking(with event: UIEvent?) {
        sous = nil
        peindre(anime: true)
    }

    // Grands textes : l'onglet touché longtemps s'affiche en grand au milieu de l'écran.
    func largeContentViewerInteraction(_ interaction: UILargeContentViewerInteraction, itemAt point: CGPoint) -> UILargeContentViewerItem? {
        cases.first { $0.frame.contains(point) }
    }
}

private final class Case: UIView {
    let pastille = Pastille()
    var surActivation: (() -> Void)?
    private let image = UIImageView()
    private let titre = UILabel()

    init(_ l: TTPBarre.Ligne) {
        super.init(frame: .zero)
        isUserInteractionEnabled = false
        image.image = l.icone
        image.contentMode = .center
        titre.text = l.titre
        titre.font = .systemFont(ofSize: 11, weight: .medium)
        titre.textAlignment = .center
        titre.adjustsFontSizeToFitWidth = true
        titre.minimumScaleFactor = 0.8
        for v in [image, titre, pastille] as [UIView] {
            v.translatesAutoresizingMaskIntoConstraints = false
            addSubview(v)
        }
        NSLayoutConstraint.activate([
            image.centerXAnchor.constraint(equalTo: centerXAnchor),
            image.topAnchor.constraint(equalTo: topAnchor, constant: 8),
            image.widthAnchor.constraint(equalToConstant: 22),
            image.heightAnchor.constraint(equalToConstant: 22),
            titre.topAnchor.constraint(equalTo: image.bottomAnchor, constant: 4),
            titre.centerXAnchor.constraint(equalTo: centerXAnchor),
            titre.widthAnchor.constraint(lessThanOrEqualTo: widthAnchor, constant: -8),
            pastille.leadingAnchor.constraint(equalTo: image.centerXAnchor, constant: 6),
            pastille.topAnchor.constraint(equalTo: topAnchor, constant: 4),
        ])
        isAccessibilityElement = true
        accessibilityLabel = l.titre
        showsLargeContentViewer = true
        largeContentTitle = l.titre
        largeContentImage = l.icone
        allumer(false)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:)") }

    func allumer(_ oui: Bool) {
        let c: UIColor = oui ? .label : .label.withAlphaComponent(0.6)
        image.tintColor = c
        titre.textColor = c
        accessibilityTraits = oui ? [.button, .selected] : .button
        accessibilityValue = pastille.isHidden ? nil : pastille.text
    }
    override func accessibilityActivate() -> Bool {
        surActivation?()
        return true
    }
}

/// Les petites vibrations d'iOS. Le moteur est gardé prêt : le tic part au moment du geste.
enum TTPVibration {
    private static let choix = UISelectionFeedbackGenerator()
    private static let doux = UIImpactFeedbackGenerator(style: .light)
    private static let net = UIImpactFeedbackGenerator(style: .medium)
    private static let resultat = UINotificationFeedbackGenerator()

    static func jouer(_ type: String) {
        switch type {
        case "nav": choix.selectionChanged(); choix.prepare()
        case "succes": resultat.notificationOccurred(.success); resultat.prepare()
        case "erreur": resultat.notificationOccurred(.error); resultat.prepare()
        case "retrait", "seuil": net.impactOccurred(intensity: type == "seuil" ? 0.7 : 0.9); net.prepare()
        default: doux.impactOccurred(intensity: 0.55); doux.prepare()
        }
    }
}
