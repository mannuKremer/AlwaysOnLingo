import Foundation

/// Links that open the app on a specific word, used by the Word Widget and the Lock Screen Card.
/// Format: alwaysonlingo://word/<concept id>
public enum DeepLink {
    /// The URL scheme of the running variant, so a Dev widget opens the Dev app.
    /// Set per build configuration through `LingoURLScheme` in Info.plist; tests fall back to the production scheme.
    public static let scheme: String =
        Bundle.main.object(forInfoDictionaryKey: "LingoURLScheme") as? String ?? "alwaysonlingo"

    public static func word(_ conceptID: String) -> URL {
        var components = URLComponents()
        components.scheme = scheme
        components.host = "word"
        components.path = "/" + conceptID
        return components.url!
    }

    /// The concept id in a word link, or nil for any other URL.
    public static func conceptID(from url: URL) -> String? {
        guard url.scheme == scheme, url.host == "word" else { return nil }
        let id = url.pathComponents.dropFirst().first
        return id?.isEmpty == false ? id : nil
    }
}
