import Foundation

/// One meaning ("water", "friend") with a form in every supported language.
public struct Concept: Codable, Hashable, Sendable, Identifiable {
    /// Stable identifier. Never change it once shipped; progress is keyed by it.
    public let id: String
    /// Frequency order. Lower means more common.
    public let rank: Int
    /// Difficulty: 1 basic, 2 intermediate, 3 advanced. Nil when not set.
    public let level: Int?
    public let category: String?
    public let forms: [LanguageCode: Form]

    public init(id: String, rank: Int, level: Int? = nil, category: String? = nil, forms: [LanguageCode: Form]) {
        self.id = id
        self.rank = rank
        self.level = level
        self.category = category
        self.forms = forms
    }

    public func form(in language: LanguageCode) -> Form? {
        forms[language]
    }

    private enum CodingKeys: String, CodingKey {
        case id, rank, level, category, forms
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        rank = try container.decode(Int.self, forKey: .rank)
        level = try container.decodeIfPresent(Int.self, forKey: .level)
        category = try container.decodeIfPresent(String.self, forKey: .category)
        let raw = try container.decode([String: Form].self, forKey: .forms)
        forms = Dictionary(uniqueKeysWithValues: raw.map { (LanguageCode(rawValue: $0.key), $0.value) })
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(id, forKey: .id)
        try container.encode(rank, forKey: .rank)
        try container.encodeIfPresent(level, forKey: .level)
        try container.encodeIfPresent(category, forKey: .category)
        let raw = Dictionary(uniqueKeysWithValues: forms.map { ($0.key.rawValue, $0.value) })
        try container.encode(raw, forKey: .forms)
    }
}

/// The text of a concept in one language.
public struct Form: Codable, Hashable, Sendable {
    public let text: String
    /// How to pronounce `text`, written in the script of a helper language.
    /// Keyed by helper language code, e.g. ["en": "privet"].
    public let transliterations: [String: String]?

    public init(text: String, transliterations: [String: String]? = nil) {
        self.text = text
        self.transliterations = transliterations
    }

    public func transliteration(for helper: LanguageCode) -> String? {
        transliterations?[helper.rawValue]
    }
}
