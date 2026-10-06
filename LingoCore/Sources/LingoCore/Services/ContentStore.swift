import Foundation

/// Read only access to the bundled vocabulary content.
public final class ContentStore: Sendable {
    public static let shared: ContentStore = {
        do {
            return try ContentStore.bundled()
        } catch {
            fatalError("Failed to load bundled content: \(error)")
        }
    }()

    public let languages: [Language]
    /// Sorted by rank.
    public let concepts: [Concept]
    /// Track to use when the user has not chosen one.
    public let defaultTrack: Track

    private let languagesByCode: [LanguageCode: Language]
    private let conceptsByID: [String: Concept]

    public init(content: Content) {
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
    public func card(at date: Date, in track: Track, rotation: WordRotation, level: LevelFilter = .all) -> WordCard? {
        let available = cards(in: track, level: level)
        guard !available.isEmpty else { return nil }
        return available[rotation.index(for: date, count: available.count)]
    }

    /// Other concepts in the same category, in rank order.
    public func related(to concept: Concept, limit: Int = 8) -> [Concept] {
        guard let category = concept.category else { return [] }
        return Array(concepts.lazy.filter { $0.category == category && $0.id != concept.id }.prefix(limit))
    }

    /// All cards available in a track, in rank order.
    public func cards(in track: Track, level: LevelFilter = .all) -> [WordCard] {
        concepts.filter(level.includes).compactMap { card(for: $0, in: track) }
    }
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
