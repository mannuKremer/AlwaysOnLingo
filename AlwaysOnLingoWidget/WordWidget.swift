import WidgetKit
import SwiftUI
import LingoCore

struct WordEntry: TimelineEntry {
    let date: Date
    let card: WordCard?
}

/// Reads the track and interval the user chose in the app, through the App Group.
/// Reads the content the app downloaded through the App Group as well.
struct WordProvider: TimelineProvider {
    private var store: ContentStore { ContentStore.shared }

    func placeholder(in context: Context) -> WordEntry {
        WordEntry(date: Date(), card: store.card(at: Date(), in: store.defaultTrack, rotation: .standard))
    }

    func getSnapshot(in context: Context, completion: @escaping (WordEntry) -> Void) {
        let store = ContentStore.reload()
        completion(WordEntry(date: Date(), card: store.lockScreenCard(at: Date(), list: SharedSettings.lockScreenList, track: SharedSettings.track, rotation: SharedSettings.rotation, level: SharedSettings.level, favorites: SharedSettings.rotationFavorites)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WordEntry>) -> Void) {
        // The app may have downloaded new words since this process loaded them.
        let store = ContentStore.reload()
        let track = SharedSettings.track
        let rotation = SharedSettings.rotation
        let level = SharedSettings.level(for: track.target)
        // Schedule up to 12 hours ahead, capped so very short slots do not build a huge timeline.
        // WidgetKit asks again when the entries run out; the app also reloads it when settings change.
        let slotsAhead = min(Int(12 * 3600 / rotation.slotLength), 720)
        // Build the word list once: with thousands of concepts, rebuilding it for every slot is too slow for a widget.
        // The list on the Lock Screen, chosen on the site, wins over the catalog.
        let available = store.lockScreenCards(list: SharedSettings.lockScreenList, track: track, level: level, favorites: SharedSettings.rotationFavorites)
        let entries = rotation
            .upcomingSlots(from: Date(), count: slotsAhead)
            .map { date in
                WordEntry(date: date, card: available.isEmpty ? nil : available[rotation.index(for: date, count: available.count)])
            }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

struct WordWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: WordEntry

    private var isAccessory: Bool {
        switch family {
        case .accessoryInline, .accessoryCircular, .accessoryRectangular:
            return true
        default:
            return false
        }
    }

    var body: some View {
        content
            .containerBackground(for: .widget) {
                isAccessory ? Color.clear : Palette.background
            }
            // Tapping opens the app on this word's card.
            .widgetURL(entry.card.map { DeepLink.word($0.conceptID) })
    }

    @ViewBuilder
    private var content: some View {
        if let card = entry.card {
            switch family {
            case .accessoryInline:
                Text("\(card.word) · \(card.translation)")
            case .accessoryCircular:
                circular(card)
            case .accessoryRectangular:
                rectangular(card)
            case .systemSmall:
                WordCardView(card: card, compact: true)
            default:
                WordCardView(card: card)
            }
        } else {
            Text("No words")
                .font(.caption)
        }
    }

    /// Lock Screen: the system renders this in one translucent color and decides
    /// the tint, so hierarchy comes from size, weight and the accented layer only.
    private func rectangular(_ card: WordCard) -> some View {
        ZStack {
            AccessoryWidgetBackground()
            HStack(spacing: 8) {
                Image(systemName: CategoryIcon.symbol(for: card.category))
                    .font(.system(size: 17, weight: .semibold))
                    .frame(width: 24)
                    .widgetAccentable()
                VStack(alignment: .leading, spacing: 0) {
                    Text(card.word)
                        .font(.system(size: 26, weight: .bold, design: .rounded))
                        .lineLimit(1)
                        .minimumScaleFactor(0.45)
                        .widgetAccentable()
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Text(card.translation)
                            .font(.system(size: 15, weight: .semibold, design: .rounded))
                            .lineLimit(1)
                            .minimumScaleFactor(0.6)
                        if let transliteration = card.transliteration {
                            Text(transliteration)
                                .font(.system(size: 11, weight: .medium))
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                        }
                    }
                    .opacity(0.85)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 8)
        }
    }

    /// Lock Screen circle: category icon over the word. Pairs well next to the rectangle.
    private func circular(_ card: WordCard) -> some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 1) {
                Image(systemName: CategoryIcon.symbol(for: card.category))
                    .font(.system(size: 12, weight: .semibold))
                    .widgetAccentable()
                Text(card.word)
                    .font(.system(size: 15, weight: .bold, design: .rounded))
                    .lineLimit(1)
                    .minimumScaleFactor(0.4)
            }
            .padding(6)
        }
    }
}

struct WordWidget: Widget {
    static let kind = "WordWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: Self.kind, provider: WordProvider()) { entry in
            WordWidgetView(entry: entry)
        }
        .configurationDisplayName("Word Widget")
        .description("A new word and its translation, all day long. Languages and timing are set in the app.")
        .supportedFamilies([.accessoryRectangular, .accessoryInline, .accessoryCircular, .systemSmall, .systemMedium])
    }
}

#Preview(as: .systemMedium) {
    WordWidget()
} timeline: {
    let store = ContentStore.shared
    let track = store.defaultTrack
    WordEntry(date: .now, card: store.cards(in: track).first)
    WordEntry(date: .now, card: store.cards(in: track).last)
}

#Preview("Lock Screen", as: .accessoryRectangular) {
    WordWidget()
} timeline: {
    let store = ContentStore.shared
    let track = store.defaultTrack
    WordEntry(date: .now, card: store.cards(in: track).first)
    WordEntry(date: .now, card: store.cards(in: track).dropFirst(10).first)
}
