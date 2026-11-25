import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" — чтобы собранный интерфейс открывался из файла внутри Electron
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true, target: "es2022" },
  server: { port: 5173 },
});
