import Foundation
import WidgetKit
import LingoCore

/// Checks the CDN for new words and, when there are some, moves every surface to them.
enum ContentUpdater {
    /// Downloads newer content if there is any. Throws only so Settings can show what went wrong;
    /// callers in the background can ignore the error, the current words simply stay.
    @discardableResult
    static func run() async throws -> ContentSyncResult {
        let result = try await ContentSync.update()
        if case .updated = result {
            WidgetCenter.shared.reloadAllTimelines()
            await LockScreenCardController.refresh()
        }
        return result
    }
}
