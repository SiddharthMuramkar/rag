// The built website, started for this test on a free port and stopped again afterwards. No key reaches it, and it needs no backend.

import { spawn } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NO_KEYS } from "../e2e/support/noKeys.mjs";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const BUILD = path.join(WEB, ".next", "BUILD_ID");

const freePort = () => new Promise((resolve, reject) => {
  const probe = createServer().once("error", reject);
  probe.listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});

const answers = (address) => fetch(address).then((reply) => reply.ok, () => false);

/** Starts the site. Returns its address, and a function that stops it. */
export async function startSite() {
  if (!existsSync(BUILD)) throw new Error('The website isn\'t built yet. Run "pnpm --dir web build", then try again.');
  const port = await freePort();
  const address = `http://127.0.0.1:${port}`;
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  const server = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: WEB,
    env: { ...process.env, ...NO_KEYS, RAGBOT_OFFLINE: "1" },
    stdio: ["ignore", "ignore", "inherit"],
  });
  const stop = () => server.kill();
  // Stopping this test early, with Ctrl+C for example, has to stop the site too.
  process.once("exit", stop);
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => process.exit(1));
  for (let tries = 0; !(await answers(`${address}/dev/pictures`)); tries += 1) {
    if (server.exitCode !== null || tries > 120) throw new Error("The website didn't start. Try \"pnpm --dir web start\" to see why.");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return { address, stop };
}

/** Whether the drawing code changed after the site was built, so that the test would look at the old pictures. */
export function buildIsOld() {
  const built = statSync(BUILD).mtimeMs;
  return ["src/components/scene", "src/lib/scene"].some((folder) => readdirSync(path.join(WEB, folder), { recursive: true })
    .some((file) => !file.includes(".test.") && statSync(path.join(WEB, folder, file)).mtimeMs > built));
}
