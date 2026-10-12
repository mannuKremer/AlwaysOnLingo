import Foundation

/// Read only access to the vocabulary content.
///
/// The content comes from one of two places: the file bundled in the app, or a newer file
/// downloaded from the CDN into the App Group (`ContentCache`). The newer version wins,
/// so an app update with newer bundled content is never overridden by an older download.
public final class ContentStore: Sendable {
    private static let bundledStore: ContentStore = {
        do {
            return try ContentStore.bundled()
        } catch {
            fatalError("Failed to load bundled content: \(error)")
        }
    }()

    private static let lock = NSLock()
    nonisolated(unsafe) private static var current: ContentStore?

    /// The content in use. Loaded on first access; call `reload()` after the cache changes.
    public static var shared: ContentStore {
        lock.withLock {
            if let current { return current }
            let store = best(bundled: bundledStore, cached: ContentCache.shared?.load())
            current = store
            return store
        }
    }

    /// Reads the cache again. The app calls it after a download, the widget before building a timeline.
    @discardableResult
    public static func reload() -> ContentStore {
        let store = best(bundled: bundledStore, cached: ContentCache.shared?.load())
        lock.withLock { current = store }
        return store
    }

    /// The newer of the bundled and the downloaded content.
    static func best(bundled: ContentStore, cached: ContentStore?) -> ContentStore {
        if let cached, cached.version > bundled.version {
            return cached
        }
        return bundled
    }

    /// Published version of this content. Increases with every publish.
    public let version: Int
    public let languages: [Language]
    /// Sorted by rank.
    public let concepts: [Concept]
    /// Track to use when the user has not chosen one.
    public let defaultTrack: Track

    private let languagesByCode: [LanguageCode: Language]
    private let conceptsByID: [String: Concept]

    public init(content: Content) {
        version = content.version
        languages = content.languages
        concepts = content.concepts.sorted { $0.rank < $1.rank }
        defaultTrack = content.defaultTrack
            ?? Track(target: content.languages.first?.code ?? "", helper: content.languages.dropFirst().first?.code ?? "")
            ?? Track(target: "target", helper: "helper")!
        languagesByCode = Dictionary(uniqueKeysWithValues: content.languages.map { ($0.code, $0) })
        conceptsByID = Dictionary(uniqueKeysWithValues: content.concepts.map { ($0.id, $0) })
    }

    public convenience init(data: Data) throws {
        let content = try JSONDecoder().decode(Content.self, from: data)
        self.init(content: content)
    }

    public static func bundled() throws -> ContentStore {
        guard let url = Bundle.module.url(forResource: "concepts", withExtension: "json") else {
            throw ContentError.missingResource
        }
        return try ContentStore(data: Data(contentsOf: url))
    }

    public func language(_ code: LanguageCode) -> Language? {
        languagesByCode[code]
    }

    public func concept(id: String) -> Concept? {
        conceptsByID[id]
    }

    /// Builds the card for a concept in a track. Nil when either form is missing.
    public func card(for concept: Concept, in track: Track) -> WordCard? {
        guard
            let word = concept.form(in: track.target),
            let translation = concept.form(in: track.helper)
        else { return nil }

        let target = language(track.target)
        let helper = language(track.helper)
        return WordCard(
            conceptID: concept.id,
            word: word.text,
            translation: translation.text,
            transliteration: word.transliteration(for: track.helper),
            category: concept.category,
            targetLanguageName: target?.nativeName ?? track.target.rawValue,
            helperLanguageName: helper?.nativeName ?? track.helper.rawValue,
            isTargetRightToLeft: target?.isRightToLeft ?? false,
            isHelperRightToLeft: helper?.isRightToLeft ?? false
        )
    }

    /// The card shown at a given moment. Every surface asking at the same moment gets the same card.
    public func card(at date: Date, in track: Track, rotation: WordRotation, level: LevelFilter = .all, favorites: Set<String>? = nil) -> WordCard? {
        let available = rotationCards(in: track, level: level, favorites: favorites)
        guard !available.isEmpty else { return nil }
        return available[rotation.index(for: date, count: available.count)]
    }

    /// The cards the rotation walks through.
    /// With favorites, only those of them that exist in the track, in every level, since the user chose them by hand.
    /// When none of the favorites exist in the track, it falls back to the level, so the Lock Screen is never empty.
    public func rotationCards(in track: Track, level: LevelFilter = .all, favorites: Set<String>? = nil) -> [WordCard] {
        if let favorites, !favorites.isEmpty {
            let starred = concepts.filter { favorites.contains($0.id) }.compactMap { card(for: $0, in: track) }
            if !starred.isEmpty { return starred }
        }
        return cards(in: track, level: level)
    }

    /// The fixed page of a category that contains the concept, in rank order.
    /// Pages never shift: moving between words on the same page keeps the same list.
    public func categoryPage(of concept: Concept, pageSize: Int = 10) -> CategoryPage? {
        guard let category = concept.category, pageSize > 0 else { return nil }
        let all = concepts.filter { $0.category == category }
        guard let position = all.firstIndex(where: { $0.id == concept.id }) else { return nil }
        let start = (position / pageSize) * pageSize
        let end = min(start + pageSize, all.count)
        return CategoryPage(
            category: category,
            concepts: Array(all[start..<end]),
            startIndex: start,
            total: all.count,
            previous: start > 0 ? all[start - 1] : nil,
            next: end < all.count ? all[end] : nil
        )
    }

    /// All cards available in a track, in rank order.
    public func cards(in track: Track, level: LevelFilter = .all) -> [WordCard] {
        concepts.filter(level.includes).compactMap { card(for: $0, in: track) }
    }
}

/// One page of a category, used for browsing related words.
public struct CategoryPage: Sendable {
    public let category: String
    public let concepts: [Concept]
    /// Zero based position of the first concept on this page within the whole category.
    public let startIndex: Int
    public let total: Int
    /// Last concept of the previous page, if any.
    public let previous: Concept?
    /// First concept of the next page, if any.
    public let next: Concept?

    public var isOnlyPage: Bool { previous == nil && next == nil }
}

/// Root of the bundled JSON file.
public struct Content: Codable, Sendable {
    public let version: Int
    public let defaultTrack: Track?
    public let languages: [Language]
    public let concepts: [Concept]

    public init(version: Int, defaultTrack: Track? = nil, languages: [Language], concepts: [Concept]) {
        self.version = version
        self.defaultTrack = defaultTrack
        self.languages = languages
        self.concepts = concepts
    }
}

public enum ContentError: Error {
    case missingResource
}
