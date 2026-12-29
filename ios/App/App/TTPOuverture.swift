import AVFoundation
import UIKit

/// L'animation d'ouverture, jouée par iOS dans sa propre fenêtre : elle reste fluide pendant que la
/// page se charge dessous. Elle s'efface à la fin du film, dès que la page dit être prête (`prete`),
/// et au plus tard après `ATTENTE`. Un appui la passe. Le film vient de `scripts/ouverture-iphone/rendu.mjs`.
final class TTPOuverture: UIViewController {
    private static var fenetre: UIWindow?
    private static let ATTENTE: TimeInterval = 6
    private static var pagePrete = false
    private static var filmFini = false

    /// Le film de chaque thème, ouvert dès le lancement de l'app : sa première image est prête quand
    /// la fenêtre arrive.
    private static var prets: [Bool: AVPlayer] = [:]

    private let lecteur: AVPlayer
    private let couche = AVPlayerLayer()
    private var barreClaire: Bool
    private var suivis: [Any] = []
    private var suiviImage: NSKeyValueObservation?
    private var visible = false
    private var parti = false

    /// Appelé par `AppDelegate`, avant toute fenêtre.
    static func preparer() {
        guard !UIAccessibility.isReduceMotionEnabled else { return }
        _ = lecteur(nuit: UITraitCollection.current.userInterfaceStyle == .dark)
    }

    private static func lecteur(nuit: Bool) -> AVPlayer? {
        if let l = prets[nuit] { return l }
        guard let film = Bundle.main.url(forResource: nuit ? "ouverture-nuit" : "ouverture-jour", withExtension: "mp4") else { return nil }
        let l = AVPlayer(url: film)
        l.isMuted = true
        l.automaticallyWaitsToMinimizeStalling = false // un fichier de l'app : rien à attendre
        l.preventsDisplaySleepDuringVideoPlayback = false
        l.actionAtItemEnd = .pause // la dernière image reste, le temps que la page arrive
        prets[nuit] = l
        return l
    }

    /// À l'ouverture de l'app, jamais au retour d'arrière-plan.
    static func jouer(sur scene: UIWindowScene) {
        guard fenetre == nil, !filmFini, !UIAccessibility.isReduceMotionEnabled else { return }
        let nuit = scene.traitCollection.userInterfaceStyle == .dark
        guard let film = lecteur(nuit: nuit) else { return }
        prets = [:]
        let f = UIWindow(windowScene: scene)
        f.windowLevel = .normal + 1
        f.rootViewController = TTPOuverture(film: film, nuit: nuit)
        // Fenêtre clé le temps du film : c'est elle qui choisit la couleur de l'heure et de la batterie.
        f.makeKeyAndVisible()
        fenetre = f
        DispatchQueue.main.asyncAfter(deadline: .now() + ATTENTE) { filmFini = true; pagePrete = true; effacer() }
    }

    /// La page affiche son premier écran.
    static func prete() {
        pagePrete = true
        effacer()
    }

    /// Un widget, une notification ou un raccourci a ouvert l'app : on va droit au but.
    static func passer() {
        filmFini = true
        effacer()
    }

    private static func effacer() {
        guard pagePrete, filmFini, let f = fenetre else { return }
        fenetre = nil
        f.isUserInteractionEnabled = false
        f.windowScene?.windows.first { $0 !== f && !$0.isHidden }?.makeKey()
        UIView.animate(withDuration: 0.32, delay: 0, options: .curveEaseOut) { f.alpha = 0 } completion: { _ in
            f.isHidden = true
            f.rootViewController = nil
        }
    }

    private init(film: AVPlayer, nuit: Bool) {
        barreClaire = nuit
        lecteur = film
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

    override var preferredStatusBarStyle: UIStatusBarStyle { barreClaire ? .lightContent : .darkContent }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .portrait }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Lancement")
        couche.player = lecteur
        couche.videoGravity = .resizeAspectFill
        view.layer.addSublayer(couche)
        // L'heure et la batterie passent en blanc quand le bordeaux arrive en haut de l'écran.
        let bordeaux = CMTime(value: 72, timescale: 60)
        suivis.append(lecteur.addBoundaryTimeObserver(forTimes: [NSValue(time: bordeaux)], queue: .main) { [weak self] in
            self?.barreClaire = true
            self?.setNeedsStatusBarAppearanceUpdate()
        } as Any)
        suivis.append(NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: lecteur.currentItem, queue: .main) { _ in
            TTPOuverture.passer()
        })
        suivis.append(NotificationCenter.default.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: lecteur.currentItem, queue: .main) { _ in
            TTPOuverture.passer()
        })
        view.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(toucher)))
        view.isAccessibilityElement = true
        view.accessibilityLabel = "TTP Suite"
        // Le film ne part qu'une fois sa première image à l'écran : sinon le début du dessin est sauté.
        suiviImage = couche.observe(\.isReadyForDisplay, options: [.initial, .new]) { [weak self] c, _ in
            if c.isReadyForDisplay { DispatchQueue.main.async { self?.partir() } }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.partir() }
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        visible = true
        if couche.isReadyForDisplay { partir() }
    }

    private func partir() {
        guard visible, !parti else { return }
        parti = true
        suiviImage = nil
        lecteur.play()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        couche.frame = view.bounds
        CATransaction.commit()
    }

    @objc private func toucher() { TTPOuverture.passer() }

    deinit {
        if let t = suivis.first { lecteur.removeTimeObserver(t) }
        suivis.dropFirst().forEach { NotificationCenter.default.removeObserver($0) }
    }
}
