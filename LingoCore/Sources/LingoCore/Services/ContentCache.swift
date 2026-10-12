import Foundation

/// The newest content downloaded from the CDN, kept in the App Group container
/// so the app and the widget extension read the same file.
public struct ContentCache: Sendable {
    public let directory: URL

    public init(directory: URL) {
        self.directory = directory
    }

    /// The shared cache in the App Group. Nil when the App Group is unavailable.
    public static var shared: ContentCache? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: SharedSettings.appGroupID)
            .map { ContentCache(directory: $0.appendingPathComponent("Content", isDirectory: true)) }
    }

    public var fileURL: URL {
        directory.appendingPathComponent("concepts.json")
    }

    /// The cached content, or nil when there is none or it cannot be read.
    public func load() -> ContentStore? {
        guard let data = try? Data(contentsOf: fileURL) else { return nil }
        return try? ContentStore(data: data)
    }

    /// Replaces the cached file in one step, so a reader never sees a half written file.
    public func save(_ data: Data) throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try data.write(to: fileURL, options: .atomic)
    }

    public func clear() {
        try? FileManager.default.removeItem(at: fileURL)
    }
}
