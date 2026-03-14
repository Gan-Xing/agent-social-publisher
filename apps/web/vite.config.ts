import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const apiProxyTargets = [
  "/healthz",
  "/platforms",
  "/accounts",
  "/readiness-plan",
  "/preflight",
  "/account-evidence",
  "/media",
  "/ideas",
  "/drafts",
  "/jobs",
  "/auth"
];

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: Object.fromEntries(
      apiProxyTargets.map((path) => [
        path,
        {
          target: "http://127.0.0.1:8787",
          changeOrigin: false
        }
      ])
    )
  }
});
