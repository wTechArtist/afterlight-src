import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: { port: 8086, strictPort: true },
  preview: { port: 8086, strictPort: true },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 2048,
  },
});
