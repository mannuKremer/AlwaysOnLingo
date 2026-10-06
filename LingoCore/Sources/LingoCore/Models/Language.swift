import Foundation

/// A language code such as "he", "en", "ru", "it".
/// Kept as an open string type so new languages can be added through content alone.
public struct LanguageCode: RawRepresentable, Hashable, Codable, Sendable, ExpressibleByStringLiteral, CustomStringConvertible {
    public let rawValue: String

    public init(rawValue: String) {
        self.rawValue = rawValue
    }

    public init(stringLiteral value: String) {
        self.rawValue = value
    }

    public init(from decoder: Decoder) throws {
        rawValue = try decoder.singleValueContainer().decode(String.self)
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(rawValue)
    }

    public var description: String { rawValue }
}

/// Metadata about a supported language.
public struct Language: Codable, Hashable, Sendable, Identifiable {
    public let code: LanguageCode
    /// Name of the language in the language itself, e.g. "עברית", "Русский".
    public let nativeName: String
    /// Name of the language in English.
    public let englishName: String
    public let isRightToLeft: Bool
    /// Locale identifier for speech synthesis, e.g. "ru-RU". Reserved for audio.
    public let speechLocale: String

    public var id: LanguageCode { code }

    public init(code: LanguageCode, nativeName: String, englishName: String, isRightToLeft: Bool, speechLocale: String) {
        self.code = code
        self.nativeName = nativeName
        self.englishName = englishName
        self.isRightToLeft = isRightToLeft
        self.speechLocale = speechLocale
    }
}
