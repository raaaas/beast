import UIKit

/// Unloads the model on the system memory warning and tells JS via llm.unloaded.
final class MemoryGuard {
    private var observer: NSObjectProtocol?
    private let onWarning: () -> Void

    init(onWarning: @escaping () -> Void) {
        self.onWarning = onWarning
        observer = NotificationCenter.default.addObserver(
            forName: UIApplication.didReceiveMemoryWarningNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.onWarning()
        }
    }

    func stop() {
        if let observer {
            NotificationCenter.default.removeObserver(observer)
            self.observer = nil
        }
    }

    deinit {
        stop()
    }
}
