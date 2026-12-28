import SwiftUI
import WidgetKit

/// Couleurs et textes validés par Marc le 28 décembre 2026. Rouge : argent en retard seulement.
struct Palette {
    let fond, encre, gris, accent, rouge, vert, tuile, trait: Color

    static let clair = Palette(fond: .white, encre: Color(hex: 0x0B0B0D), gris: Color(hex: 0x5F5F65), accent: Color(hex: 0x2563EB),
                               rouge: Color(hex: 0xD92D20), vert: Color(hex: 0x15803D), tuile: Color(hex: 0xF1F2F4), trait: .black.opacity(0.08))
    static let sombre = Palette(fond: Color(hex: 0x18181B), encre: Color(hex: 0xF5F5F7), gris: Color(hex: 0xA1A1AA), accent: Color(hex: 0x6AA3FF),
                                rouge: Color(hex: 0xFF6B60), vert: Color(hex: 0x2BD17E), tuile: .white.opacity(0.08), trait: .white.opacity(0.1))
    static func pour(_ s: ColorScheme) -> Palette { s == .dark ? sombre : clair }
}

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

extension Font {
    enum Graisse: String { case normal = "HelveticaNeue", moyen = "HelveticaNeue-Medium", gras = "HelveticaNeue-Bold" }
    static func ttp(_ taille: CGFloat, _ g: Graisse = .normal) -> Font { .custom(g.rawValue, fixedSize: taille) }
}

/// Les icônes de l'app (`ttp-icons.tsx`), dessinées depuis leur tracé d'origine (repère 24 × 24).
enum Icone: String {
    case planning = "M3.5 9 L12 4 L20.5 9 V20.5 H3.5 Z M3.5 11.5 H20.5 M7.5 15 H8.5 M11.5 15 H12.5 M15.5 15 H16.5"
    case argent = "M3 7 H21 V17 H3 Z M12 9.5 L14.5 12 L12 14.5 L9.5 12 Z"
    case taches = "M6 7.5 L12 3.5 L18 7.5 V21 H6 Z M9 12.5 L11 14.5 L15 10.5 M9 18 H15"
    case mails = "M3 9 L12 3.5 L21 9 V20 H3 Z M3 9 L12 14.5 L21 9"
    case missions = "M2.5 11 L8.5 7 L14.5 11 V19 H2.5 Z M9.5 9 L15.5 5 L21.5 9 V17 H14.5"
    case brief = "M6 7.5 L12 3.5 L18 7.5 V21 H6 Z M9 11 H15 M9 14 H15 M9 17 H13"
}

/// Tracé SVG simple : M, L, H, V, Z en coordonnées absolues.
struct Trace: Shape {
    let d: String
    let cadre: CGFloat

    func path(in rect: CGRect) -> Path {
        let e = min(rect.width, rect.height) / cadre
        var p = Path()
        var ici = CGPoint.zero
        var commande: Character = "M"
        var nombres: [CGFloat] = []
        func jouer() {
            switch commande {
            case "M" where nombres.count == 2:
                ici = CGPoint(x: nombres[0], y: nombres[1])
                p.move(to: CGPoint(x: ici.x * e, y: ici.y * e))
                return
            case "L" where nombres.count == 2: ici = CGPoint(x: nombres[0], y: nombres[1])
            case "H" where nombres.count == 1: ici.x = nombres[0]
            case "V" where nombres.count == 1: ici.y = nombres[0]
            default: return
            }
            p.addLine(to: CGPoint(x: ici.x * e, y: ici.y * e))
        }
        for mot in d.split(separator: " ") {
            var reste = mot
            if let c = mot.first, c.isLetter {
                jouer()
                nombres = []
                commande = c
                reste = mot.dropFirst()
                if c == "Z" { p.closeSubpath() }
            }
            if let n = Double(reste) { nombres.append(CGFloat(n)) }
        }
        jouer()
        return p
    }
}

struct IconeVue: View {
    let icone: Icone
    let couleur: Color
    var body: some View {
        Trace(d: icone.rawValue, cadre: 24)
            .stroke(couleur, style: StrokeStyle(lineWidth: 1.35, lineCap: .butt, lineJoin: .miter))
            .frame(width: 18, height: 18)
            .accessibilityHidden(true)
    }
}

/// Le titre d'un widget : l'icône, son nom, et à droite un compteur ou une date.
struct Entete: View {
    let icone: Icone
    let titre: String
    var droite: String = ""
    let p: Palette
    var body: some View {
        HStack(spacing: 7) {
            IconeVue(icone: icone, couleur: p.encre)
            Text(titre).font(.ttp(14, .gras)).foregroundStyle(p.encre).lineLimit(1)
            Spacer(minLength: 4)
            if !droite.isEmpty { Text(droite).font(.ttp(13)).foregroundStyle(p.gris).lineLimit(1) }
        }
    }
}

/// « Aucun », ou « Ouvre TTP Suite » tant que rien n'a été écrit.
struct Vide: View {
    let texte: String
    let p: Palette
    var body: some View {
        Text(texte).font(.ttp(15, .moyen)).foregroundStyle(p.gris)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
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
