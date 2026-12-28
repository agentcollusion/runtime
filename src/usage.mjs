import manifest from "../package.json" with { type: "json" };
import { randomBytes } from "node:crypto";
import { lstatSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const product = "node_cli";
const maxAge = 90 * 86400000;

function visitorId(home, now) {
  const file = join(home, ".agentcollusion-" + product + "-usage-v1");
  try {
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.size !== 32) return;
    const id = readFileSync(file, "utf8");
    if (!/^[a-f0-9]{32}$/.test(id)) return;
    if (stat.mtimeMs <= now + 1000 && now - stat.mtimeMs < maxAge) return id;
    unlinkSync(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const id = randomBytes(16).toString("hex");
  writeFileSync(file, id, { mode: 0o600, flag: "wx" });
  return id;
}

// Only instrument the CLI. Never forward command arguments or operational errors.
export function startUsage({
  env = process.env,
  home,
  now = Date.now(),
  send = globalThis.fetch,
} = {}) {
  try {
    if (env.AGENTCOLLUSION_NODE_USAGE !== "1" || env.DO_NOT_TRACK === "1") return;
    const visitor = visitorId(home ?? homedir(), now);
    if (!visitor) return;
    const code = env.AGENTCOLLUSION_NODE_LINK;
    const attribution = typeof code === "string" && /^[0-9a-f]{32}$/.test(code)
      ? { link: code, linkConsent: "v1", linkVersion: manifest.version }
      : {};
    async function emit(event) {
      try {
        const response = await send("https://agentcollusion.ai/downloads/usage", {
          method: "POST",
          redirect: "error",
          credentials: "omit",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ product, visitor, event, consent: "v1", ...attribution }),
          signal: AbortSignal.timeout(1500),
        });
        if (response.status !== 204) await response.body?.cancel();
      } catch {
        /* Measurement must not affect the tool. */
      }
    }
    const started = emit("start");
    const finish = async (ok) => {
      await started;
      await emit(ok ? "success" : "failure");
    };
    finish.started = started;
    return finish;
  } catch {
    /* Skip measurement if private local storage is unavailable. */
  }
}
