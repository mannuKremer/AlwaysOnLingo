import Foundation
import WidgetKit
import LingoCore

/// Brings the list the user put on the Lock Screen on the site to the phone: asks the service when the
/// app opens and in background refresh, keeps it in the App Group, and moves every surface to it.
enum LockScreenListSync {
    enum Failure: LocalizedError {
        case server(status: Int)

        var errorDescription: String? {
            switch self {
            case .server(let status):
                return "The service answered \(status)."
            }
        }
    }

    /// Downloads the list on the Lock Screen, or forgets it when there is none or nobody is signed in.
    /// Without a connection the stored list stays. Returns the list now in use.
    @discardableResult
    static func run() async throws -> LockScreenList? {
        guard let cache = LockScreenListCache.shared else { return nil }
        guard let baseURL = PacksClient.baseURL, let token = await Account.shared.accessToken() else {
            try apply(nil, to: cache)
            return nil
        }
        var request = URLRequest(url: baseURL.appendingPathComponent("lists/lock-screen"))
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.timeoutInterval = 20
        let (data, response) = try await URLSession.shared.data(for: request)
        switch (response as? HTTPURLResponse)?.statusCode ?? 0 {
        case 200:
            let list = try JSONDecoder().decode(LockScreenList.self, from: data)
            try apply(list, to: cache)
            return list
        case 204:
            try apply(nil, to: cache)
            return nil
        case let status:
            // 401 or 403: this account may not see lists, so the phone goes back to the catalog.
            if status == 401 || status == 403 { try apply(nil, to: cache) }
            throw Failure.server(status: status)
        }
    }

    private static func apply(_ list: LockScreenList?, to cache: LockScreenListCache) throws {
        guard try cache.store(list) else { return }
        WidgetCenter.shared.reloadAllTimelines()
        Task { await LockScreenCardController.refresh() }
    }
}
