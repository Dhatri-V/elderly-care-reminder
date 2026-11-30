import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    // Send /api/* to the FastAPI backend, so no CORS setup is needed.
    // API_PORT lets the backend run elsewhere if 8000 is taken.
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${process.env.API_PORT ?? 8000}`,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
