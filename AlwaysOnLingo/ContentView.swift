import SwiftUI
import WidgetKit
import LingoCore

struct ContentView: View {
    @Environment(\.scenePhase) private var scenePhase

    /// Always the content in use; it changes when new words are downloaded.
    private var store: ContentStore { ContentStore.shared }
    @State private var contentVersion = ContentStore.shared.version
    @State private var lastContentCheck = ContentSync.lastCheck
    @State private var isCheckingContent = false
    @State private var contentError: String?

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

    /// Level for the current target language. Stored per language in SharedSettings.
    @State private var level: LevelFilter = SharedSettings.level
    @State private var refreshLog = BackgroundRefreshLog.entries
    /// Concept ids of the word cards currently pushed on top of the list.
    @State private var path: [String] = []
    /// Text in the search field of the word list.
    @State private var query = ""
    @State private var favorites = Favorites.shared
    /// Rotate the widget and the card through favorites only. Shared with the widget through the App Group.
    @AppStorage(SharedSettings.favoritesOnlyKey, store: SharedSettings.defaults)
    private var favoritesOnly = false

    /// The account shared with the site, and the list it put on the Lock Screen there (nil: the catalog).
    @State private var account = Account.shared
    @State private var lockScreenList = SharedSettings.lockScreenList
    @State private var signInEmail = ""
    @State private var signInPassword = ""
    @State private var isSigningIn = false
    @State private var isSyncingList = false
    @State private var accountError: String?

    private var track: Track {
        Track(target: LanguageCode(rawValue: targetCode), helper: LanguageCode(rawValue: helperCode))
            ?? store.defaultTrack
    }

    private enum Tab: Hashable {
        case words, create, settings
    }

    @State private var tab: Tab = .words
    @State private var showsBackgroundLog = false

    var body: some View {
        TabView(selection: $tab) {
            wordsTab
                .tabItem { Label("Words", systemImage: "text.book.closed") }
                .tag(Tab.words)
            // Shown only where a packs service is configured (Dev today, until it is deployed).
            if PacksClient.baseURL != nil {
                CreateView(track: track, level: level)
                    .tabItem { Label("Create", systemImage: "sparkles") }
                    .tag(Tab.create)
            }
            settingsTab
                .tabItem { Label("Settings", systemImage: "gearshape") }
                .tag(Tab.settings)
        }
        .onOpenURL { url in
            // From the Word Widget or the Lock Screen Card: open that word's card over the list.
            if let conceptID = DeepLink.conceptID(from: url) {
                tab = .words
                path = [conceptID]
            }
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
        .onChange(of: track) { _, newTrack in
            // Switching language brings back the level last used for it.
            level = SharedSettings.level(for: newTrack.target)
            settingsChanged()
        }
        .onChange(of: level) { _, newLevel in
            SharedSettings.setLevel(newLevel, for: track.target)
            settingsChanged()
        }
        .onChange(of: interval) { _, _ in settingsChanged() }
        .onChange(of: favoritesOnly) { _, _ in settingsChanged() }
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

    // MARK: Tabs

    private var wordsTab: some View {
        NavigationStack(path: $path) {
            List {
                // A search looks in every level, so a word can be found even when its level is not selected.
                // Without a search the list shows exactly what the widget rotates through.
                let rotating = store.lockScreenCards(list: lockScreenList, track: track, level: level, favorites: favoritesOnly ? favorites.ids : nil)
                let words = query.isEmpty
                    ? rotating
                    : WordSearch.filter(store.cards(in: track), query: query)
                if words.isEmpty && !query.isEmpty {
                    ContentUnavailableView.search(text: query)
                        .listRowBackground(Color.clear)
                }
                Section {
                    ForEach(words) { card in
                        NavigationLink(value: card.conceptID) {
                            HStack {
                                WordRow(card: card)
                                if favorites.contains(card.conceptID) {
                                    Image(systemName: "star.fill")
                                        .font(.caption)
                                        .foregroundStyle(.yellow)
                                }
                            }
                        }
                        .swipeActions(edge: .leading) {
                            let isFavorite = favorites.contains(card.conceptID)
                            Button {
                                favorites.toggle(card.conceptID)
                            } label: {
                                Label(isFavorite ? "Unstar" : "Star", systemImage: isFavorite ? "star.slash" : "star")
                            }
                            .tint(.yellow)
                        }
                    }
                } header: {
                    if query.isEmpty, let lockScreenList {
                        Text("\(lockScreenList.title) · \(rotationLabel) · \(words.count)")
                    } else if query.isEmpty {
                        Text("\(languagesLabel) · \(rotationLabel) · \(words.count)")
                    } else {
                        Text("\(words.count) found in all levels")
                    }
                }
            }
            .id(contentVersion)
            .searchable(text: $query, prompt: "Search \(languagesLabel)")
            .navigationTitle("Words")
            .navigationDestination(for: String.self) { conceptID in
                WordDetailView(conceptID: conceptID, track: track)
            }
        }
    }

    private var settingsTab: some View {
        NavigationStack {
            List {
                if account.isConfigured {
                    accountSection
                }

                Section {
                    // The language chosen in the other row is shown greyed out, so both can never be the same.
                    languagePicker("Learn", selection: $targetCode, disabled: helperCode)
                    languagePicker("Translate to", selection: $helperCode, disabled: targetCode)
                    Picker("Level", selection: $level) {
                        ForEach(LevelFilter.allCases) { level in
                            Text(level.title).tag(level)
                        }
                    }
                    // Favorites are rotated in every level, so the level has no effect while they are used.
                    .disabled(favoritesOnly && favoriteCount > 0)
                    Toggle(isOn: $favoritesOnly) {
                        LabeledContent("Only favorites", value: "\(favoriteCount)")
                    }
                    Picker("Change every", selection: $interval) {
                        ForEach(WordRotation.intervalChoices, id: \.self) { seconds in
                            Text(intervalLabel(seconds)).tag(seconds)
                        }
                    }
                } header: {
                    Text("Words")
                } footer: {
                    if favoritesOnly && favoriteCount == 0 {
                        Text("No favorites in this track yet, so the level is used. Star a word with the star in its card, or swipe right on it in the list.")
                    } else if SharedSettings.isShared {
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
                    LabeledContent("Version", value: "\(contentVersion)")
                    LabeledContent("Words in this track", value: "\(store.cards(in: track).count)")
                    LabeledContent("Words in all languages", value: "\(store.concepts.count)")
                    LabeledContent("Last checked") {
                        if let lastContentCheck {
                            Text(lastContentCheck, format: .relative(presentation: .named))
                        } else {
                            Text("Never")
                        }
                    }
                    Button {
                        Task { await checkContent() }
                    } label: {
                        HStack {
                            Text("Check for new words")
                            Spacer()
                            if isCheckingContent {
                                ProgressView()
                            }
                        }
                        .contentShape(Rectangle())
                    }
                    .disabled(isCheckingContent)
                } header: {
                    Text("Content")
                } footer: {
                    if let contentError {
                        Text(contentError)
                            .foregroundStyle(.red)
                    } else {
                        Text("New words are downloaded when the app opens. Without a connection the current words stay.")
                    }
                }

                Section {
                    DisclosureGroup("Background updates", isExpanded: $showsBackgroundLog) {
                        if refreshLog.isEmpty {
                            Text("None yet")
                                .foregroundStyle(.secondary)
                        }
                        ForEach(refreshLog, id: \.self) { date in
                            Text(date, format: .dateTime.day().month().hour().minute().second())
                                .monospacedDigit()
                        }
                    }
                } footer: {
                    Text("When iOS woke the app to update the card. iOS decides how often.")
                }

                Section {
                    LabeledContent("App version", value: appVersion)
                }
            }
            .navigationTitle("Settings")
        }
    }

    /// Sign in (Lingo Dev: the local test user with a password), and the list on the Lock Screen.
    @ViewBuilder
    private var accountSection: some View {
        Section {
            if let email = account.email {
                LabeledContent("Signed in", value: email)
                LabeledContent("On the Lock Screen") {
                    if let lockScreenList {
                        Text("\(lockScreenList.title) · \(lockScreenList.words.count)")
                    } else {
                        Text("Words from the catalog")
                    }
                }
                Button {
                    Task { await syncLockScreenList() }
                } label: {
                    HStack {
                        Text("Check my list")
                        Spacer()
                        if isSyncingList { ProgressView() }
                    }
                    .contentShape(Rectangle())
                }
                .disabled(isSyncingList)
                Button("Sign out", role: .destructive) {
                    Task {
                        await account.signOut()
                        await syncLockScreenList()
                    }
                }
            } else if account.method == .google {
                Button {
                    Task { await signIn() }
                } label: {
                    HStack {
                        Text("Continue with Google")
                        Spacer()
                        if isSigningIn { ProgressView() }
                    }
                    .contentShape(Rectangle())
                }
                .disabled(isSigningIn)
            } else {
                TextField("Email", text: $signInEmail)
                    .textContentType(.username)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                SecureField("Password", text: $signInPassword)
                    .textContentType(.password)
                Button {
                    Task { await signIn() }
                } label: {
                    HStack {
                        Text("Sign in")
                        Spacer()
                        if isSigningIn { ProgressView() }
                    }
                    .contentShape(Rectangle())
                }
                .disabled(isSigningIn || signInEmail.isEmpty || signInPassword.isEmpty)
            }
        } header: {
            Text("Account")
        } footer: {
            if let accountError {
                Text(accountError).foregroundStyle(.red)
            } else if account.isSignedIn {
                Text("Put a list on the Lock Screen in My lists on the site. While one is there, the widget and the card show its words, in its languages; without one, the words below.")
            } else {
                Text("Sign in with the same account as on the site to see your lists here.")
            }
        }
    }

    private func signIn() async {
        isSigningIn = true
        defer { isSigningIn = false }
        do {
            if account.method == .google {
                try await account.signInWithGoogle()
            } else {
                try await account.signIn(email: signInEmail, password: signInPassword)
            }
            signInPassword = ""
            accountError = nil
            await syncLockScreenList()
        } catch {
            accountError = error.localizedDescription
        }
    }

    /// Asks the service for the list on the Lock Screen; every surface follows when it changed.
    private func syncLockScreenList() async {
        guard !isSyncingList else { return }
        isSyncingList = true
        defer { isSyncingList = false }
        do {
            try await LockScreenListSync.run()
            accountError = nil
        } catch {
            accountError = error.localizedDescription
        }
        lockScreenList = SharedSettings.lockScreenList
    }

    /// Version and build number of the installed app, e.g. 1.0 (2).
    private var appVersion: String {
        let info = Bundle.main.infoDictionary
        let version = info?["CFBundleShortVersionString"] as? String ?? "?"
        let build = info?["CFBundleVersion"] as? String ?? "?"
        return "\(version) (\(build))"
    }

    /// Favorites that exist in the current track.
    private var favoriteCount: Int {
        store.cards(in: track).filter { favorites.contains($0.conceptID) }.count
    }

    /// What the rotation shows, for the list header.
    private var rotationLabel: String {
        if favoritesOnly && favoriteCount > 0 { return "Favorites" }
        return level.title
    }

    private var languagesLabel: String {
        let target = store.language(track.target)?.nativeName ?? track.target.rawValue
        let helper = store.language(track.helper)?.nativeName ?? track.helper.rawValue
        return "\(target) → \(helper)"
    }

    /// A menu rather than a Picker, so the option used by the other row can be shown disabled.
    private func languagePicker(_ title: String, selection: Binding<String>, disabled: String) -> some View {
        Menu {
                ForEach(store.languages) { language in
                    let code = language.code.rawValue
                    Button {
                        selection.wrappedValue = code
                    } label: {
                        if code == selection.wrappedValue {
                            Label(language.nativeName, systemImage: "checkmark")
                        } else {
                            Text(language.nativeName)
                        }
                    }
                    .disabled(code == disabled)
                }
            } label: {
                // The whole row is the button, like the system pickers below it.
                HStack(spacing: 4) {
                    Text(title)
                        .foregroundStyle(.primary)
                    Spacer()
                    Text(store.language(LanguageCode(rawValue: selection.wrappedValue))?.nativeName ?? selection.wrappedValue)
                        .foregroundStyle(.secondary)
                    Image(systemName: "chevron.up.chevron.down")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity)
                .contentShape(Rectangle())
            }
            // A Menu in a List is drawn in the accent color; a neutral tint makes it look like the system pickers.
            .tint(.primary)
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
        await checkContent()
        await syncLockScreenList()
    }

    /// Asks the CDN for new words. On success every surface switches to them.
    private func checkContent() async {
        guard !isCheckingContent else { return }
        isCheckingContent = true
        defer { isCheckingContent = false }
        do {
            try await ContentUpdater.run()
            contentError = nil
        } catch {
            contentError = error.localizedDescription
        }
        contentVersion = ContentStore.shared.version
        lastContentCheck = ContentSync.lastCheck
    }
}

#Preview {
    ContentView()
}
