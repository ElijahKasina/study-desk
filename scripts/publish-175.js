const { execFile } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const pubDir = path.join(root, "public");
const plannedFile = path.join(root, "planned-175-mirrors.json");
const mirrorsFile = path.join(root, "mirrors.json");
const pubMirrorsFile = path.join(pubDir, "mirrors.json");
const stateFile = path.join(root, "published-175.json");
const surgeCmd = process.platform === "win32" ? "surge.cmd" : "surge";

try { fs.unlinkSync(path.join(pubDir, "CNAME")); } catch {}

const domains = JSON.parse(fs.readFileSync(plannedFile, "utf8"));
fs.writeFileSync(mirrorsFile, JSON.stringify(domains, null, 2));
fs.writeFileSync(pubMirrorsFile, JSON.stringify(domains, null, 2));

let doneSet = new Set();
if (fs.existsSync(stateFile)) {
  try {
    doneSet = new Set(JSON.parse(fs.readFileSync(stateFile, "utf8")));
  } catch {}
}

function saveState() {
  fs.writeFileSync(stateFile, JSON.stringify(Array.from(doneSet), null, 2));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function deployOne(domain) {
  return new Promise((resolve) => {
    execFile(surgeCmd, [pubDir, domain], { timeout: 90000, shell: true }, (err, stdout, stderr) => {
      const combined = `${stdout || ""}\n${stderr || ""}`;
      if (!err) {
        resolve({ ok: true });
      } else if (/rate limit/i.test(combined)) {
        const m = combined.match(/(\d+)\s*minute/i);
        const mins = m ? parseInt(m[1], 10) : 5;
        resolve({ ok: false, rateLimited: true, waitSec: mins * 60 + 15 });
      } else {
        resolve({ ok: false, rateLimited: false, error: combined.trim().slice(0, 160) });
      }
    });
  });
}

async function main() {
  const remaining = domains.filter((d) => !doneSet.has(d));
  console.log(`Resuming: ${doneSet.size}/${domains.length} already done, ${remaining.length} left.`);

  let idx = 0;
  let rateLimitUntil = 0;

  async function worker() {
    while (idx < remaining.length) {
      const domain = remaining[idx++];
      if (doneSet.has(domain)) continue;

      for (let attempt = 1; attempt <= 8; attempt++) {
        const waitMs = rateLimitUntil - Date.now();
        if (waitMs > 0) await sleep(waitMs);

        const res = await deployOne(domain);
        if (res.ok) {
          doneSet.add(domain);
          saveState();
          if (doneSet.size % 10 === 0 || doneSet.size === domains.length) {
            console.log(`[${doneSet.size}/${domains.length}] OK ${domain}`);
          }
          break;
        }
        if (res.rateLimited) {
          const until = Date.now() + res.waitSec * 1000;
          if (until > rateLimitUntil) {
            rateLimitUntil = until;
            console.log(`[${doneSet.size}/${domains.length}] Rate limited at ${domain} — waiting ${res.waitSec}s...`);
          }
        } else {
          console.log(`[${doneSet.size}/${domains.length}] Retry ${attempt} for ${domain}: ${res.error}`);
          await sleep(2500 * attempt);
        }
      }
      await sleep(300);
    }
  }

  await Promise.all([worker(), worker()]);
  console.log(`\nALL DONE: ${doneSet.size}/${domains.length} mirrors live!`);
}

main();
