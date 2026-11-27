import SwiftUI

struct ContentView: View {
    /// The bundled web build is served by BeastSchemeHandler, never file://.
    private var entryURL: URL? {
        URL(string: "beast://app/index.html")
    }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let entryURL {
                WebConsole(entryURL: entryURL)
            } else {
                VStack(spacing: 12) {
                    Text("BEAST")
                        .font(.system(size: 28, weight: .bold, design: .monospaced))
                    Text("Could not construct beast://app/index.html")
                        .font(.system(size: 12, design: .monospaced))
                        .foregroundStyle(.secondary)
                }
            }
        }
    }
}
