import CryptoKit
import Foundation

/// Points to the latest published content. Written by the content pipeline next to the content files.
public struct ContentManifest: Codable, Sendable, Equatable {
    public let version: Int
    public let path: String
    public let sha256: String
    public let conceptCount: Int
    public let publishedAt: String?

    public init(version: Int, path: String, sha256: String, conceptCount: Int, publishedAt: String? = nil) {
        self.version = version
        self.path = path
        self.sha256 = sha256
        self.conceptCount = conceptCount
        self.publishedAt = publishedAt
    }
}

public enum ContentSyncResult: Equatable, Sendable {
    case upToDate(version: Int)
    case updated(from: Int, to: Int)
}

public enum ContentSyncError: Error, Equatable, LocalizedError {
    case noAppGroup
    case badResponse(status: Int)
    case invalidPath
    case checksumMismatch
    case versionMismatch
    case noConcepts

    public var errorDescription: String? {
        switch self {
        case .noAppGroup: return "App Group unavailable, new words cannot be stored."
        case .badResponse(let status): return "The server answered \(status)."
        case .invalidPath: return "The manifest points to an unexpected file."
        case .checksumMismatch: return "The download was damaged. The current words are kept."
        case .versionMismatch: return "The downloaded file does not match the manifest."
        case .noConcepts: return "The downloaded file has no words."
        }
    }
}

/// Downloads newer content from the CDN.
///
/// 1. Reads manifest.json, a tiny file with the latest version (cached by the CDN for 60 seconds).
/// 2. When it is newer than the content in use, downloads that version's file (immutable, cached for a year).
/// 3. Verifies the checksum, the version and that it decodes, and only then saves it to the cache.
/// Any failure leaves the current content untouched; the bundled file is always the fallback.
public enum ContentSync {
    /// The public content bucket. Public on purpose: no key is needed to read it.
    public static let baseURL = URL(string: "https://cvmelcofukynpefksgom.supabase.co/storage/v1/object/public/content/")!

    public typealias Fetch = @Sendable (URL) async throws -> Data

    private static let lastCheckKey = "content.lastCheck"

    /// When the app last asked the CDN for new content.
    public static var lastCheck: Date? {
        SharedSettings.defaults.object(forKey: lastCheckKey) as? Date
    }

    /// Checks for newer content, saves it to the shared cache and reloads `ContentStore.shared`.
    /// Only the app calls this; the widget only reads the cache.
    @discardableResult
    public static func update() async throws -> ContentSyncResult {
        guard let cache = ContentCache.shared else { throw ContentSyncError.noAppGroup }
        let result = try await run(currentVersion: ContentStore.shared.version, cache: cache)
        SharedSettings.defaults.set(Date(), forKey: lastCheckKey)
        if case .updated = result {
            ContentStore.reload()
        }
        return result
    }

    /// The sync itself, with the cache and the network injectable for tests.
    public static func run(
        currentVersion: Int,
        cache: ContentCache,
        baseURL: URL = baseURL,
        fetch: Fetch = network
    ) async throws -> ContentSyncResult {
        let manifestData = try await fetch(baseURL.appendingPathComponent("manifest.json"))
        let manifest = try JSONDecoder().decode(ContentManifest.self, from: manifestData)
        guard manifest.version > currentVersion else {
            return .upToDate(version: currentVersion)
        }
        guard isSafePath(manifest.path) else { throw ContentSyncError.invalidPath }

        let data = try await fetch(baseURL.appendingPathComponent(manifest.path))
        _ = try verify(data, against: manifest)
        try cache.save(data)
        return .updated(from: currentVersion, to: manifest.version)
    }

    /// Accepts the file only if it is exactly what the manifest describes.
    public static func verify(_ data: Data, against manifest: ContentManifest) throws -> ContentStore {
        guard sha256(data) == manifest.sha256.lowercased() else { throw ContentSyncError.checksumMismatch }
        let store = try ContentStore(data: data)
        guard store.version == manifest.version else { throw ContentSyncError.versionMismatch }
        guard !store.concepts.isEmpty else { throw ContentSyncError.noConcepts }
        return store
    }

    static func sha256(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    /// Only files the pipeline writes, never a path that could leave the content folder.
    static func isSafePath(_ path: String) -> Bool {
        path.range(of: #"^concepts/v[0-9]+\.json$"#, options: .regularExpression) != nil
    }

    /// Plain HTTPS download that skips the local URL cache; the CDN does the caching.
    public static let network: Fetch = { url in
        var request = URLRequest(url: url)
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.timeoutInterval = 20
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else { throw ContentSyncError.badResponse(status: status) }
        return data
    }
}
