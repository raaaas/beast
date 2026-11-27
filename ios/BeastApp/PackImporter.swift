import Foundation
import UIKit
import UniformTypeIdentifiers
import ZIPFoundation

/// UIDocumentPicker + ZIPFoundation import into Documents/packs/<packId>.
final class PackImporter: NSObject, UIDocumentPickerDelegate {
    enum ImportError: LocalizedError {
        case cancelled
        case missingDocuments
        case missingManifest
        case badFilename

        var errorDescription: String? {
            switch self {
            case .cancelled: return "Import cancelled"
            case .missingDocuments: return "Documents directory unavailable"
            case .missingManifest: return "pack.json is missing from the archive"
            case .badFilename: return "Invalid pack filename"
            }
        }
    }

    private let workQueue: DispatchQueue
    private var completion: ((Result<String, Error>) -> Void)?
    private var picker: UIDocumentPickerViewController?

    init(workQueue: DispatchQueue) {
        self.workQueue = workQueue
    }

    func present(from presenter: UIViewController, completion: @escaping (Result<String, Error>) -> Void) {
        self.completion = completion
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.zip])
        picker.delegate = self
        picker.allowsMultipleSelection = false
        self.picker = picker
        presenter.present(picker, animated: true)
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let url = urls.first else {
            finish(.failure(ImportError.cancelled))
            return
        }
        controller.dismiss(animated: true)
        workQueue.async { [weak self] in
            self?.importArchive(at: url)
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finish(.failure(ImportError.cancelled))
    }

    private func importArchive(at url: URL) {
        let accessed = url.startAccessingSecurityScopedResource()
        defer { if accessed { url.stopAccessingSecurityScopedResource() } }
        let fileManager = FileManager.default
        let temporary = fileManager.temporaryDirectory
            .appendingPathComponent("beast-import-\(UUID().uuidString).zip")
        do {
            guard
                let documents = fileManager.urls(
                    for: .documentDirectory,
                    in: .userDomainMask
                ).first
            else { throw ImportError.missingDocuments }
            try? fileManager.removeItem(at: temporary)
            try fileManager.copyItem(at: url, to: temporary)
            defer { try? fileManager.removeItem(at: temporary) }

            let stem = url.deletingPathExtension().lastPathComponent
            let slug = stem.replacingOccurrences(
                of: "[^A-Za-z0-9._-]",
                with: "-",
                options: .regularExpression
            )
            guard !slug.isEmpty else { throw ImportError.badFilename }
            let packID = "\(slug)-\(UUID().uuidString.prefix(8))"
            let packs = documents.appendingPathComponent("packs", isDirectory: true)
            let destination = packs.appendingPathComponent(packID, isDirectory: true)
            try? fileManager.removeItem(at: destination)
            try fileManager.createDirectory(at: destination, withIntermediateDirectories: true)
            try fileManager.unzipItem(at: temporary, to: destination, symlinksValidWithin: destination)
            guard fileManager.fileExists(atPath: destination.appendingPathComponent("pack.json").path) else {
                try? fileManager.removeItem(at: destination)
                throw ImportError.missingManifest
            }
            finish(.success(packID))
        } catch {
            finish(.failure(error))
        }
    }

    private func finish(_ result: Result<String, Error>) {
        let callback = completion
        completion = nil
        picker = nil
        DispatchQueue.main.async {
            callback?(result)
        }
    }
}
