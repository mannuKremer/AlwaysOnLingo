import SwiftUI

@main
struct AlwaysOnLingoApp: App {
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
        .backgroundTask(.appRefresh(LockScreenCardController.refreshTaskID)) {
            await LockScreenCardController.handleBackgroundRefresh()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background {
                LockScreenCardController.scheduleBackgroundRefresh()
            }
        }
    }
}
