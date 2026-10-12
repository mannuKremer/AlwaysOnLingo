import Foundation
import Testing
@testable import LingoCore

@Suite("Favorites")
struct FavoritesTests {
    let store = try! ContentStore.bundled()
    let track = Track(target: "ru", helper: "he")!

    @Test("rotating through favorites shows only them, in every level")
    func onlyFavorites() {
        let basic = store.concepts.first { $0.level == 1 }!
        let advanced = store.concepts.first { $0.level == 3 }!
        let cards = store.rotationCards(in: track, level: .basic, favorites: [basic.id, advanced.id])
        #expect(Set(cards.map(\.conceptID)) == [basic.id, advanced.id])
    }

    @Test("without favorites the level decides")
    func noFavorites() {
        #expect(store.rotationCards(in: track, level: .basic, favorites: nil) == store.cards(in: track, level: .basic))
        #expect(store.rotationCards(in: track, level: .basic, favorites: []) == store.cards(in: track, level: .basic))
    }

    @Test("favorites missing from the track fall back to the level")
    func fallback() {
        let cards = store.rotationCards(in: track, level: .basic, favorites: ["no_such_concept"])
        #expect(cards == store.cards(in: track, level: .basic))
    }

    @Test("every moment shows a favorite")
    func rotation() {
        let favorites: Set<String> = Set(store.concepts.prefix(3).map(\.id))
        for minute in 0..<30 {
            let date = Date(timeIntervalSince1970: Double(minute) * 60)
            let card = store.card(at: date, in: track, rotation: WordRotation(slotLength: 60), favorites: favorites)
            #expect(card.map { favorites.contains($0.conceptID) } == true)
        }
    }
}
