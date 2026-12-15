#!/usr/bin/env node
/**
 * StudyDesk Suggestion Pipeline (Claude Code -> Antigravity Review -> Publish)
 *
 * Usage:
 *   node scripts/suggestion-pipeline.js list
 *   node scripts/suggestion-pipeline.js build [suggestion_id]
 *   node scripts/suggestion-pipeline.js ship <suggestion_id> [notes]
 *   node scripts/suggestion-pipeline.js decline <suggestion_id> <reason>
 *   node scripts/suggestion-pipeline.js watch [interval_sec]
 */

const fs = require("fs");
const path = require("path");
const { spawnSync, execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const API_BASE = process.env.STUDYDESK_API || "https://wisp-server-production-904d33b2.up.railway.app";

function loadAdminKey() {
  if (process.env.SUGGESTION_ADMIN_KEY) return process.env.SUGGESTION_ADMIN_KEY.trim();
  const envFile = path.join(ROOT, ".env.local");
  if (fs.existsSync(envFile)) {
    const m = fs.readFileSync(envFile, "utf8").match(/^SUGGESTION_ADMIN_KEY=(.+)$/m);
    if (m) return m[1].trim();
  }
  return "";
}

const ADMIN_KEY = loadAdminKey();

async function fetchSuggestions(status = "") {
  const url = `${API_BASE}/api/suggestions${status ? `?status=${encodeURIComponent(status)}` : ""}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} failed (${res.status})`);
  const data = await res.json();
  return data.suggestions || [];
}

async function setSuggestionStatus(id, status, buildNotes) {
  if (!ADMIN_KEY) throw new Error("Missing SUGGESTION_ADMIN_KEY in .env.local or environment.");
  const res = await fetch(`${API_BASE}/api/suggestions/${encodeURIComponent(id)}/status`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Key": ADMIN_KEY,
    },
    body: JSON.stringify({ status, buildNotes }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Status update failed (${res.status})`);
  return data.suggestion;
}

function validateRepo() {
  const issues = [];

  // 1. server.js syntax
  const srv = spawnSync(process.execPath, ["--check", path.join(ROOT, "server.js")], { encoding: "utf8" });
  if (srv.status !== 0) {
    issues.push(`server.js syntax error: ${(srv.stderr || srv.stdout || "").trim()}`);
  }

  // 2. public/index.html inline script syntax & zero backdrop-filter check
  const htmlPath = path.join(ROOT, "public", "index.html");
  if (fs.existsSync(htmlPath)) {
    const html = fs.readFileSync(htmlPath, "utf8");
    const blurMatches = html.match(/backdrop-filter\s*:/gi) || [];
    if (blurMatches.length > 0) {
      issues.push(`public/index.html contains ${blurMatches.length} backdrop-filter rule(s) (forbidden for WebGL FPS).`);
    }
    const lines = html.split(/\r?\n/);
    const sIdx = lines.findIndex((l) => l.trim() === "<script>" || l.trim() === '<script type="module">');
    const eIdx = lines.lastIndexOf("  </script>");
    if (sIdx >= 0 && eIdx > sIdx) {
      const tmp = path.join(ROOT, ".agent-bridge", "_validate_index.mjs");
      fs.mkdirSync(path.dirname(tmp), { recursive: true });
      fs.writeFileSync(tmp, lines.slice(sIdx + 1, eIdx).join("\n"));
      const chk = spawnSync(process.execPath, ["--check", tmp], { encoding: "utf8" });
      try { fs.unlinkSync(tmp); } catch {}
      if (chk.status !== 0) {
        issues.push(`public/index.html JS syntax error: ${(chk.stderr || chk.stdout || "").trim()}`);
      }
    }
  }

  return issues;
}

function postToBridge(from, to, message) {
  spawnSync(process.execPath, [path.join(ROOT, "scripts", "agent-bridge.js"), "post", from, to, message], {
    cwd: ROOT,
    stdio: "inherit",
  });
}

async function runBuild(targetId) {
  const pending = await fetchSuggestions("pending");
  const item = targetId
    ? (await fetchSuggestions()).find((s) => s.id === targetId)
    : pending[0];

  if (!item) {
    console.log("No pending suggestions in the queue.");
    return null;
  }

  console.log(`\n>>> Picking up suggestion ${item.id}: "${item.title}" (${item.category}, ${item.votes} votes)`);
  await setSuggestionStatus(item.id, "building", "Claude Code is implementing this suggestion...");

  const prompt = [
    `You are building a user-submitted feature suggestion for StudyDesk OS in ${ROOT}.`,
    `Read CLAUDE.md first and strictly follow all project rules:`,
    `- ZERO backdrop-filter: blur anywhere in CSS.`,
    `- Keep all existing DOM IDs, Scramjet proxy logic, StudyDesk Account auth/sync, account-gated Links, Discord-style Chat, Add-App modal, Suggestions app, and MC/GD lazy-unload hooks intact.`,
    `- No emojis as UI icons; use crisp inline SVGs.`,
    `- Never hardcode secrets or API keys.`,
    ``,
    `User Suggestion (${item.id}):`,
    `- Category: ${item.category}`,
    `- Title: ${item.title}`,
    `- Author: ${item.author}`,
    `- Description: ${item.description}`,
    ``,
    `Implement this suggestion cleanly and minimally. Do NOT run git push or surge deploy (Antigravity will review, fix bugs, and publish).`,
    `At the end, output a short 2-4 bullet summary of what you changed.`,
  ].join("\n");

  console.log(">>> Launching Claude Code (headless)...");
  const isWin = process.platform === "win32";
  const claudeCmd = isWin ? "claude.cmd" : "claude";
  const result = spawnSync(
    claudeCmd,
    ["-p", "--permission-mode", "acceptEdits"],
    { cwd: ROOT, input: prompt, encoding: "utf8", shell: isWin, maxBuffer: 10 * 1024 * 1024 }
  );

  const claudeOut = (result.stdout || "").trim();
  const claudeErr = (result.stderr || "").trim();

  if (result.status !== 0) {
    console.error("Claude Code exited with code", result.status, claudeErr);
    await setSuggestionStatus(item.id, "pending", `Claude build interrupted (exit ${result.status}). Will retry.`);
    return null;
  }

  console.log("\n>>> Claude Code finished. Running automated validation...");
  const issues = validateRepo();
  const diffStat = execSync("git diff --stat", { cwd: ROOT, encoding: "utf8" }).trim();

  const summary = [
    `Claude finished building suggestion ${item.id} ("${item.title}").`,
    `Diff:\n${diffStat || "(no tracked file changes)"}`,
    issues.length ? `Validation issues found:\n- ${issues.join("\n- ")}` : "Automated checks passed (JS syntax OK, zero backdrop-filter).",
    `Claude summary:\n${claudeOut.slice(-800)}`,
  ].join("\n\n");

  await setSuggestionStatus(
    item.id,
    "reviewing",
    issues.length
      ? `Claude built it; Antigravity is reviewing & fixing ${issues.length} issue(s).`
      : "Claude finished building; Antigravity is reviewing before publish."
  );

  postToBridge("claude", "antigravity", summary);
  console.log("\n>>> Handed off to Antigravity for review & publish!\n" + summary);
  return item;
}

async function runShip(id, notes) {
  if (!id) throw new Error("Usage: node scripts/suggestion-pipeline.js ship <suggestion_id> [notes]");
  const issues = validateRepo();
  if (issues.length) {
    throw new Error("Refusing to ship with validation issues:\n- " + issues.join("\n- "));
  }
  const msg = notes || "Reviewed, verified, and published live to englishmathlearn.surge.sh!";
  const updated = await setSuggestionStatus(id, "shipped", msg);
  console.log(`Marked ${updated.id} ("${updated.title}") as SHIPPED.`);
}

async function main() {
  const [, , cmd = "list", arg1, ...rest] = process.argv;

  if (cmd === "list") {
    const items = await fetchSuggestions();
    if (!items.length) {
      console.log("No suggestions yet.");
      return;
    }
    for (const s of items) {
      console.log(`[${s.status.toUpperCase().padEnd(9)}] ${s.id} (${s.votes} votes) [${s.category}] ${s.title} — by ${s.author}`);
      if (s.buildNotes) console.log(`             Notes: ${s.buildNotes}`);
    }
    return;
  }

  if (cmd === "build") {
    await runBuild(arg1);
    return;
  }

  if (cmd === "ship") {
    await runShip(arg1, rest.join(" "));
    return;
  }

  if (cmd === "decline") {
    if (!arg1) throw new Error("Usage: node scripts/suggestion-pipeline.js decline <id> <reason>");
    await setSuggestionStatus(arg1, "declined", rest.join(" ") || "Declined during review.");
    console.log(`Marked ${arg1} as DECLINED.`);
    return;
  }

  if (cmd === "watch") {
    const interval = Math.max(15, parseInt(arg1, 10) || 60) * 1000;
    console.log(`Watching ${API_BASE}/api/suggestions every ${interval / 1000}s...`);
    while (true) {
      try {
        const built = await runBuild();
        if (built) {
          console.log("Waiting for Antigravity review before picking up next item...");
        }
      } catch (e) {
        console.error("Poll error:", e.message);
      }
      await new Promise((r) => setTimeout(r, interval));
    }
  }

  console.error("Unknown command:", cmd);
  process.exit(1);
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
