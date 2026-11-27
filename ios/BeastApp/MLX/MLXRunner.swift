import Foundation
import HuggingFace
import MLX
import MLXHuggingFace
import MLXLLM
import MLXLMCommon
import Tokenizers

/// MLX Swift runner for the bridge. All model and generation access is
/// MainActor-serialized by the bridge; one model container lives at a time.
@MainActor
final class MLXRunner {
    static let defaultModelID = "LiquidAI/LFM3-1.7B-MLX-4bit"
    static let fallbackModelID = "LiquidAI/LFM2.5-2.6B-MLX"

    private var container: ModelContainer?
    private var loadedModelID: String?
    private var loadTask: Task<Void, Error>?
    private var loadingModelID: String?
    private var generationTask: Task<Void, Never>?
    private var activeGenerationID: Int?

    /// Downloads on first use and caches the container for subsequent prompts.
    func load(modelID: String) async throws {
        let wanted = modelID.isEmpty ? Self.defaultModelID : modelID
        if loadedModelID == wanted, container != nil { return }
        if loadingModelID == wanted, let loadTask {
            try await loadTask.value
            return
        }

        unload()
        let configuration = Self.configuration(for: wanted)
        loadingModelID = wanted
        Memory.cacheLimit = 20 * 1024 * 1024
        // UNVERIFIED — macro expansion/package graph is source-verified but not compiled here.
        let task = Task { @MainActor [weak self] in
            let loaded = try await #huggingFaceLoadModelContainer(configuration: configuration)
            guard let self else { return }
            self.container = loaded
            self.loadedModelID = wanted
            self.loadingModelID = nil
            self.loadTask = nil
        }
        loadTask = task
        do {
            try await task.value
        } catch {
            loadingModelID = nil
            loadTask = nil
            Memory.clearCache()
            throw error
        }
    }

    func unload() {
        generationTask?.cancel()
        generationTask = nil
        activeGenerationID = nil
        loadTask?.cancel()
        loadTask = nil
        loadingModelID = nil
        container = nil
        loadedModelID = nil
        Memory.clearCache()
    }

    func generate(
        id: Int,
        system: String,
        user: String,
        maxTokens: Int,
        temperature: Double,
        stop: [String],
        onToken: @escaping (String) -> Void,
        onDone: @escaping () -> Void,
        onError: @escaping (String) -> Void
    ) {
        generationTask?.cancel()
        guard let container else {
            onError("MODEL NOT LOADED")
            return
        }
        activeGenerationID = id
        let parameters = GenerateParameters(
            maxTokens: max(1, maxTokens),
            temperature: Float(max(0, min(2, temperature)))
        )
        let session = ChatSession(
            container,
            instructions: system.isEmpty ? nil : system,
            generateParameters: parameters
        )
        let stops = stop.filter { !$0.isEmpty }

        generationTask = Task { [weak self] in
            do {
                var emitted = ""
                for try await chunk in session.streamResponse(to: user) {
                    if Task.isCancelled { break }
                    let next = emitted + chunk
                    if let stopString = stops.first(where: { next.contains($0) }),
                       let range = next.range(of: stopString) {
                        let prefix = String(next[..<range.lowerBound])
                        if prefix.count > emitted.count {
                            onToken(String(prefix.dropFirst(emitted.count)))
                        }
                        break
                    }
                    emitted = next
                    onToken(chunk)
                }
                if !Task.isCancelled { onDone() }
            } catch is CancellationError {
                // Normal llm.cancel path.
            } catch {
                onError(error.localizedDescription)
            }
            if self?.activeGenerationID == id {
                self?.activeGenerationID = nil
                self?.generationTask = nil
            }
        }
    }

    func cancel(id: Int) {
        guard activeGenerationID == id else { return }
        generationTask?.cancel()
        generationTask = nil
        activeGenerationID = nil
    }

    static func configuration(for modelID: String) -> ModelConfiguration {
        if modelID.contains("LFM3-1.7B") {
            return LLMRegistry.lfm3_1_7b_4bit
        }
        if modelID.contains("LFM2.5-2.6B") {
            return LLMRegistry.lfm25_2_6b_4bit
        }
        if modelID.contains("LFM2.5-1.2B") {
            return ModelConfiguration(id: "mlx-community/LFM2.5-1.2B-Instruct-4bit")
        }
        return ModelConfiguration(id: modelID)
    }
}
