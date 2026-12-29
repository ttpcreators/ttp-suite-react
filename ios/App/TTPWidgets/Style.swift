import SwiftUI
import WidgetKit

/// Le style des widgets (Marc, 29/12/2026, sur un modèle qu'il a choisi) : une phrase en grand,
/// les mots qui comptent en blanc, les autres en gris, sur fond noir. Rouge : argent en retard
/// seulement. Rien d'autre : ni titre, ni cadre, ni couleur.
struct Mot {
    enum Ton { case fort, doux, retard }
    let texte: String
    let ton: Ton
    /// Un symbole d'iOS (SF Symbols) à la place du texte.
    var symbole = false

    static func fort(_ t: String) -> Mot { Mot(texte: t, ton: .fort) }
    /// « à » ne reste jamais seul en bout de ligne.
    static func doux(_ t: String) -> Mot { Mot(texte: t.replacingOccurrences(of: "à ", with: "à\u{00A0}"), ton: .doux) }
    static func retard(_ t: String) -> Mot { Mot(texte: t.replacingOccurrences(of: " ", with: "\u{00A0}"), ton: .retard) }
    static func icone(_ nom: String) -> Mot { Mot(texte: nom, ton: .fort, symbole: true) }
}

/// Le fond choisi dans « Modifier le widget ». L'encre est une seule couleur, plus ou moins
/// opaque : la phrase reste lisible quand l'iPhone passe ses widgets en verre ou en teinté.
struct Encre {
    let base: Color
    let fond: Color?

    static let noir = Encre(base: .white, fond: Color(hex: 0x121212))
    static let verre = Encre(base: .primary, fond: nil)

    var doux: Color { base.opacity(0.48) }
    func couleur(_ t: Mot.Ton) -> Color {
        switch t {
        case .fort: base
        case .doux: doux
        case .retard: Color(hex: 0xFF6B60)
        }
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

struct Phrase: View {
    let mots: [Mot]
    let taille: CGFloat
    let encre: Encre

    init(_ mots: [Mot], _ taille: CGFloat, _ encre: Encre) {
        self.mots = mots
        self.taille = taille
        self.encre = encre
    }

    var body: some View {
        texte.font(.system(size: taille, weight: .semibold)).kerning(-taille * 0.012)
            .multilineTextAlignment(.leading)
            .modifier(Interligne(points: taille * 1.08))
            .accessibilityLabel(mots.filter { !$0.symbole }.map(\.texte).joined(separator: " "))
    }

    private var texte: Text {
        mots.enumerated().reduce(Text(verbatim: "")) { avant, x in
            let m = x.element
            let t = (m.symbole ? Text(Image(systemName: m.texte)).font(.system(size: taille * 0.86, weight: .semibold)) : Text(verbatim: m.texte))
                .foregroundStyle(encre.couleur(m.ton))
            guard x.offset > 0 else { return t }
            // Un peu d'air entre deux tons ; un petit mot (« à », « le », une icône) reste avec le suivant.
            let p = mots[x.offset - 1]
            let colle = p.symbole || p.ton == .doux && (p.texte.split(whereSeparator: { $0 == " " || $0 == "\u{00A0}" }).last?.count ?? 9) <= 2
            let espace = Text(verbatim: colle ? "\u{00A0}" : " ").kerning(taille * 0.06)
            return Text("\(avant)\(espace)\(t)")
        }
    }
}

/// Des lignes serrées, comme un titre. Avant iOS 26, l'interligne du système.
struct Interligne: ViewModifier {
    let points: CGFloat
    func body(content: Content) -> some View {
        if #available(iOS 26.0, macOS 26.0, *) { content.lineHeight(.exact(points: points)) } else { content }
    }
}

/// Le même contenu en plusieurs tailles : la plus grande qui tient en hauteur. Sur un petit widget,
/// la première taille suit la largeur : « dans 49 min » reste sur une ligne sur tous les iPhone.
struct Ajuste<Contenu: View>: View {
    @ViewBuilder let contenu: (CGFloat) -> Contenu
    var body: some View {
        GeometryReader { g in
            let t = min(23, g.size.width / 5.6)
            ViewThatFits(in: .vertical) {
                contenu(t)
                contenu(t - 2)
                contenu(t - 4)
                contenu(t - 6)
                contenu(t - 8)
            }
            .frame(width: g.size.width, height: g.size.height, alignment: .topLeading)
        }
    }
}

/// Adresse interne (« /?open=… ») portée jusqu'à l'app, qui l'ouvre comme une notification.
func lien(_ chemin: String) -> URL? {
    var c = URLComponents()
    c.scheme = "ttpsuite"
    c.host = "ouvrir"
    c.queryItems = [URLQueryItem(name: "vers", value: chemin)]
    return c.url
}
