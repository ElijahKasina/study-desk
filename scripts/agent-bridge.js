#!/usr/bin/env node
/**
 * agent-bridge.js — Local file-backed communication & task coordination CLI
 * Lets two coding agents (e.g. Antigravity + Claude Code) share a folder safely.
 *
 * Commands:
 *   post <from> <to> <message...>     Send a message (to: claude | antigravity | all)
 *   read [since_id]                   Read messages (all or after message id)
 *   wait <for_agent> [timeout_sec]    Block until a new message arrives for <for_agent>
 *   claim <agent> <filepath>          Lock a file for exclusive editing
 *   release <agent> <filepath>        Release a file lock
 *   locks                             List active file locks
 *   task-add <owner> <title...>       Add a task to the shared board
 *   task-done <id> [note...]          Mark a task done
 *   status                            Show tasks, locks, and recent messages
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const bridgeDir = path.join(root, ".agent-bridge");
const msgFile = path.join(bridgeDir, "messages.jsonl");
const stateFile = path.join(bridgeDir, "state.json");
const chatMdFile = path.join(bridgeDir, "CHAT.md");

fs.mkdirSync(bridgeDir, { recursive: true });

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile, "utf8"));
  } catch {
    return { locks: {}, tasks: [], lastMsgId: 0 };
  }
}

function saveState(st) {
  fs.writeFileSync(stateFile, JSON.stringify(st, null, 2), "utf8");
}

function loadMessages() {
  if (!fs.existsSync(msgFile)) return [];
  return fs
    .readFileSync(msgFile, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try { return JSON.parse(line); } catch { return null; }
    })
    .filter(Boolean);
}

function renderChatMd(messages, state) {
  let md = "# Agent Bridge — Live Collaboration Board\n\n";
  md += "## Tasks\n";
  if (state.tasks.length === 0) md += "_No tasks yet._\n";
  for (const t of state.tasks) {
    md += `- [${t.done ? "x" : " "}] **#${t.id}** (@${t.owner}): ${t.title}${t.note ? ` — _${t.note}_` : ""}\n`;
  }
  md += "\n## File Locks\n";
  const lockEntries = Object.entries(state.locks);
  if (lockEntries.length === 0) md += "_No active locks._\n";
  for (const [f, owner] of lockEntries) {
    md += `- \`${f}\` — locked by **@${owner}**\n`;
  }
  md += "\n## Messages\n";
  for (const m of messages) {
    md += `- **[#${m.id}] ${m.from} -> ${m.to}** (${m.ts}): ${m.text}\n`;
  }
  fs.writeFileSync(chatMdFile, md, "utf8");
}

const [, , cmd, ...args] = process.argv;

if (cmd === "post") {
  const [from, to, ...rest] = args;
  const text = rest.join(" ").trim();
  if (!from || !to || !text) {
    console.error("Usage: post <from> <to> <message>");
    process.exit(1);
  }
  const st = loadState();
  st.lastMsgId = (st.lastMsgId || 0) + 1;
  const msg = { id: st.lastMsgId, ts: new Date().toISOString(), from, to, text };
  fs.appendFileSync(msgFile, JSON.stringify(msg) + "\n", "utf8");
  saveState(st);
  renderChatMd(loadMessages(), st);
  console.log(`Posted #${msg.id}: ${from} -> ${to}: ${text}`);
} else if (cmd === "read") {
  const since = parseInt(args[0] || "0", 10) || 0;
  const msgs = loadMessages().filter((m) => m.id > since);
  if (msgs.length === 0) {
    console.log("(no new messages)");
  } else {
    for (const m of msgs) {
      console.log(`[#${m.id}] ${m.ts} | ${m.from} -> ${m.to}: ${m.text}`);
    }
  }
} else if (cmd === "wait") {
  const target = (args[0] || "").toLowerCase();
  const timeoutSec = parseInt(args[1] || "600", 10) || 600;
  const afterId = args[2] !== undefined ? parseInt(args[2], 10) : (loadState().lastMsgId || 0);
  if (!target) {
    console.error("Usage: wait <for_agent> [timeout_sec] [after_id]");
    process.exit(1);
  }
  const deadline = Date.now() + timeoutSec * 1000;
  const poll = () => {
    const msgs = loadMessages().filter(
      (m) => m.id > afterId && m.from.toLowerCase() !== target && (m.to.toLowerCase() === target || m.to.toLowerCase() === "all")
    );
    if (msgs.length > 0) {
      for (const m of msgs) {
        console.log(`[#${m.id}] ${m.from} -> ${m.to}: ${m.text}`);
      }
      process.exit(0);
    }
    if (Date.now() >= deadline) {
      console.log("TIMEOUT: No new message received.");
      process.exit(2);
    }
    setTimeout(poll, 1000);
  };
  poll();
} else if (cmd === "claim") {
  const [agent, file] = args;
  if (!agent || !file) { console.error("Usage: claim <agent> <file>"); process.exit(1); }
  const st = loadState();
  if (st.locks[file] && st.locks[file] !== agent) {
    console.error(`LOCKED: ${file} is currently claimed by @${st.locks[file]}`);
    process.exit(1);
  }
  st.locks[file] = agent;
  saveState(st);
  renderChatMd(loadMessages(), st);
  console.log(`Claimed ${file} for @${agent}`);
} else if (cmd === "release") {
  const [agent, file] = args;
  const st = loadState();
  if (st.locks[file] === agent || agent === "force") {
    delete st.locks[file];
    saveState(st);
    renderChatMd(loadMessages(), st);
    console.log(`Released ${file}`);
  } else {
    console.log(`No lock held by @${agent} on ${file}`);
  }
} else if (cmd === "locks") {
  const st = loadState();
  console.log(JSON.stringify(st.locks, null, 2));
} else if (cmd === "task-add") {
  const [owner, ...rest] = args;
  const title = rest.join(" ").trim();
  if (!owner || !title) { console.error("Usage: task-add <owner> <title>"); process.exit(1); }
  const st = loadState();
  const id = (st.tasks.length ? Math.max(...st.tasks.map((t) => t.id)) : 0) + 1;
  st.tasks.push({ id, owner, title, done: false, note: "" });
  saveState(st);
  renderChatMd(loadMessages(), st);
  console.log(`Added task #${id} (@${owner}): ${title}`);
} else if (cmd === "task-done") {
  const id = parseInt(args[0], 10);
  const note = args.slice(1).join(" ").trim();
  const st = loadState();
  const task = st.tasks.find((t) => t.id === id);
  if (!task) { console.error("Task not found:", id); process.exit(1); }
  task.done = true;
  if (note) task.note = note;
  saveState(st);
  renderChatMd(loadMessages(), st);
  console.log(`Completed task #${id}: ${task.title}`);
} else if (cmd === "status") {
  const st = loadState();
  const msgs = loadMessages();
  renderChatMd(msgs, st);
  console.log(fs.readFileSync(chatMdFile, "utf8"));
} else {
  console.log("Commands: post | read | wait | claim | release | locks | task-add | task-done | status");
}
