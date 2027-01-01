import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    // In dev the client talks to the game server through Vite, so no CORS setup is needed.
    proxy: { "/socket.io": { target: process.env.SIGNAL_LOST_SERVER ?? "http://localhost:3001", ws: true } },
  },
});
