import SwiftUI
import WidgetKit
import LingoCore

struct ContentView: View {
    @Environment(\.scenePhase) private var scenePhase

    private let store = ContentStore.shared

    /// The user's wish, remembered across launches. The card itself may have been
    /// removed by iOS or by a reinstall; it is shown again whenever the app opens.
    @AppStorage("lockScreenCardEnabled") private var isCardEnabled = true

    // Shared with the widget extension through the App Group.
    @AppStorage(SharedSettings.targetKey, store: SharedSettings.defaults)
    private var targetCode = ContentStore.shared.defaultTrack.target.rawValue
    @AppStorage(SharedSettings.helperKey, store: SharedSettings.defaults)
    private var helperCode = ContentStore.shared.defaultTrack.helper.rawValue
    @AppStorage(SharedSettings.intervalKey, store: SharedSettings.defaults)
    private var interval = WordRotation.standard.slotLength

    @State private var refreshLog = BackgroundRefreshLog.entries

    private var track: Track {
        Track(target: LanguageCode(rawValue: targetCode), helper: LanguageCode(rawValue: helperCode))
            ?? store.defaultTrack
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    languagePicker("Learn", selection: $targetCode)
                    languagePicker("Translate to", selection: $helperCode)
                    Picker("Change every", selection: $interval) {
                        ForEach(WordRotation.intervalChoices, id: \.self) { seconds in
                            Text(intervalLabel(seconds)).tag(seconds)
                        }
                    }
                } header: {
                    Text("Settings")
                } footer: {
                    if SharedSettings.isShared {
                        Text("The Word Widget and the Lock Screen Card both follow these settings.")
                    } else {
                        Text("App Group unavailable: the Word Widget cannot see these settings.")
                            .foregroundStyle(.red)
                    }
                }

                Section {
                    Toggle("Lock Screen Card", isOn: $isCardEnabled)
                } footer: {
                    Text("On the Lock Screen the card can only change when iOS wakes the app, so it may change less often than the widget.")
                }

                Section {
                    if refreshLog.isEmpty {
                        Text("None yet")
                            .foregroundStyle(.secondary)
                    }
                    ForEach(refreshLog, id: \.self) { date in
                        Text(date, format: .dateTime.day().month().hour().minute().second())
                            .monospacedDigit()
                    }
                } header: {
                    Text("Background updates")
                } footer: {
                    Text("When iOS woke the app to update the card. iOS decides how often.")
                }

                Section("Words (\(store.concepts.count))") {
                    ForEach(store.cards(in: track)) { card in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(card.word)
                                    .font(.title3.weight(.semibold))
                                if let transliteration = card.transliteration {
                                    Text(transliteration)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            Spacer()
                            Text(card.translation)
                                .foregroundStyle(.tint)
                        }
                    }
                }
            }
            .navigationTitle("AlwaysOnLingo")
        }
        .onChange(of: isCardEnabled) { _, isEnabled in
            Task {
                if isEnabled {
                    await LockScreenCardController.show()
                } else {
                    await LockScreenCardController.hide()
                }
            }
        }
        .onChange(of: track) { _, _ in settingsChanged() }
        .onChange(of: interval) { _, _ in settingsChanged() }
        .onChange(of: scenePhase) { _, phase in
            guard phase == .active else { return }
            Task { await sync() }
        }
        .task {
            await sync()
            // While the app is open, keep the card and the Dynamic Island in step with the clock.
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(interval))
                await LockScreenCardController.refresh()
            }
        }
    }

    private func languagePicker(_ title: String, selection: Binding<String>) -> some View {
        Picker(title, selection: selection) {
            ForEach(store.languages) { language in
                Text(language.nativeName).tag(language.code.rawValue)
            }
        }
    }

    private func intervalLabel(_ seconds: TimeInterval) -> String {
        switch seconds {
        case ..<60: return "\(Int(seconds)) seconds"
        case 60: return "1 minute"
        case ..<3600: return "\(Int(seconds / 60)) minutes"
        case 3600: return "1 hour"
        default: return "\(Int(seconds / 3600)) hours"
        }
    }

    /// The widget rebuilds its timeline from the new settings; the card updates right away.
    private func settingsChanged() {
        WidgetCenter.shared.reloadAllTimelines()
        Task { await LockScreenCardController.refresh() }
    }

    private func sync() async {
        refreshLog = BackgroundRefreshLog.entries
        if isCardEnabled {
            await LockScreenCardController.show()
        }
    }
}

#Preview {
    ContentView()
}
