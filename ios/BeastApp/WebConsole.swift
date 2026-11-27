import SwiftUI
import WebKit

struct WebConsole: UIViewRepresentable {
    let entryURL: URL

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        // UNVERIFIED — empty OptionSet assignment is doc-verified, compiler-check on first build.
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.allowsInlineMediaPlayback = true
        configuration.setURLSchemeHandler(BeastSchemeHandler(), forURLScheme: "beast")

        let bridge = BeastBridge()
        configuration.userContentController.add(bridge, name: "beast")

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        if #available(iOS 16.4, *) {
            webView.isInspectable = true
        }

        bridge.attach(webView: webView)
        context.coordinator.bridge = bridge
        context.coordinator.audio.activate()
        context.coordinator.memoryGuard = MemoryGuard { [weak bridge] in
            bridge?.unloadModel()
        }

        webView.load(URLRequest(url: entryURL))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    static func dismantleUIView(_ webView: WKWebView, coordinator: Coordinator) {
        webView.configuration.userContentController.removeScriptMessageHandler(forName: "beast")
        coordinator.bridge?.detach()
        coordinator.memoryGuard?.stop()
        coordinator.audio.deactivate()
    }

    final class Coordinator {
        var bridge: BeastBridge?
        let audio = AudioSessionController.shared
        var memoryGuard: MemoryGuard?
    }
}
