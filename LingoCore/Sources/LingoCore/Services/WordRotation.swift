import Foundation

/// Clock based rotation: time is split into fixed slots on the epoch clock,
/// and each slot maps to one item. A pure function of the date, so no state
/// needs to be stored or shared between the app and its extensions.
public struct WordRotation: Sendable {
    public let slotLength: TimeInterval

    public init(slotLength: TimeInterval) {
        precondition(slotLength > 0)
        self.slotLength = slotLength
    }

    /// Default when the user has not chosen an interval.
    public static let standard = WordRotation(slotLength: 20 * 60)

    /// Intervals the user can choose from, in seconds. 5 seconds is for testing.
    public static let intervalChoices: [TimeInterval] = [5, 60, 5 * 60, 10 * 60, 20 * 60, 30 * 60, 60 * 60]

    public func slotNumber(for date: Date) -> Int {
        Int(floor(date.timeIntervalSince1970 / slotLength))
    }

    public func slotStart(for date: Date) -> Date {
        Date(timeIntervalSince1970: Double(slotNumber(for: date)) * slotLength)
    }

    /// Index into a list of `count` items for the slot containing `date`.
    public func index(for date: Date, count: Int) -> Int {
        precondition(count > 0)
        let remainder = slotNumber(for: date) % count
        return remainder >= 0 ? remainder : remainder + count
    }

    /// Start dates of `count` consecutive slots, beginning with the slot containing `date`.
    public func upcomingSlots(from date: Date, count: Int) -> [Date] {
        let first = slotStart(for: date)
        return (0..<count).map { first.addingTimeInterval(Double($0) * slotLength) }
    }
}
