import Foundation

/// The list the user put on the Lock Screen in My lists on the site, as the packs service sends it
/// (`GET /lists/lock-screen`). While there is one, every surface rotates through its words instead of
/// the catalog, in the list's own languages: what was chosen on the site is what the phone shows.
public struct LockScreenList: Codable, Hashable, Sendable {
    public let id: String
    public let title: String
    public let target: LanguageCode
    public let helper: LanguageCode
    public let words: [Word]

    /// One word as it was saved: its own copy of the text, so a generated word needs no catalog.
    public struct Word: Codable, Hashable, Sendable {
        public let word: String
        public let translation: String
        public let transliteration: String?
        public let level: Int?
        /// Set when the word came from the catalog; nil for a word the model generated.
        public let conceptID: String?

        public init(word: String, translation: String, transliteration: String? = nil, level: Int? = nil, conceptID: String? = nil) {
            self.word = word
            self.translation = translation
            self.transliteration = transliteration
            self.level = level
            self.conceptID = conceptID
        }

        private enum CodingKeys: String, CodingKey {
            case word, translation, transliteration, level
            case conceptID = "concept_id"
        }
    }

    public init(id: String, title: String, target: LanguageCode, helper: LanguageCode, words: [Word]) {
        self.id = id
        self.title = title
        self.target = target
        self.helper = helper
        self.words = words
    }
}

/// The Lock Screen list the app downloaded, kept in the App Group so the widget reads the same file.
/// No file means no list: the surfaces rotate through the catalog, as before.
public struct LockScreenListCache: Sendable {
    public let directory: URL

    public init(directory: URL) {
        self.directory = directory
    }

    /// The shared cache in the App Group. Nil when the App Group is unavailable.
    public static var shared: LockScreenListCache? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: SharedSettings.appGroupID)
            .map { LockScreenListCache(directory: $0.appendingPathComponent("Lists", isDirectory: true)) }
    }

    public var fileURL: URL {
        directory.appendingPathComponent("lock-screen.json")
    }

    public func load() -> LockScreenList? {
        guard let data = try? Data(contentsOf: fileURL) else { return nil }
        return try? JSONDecoder().decode(LockScreenList.self, from: data)
    }

    /// Stores the list, or removes it when there is none. Returns true when what is stored changed,
    /// so the caller reloads the widgets only then.
    @discardableResult
    public func store(_ list: LockScreenList?) throws -> Bool {
        guard list != load() else { return false }
        if let list {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try JSONEncoder().encode(list).write(to: fileURL, options: .atomic)
        } else {
            try? FileManager.default.removeItem(at: fileURL)
        }
        return true
    }
}
