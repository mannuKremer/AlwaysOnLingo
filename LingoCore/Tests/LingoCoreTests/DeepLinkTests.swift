import Foundation
import Testing
@testable import LingoCore

@Suite("DeepLink")
struct DeepLinkTests {
    @Test("word link round trips")
    func roundTrip() {
        let url = DeepLink.word("good_morning")
        #expect(url.absoluteString == "alwaysonlingo://word/good_morning")
        #expect(DeepLink.conceptID(from: url) == "good_morning")
    }

    @Test("other links are ignored")
    func otherLinks() {
        #expect(DeepLink.conceptID(from: URL(string: "https://example.com/word/water")!) == nil)
        #expect(DeepLink.conceptID(from: URL(string: "alwaysonlingo://settings")!) == nil)
        #expect(DeepLink.conceptID(from: URL(string: "alwaysonlingo://word/")!) == nil)
    }

    @Test("related concepts share the category and exclude the concept itself")
    func related() throws {
        let store = try ContentStore.bundled()
        let bread = try #require(store.concept(id: "bread"))
        let related = store.related(to: bread)
        #expect(!related.isEmpty)
        #expect(related.allSatisfy { $0.category == bread.category && $0.id != bread.id })
    }
}
