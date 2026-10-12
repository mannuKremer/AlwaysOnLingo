import Foundation

/// Finds word cards by what the user types, in either language of the track.
public enum WordSearch {
    /// Folds case, accents and other marks, so "citta" finds "città", "елка" finds "ёлка"
    /// and Hebrew with or without vowel points match each other.
    public static func normalize(_ text: String) -> String {
        text.folding(options: [.caseInsensitive, .diacriticInsensitive, .widthInsensitive], locale: nil)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Cards whose word, translation or transliteration contain the query.
    /// Cards where a word starts with the query come first; within each group the input order is kept.
    public static func filter(_ cards: [WordCard], query: String) -> [WordCard] {
        let needle = normalize(query)
        guard !needle.isEmpty else { return cards }

        var startsWith: [WordCard] = []
        var contains: [WordCard] = []
        for card in cards {
            let fields = [card.word, card.translation, card.transliteration ?? ""].map(normalize)
            let words = fields.flatMap { $0.split(whereSeparator: { !$0.isLetter && !$0.isNumber }) }
            if words.contains(where: { $0.hasPrefix(needle) }) || fields.contains(where: { $0.hasPrefix(needle) }) {
                startsWith.append(card)
            } else if fields.contains(where: { $0.contains(needle) }) {
                contains.append(card)
            }
        }
        return startsWith + contains
    }
}
