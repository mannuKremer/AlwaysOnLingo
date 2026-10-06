#if os(iOS)
import ActivityKit

/// Attributes for the Lock Screen Card (a Live Activity) that shows the current word.
/// Shared by the app, which starts and updates it, and the widget extension, which renders it.
public struct LockScreenCardAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var card: WordCard

        public init(card: WordCard) {
            self.card = card
        }
    }

    public init() {}
}
#endif
