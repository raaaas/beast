import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import type { AiState } from "../src/ai/controller";
import { ModelPanel } from "../src/ui/ai/ModelPanel";
import type { AiModelSettings } from "../src/ui/ai/modelSettings";

afterEach(() => {
  cleanup();
  delete window.webkit;
  delete window.__beast;
});

const settings: AiModelSettings = {
  provider: "mock",
  baseUrl: "",
  model: "",
  apiKey: "",
};

const state: AiState = {
  proposals: [],
  undoCount: 0,
  busy: false,
  autoRunning: false,
  skipped: 0,
  accepted: 0,
  lastError: null,
};

function renderPanel() {
  render(
    <ModelPanel
      settings={settings}
      info={{ name: "Mock", ready: true }}
      state={state}
      onChange={() => {}}
      onUndo={() => {}}
    />,
  );
}

describe("native model picker", () => {
  it("hides NATIVE in the browser", () => {
    renderPanel();
    expect(screen.queryByRole("button", { name: "NATIVE" })).toBeNull();
  });

  it("shows NATIVE when the WKWebView bridge exists", () => {
    window.webkit = {
      messageHandlers: { beast: { postMessage: () => {} } },
    };
    renderPanel();
    expect(screen.getByRole("button", { name: "NATIVE" })).toBeTruthy();
  });
});
