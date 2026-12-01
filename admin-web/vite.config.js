import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
  },
  preview: {
    port: 5173,
  },
  build: {
    outDir: "build",   // keeps the existing Dockerfile (COPY /app/build) working
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        // keep big libraries in their own cacheable files
        manualChunks: {
          react: ["react", "react-dom", "react-router-dom"],
          ui: ["@mui/material", "@emotion/react", "@emotion/styled", "bootstrap"],
          charts: ["recharts"],
          xlsx: ["xlsx"],
        },
      },
    },
  },
});
