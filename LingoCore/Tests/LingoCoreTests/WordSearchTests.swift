import Testing
@testable import LingoCore

@Suite("WordSearch")
struct WordSearchTests {
    private func card(_ id: String, _ word: String, _ translation: String, _ transliteration: String? = nil) -> WordCard {
        WordCard(conceptID: id, word: word, translation: translation, transliteration: transliteration,
                 targetLanguageName: "T", helperLanguageName: "H", isTargetRightToLeft: false, isHelperRightToLeft: false)
    }

    @Test("an empty query returns every card")
    func empty() {
        let cards = [card("a", "cat", "חתול"), card("b", "dog", "כלב")]
        #expect(WordSearch.filter(cards, query: "  ").map(\.id) == ["a", "b"])
    }

    @Test("matches the word, the translation and the transliteration")
    func fields() {
        let cards = [card("cat", "кошка", "חתול", "koshka"), card("dog", "собака", "כלב", "sobaka")]
        #expect(WordSearch.filter(cards, query: "кош").map(\.id) == ["cat"])
        #expect(WordSearch.filter(cards, query: "כלב").map(\.id) == ["dog"])
        #expect(WordSearch.filter(cards, query: "SOBA").map(\.id) == ["dog"])
    }

    @Test("ignores accents and the Russian ё")
    func diacritics() {
        let cards = [card("city", "città", "עיר"), card("tree", "ёлка", "אשוח")]
        #expect(WordSearch.filter(cards, query: "citta").map(\.id) == ["city"])
        #expect(WordSearch.filter(cards, query: "елка").map(\.id) == ["tree"])
    }

    @Test("words starting with the query come before words containing it")
    func ranking() {
        let cards = [card("insert", "insert", "להכניס"), card("sector", "sector", "מגזר"), card("set", "set", "סט")]
        #expect(WordSearch.filter(cards, query: "se").map(\.id) == ["sector", "set", "insert"])
    }

    @Test("a later translation in a list counts as a start")
    func alternatives() {
        let cards = [card("retro", "retroactive", "רטרואקטיבי, למפרע"), card("other", "other", "אחר")]
        #expect(WordSearch.filter(cards, query: "למפ").map(\.id) == ["retro"])
    }
}
