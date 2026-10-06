import ActivityKit
import WidgetKit
import SwiftUI
import LingoCore

/// The Lock Screen Card: full width word card at the bottom of the Lock Screen, plus the Dynamic Island.
/// Started and refreshed by the app (see LockScreenCardController in the app target).
struct LockScreenCardActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: LockScreenCardAttributes.self) { context in
            // Live Activities offer no intrinsic height, so give the card one.
            WordCardView(card: context.state.card)
                .padding(16)
                .frame(height: 150)
                .activityBackgroundTint(Palette.background)
                .activitySystemActionForegroundColor(Palette.ink)
                .widgetURL(DeepLink.word(context.state.card.conceptID))
        } dynamicIsland: { context in
            let card = context.state.card
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Text(card.word)
                        .font(.system(size: 28, weight: .bold, design: .rounded))
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(card.translation)
                        .font(.system(size: 20, weight: .semibold))
                        .foregroundStyle(Palette.accentOnDark)
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)
                        .padding(.trailing, 4)
                }
            } compactLeading: {
                Text(card.word)
                    .font(.caption.bold())
                    .lineLimit(1)
            } compactTrailing: {
                Text(card.translation)
                    .font(.caption)
                    .foregroundStyle(Palette.accentOnDark)
                    .lineLimit(1)
            } minimal: {
                Text(String(card.word.prefix(2)))
                    .font(.caption2.bold())
            }
            .widgetURL(DeepLink.word(card.conceptID))
        }
    }
}
