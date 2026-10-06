import Foundation

/// Links that open the app on a specific word, used by the Word Widget and the Lock Screen Card.
/// Format: alwaysonlingo://word/<concept id>
public enum DeepLink {
    public static let scheme = "alwaysonlingo"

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
