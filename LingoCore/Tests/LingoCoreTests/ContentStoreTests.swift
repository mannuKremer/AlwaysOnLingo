import Foundation
import Testing
@testable import LingoCore

@Suite("ContentStore")
struct ContentStoreTests {
    let store = try! ContentStore.bundled()
    let russianWithHebrew = Track(target: "ru", helper: "he")!

    @Test("bundled content loads")
    func loads() {
        #expect(!store.concepts.isEmpty)
        #expect(store.languages.count == 4)
    }

    @Test("every concept has a form in every language")
    func completeForms() {
        for concept in store.concepts {
            for language in store.languages {
                #expect(concept.form(in: language.code) != nil, "\(concept.id) is missing \(language.code)")
            }
        }
    }

    @Test("concept ids and ranks are unique")
    func uniqueIdsAndRanks() {
        #expect(Set(store.concepts.map(\.id)).count == store.concepts.count)
        #expect(Set(store.concepts.map(\.rank)).count == store.concepts.count)
    }

    @Test("concepts are sorted by rank")
    func sortedByRank() {
        let ranks = store.concepts.map(\.rank)
        #expect(ranks == ranks.sorted())
    }

    @Test("track rejects identical languages")
    func trackValidation() {
        #expect(Track(target: "ru", helper: "ru") == nil)
        #expect(Track(target: "ru", helper: "he") != nil)
    }

    @Test("card shows target word with helper translation")
    func card() throws {
        let water = try #require(store.concept(id: "water"))
        let card = try #require(store.card(for: water, in: russianWithHebrew))
        #expect(card.word == "вода")
        #expect(card.translation == "מים")
        #expect(card.isTargetRightToLeft == false)
        #expect(card.isHelperRightToLeft == true)
    }

    @Test("transliteration follows the helper language")
    func transliteration() throws {
        let water = try #require(store.concept(id: "water"))
        let english = try #require(Track(target: "ru", helper: "en"))
        #expect(store.card(for: water, in: english)?.transliteration == "voda")
        #expect(store.card(for: water, in: russianWithHebrew)?.transliteration == nil)
    }

    @Test("default track comes from content and is valid")
    func defaultTrack() {
        #expect(store.language(store.defaultTrack.target) != nil)
        #expect(store.language(store.defaultTrack.helper) != nil)
    }

    @Test("same content serves every track")
    func allTracks() {
        for target in store.languages {
            for helper in store.languages where helper.code != target.code {
                let track = Track(target: target.code, helper: helper.code)!
                #expect(store.cards(in: track).count == store.concepts.count)
            }
        }
    }
}

@Suite("Levels")
struct LevelTests {
    let store = try! ContentStore.bundled()
    let track = Track(target: "ru", helper: "he")!

    @Test("every concept has a level from 1 to 3")
    func everyConceptHasLevel() {
        #expect(store.concepts.allSatisfy { (1...3).contains($0.level ?? 0) })
    }

    @Test("each level shows only its own words, all shows everything")
    func filtering() {
        let all = store.cards(in: track, level: .all)
        #expect(all.count == store.concepts.count)
        let byLevel = [LevelFilter.basic, .intermediate, .advanced].map { store.cards(in: track, level: $0).count }
        #expect(byLevel.allSatisfy { $0 > 0 })
        #expect(byLevel.reduce(0, +) == all.count)
    }

    @Test("rotation stays inside the chosen level")
    func rotationRespectsLevel() throws {
        let advancedIDs = Set(store.cards(in: track, level: .advanced).map(\.conceptID))
        for minute in 0..<30 {
            let date = Date(timeIntervalSince1970: Double(minute) * 60)
            let card = try #require(store.card(at: date, in: track, rotation: WordRotation(slotLength: 60), level: .advanced))
            #expect(advancedIDs.contains(card.conceptID))
        }
    }
}
