import ActivityKit
import BackgroundTasks
import Foundation
import LingoCore

/// Starts, refreshes and ends the Lock Screen Card (a Live Activity).
///
/// The card and the Word Widget read the same settings (`SharedSettings`), so whenever
/// the card is refreshed it shows exactly the widget's word.
/// Without a push server the card cannot refresh on its own. It is refreshed:
/// - when the app comes to the foreground,
/// - every rotation slot while the app is open,
/// - whenever iOS grants a background app refresh (iOS decides how often).
enum LockScreenCardController {

    static let refreshTaskID = "com.mannukremer.AlwaysOnLingo.refresh"

    static var isRunning: Bool {
        !Activity<LockScreenCardAttributes>.activities.isEmpty
    }

    /// Starts the card if it is not running, otherwise brings it up to date.
    static func show() async {
        let track = SharedSettings.track
        guard let state = currentState(track: track) else { return }

        if isRunning {
            await update(to: state)
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        do {
            _ = try Activity.request(
                attributes: LockScreenCardAttributes(),
                content: ActivityContent(state: state, staleDate: nil)
            )
            scheduleBackgroundRefresh()
        } catch {
            // Starting can fail, e.g. when Live Activities are turned off. Nothing to show the user.
        }
    }

    /// Brings a running card up to date. Does nothing when the card is not running.
    static func refresh() async {
        guard isRunning else { return }
        let track = SharedSettings.track
        guard let state = currentState(track: track) else { return }
        await update(to: state)
    }

    static func hide() async {
        for activity in Activity<LockScreenCardAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    // MARK: Background refresh

    /// Ask iOS to wake the app as soon as it is willing. iOS treats the date as a minimum, not a promise.
    static func scheduleBackgroundRefresh() {
        guard isRunning else { return }
        let request = BGAppRefreshTaskRequest(identifier: refreshTaskID)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 60)
        try? BGTaskScheduler.shared.submit(request)
    }

    /// Called by iOS in the background. Reschedules first so the chain continues even if the update fails.
    static func handleBackgroundRefresh() async {
        scheduleBackgroundRefresh()
        // New words are worth fetching even when the card is off: the widget uses them too.
        _ = try? await ContentUpdater.run()
        // The list chosen on the site may have changed since the app was open.
        _ = try? await LockScreenListSync.run()
        guard isRunning else { return }
        await refresh()
        BackgroundRefreshLog.record(Date())
    }

    // MARK: Private

    private static func update(to state: LockScreenCardAttributes.ContentState) async {
        for activity in Activity<LockScreenCardAttributes>.activities where activity.content.state != state {
            await activity.update(ActivityContent(state: state, staleDate: nil))
        }
    }

    private static func currentState(track: Track) -> LockScreenCardAttributes.ContentState? {
        ContentStore.shared
            .lockScreenCard(at: Date(), list: SharedSettings.lockScreenList, track: track, rotation: SharedSettings.rotation, level: SharedSettings.level(for: track.target), favorites: SharedSettings.rotationFavorites)
            .map(LockScreenCardAttributes.ContentState.init(card:))
    }
}

/// Remembers when iOS actually woke the app, so the experiment can be measured.
enum BackgroundRefreshLog {
    private static let key = "backgroundRefreshLog"
    private static let limit = 30

    static var entries: [Date] {
        (UserDefaults.standard.array(forKey: key) as? [Double] ?? [])
            .map(Date.init(timeIntervalSince1970:))
    }

    static func record(_ date: Date) {
        var values = UserDefaults.standard.array(forKey: key) as? [Double] ?? []
        values.insert(date.timeIntervalSince1970, at: 0)
        UserDefaults.standard.set(Array(values.prefix(limit)), forKey: key)
    }
}
