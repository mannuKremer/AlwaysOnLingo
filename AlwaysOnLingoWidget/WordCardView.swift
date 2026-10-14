import SwiftUI
import LingoCore

/// The designed word card: white background, large word, colored translation,
/// and a gradient tile with an icon for the word's category.
/// Shared by the home screen widgets and the Lock Screen Live Activity.
struct WordCardView: View {
    let card: WordCard
    var compact = false

    var body: some View {
        if compact {
            compactLayout
        } else {
            wideLayout
        }
    }

    // MARK: Wide: Live Activity and medium widget

    private var wideLayout: some View {
        HStack(alignment: .center, spacing: 16) {
            VStack(alignment: .leading, spacing: 0) {
                languagePill
                Spacer(minLength: 6)
                word(size: 40)
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    translation(size: 22)
                    transliteration(size: 14)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)

            categoryTile(size: 72, symbolSize: 30)
        }
    }

    // MARK: Compact: small widget

    private var compactLayout: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
                languagePill
                Spacer(minLength: 4)
                categoryTile(size: 34, symbolSize: 15)
            }
            Spacer(minLength: 4)
            word(size: 30)
            translation(size: 18)
            transliteration(size: 12)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    // MARK: Pieces

    private var languagePill: some View {
        HStack(spacing: 5) {
            Text(card.targetLanguageName)
                .foregroundStyle(Palette.accent)
            if !compact {
                Image(systemName: "arrow.right")
                    .font(.system(size: 8, weight: .heavy))
                    .foregroundStyle(Palette.accent.opacity(0.5))
                Text(card.helperLanguageName)
                    .foregroundStyle(Palette.accentWarm)
            }
        }
        .font(.system(size: 11, weight: .bold))
        .padding(.horizontal, 9)
        .padding(.vertical, 4)
        .background(Palette.accentSoft, in: Capsule())
    }

    private func word(size: CGFloat) -> some View {
        Text(card.word)
            .font(.system(size: size, weight: .bold, design: .rounded))
            .foregroundStyle(Palette.ink)
            .lineLimit(1)
            .minimumScaleFactor(0.45)
    }

    private func translation(size: CGFloat) -> some View {
        Text(card.translation)
            .font(.system(size: size, weight: .semibold, design: .rounded))
            .foregroundStyle(Palette.gradient)
            .lineLimit(1)
            .minimumScaleFactor(0.5)
    }

    @ViewBuilder
    private func transliteration(size: CGFloat) -> some View {
        if let transliteration = card.transliteration {
            Text(transliteration)
                .font(.system(size: size, weight: .medium))
                .foregroundStyle(Palette.muted)
                .lineLimit(1)
        }
    }

    private func categoryTile(size: CGFloat, symbolSize: CGFloat) -> some View {
        RoundedRectangle(cornerRadius: size * 0.28, style: .continuous)
            .fill(Palette.gradient)
            .frame(width: size, height: size)
            .overlay {
                Image(systemName: CategoryIcon.symbol(for: card.category))
                    .font(.system(size: symbolSize, weight: .semibold))
                    .foregroundStyle(.white)
            }
            .shadow(color: Palette.accent.opacity(0.25), radius: 6, y: 3)
    }
}

/// SF Symbol for each content category. Unknown categories get a neutral speech bubble.
enum CategoryIcon {
    static func symbol(for category: String?) -> String {
        switch category {
        case "greetings": return "hand.wave.fill"
        case "basics": return "checkmark.bubble.fill"
        case "people": return "person.2.fill"
        case "food": return "fork.knife"
        case "home": return "house.fill"
        case "city": return "building.2.fill"
        case "time": return "clock.fill"
        case "numbers": return "number"
        case "adjectives": return "sparkles"
        case "nature": return "leaf.fill"
        case "verbs": return "figure.walk"
        case "questions": return "questionmark"
        case "colors": return "paintpalette.fill"
        case "body": return "hand.raised.fill"
        case "feelings": return "heart.fill"
        case "travel": return "airplane"
        case "sky": return "cloud.sun.fill"
        case "clothes": return "tshirt.fill"
        case "ideas": return "lightbulb.fill"
        case "connectors": return "link"
        case "advanced": return "graduationcap.fill"
        case "psychometric": return "pencil.and.list.clipboard"
        case "work": return "briefcase.fill"
        case "health": return "cross.case.fill"
        case "animals": return "pawprint.fill"
        case "education": return "book.fill"
        case "technology": return "laptopcomputer"
        case "sport": return "figure.run"
        case "money": return "banknote.fill"
        case "shopping": return "cart.fill"
        case "society": return "building.columns.fill"
        case "culture": return "theatermasks.fill"
        default: return "text.bubble.fill"
        }
    }
}
