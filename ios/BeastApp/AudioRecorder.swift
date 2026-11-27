import AVFAudio
import Foundation

/// Minimal AAC recorder for the bridge's rec.start / rec.stop messages.
/// AVAudioApplication.requestRecordPermission is the iOS 17 API:
/// https://developer.apple.com/documentation/avfaudio/avaudioapplication/requestrecordpermission(completionhandler:)
final class AudioRecorder {
    enum RecorderError: LocalizedError {
        case permissionDenied
        case couldNotStart
        case missingDocuments

        var errorDescription: String? {
            switch self {
            case .permissionDenied: return "Microphone permission denied"
            case .couldNotStart: return "Could not start the recorder"
            case .missingDocuments: return "Documents directory unavailable"
            }
        }
    }

    private var recorder: AVAudioRecorder?
    private var currentURL: URL?

    // UNVERIFIED — Apple docs JSON confirms (Bool) -> Void; compiler check on first build.
    func start() async throws -> URL {
        let granted = await withCheckedContinuation { continuation in
            AVAudioApplication.requestRecordPermission { allowed in
                continuation.resume(returning: allowed)
            }
        }
        guard granted else { throw RecorderError.permissionDenied }
        guard
            let documents = FileManager.default.urls(
                for: .documentDirectory,
                in: .userDomainMask
            ).first
        else { throw RecorderError.missingDocuments }

        let folder = documents.appendingPathComponent("recordings", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let url = folder.appendingPathComponent("beast-\(Int(Date().timeIntervalSince1970)).m4a")

        try AudioSessionController.shared.prepareForRecording()
        let settings: [String: Any] = [
            AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
            AVSampleRateKey: 48_000,
            AVNumberOfChannelsKey: 2,
            AVEncoderBitRateKey: 128_000,
            AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue,
        ]
        let recorder = try AVAudioRecorder(url: url, settings: settings)
        guard recorder.record() else { throw RecorderError.couldNotStart }
        self.recorder = recorder
        self.currentURL = url
        return url
    }

    func stop() -> URL? {
        recorder?.stop()
        recorder = nil
        AudioSessionController.shared.restorePlayback()
        defer { currentURL = nil }
        return currentURL
    }
}
