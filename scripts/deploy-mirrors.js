const { execFile } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const pubDir = path.join(root, "public");
const mirrorsFile = path.join(root, "mirrors.json");
const surgeCmd = process.platform === "win32" ? "surge.cmd" : "surge";

// Remove CNAME so surge doesn't get confused across domains
try { fs.unlinkSync(path.join(pubDir, "CNAME")); } catch {}

const domains = JSON.parse(fs.readFileSync(mirrorsFile, "utf8"));

function deployOne(domain) {
  return new Promise((resolve) => {
    execFile(surgeCmd, [pubDir, domain], { timeout: 90000, shell: true }, (err, stdout, stderr) => {
      if (err) {
        resolve({ domain, ok: false, error: (stderr || stdout || err.message).slice(0, 200) });
      } else {
        resolve({ domain, ok: true });
      }
    });
  });
}

async function main() {
  const results = [];
  const concurrency = 2;
  let idx = 0;

  async function worker() {
    while (idx < domains.length) {
      const i = idx++;
      const domain = domains[i];
      let res = await deployOne(domain);
      if (!res.ok) {
        // Retry once on transient network hiccup
        res = await deployOne(domain);
      }
      results.push(res);
      console.log(`[${results.length}/${domains.length}] ${res.ok ? "OK" : "FAIL"} ${res.domain}${res.ok ? "" : " - " + res.error}`);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const okCount = results.filter((r) => r.ok).length;
  console.log(`\nRepublish complete: ${okCount}/${domains.length} mirrors updated.`);
  if (okCount !== domains.length) process.exit(1);
}

main();
