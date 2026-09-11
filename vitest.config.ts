import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    clearMocks: true,
    env: {
      TMBD_BASE_URL: "https://api.themoviedb.org/3",
      TMBD_IMAGE_BASE_URL: "https://image.tmdb.org/t/p",
      TMDB_API_KEY: "test-key",
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
});
