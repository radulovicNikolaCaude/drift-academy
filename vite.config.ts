import { defineConfig } from "vite";
import { driftServer } from "./server/api";

// driftServer: zajednički leaderboard + trening AI-a na laptopu (vidi server/api.ts)
export default defineConfig({
  plugins: [driftServer()],
});
