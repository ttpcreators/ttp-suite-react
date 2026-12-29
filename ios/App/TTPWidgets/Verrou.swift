import SwiftUI
import WidgetKit

// Écran verrouillé : la même phrase, en petit. Jamais de montant. iOS choisit la couleur.

struct VerrouLignes: View {
    let e: Etat, maintenant: Date
    var body: some View {
        let l = e.prochain(maintenant)
        Phrase(l.mots, 16, .verre)
            .lineLimit(3).minimumScaleFactor(0.8)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .widgetURL(l.url.flatMap(lien))
    }
}

struct VerrouRond: View {
    let nombre: String
    let nom: String
    let vers: String
    var body: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: -1) {
                Text(nombre).font(.system(size: 22, weight: .semibold)).minimumScaleFactor(0.6)
                Text(nom).font(.system(size: 11, weight: .medium)).minimumScaleFactor(0.8)
            }
            .lineLimit(1).padding(.horizontal, 4)
        }
        .widgetURL(lien(vers))
        .accessibilityElement(children: .combine)
    }
}
