const { execFile } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const pubDir = path.join(root, "public");
const mirrorsFile = path.join(root, "mirrors.json");
const surgeCmd = process.platform === "win32" ? "surge.cmd" : "surge";

try { fs.unlinkSync(path.join(pubDir, "CNAME")); } catch {}

const domains = JSON.parse(fs.readFileSync(mirrorsFile, "utf8"));

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function deployOne(domain) {
  return new Promise((resolve) => {
    execFile(surgeCmd, [pubDir, domain], { timeout: 90000, shell: true }, (err, stdout, stderr) => {
      if (err) {
        resolve({ domain, ok: false, error: (stderr || stdout || err.message).trim().slice(0, 140) });
      } else {
        resolve({ domain, ok: true });
      }
    });
  });
}

async function deployWithRetry(domain, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const res = await deployOne(domain);
    if (res.ok) return res;
    if (attempt < maxRetries) await sleep(1500 * attempt);
  }
  return { domain, ok: false };
}

async function main() {
  const results = [];
  const concurrency = 3;
  let idx = 0;

  async function worker() {
    while (idx < domains.length) {
      const i = idx++;
      const domain = domains[i];
      const res = await deployWithRetry(domain, 3);
      results.push(res);
      if (results.length % 10 === 0 || !res.ok || results.length === domains.length) {
        console.log(`[${results.length}/${domains.length}] ${res.ok ? "OK" : "FAIL"} ${res.domain}`);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const okDomains = results.filter((r) => r.ok).map((r) => r.domain);
  const failedDomains = results.filter((r) => !r.ok).map((r) => r.domain);
  console.log(`\nPublish complete: ${okDomains.length}/${domains.length} mirrors live.`);
  if (failedDomains.length > 0) {
    console.log("Failed:", failedDomains.join(", "));
    fs.writeFileSync(path.join(root, "failed-mirrors.json"), JSON.stringify(failedDomains, null, 2));
  }
}

main();
