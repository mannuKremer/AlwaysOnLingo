import Foundation
import LingoCore

/// Talks to the packs service (`services/packs`): text in, suggested words out.
/// The address comes from the build configuration (Info.plist key `LingoPacksURL`): Lingo Dev uses the
/// Mac on the local network, production uses the service on Cloud Run.
/// The API key (Info.plist key `LingoPacksKey`) is empty in the repository; Xcode Cloud fills it in
/// at build time from a secret (see `ci_scripts/ci_pre_xcodebuild.sh`).
struct PacksClient {
    struct Request: Encodable {
        let text: String
        let target: String
        let helper: String
        let level: Int?
        let count: Int
    }

    struct Word: Decodable, Identifiable, Hashable {
        let word: String
        let translation: String
        let transliteration: String?
        let level: Int
        let reason: String
        let conceptId: String?
        let verified: Bool

        var id: String { conceptId ?? "generated:\(word)" }
    }

    struct Response: Decodable {
        let words: [Word]
        let fromCatalog: Int
        let generated: Int
        let model: String
    }

    enum Failure: LocalizedError {
        case notConfigured
        case server(status: Int, detail: String)

        var errorDescription: String? {
            switch self {
            case .notConfigured:
                return "The packs service is not available in this build yet."
            case .server(let status, let detail):
                return "The service answered \(status): \(detail)"
            }
        }
    }

    /// Nil when the build has no service address; the Create tab is hidden then.
    static let baseURL: URL? = {
        guard let value = Bundle.main.object(forInfoDictionaryKey: "LingoPacksURL") as? String,
              !value.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
        return URL(string: value)
    }()

    /// Sent as `X-API-Key` when present. A local service without a key does not need it.
    static let apiKey: String? = {
        guard let value = Bundle.main.object(forInfoDictionaryKey: "LingoPacksKey") as? String,
              !value.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
        return value
    }()

    func suggest(text: String, track: Track, level: LevelFilter, count: Int = 20) async throws -> Response {
        guard let baseURL = Self.baseURL else { throw Failure.notConfigured }
        var request = URLRequest(url: baseURL.appendingPathComponent("suggest"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let apiKey = Self.apiKey {
            request.setValue(apiKey, forHTTPHeaderField: "X-API-Key")
        }
        // Generating words can take a while on a busy model.
        request.timeoutInterval = 90
        let body = Request(
            text: text,
            target: track.target.rawValue,
            helper: track.helper.rawValue,
            level: level == .all ? nil : level.rawValue,
            count: count
        )
        request.httpBody = try JSONEncoder().encode(body)

        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else {
            let detail = (try? JSONDecoder().decode([String: String].self, from: data))?["detail"]
                ?? String(data: data, encoding: .utf8) ?? ""
            throw Failure.server(status: status, detail: detail)
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(Response.self, from: data)
    }
}
