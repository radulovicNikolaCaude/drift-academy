// Poseban Node proces koji trenira AI na laptopu (da sajt ne koči dok traje trening).
// Pokreće ga server/api.ts; komunikacija ide preko process.send / process.on("message").
import { Track } from "../src/physics";
import { Brain, type TrainProgress } from "../src/ml";
import { FileStore } from "./fileStore";

export type TrainerMsg = { type: "progress"; p: TrainProgress } | { type: "done"; error?: string };

const dir = process.argv[2];
const store = new FileStore(dir);
const brain = new Brain(store, new Track());
const ready = brain.init();
const send = (m: TrainerMsg) => process.send?.(m);

process.on("message", async (msg: { type: "train" }) => {
  if (msg.type !== "train") return;
  try {
    await ready;
    await brain.train(p => send({ type: "progress", p }));
    send({ type: "done" });
  } catch (e) {
    send({ type: "done", error: String(e) });
  }
});

// server ugašen (Ctrl+C na npm run dev) => ugasi i trening
process.on("disconnect", () => process.exit(0));
