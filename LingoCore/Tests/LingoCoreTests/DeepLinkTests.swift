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

    @Test("category page contains the concept and only its category")
    func categoryPage() throws {
        let store = try ContentStore.bundled()
        let bread = try #require(store.concept(id: "bread"))
        let page = try #require(store.categoryPage(of: bread))
        #expect(page.concepts.contains { $0.id == bread.id })
        #expect(page.concepts.allSatisfy { $0.category == bread.category })
        #expect(page.concepts.count <= 10)
    }

    @Test("every word on a page gets the same page")
    func pageIsStable() throws {
        let store = try ContentStore.bundled()
        let bread = try #require(store.concept(id: "bread"))
        let page = try #require(store.categoryPage(of: bread))
        for other in page.concepts {
            let otherPage = try #require(store.categoryPage(of: other))
            #expect(otherPage.concepts.map(\.id) == page.concepts.map(\.id))
        }
    }

    @Test("pages chain through the whole category")
    func pagesChain() throws {
        let store = try ContentStore.bundled()
        let first = try #require(store.concepts.first { $0.category == "advanced" })
        var page = try #require(store.categoryPage(of: first))
        #expect(page.previous == nil)
        var seen = page.concepts.count
        while let next = page.next {
            page = try #require(store.categoryPage(of: next))
            seen += page.concepts.count
        }
        #expect(seen == page.total)
        #expect(page.total == store.concepts.filter { $0.category == "advanced" }.count)
    }
}
