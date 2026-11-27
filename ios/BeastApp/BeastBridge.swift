import Foundation
import UIKit
import WebKit

/// Implements the SPEC §7 message table. WKScriptMessageHandler is called on
/// the main thread; every message is copied into a serial queue so model,
/// import and filesystem work never interleave.
final class BeastBridge: NSObject, WKScriptMessageHandler {
    private weak var webView: WKWebView?
    private let messageQueue = DispatchQueue(label: "com.beast.bridge", qos: .userInitiated)
    @MainActor private var runner: MLXRunner?
    @MainActor private var recorder: AudioRecorder?
    private var packImporter: PackImporter?

    func attach(webView: WKWebView) {
        self.webView = webView
    }

    func detach() {
        webView = nil
        Task { @MainActor in runner?.unload() }
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard message.name == "beast", let body = message.body as? [String: Any] else { return }
        messageQueue.async { [weak self] in
            self?.handle(body)
        }
    }

    func unloadModel() {
        Task { @MainActor in
            runner?.unload()
            emit(["type": "llm.unloaded"])
        }
    }

    private func handle(_ body: [String: Any]) {
        guard let type = body["type"] as? String, let id = intValue(body["id"]) else { return }
        switch type {
        case "llm.load":
            let model = body["model"] as? String ?? MLXRunner.defaultModelID
            Task { @MainActor in
                do {
                    let runner = self.runner ?? MLXRunner()
                    self.runner = runner
                    try await runner.load(modelID: model)
                    emit(["type": "llm.ready", "id": id, "model": model])
                } catch {
                    emit(["type": "llm.error", "id": id, "message": error.localizedDescription])
                }
            }

        case "llm.generate":
            generate(id: id, body: body)

        case "llm.cancel":
            let target = intValue(body["targetId"]) ?? id
            Task { @MainActor in runner?.cancel(id: target) }

        case "pack.import":
            presentPackPicker(id: id)

        case "fs.list":
            listFiles(id: id, directory: body["dir"] as? String ?? "packs")

        case "audio.route":
            emit(["type": "response", "id": id, "result": ["route": AudioSessionController.shared.routeName]])

        case "rec.start":
            startRecording(id: id)

        case "rec.stop":
            stopRecording(id: id)

        default:
            emit(["type": "error", "id": id, "message": "Unknown bridge message \(type)"])
        }
    }

    private func generate(id: Int, body: [String: Any]) {
        let system = body["system"] as? String ?? ""
        let user = body["user"] as? String ?? ""
        let maxTokens = intValue(body["maxTokens"]) ?? 220
        let temperature = doubleValue(body["temperature"]) ?? 0.7
        let stop = (body["stop"] as? [Any])?.compactMap { $0 as? String } ?? []
        Task { @MainActor in
            let runner = self.runner ?? MLXRunner()
            self.runner = runner
            runner.generate(
                id: id,
                system: system,
                user: user,
                maxTokens: maxTokens,
                temperature: temperature,
                stop: stop,
                onToken: { [weak self] text in
                    self?.emit(["type": "llm.token", "id": id, "text": text])
                },
                onDone: { [weak self] in
                    self?.emit(["type": "llm.done", "id": id])
                },
                onError: { [weak self] message in
                    self?.emit(["type": "llm.error", "id": id, "message": message])
                }
            )
        }
    }

    private func presentPackPicker(id: Int) {
        DispatchQueue.main.async { [weak self] in
            guard let self, let presenter = self.webView?.window?.rootViewController else {
                self?.emit(["type": "error", "id": id, "message": "No presenter for pack import"])
                return
            }
            let importer = PackImporter(workQueue: self.messageQueue)
            self.packImporter = importer
            importer.present(from: presenter) { [weak self] result in
                self?.packImporter = nil
                switch result {
                case .success(let packID):
                    self?.emit(["type": "pack.imported", "id": id, "packId": packID])
                case .failure(let error):
                    self?.emit(["type": "pack.error", "id": id, "message": error.localizedDescription])
                }
            }
        }
    }

    private func listFiles(id: Int, directory: String) {
        guard directory == "packs" || directory == "samples" else {
            emit(["type": "error", "id": id, "message": "Unknown directory"])
            return
        }
        guard
            let documents = FileManager.default.urls(
                for: .documentDirectory,
                in: .userDomainMask
            ).first
        else {
            emit(["type": "error", "id": id, "message": "Documents directory unavailable"])
            return
        }
        let folder = documents.appendingPathComponent(directory, isDirectory: true)
        do {
            let items = try FileManager.default.contentsOfDirectory(
                at: folder,
                includingPropertiesForKeys: [.isDirectoryKey],
                options: [.skipsHiddenFiles]
            )
            emit(["type": "response", "id": id, "result": items.map(\.lastPathComponent)])
        } catch {
            emit(["type": "response", "id": id, "result": []])
        }
    }

    private func startRecording(id: Int) {
        Task { @MainActor in
            do {
                let recorder = self.recorder ?? AudioRecorder()
                self.recorder = recorder
                let url = try await recorder.start()
                emit(["type": "response", "id": id, "result": ["file": url.lastPathComponent]])
            } catch {
                emit(["type": "error", "id": id, "message": error.localizedDescription])
            }
        }
    }

    private func stopRecording(id: Int) {
        Task { @MainActor in
            let file = recorder?.stop()?.lastPathComponent ?? ""
            emit(["type": "response", "id": id, "result": ["file": file]])
        }
    }

    private func emit(_ payload: [String: Any]) {
        guard
            JSONSerialization.isValidJSONObject(payload),
            let data = try? JSONSerialization.data(withJSONObject: payload),
            let json = String(data: data, encoding: .utf8)
        else { return }
        let script = "window.__beast && window.__beast.emit(\(json));"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(script) { _, error in
                if let error {
                    print("[BEAST bridge] emit failed: \(error.localizedDescription)")
                }
            }
        }
    }

    private func intValue(_ value: Any?) -> Int? {
        if let number = value as? NSNumber { return number.intValue }
        if let integer = value as? Int { return integer }
        if let string = value as? String { return Int(string) }
        return nil
    }

    private func doubleValue(_ value: Any?) -> Double? {
        if let number = value as? NSNumber { return number.doubleValue }
        if let double = value as? Double { return double }
        if let string = value as? String { return Double(string) }
        return nil
    }
}
