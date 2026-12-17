import Foundation
import Testing
@testable import LingoCore

@Suite struct LockScreenListTests {
    private let store = try! ContentStore.bundled()
    private let ruHe = Track(target: "ru", helper: "he")!
    private let enHe = Track(target: "en", helper: "he")!

    private func list(_ words: [LockScreenList.Word], target: LanguageCode = "ru", helper: LanguageCode = "he") -> LockScreenList {
        LockScreenList(id: "l1", title: "Moving", target: target, helper: helper, words: words)
    }

    @Test func decodesWhatTheServiceSends() throws {
        let json = """
        {"id":"9b1e","title":"Moving to Poland","target":"ru","helper":"he","conversation_id":null,
         "on_lock_screen":true,"word_count":2,"preview":[],"updated_at":"2026-12-17T10:00:00Z",
         "words":[{"word":"квартира","translation":"דירה","transliteration":"kvartira","level":1,
                   "reason":"x","concept_id":"apartment","verified":true},
                  {"word":"переезд","translation":"מעבר דירה","transliteration":null,"level":2,
                   "reason":"y","concept_id":null,"verified":false}]}
        """
        let decoded = try JSONDecoder().decode(LockScreenList.self, from: Data(json.utf8))
        #expect(decoded.title == "Moving to Poland")
        #expect(decoded.target == "ru" && decoded.helper == "he")
        #expect(decoded.words.map(\.word) == ["квартира", "переезд"])
        #expect(decoded.words.map(\.conceptID) == ["apartment", nil])
    }

    @Test func theListWinsInItsOwnLanguages() {
        let chosen = list([.init(word: "квартира", translation: "דירה"), .init(word: "переезд", translation: "מעבר דירה")])
        // The phone is set to English, the list is Russian: the list is shown, in Russian.
        let cards = store.lockScreenCards(list: chosen, track: enHe)
        #expect(cards.map(\.word) == ["квартира", "переезд"])
        #expect(cards.allSatisfy { $0.targetLanguageName == store.language("ru")?.nativeName })
        #expect(cards.allSatisfy { $0.isHelperRightToLeft })
    }

    @Test func withoutAListTheCatalogIsUsedAsBefore() {
        #expect(store.lockScreenCards(list: nil, track: ruHe, level: .basic) == store.rotationCards(in: ruHe, level: .basic))
        #expect(store.lockScreenCards(list: list([]), track: ruHe) == store.rotationCards(in: ruHe))
    }

    @Test func generatedWordsGetTheirOwnIDs() {
        let cards = store.cards(for: list([.init(word: "a", translation: "b"), .init(word: "c", translation: "d")]))
        #expect(Set(cards.map(\.conceptID)).count == 2)
    }

    @Test func theRotationWalksThroughTheList() {
        let chosen = list([.init(word: "один", translation: "1"), .init(word: "два", translation: "2")])
        let rotation = WordRotation(slotLength: 60)
        let first = store.lockScreenCard(at: Date(timeIntervalSince1970: 0), list: chosen, track: enHe, rotation: rotation)
        let second = store.lockScreenCard(at: Date(timeIntervalSince1970: 60), list: chosen, track: enHe, rotation: rotation)
        #expect([first?.word, second?.word] == ["один", "два"])
    }

    @Test func theCacheStoresAndRemovesTheList() throws {
        let cache = LockScreenListCache(directory: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
        let chosen = list([.init(word: "квартира", translation: "דירה")])
        #expect(cache.load() == nil)
        #expect(try cache.store(chosen))
        #expect(cache.load() == chosen)
        #expect(try cache.store(chosen) == false)  // nothing changed: no widget reload
        #expect(try cache.store(nil))
        #expect(cache.load() == nil)
    }
}
