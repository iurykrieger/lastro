import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The app's own pages, for when there is no review server to show.
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { port: 5177 },
  build: { target: "es2022" },
});
