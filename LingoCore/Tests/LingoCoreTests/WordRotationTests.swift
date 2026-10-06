import Foundation
import Testing
@testable import LingoCore

@Suite("WordRotation")
struct WordRotationTests {
    let rotation = WordRotation(slotLength: 600)

    @Test("same slot gives same index")
    func sameSlot() {
        let a = Date(timeIntervalSince1970: 6000)
        let b = Date(timeIntervalSince1970: 6599)
        #expect(rotation.index(for: a, count: 7) == rotation.index(for: b, count: 7))
    }

    @Test("next slot advances by one and wraps")
    func advances() {
        let count = 3
        let indexes = (0..<4).map { rotation.index(for: Date(timeIntervalSince1970: Double($0) * 600), count: count) }
        #expect(indexes == [0, 1, 2, 0])
    }

    @Test("dates before 1970 still give a valid index")
    func negativeDates() {
        let index = rotation.index(for: Date(timeIntervalSince1970: -601), count: 5)
        #expect((0..<5).contains(index))
    }

    @Test("upcoming slots start at the current slot")
    func upcoming() {
        let slots = rotation.upcomingSlots(from: Date(timeIntervalSince1970: 1250), count: 3)
        #expect(slots.map(\.timeIntervalSince1970) == [1200, 1800, 2400])
    }

    @Test("store picks a card for any moment")
    func storeCard() throws {
        let store = try ContentStore.bundled()
        let card = store.card(at: Date(), in: store.defaultTrack, rotation: .standard)
        #expect(card != nil)
    }
}
