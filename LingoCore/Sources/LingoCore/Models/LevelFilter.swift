import Foundation

/// Which difficulty of words to show. Each level shows only its own words; `all` shows everything.
public enum LevelFilter: Int, CaseIterable, Codable, Sendable, Identifiable {
    case all = 0
    case basic = 1
    case intermediate = 2
    case advanced = 3

    public var id: Int { rawValue }

    public var title: String {
        switch self {
        case .all: return "All"
        case .basic: return "Basic"
        case .intermediate: return "Intermediate"
        case .advanced: return "Advanced"
        }
    }

    public func includes(_ concept: Concept) -> Bool {
        self == .all || concept.level == rawValue
    }
}
