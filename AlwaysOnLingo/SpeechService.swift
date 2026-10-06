import AVFoundation
import LingoCore

/// Reads words aloud with the built in iOS voices. Works offline.
/// Stays silent when no voice exists for a language, rather than reading with a wrong accent.
final class SpeechService {
    static let shared = SpeechService()

    private let synthesizer = AVSpeechSynthesizer()

    private init() {}

    func speak(_ text: String, language: Language) {
        guard let voice = AVSpeechSynthesisVoice(language: language.speechLocale) else { return }

        // Play even when the ring switch is on silent, and lower other audio while speaking.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
        try? AVAudioSession.sharedInstance().setActive(true)

        synthesizer.stopSpeaking(at: .immediate)
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = voice
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate * 0.85
        synthesizer.speak(utterance)
    }
}
