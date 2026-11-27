import AVFAudio
import Foundation

/// Owns the single AVAudioSession. Playback is the default; the recorder
/// briefly switches to .playAndRecord and restores playback afterwards.
final class AudioSessionController {
    static let shared = AudioSessionController()

    private(set) var routeName: String = "unknown"
    private var routeObserver: NSObjectProtocol?

    private init() {}

    func activate() {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(
                .playback,
                mode: .default,
                options: [.mixWithOthers, .allowBluetoothA2DP]
            )
            // 5 ms is the smallest practical buffer for club-latency work.
            try? session.setPreferredIOBufferDuration(0.005)
            try session.setActive(true)
        } catch {
            log("audio session activation failed", error)
        }
        updateRoute()
        if routeObserver == nil {
            routeObserver = NotificationCenter.default.addObserver(
                forName: AVAudioSession.routeChangeNotification,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                self?.updateRoute()
            }
        }
    }

    func deactivate() {
        let session = AVAudioSession.sharedInstance()
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
        if let routeObserver {
            NotificationCenter.default.removeObserver(routeObserver)
            self.routeObserver = nil
        }
    }

    func prepareForRecording() throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(
            .playAndRecord,
            mode: .default,
            options: [.defaultToSpeaker, .allowBluetoothA2DP]
        )
        try session.setActive(true)
    }

    func restorePlayback() {
        activate()
    }

    private func updateRoute() {
        routeName = AVAudioSession.sharedInstance().currentRoute.outputs.first?.portName ?? "none"
    }

    private func log(_ message: String, _ error: Error) {
        print("[BEAST audio] \(message): \(error.localizedDescription)")
    }
}
