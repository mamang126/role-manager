import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The server listens on PORT (default 3000), same variable as apps/server.
const serverPort = Number(process.env.PORT ?? 3000);
const target = `http://localhost:${serverPort}`;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    // Listen on the LAN too, so a tablet or TV can open the lab pages (dev only).
    host: true,
    proxy: {
      "/api": { target },
      "/ws": { target, ws: true },
    },
  },
});
