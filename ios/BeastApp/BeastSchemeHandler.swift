import Foundation
import WebKit

/// Serves the bundled app under beast://app/ and user data under beast://data/.
/// Paths are decoded, standardized and checked against the root before reading.
final class BeastSchemeHandler: NSObject, WKURLSchemeHandler {
    private let fileManager = FileManager.default

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            fail(urlSchemeTask, .badURL)
            return
        }
        guard let root = root(for: url) else {
            fail(urlSchemeTask, .unsupportedURL)
            return
        }
        guard let relative = relativePath(from: url), !relative.contains("..") else {
            fail(urlSchemeTask, .fileReadInvalidFileName)
            return
        }

        let rootURL = root.standardizedFileURL.resolvingSymlinksInPath()
        var fileURL = rootURL.appendingPathComponent(relative).standardizedFileURL
        if fileManager.fileExists(atPath: fileURL.path, isDirectory: nil) {
            var isDirectory: ObjCBool = false
            _ = fileManager.fileExists(atPath: fileURL.path, isDirectory: &isDirectory)
            if isDirectory.boolValue {
                fileURL.appendPathComponent("index.html")
            }
        }
        let resolved = fileURL.resolvingSymlinksInPath()
        guard isInside(resolved, root: rootURL), fileManager.fileExists(atPath: resolved.path) else {
            fail(urlSchemeTask, .fileNoSuchFile)
            return
        }

        do {
            let data = try Data(contentsOf: resolved, options: .mappedIfSafe)
            let type = mimeType(for: resolved.pathExtension)
            let response = URLResponse(
                url: url,
                mimeType: type.mime,
                expectedContentLength: data.count,
                textEncodingName: type.encoding
            )
            urlSchemeTask.didReceive(response)
            urlSchemeTask.didReceive(data)
            urlSchemeTask.didFinish()
        } catch {
            fail(urlSchemeTask, .fileReadUnknown)
        }
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        // Data reads are short and synchronous; nothing to cancel.
    }

    private func root(for url: URL) -> URL? {
        switch url.host {
        case "app":
            return Bundle.main.resourceURL?.appendingPathComponent("web", isDirectory: true)
        case "data":
            return fileManager.urls(for: .documentDirectory, in: .userDomainMask).first
        default:
            return nil
        }
    }

    private func relativePath(from url: URL) -> String? {
        let decoded = url.path.removingPercentEncoding ?? url.path
        let trimmed = decoded.hasPrefix("/") ? String(decoded.dropFirst()) : decoded
        if trimmed.isEmpty { return url.host == "app" ? "index.html" : nil }
        return trimmed
    }

    private func isInside(_ candidate: URL, root: URL) -> Bool {
        candidate.path == root.path || candidate.path.hasPrefix(root.path + "/")
    }

    private func mimeType(for extensionName: String) -> (mime: String, encoding: String?) {
        switch extensionName.lowercased() {
        case "html", "htm": return ("text/html", "utf-8")
        case "js", "mjs": return ("text/javascript", "utf-8")
        case "css": return ("text/css", "utf-8")
        case "json", "map": return ("application/json", "utf-8")
        case "svg": return ("image/svg+xml", "utf-8")
        case "woff2": return ("font/woff2", nil)
        case "woff": return ("font/woff", nil)
        case "ttf": return ("font/ttf", nil)
        case "png": return ("image/png", nil)
        case "jpg", "jpeg": return ("image/jpeg", nil)
        case "wav": return ("audio/wav", nil)
        case "m4a": return ("audio/mp4", nil)
        case "wasm": return ("application/wasm", nil)
        default: return ("application/octet-stream", nil)
        }
    }

    private func fail(_ task: WKURLSchemeTask, _ code: URLError.Code) {
        task.didFailWithError(URLError(code))
    }
}
