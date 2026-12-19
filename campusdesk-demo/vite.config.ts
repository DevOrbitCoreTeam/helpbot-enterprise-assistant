/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/graphql": {
        target: process.env.VITE_DEV_API_PROXY || "http://127.0.0.1:4000",
        changeOrigin: true,
      },
      "/api": {
        target: process.env.VITE_DEV_API_PROXY || "http://127.0.0.1:4000",
        changeOrigin: true,
      },
      "/helpbot": {
        target: process.env.VITE_DEV_API_PROXY || "http://127.0.0.1:4000",
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
  },
});
