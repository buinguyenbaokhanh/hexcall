import { cpSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import sirv from "sirv";

const data = fileURLToPath(new URL("../data/", import.meta.url));

export default defineConfig(({ mode }) => {
  const snapshot = mode === "snapshot";
  return {
    base: process.env.VITE_BASE || "/",
    // Cache React separately so Advisor updates only reload application code.
    build: {
      rollupOptions: { output: { manualChunks: { react: ["react", "react-dom"] } } },
    },
    plugins: [
      react(),
      snapshot && {
        name: "hexcall-snapshot",
        configureServer(server) {
          server.middlewares.use(server.config.base + "data", sirv(data, { dev: true }));
        },
        writeBundle(options) {
          cpSync(data, resolve(options.dir, "data"), { recursive: true });
        },
      },
    ],
    define: snapshot ? { "import.meta.env.VITE_STATIC_MODE": JSON.stringify("true") } : {},
    server: {
      port: 5173,
      proxy: snapshot ? undefined : {
        "/api": { target: "http://127.0.0.1:8787", changeOrigin: true },
      },
    },
  };
});
