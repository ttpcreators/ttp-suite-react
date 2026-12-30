import AppIntents
import SwiftUI
import WidgetKit

// Le style des widgets (Marc, 30/12/2026) : celui de l'app. Un chiffre en grand, peu de mots, et des
// petits traits qui s'allument. La couleur est celle que la personne a choisie dans l'app ; le rouge
// reste à l'argent en retard, le vert à ce qui est payé ou fini.

/// « Modifier le widget » : le fond. iOS ne laisse voir le fond d'écran à travers un widget que si
/// l'écran d'accueil est en « Transparent » : « Verre » porte donc sa propre photo floue, comme les
/// tuiles de l'accueil de l'app. « D'origine » : du verre pour « Prochain » et « À traiter », clair ou
/// sombre pour les autres (`Horloge.origine`).
enum Fond: String, AppEnum {
    case origine, auto, noir, verre
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Fond"
    static let caseDisplayRepresentations: [Fond: DisplayRepresentation] = [.origine: "D'origine", .auto: "Clair ou sombre", .noir: "Noir", .verre: "Verre"]
}

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
    /// « #0071e3 », écrit par l'app.
    init?(texte: String?) {
        guard let t = texte, t.count == 7, t.hasPrefix("#"), let n = UInt32(t.dropFirst(), radix: 16) else { return nil }
        self.init(hex: n)
    }
}

/// Les couleurs d'un widget, selon son fond et l'apparence de l'iPhone.
struct Encre {
    var texte: Color
    var doux: Color
    /// Un trait éteint, une case vide.
    var eteint: Color
    var creux: Color
    var accent: Color
    var surAccent: Color
    /// De l'ombre à la lumière : le dégradé des traits allumés.
    var jauge: [Color]
    var fait: Color
    var retard: Color
    /// La lumière ne se voit que sur du sombre.
    var lueur = false
    /// iOS recolore tout d'une seule teinte (écran d'accueil « Teinté » ou « Transparent ») : une case
    /// pleine cacherait son texte.
    var uni = false

    static func pour(_ fond: Fond, sombre: Bool, uni: Bool, _ c: Etat.Couleur?) -> Encre {
        if uni {
            return Encre(texte: .primary, doux: .primary.opacity(0.62), eteint: .primary.opacity(0.24), creux: .primary.opacity(0.14), accent: .primary, surAccent: .primary, jauge: [.primary, .primary, .primary], fait: .primary, retard: .primary, uni: true)
        }
        if fond == .verre {
            return Encre(texte: .white, doux: .white.opacity(0.88), eteint: .white.opacity(0.26), creux: .black.opacity(0.15), accent: .white, surAccent: Color(hex: 0x14242B), jauge: [.white.opacity(0.7), .white, .white], fait: Color(hex: 0x7CF5B8), retard: Color(hex: 0xFFB0A6), lueur: true)
        }
        let t = sombre || fond == .noir ? c?.sombre : c?.clair
        func teinte(_ i: Int, _ defaut: UInt32) -> Color { t.flatMap { $0.count > i ? Color(texte: $0[i]) : nil } ?? Color(hex: defaut) }
        if sombre || fond == .noir {
            let accent = teinte(0, 0x0A84FF)
            return Encre(texte: Color(hex: 0xF5F5F7), doux: Color(hex: 0xB2B2B8), eteint: .white.opacity(0.13), creux: .white.opacity(0.09), accent: accent, surAccent: teinte(1, 0xFFFFFF), jauge: [teinte(2, 0x4131B4), accent, teinte(3, 0x8FE0FE)], fait: Color(hex: 0x2BD17E), retard: Color(hex: 0xFF6A5C), lueur: true)
        }
        let accent = teinte(0, 0x0071E3)
        return Encre(texte: Color(hex: 0x0B0B0D), doux: Color(hex: 0x6E6E73), eteint: .black.opacity(0.09), creux: Color(hex: 0xF2F2F7), accent: accent, surAccent: teinte(1, 0xFFFFFF), jauge: [teinte(2, 0x351F9A), accent, teinte(3, 0x1BC4F3)], fait: Color(hex: 0x12873F), retard: Color(hex: 0xD92D20))
    }

    /// La couleur d'un type de rendez-vous : la même que dans le Planning (`src/lib/couleurRdv.ts`).
    func genre(_ g: String?) -> Color {
        if uni { return texte }
        switch g {
        case "call": return lueur && accent == .white ? Color(hex: 0x7CC0FF) : accent
        case "reunion", "meeting": return Color(hex: 0x38BDF8)
        case "collab": return Color(hex: 0x14B8A6)
        case "shoot", "rendu": return Color(hex: 0xF97316)
        case "voyage": return Color(hex: 0xF59E0B)
        case "deadline": return Color(hex: 0xEF4444)
        case "publication": return Color(hex: 0x22C55E)
        case "tache": return doux.opacity(0.75)
        default: return Color(hex: 0x8B5CF6)
        }
    }
}

/// Le fond d'un widget.
struct FondVue: View {
    let fond: Fond
    @Environment(\.colorScheme) private var apparence

    var body: some View {
        switch fond {
        case .origine, .auto: apparence == .dark ? Color(hex: 0x1C1C1E) : .white
        case .noir: Color(hex: 0x0E0E10)
        case .verre:
            // L'épaisseur du verre : la lumière entre par le haut, le bord accroche.
            Color(hex: 0x24343D)
                .overlay { Image("verre").resizable().scaledToFill() }
                .overlay { LinearGradient(colors: [.white.opacity(0.24), .white.opacity(0.04), .black.opacity(0.14)], startPoint: .topLeading, endPoint: .bottomTrailing) }
                .overlay { ContainerRelativeShape().strokeBorder(LinearGradient(colors: [.white.opacity(0.55), .white.opacity(0.12), .white.opacity(0.3)], startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 1) }
                .clipped()
        }
    }
}

// ─── Les textes : quatre tailles, rien sous 12 ──────────────────────────────

extension Text {
    func chiffre(_ taille: CGFloat) -> Text { font(.system(size: taille, weight: .medium)).kerning(-taille * 0.032) }
    func ligne() -> Text { font(.system(size: 14, weight: .medium)).kerning(-0.15) }
    func detail() -> Text { font(.system(size: 12)) }

    /// Un montant ou un nombre : les chiffres sont serrés, l'espace des milliers reste un vrai espace.
    init(montant s: String, _ taille: CGFloat, serre: CGFloat = 0.032) {
        let a = s.reduce(into: AttributedString()) { r, c in
            var x = AttributedString(String(c))
            x.kern = taille * (c.isWhitespace ? 0.05 : -serre)
            r += x
        }
        self = Text(a).font(.system(size: taille, weight: .medium))
    }
}

// ─── Les petits traits ──────────────────────────────────────────────────────

/// Des traits côte à côte, sur un ou plusieurs rangs. `de` à `a` : ceux qu'on dessine.
struct Traits: Shape {
    let colonnes: Int
    var rangs = 1
    let de: Int, a: Int
    var plein: CGFloat = 0.6
    var ecart: CGFloat = 4

    func path(in r: CGRect) -> Path {
        let pas = r.width / (CGFloat(colonnes) - (1 - plein)), large = pas * plein
        let haut = (r.height - ecart * CGFloat(rangs - 1)) / CGFloat(rangs)
        return Path { p in
            for i in de..<max(de, a) {
                let case_ = CGRect(x: r.minX + CGFloat(i % colonnes) * pas, y: r.minY + CGFloat(i / colonnes) * (haut + ecart), width: large, height: haut)
                p.addRoundedRect(in: case_, cornerSize: CGSize(width: large * 0.4, height: large * 0.4))
            }
        }
    }
}

/// Les mêmes traits tout autour du widget, comme le cadran d'une montre. Le premier est en haut, au milieu.
struct Tour: Shape {
    let nombre: Int
    let de: Int, a: Int
    let rayon: CGFloat
    var long: CGFloat = 8
    var large: CGFloat = 2.6

    func path(in r: CGRect) -> Path {
        let c = min(rayon, r.width / 2, r.height / 2)
        let l = r.width - 2 * c, h = r.height - 2 * c, q = .pi * c / 2
        let bouts: [(CGFloat, (CGFloat) -> (CGPoint, CGFloat))] = [
            (l / 2, { (CGPoint(x: r.midX + $0, y: r.minY), 0) }),
            (q, { let t = $0 / c; return (CGPoint(x: r.maxX - c + sin(t) * c, y: r.minY + c - cos(t) * c), t) }),
            (h, { (CGPoint(x: r.maxX, y: r.minY + c + $0), .pi / 2) }),
            (q, { let t = $0 / c; return (CGPoint(x: r.maxX - c + cos(t) * c, y: r.maxY - c + sin(t) * c), .pi / 2 + t) }),
            (l, { (CGPoint(x: r.maxX - c - $0, y: r.maxY), .pi) }),
            (q, { let t = $0 / c; return (CGPoint(x: r.minX + c - sin(t) * c, y: r.maxY - c + cos(t) * c), .pi + t) }),
            (h, { (CGPoint(x: r.minX, y: r.maxY - c - $0), .pi * 1.5) }),
            (q, { let t = $0 / c; return (CGPoint(x: r.minX + c - cos(t) * c, y: r.minY + c - sin(t) * c), .pi * 1.5 + t) }),
            (l / 2, { (CGPoint(x: r.minX + c + $0, y: r.minY), 0) }),
        ]
        let tour = bouts.reduce(0) { $0 + $1.0 }
        let trait = Path(roundedRect: CGRect(x: -large / 2, y: 0, width: large, height: long), cornerRadius: large / 2)
        return Path { p in
            for i in de..<max(de, a) {
                var d = tour * CGFloat(i) / CGFloat(nombre)
                for (longueur, place) in bouts {
                    if d <= longueur {
                        let (o, angle) = place(d)
                        p.addPath(trait, transform: CGAffineTransform(translationX: o.x, y: o.y).rotated(by: angle))
                        break
                    }
                    d -= longueur
                }
            }
        }
    }
}

extension View {
    /// La lumière que jettent les traits allumés, seulement sur du sombre.
    @ViewBuilder func lueur(_ encre: Encre) -> some View {
        if encre.lueur { shadow(color: encre.jauge[1].opacity(0.55), radius: 5) } else { self }
    }
}

/// La jauge : allumée jusqu'à `part` (0 à 1). Un seul euro allume un trait, le dernier attend la fin.
struct Jauge: View {
    let part: Double, encre: Encre
    var traits = 26
    var body: some View {
        let n = part >= 1 ? traits : part > 0 ? min(traits - 1, max(1, Int((part * Double(traits)).rounded()))) : 0
        ZStack {
            Traits(colonnes: traits, de: n, a: traits).fill(encre.eteint)
            Traits(colonnes: traits, de: 0, a: n)
                .fill(LinearGradient(colors: encre.jauge, startPoint: .leading, endPoint: UnitPoint(x: max(0.08, Double(n) / Double(traits)), y: 0.5)))
                .lueur(encre).widgetAccentable()
        }
        .accessibilityHidden(true)
    }
}

/// Un nombre dans sa pastille pleine, à côté d'un titre.
struct Rond: View {
    let n: Int, encre: Encre
    var body: some View {
        Text("\(n)").font(.system(size: 12, weight: .semibold)).monospacedDigit()
            .foregroundStyle(encre.uni ? encre.texte : encre.surAccent)
            .padding(.horizontal, 6).frame(minWidth: 21, minHeight: 21)
            .background(Capsule().fill(encre.uni ? encre.creux : encre.accent))
            .contentTransition(.numericText())
    }
}

/// Adresse interne (« /?open=… ») portée jusqu'à l'app, qui l'ouvre comme une notification.
/// `geste` : un raccourci de l'app (« agence/todo:new », `src/lib/raccourcis.ts`).
func lien(_ chemin: String, geste: String? = nil) -> URL? {
    var c = URLComponents()
    c.scheme = "ttpsuite"
    c.host = "ouvrir"
    c.queryItems = [URLQueryItem(name: "vers", value: chemin)] + (geste.map { [URLQueryItem(name: "action", value: "raccourci:\($0)")] } ?? [])
    return c.url
}
