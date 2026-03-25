import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      "/crawl": "http://localhost:8080",
      "/healthz": "http://localhost:8080"
    }
  }
});
