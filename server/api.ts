// LAN server za štand: radi unutar "npm run dev" / "npm run preview" (Vite plugin).
// Svi telefoni na istom Wi-Fi-ju šalju vožnje ovde; laptop trenira AI i čuva jedan zajednički leaderboard.
import { fork, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import type { TrainProgress } from "../src/ml";
import type { RunRecord, ScoreEntry } from "../src/shared/types";
import { FileStore } from "./fileStore";
import type { TrainerMsg } from "./trainer";

/** Stanje treninga koje telefoni čitaju preko GET /api/status. */
export interface TrainStatus {
  training: boolean;
  progress: TrainProgress | null;
  finished: number;  // koliko treninga je završeno
  skill: number;
  version: number;   // menja se kad laptop sačuva nov model
  runs: number;
}

function createApi(root: string) {
  const dataDir = process.env.DRIFT_DATA ?? path.join(root, "data"); // DRIFT_DATA: drugi folder (npr. za test)
  const store = new FileStore(dataDir);

  // ---- trening u posebnom procesu, jedan po jedan ----
  let child: ChildProcess | null = null;
  let training = false, pending = false, started = 0, finished = 0;
  let progress: TrainProgress | null = null;

  function spawnTrainer() {
    const c = fork(path.join(root, "server/trainer.ts"), [dataDir], { execArgv: ["--import", "tsx"], stdio: ["ignore", "inherit", "inherit", "ipc"] });
    c.on("message", (m: TrainerMsg) => {
      if (m.type === "progress") progress = m.p;
      if (m.type === "done") {
        if (m.error) console.error("[drift] trening pao:", m.error);
        onTrainDone();
      }
    });
    c.on("exit", () => {
      if (child !== c) return;
      child = null;
      if (training) onTrainDone(); // proces pao usred treninga: ne ostavljaj telefone da čekaju
    });
    child = c;
  }

  function onTrainDone() {
    training = false; finished++;
    if (pending) { pending = false; startTraining(); }
  }

  function startTraining() {
    if (!child) spawnTrainer();
    training = true; started++; progress = null;
    child!.send({ type: "train" });
  }

  /** Vraća broj treninga koji će sigurno uključiti sve što je do sad sačuvano. */
  function requestTraining(): number {
    if (training) { pending = true; return started + 1; }
    startTraining();
    return started;
  }

  spawnTrainer(); // odmah, da se u terminalu vidi režim učenja

  // ---- HTTP ----
  const json = (res: ServerResponse, code: number, body: unknown) => {
    res.statusCode = code;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(body));
  };

  const readBody = (req: IncomingMessage) => new Promise<unknown>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > 20 * 1024 * 1024) { reject(new Error("too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "null")); } catch (e) { reject(e); } });
    req.on("error", reject);
  });

  /** LAN adrese laptopa (za QR kod), npr. http://192.168.1.23:5173/ */
  function lanUrls(req: IncomingMessage): string[] {
    const port = (req.headers.host ?? "").split(":")[1] ?? "";
    const ips = Object.values(os.networkInterfaces()).flat()
      .filter(a => a && a.family === "IPv4" && !a.internal)
      .map(a => a!.address)
      // kućne/firmine mreže prvo (192.168.x, 10.x, 172.16-31.x)
      .sort((a, b) => Number(!/^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a)) - Number(!/^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(b)));
    return ips.map(ip => `http://${ip}${port ? `:${port}` : ""}/`);
  }

  // ---- maintenance: kad je uključen, telefoni ne mogu da igraju (laptop može) ----
  const maintFile = path.join(dataDir, "maintenance.json");
  const getMaint = () => { try { return JSON.parse(fs.readFileSync(maintFile, "utf8")).on === true; } catch { return false; } };
  const setMaint = (on: boolean) => fs.writeFileSync(maintFile, JSON.stringify({ on }));
  /** Zahtev sa samog laptopa (localhost)? */
  const fromHost = (req: IncomingMessage) => ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "");

  async function status(): Promise<TrainStatus> {
    const st = await store.getStats();
    return { training, progress: training ? progress : null, finished, skill: st.aiSkill, version: store.savedAt(), runs: st.runs };
  }

  return async function handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const url = new URL(req.url ?? "/", "http://x");
    if (!url.pathname.startsWith("/api/")) return next();
    const route = `${req.method} ${url.pathname}`;
    try {
      switch (route) {
        case "GET /api/lan": return json(res, 200, { urls: lanUrls(req) });
        case "GET /api/maintenance": return json(res, 200, { on: getMaint() });
        case "POST /api/maintenance": {
          if (!fromHost(req)) return json(res, 403, { error: "host only" });
          const body = await readBody(req) as { on?: boolean };
          setMaint(body?.on === true);
          return json(res, 200, { on: getMaint() });
        }
        case "GET /api/status": return json(res, 200, await status());
        case "GET /api/stats": return json(res, 200, await store.getStats());
        case "GET /api/runs": return json(res, 200, await store.getRuns());
        case "GET /api/model": return json(res, 200, await store.loadModel());
        case "GET /api/leaderboard": return json(res, 200, await store.getLeaderboard(Number(url.searchParams.get("limit") ?? 8)));
        case "POST /api/run": {
          const run = await readBody(req) as RunRecord;
          if (!run?.id || !Array.isArray(run.samples)) return json(res, 400, { error: "bad run" });
          await store.saveRun(run);
          return json(res, 200, { waitFor: requestTraining() });
        }
        case "POST /api/train": return json(res, 200, { waitFor: requestTraining() });
        case "POST /api/score": {
          const e = await readBody(req) as ScoreEntry;
          if (typeof e?.name !== "string" || !(e.lapMs > 0)) return json(res, 400, { error: "bad score" });
          const entry: ScoreEntry = { name: e.name.slice(0, 8).toUpperCase(), lapMs: e.lapMs, totalMs: e.totalMs, at: Date.now() };
          return json(res, 200, { place: await store.submitScore(entry) });
        }
        case "GET /api/teachers": return json(res, 200, await store.getTeachers(Number(url.searchParams.get("limit") ?? 8)));
        case "POST /api/lesson": {
          const b = await readBody(req) as { name?: unknown; points?: unknown };
          if (typeof b?.name !== "string" || !b.name.trim() || typeof b.points !== "number" || !(b.points >= 0) || b.points > 100000) return json(res, 400, { error: "bad lesson" });
          return json(res, 200, { place: await store.addLesson(b.name, b.points) });
        }
        case "POST /api/reset": {
          child?.kill(); child = null; // trener u memoriji drži stari model
          training = false; pending = false; progress = null; finished = started; // telefoni koji čekaju ne vise
          await store.resetAll();
          return json(res, 200, { ok: true });
        }
      }
      return json(res, 404, { error: "not found" });
    } catch (e) {
      console.error("[drift] api greška:", e);
      return json(res, 500, { error: String(e) });
    }
  };
}

/** Vite plugin: isti API i za "npm run dev" i za "npm run preview". */
export function driftServer(): Plugin {
  let handle: ReturnType<typeof createApi> | null = null;
  const get = (root: string) => (handle ??= createApi(root));
  return {
    name: "drift-academy-server",
    configureServer(server) { server.middlewares.use((req, res, next) => void get(server.config.root)(req, res, next)); },
    configurePreviewServer(server) { server.middlewares.use((req, res, next) => void get(server.config.root)(req, res, next)); },
  };
}
