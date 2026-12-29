import EventKitUI
import UIKit

/// « Ajouter à l'agenda » : la fiche d'événement d'iOS, déjà remplie. La personne choisit son
/// calendrier et son rappel, puis valide elle-même : l'app ne lit jamais l'agenda.
final class TTPAgenda: NSObject, EKEventEditViewDelegate {
    private let fini: (Bool) -> Void
    /// Gardé en vie tant que la fiche est ouverte : elle ne retient pas son délégué.
    private static var ouvert: TTPAgenda?

    private init(_ fini: @escaping (Bool) -> Void) { self.fini = fini }

    struct Rdv {
        let titre: String, notes: String, debut: Date, fin: Date, journee: Bool, lien: URL?
    }

    static func ouvrir(_ r: Rdv, depuis hote: UIViewController, fini: @escaping (Bool?) -> Void) {
        let base = EKEventStore()
        func montrer() {
            let e = EKEvent(eventStore: base)
            e.title = r.titre
            e.notes = r.notes.isEmpty ? nil : r.notes
            e.startDate = r.debut
            e.endDate = r.fin
            e.isAllDay = r.journee
            e.url = r.lien
            // Un rappel par défaut : 30 minutes avant, ou la veille pour une journée entière.
            e.addAlarm(EKAlarm(relativeOffset: r.journee ? -15 * 3600 : -1800))
            let source = TTPAgenda { fini($0) }
            let v = EKEventEditViewController()
            v.eventStore = base
            v.event = e
            v.editViewDelegate = source
            ouvert = source
            (hote.presentedViewController ?? hote).present(v, animated: true)
        }
        // Depuis iOS 17, cette fiche s'ouvre sans demander l'accès à l'agenda.
        if #available(iOS 17.0, *) { return montrer() }
        base.requestAccess(to: .event) { oui, _ in
            DispatchQueue.main.async { oui ? montrer() : fini(nil) }
        }
    }

    func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
        controller.dismiss(animated: true)
        fini(action == .saved)
        TTPAgenda.ouvert = nil
    }
}
