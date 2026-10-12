import Foundation
import Observation
import WidgetKit
import LingoCore

/// The starred words, shared by every screen of the app.
/// Stored in the App Group (SharedSettings), so the widget and the card can rotate through them.
@Observable
final class Favorites {
    static let shared = Favorites()

    private(set) var ids: Set<String>

    private init() {
        ids = SharedSettings.favorites
    }

    func contains(_ id: String) -> Bool {
        ids.contains(id)
    }

    func toggle(_ id: String) {
        if ids.contains(id) {
            ids.remove(id)
        } else {
            ids.insert(id)
        }
        SharedSettings.setFavorites(ids)
        // Only the rotation depends on favorites, and only when it is limited to them.
        if SharedSettings.favoritesOnly {
            WidgetCenter.shared.reloadAllTimelines()
            Task { await LockScreenCardController.refresh() }
        }
    }
}
