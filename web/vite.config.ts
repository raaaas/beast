/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [preact(), tailwindcss()],
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
    hmr: false,
    ws: false,
  },
  resolve: {
    // @kabelsalat/web ships an ESM build ("module") and an IIFE file as "main".
    // Vite's SSR resolver would take "main"; force the ESM entry everywhere.
    mainFields: ["module", "main"],
  },
  ssr: { resolve: { mainFields: ["module", "main"] } },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["tests/**/*.test.{ts,tsx}", "src/launchpad/__tests__/**/*.test.ts"],
    server: {
      deps: {
        // Strudel ships ESM + an IIFE "main"; Node would pick the IIFE.
        inline: [/@strudel\//, /@kabelsalat\//, /superdough/],
      },
    },
  },
});
