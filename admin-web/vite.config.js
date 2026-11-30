import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3012,        // same port the CRA app used
    open: true,
  },
  preview: {
    port: 3012,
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
