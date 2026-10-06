import Foundation

/// What the user chose to see: one language being learned, one language already understood.
public struct Track: Codable, Hashable, Sendable {
    public let target: LanguageCode
    public let helper: LanguageCode

    /// Returns nil when target and helper are the same language.
    public init?(target: LanguageCode, helper: LanguageCode) {
        guard target != helper else { return nil }
        self.target = target
        self.helper = helper
    }

    private enum CodingKeys: String, CodingKey {
        case target, helper
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let target = try container.decode(LanguageCode.self, forKey: .target)
        let helper = try container.decode(LanguageCode.self, forKey: .helper)
        guard target != helper else {
            throw DecodingError.dataCorruptedError(forKey: .helper, in: container, debugDescription: "Target and helper must differ")
        }
        self.target = target
        self.helper = helper
    }
}

/// Everything a surface (widget, Live Activity, list row) needs to show one concept in one track.
public struct WordCard: Codable, Hashable, Sendable, Identifiable {
    public let conceptID: String
    public let word: String
    public let translation: String
    public let transliteration: String?
    /// Content category such as "food" or "numbers", if the concept has one.
    public let category: String?
    /// Native name of the language being learned, e.g. "Русский".
    public let targetLanguageName: String
    /// Native name of the language of the translation, e.g. "עברית".
    public let helperLanguageName: String
    public let isTargetRightToLeft: Bool
    public let isHelperRightToLeft: Bool

    public var id: String { conceptID }

    public init(
        conceptID: String,
        word: String,
        translation: String,
        transliteration: String?,
        category: String? = nil,
        targetLanguageName: String,
        helperLanguageName: String,
        isTargetRightToLeft: Bool,
        isHelperRightToLeft: Bool
    ) {
        self.conceptID = conceptID
        self.word = word
        self.translation = translation
        self.transliteration = transliteration
        self.category = category
        self.targetLanguageName = targetLanguageName
        self.helperLanguageName = helperLanguageName
        self.isTargetRightToLeft = isTargetRightToLeft
        self.isHelperRightToLeft = isHelperRightToLeft
    }
}
