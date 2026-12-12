import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { publicSite } from "./seo/vite-public.mjs";

// https://vitejs.dev/config/
export default defineConfig({
  appType: "mpa",
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [publicSite(), react()],
  build: {
    rollupOptions: {
      input: {
        app: path.resolve(__dirname, "app.html"),
        credit: path.resolve(__dirname, "seo/credit.ts"),
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
