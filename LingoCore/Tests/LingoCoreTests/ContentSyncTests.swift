import Foundation
import Testing
@testable import LingoCore

@Suite("ContentSync")
struct ContentSyncTests {
    let cache = ContentCache(directory: FileManager.default.temporaryDirectory
        .appendingPathComponent("ContentSyncTests-\(UUID().uuidString)", isDirectory: true))
    let base = URL(string: "https://cdn.example.com/content/")!

    /// A small but valid content file with the given version.
    private func contentData(version: Int, concepts: Int = 2) throws -> Data {
        let languages = [
            Language(code: "en", nativeName: "English", englishName: "English", isRightToLeft: false, speechLocale: "en-US"),
            Language(code: "ru", nativeName: "Русский", englishName: "Russian", isRightToLeft: false, speechLocale: "ru-RU"),
        ]
        let list = (0..<concepts).map { index in
            Concept(id: "word\(index)", rank: index + 1, level: 1, category: "basics",
                    forms: ["en": Form(text: "en\(index)"), "ru": Form(text: "ru\(index)")])
        }
        return try JSONEncoder().encode(Content(version: version, languages: languages, concepts: list))
    }

    private func manifest(for data: Data, version: Int, sha256: String? = nil, path: String? = nil) -> ContentManifest {
        ContentManifest(
            version: version,
            path: path ?? "concepts/v\(version).json",
            sha256: sha256 ?? ContentSync.sha256(data),
            conceptCount: 2
        )
    }

    /// A fake CDN serving fixed files by path.
    private func server(_ files: [String: Data]) -> ContentSync.Fetch {
        let base = base.absoluteString
        return { url in
            let path = String(url.absoluteString.dropFirst(base.count))
            guard let data = files[path] else { throw ContentSyncError.badResponse(status: 404) }
            return data
        }
    }

    @Test("nothing is downloaded when the content is up to date")
    func upToDate() async throws {
        let data = try contentData(version: 2)
        let files = ["manifest.json": try JSONEncoder().encode(manifest(for: data, version: 2))]
        let result = try await ContentSync.run(currentVersion: 2, cache: cache, baseURL: base, fetch: server(files))
        #expect(result == .upToDate(version: 2))
        #expect(cache.load() == nil)
    }

    @Test("a newer version is downloaded and cached")
    func updates() async throws {
        defer { cache.clear() }
        let data = try contentData(version: 3)
        let files = [
            "manifest.json": try JSONEncoder().encode(manifest(for: data, version: 3)),
            "concepts/v3.json": data,
        ]
        let result = try await ContentSync.run(currentVersion: 2, cache: cache, baseURL: base, fetch: server(files))
        #expect(result == .updated(from: 2, to: 3))
        #expect(cache.load()?.version == 3)
    }

    @Test("a damaged download is rejected and nothing is cached")
    func checksum() async throws {
        let data = try contentData(version: 3)
        let files = [
            "manifest.json": try JSONEncoder().encode(manifest(for: data, version: 3, sha256: String(repeating: "0", count: 64))),
            "concepts/v3.json": data,
        ]
        await #expect(throws: ContentSyncError.checksumMismatch) {
            try await ContentSync.run(currentVersion: 2, cache: cache, baseURL: base, fetch: server(files))
        }
        #expect(cache.load() == nil)
    }

    @Test("a file whose version differs from the manifest is rejected")
    func versionMismatch() throws {
        let data = try contentData(version: 4)
        #expect(throws: ContentSyncError.versionMismatch) {
            try ContentSync.verify(data, against: manifest(for: data, version: 3))
        }
    }

    @Test("a file without words is rejected")
    func empty() throws {
        let data = try contentData(version: 3, concepts: 0)
        #expect(throws: ContentSyncError.noConcepts) {
            try ContentSync.verify(data, against: manifest(for: data, version: 3))
        }
    }

    @Test("only pipeline paths are accepted")
    func paths() {
        #expect(ContentSync.isSafePath("concepts/v12.json"))
        #expect(!ContentSync.isSafePath("../secret.json"))
        #expect(!ContentSync.isSafePath("concepts/v1.json/../../x"))
        #expect(!ContentSync.isSafePath("https://evil.example.com/concepts/v1.json"))
    }

    @Test("the newer of bundled and cached content is used")
    func newerWins() throws {
        let bundled = try ContentStore(data: contentData(version: 5))
        let older = try ContentStore(data: contentData(version: 4))
        let newer = try ContentStore(data: contentData(version: 6))
        #expect(ContentStore.best(bundled: bundled, cached: nil).version == 5)
        #expect(ContentStore.best(bundled: bundled, cached: older).version == 5)
        #expect(ContentStore.best(bundled: bundled, cached: newer).version == 6)
    }
}
