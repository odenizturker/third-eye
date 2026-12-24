// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "discuss");
const QUESTIONS = 'Q1 - "Quotes", $HOME and `backticks`?';

// A stand-in for the claude command: lists one session, and on --bg records its arguments and writes a transcript
// that holds an older link of the original session before the copy's own.
const FAKE_CLAUDE = `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path");
const args = process.argv.slice(2), dir = process.env.CLAUDE_CONFIG_DIR;
if (args[0] === "agents") {
  console.log(JSON.stringify([{ sessionId: "main-id", name: process.env.FAKE_NAME }]));
} else {
  fs.writeFileSync(path.join(dir, "args.json"), JSON.stringify(args));
  const link = (at, url) => JSON.stringify({ type: "system", subtype: "bridge_status", timestamp: at, url });
  fs.writeFileSync(path.join(dir, "projects", "p", "abc123-rest.jsonl"),
    [link(new Date().toISOString(), "https://own"), link("2020-01-01T00:00:00Z", "https://original")].join("\\n"));
  console.log("Starting background service…\\n\\x1b[2mbackgrounded · \\x1b[36mabc123\\x1b[0m · name");
}
`;

function open({ env = {}, skill = SKILL, input = QUESTIONS } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "discuss-"));
  try {
    mkdirSync(join(dir, "projects", "p"), { recursive: true });
    const claude = join(dir, "claude.cjs");
    writeFileSync(claude, FAKE_CLAUDE);
    chmodSync(claude, 0o755);
    if (skill === "symlink") symlinkSync(SKILL, (skill = join(dir, "skill")));
    const result = spawnSync(process.execPath, [join(skill, "open-discussion.mjs"), "Topic"], {
      input,
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        CLAUDE_CONFIG_DIR: dir,
        CLAUDE_CODE_EXECPATH: claude,
        CLAUDE_CODE_SESSION_ID: "main-id",
        FAKE_NAME: "Main session",
        ...env,
      },
    });
    let args = null;
    try {
      args = JSON.parse(readFileSync(join(dir, "args.json"), "utf8"));
    } catch {}
    return { ...result, args };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("opens a copy of this session and prints its own link", () => {
  const { stdout, stderr, args } = open();
  assert.equal(stderr, "");
  assert.deepEqual(JSON.parse(stdout), { id: "abc123", name: "Discussion: Topic", link: "https://own" });
  assert.deepEqual(args.slice(0, 4), ["--resume", "main-id", "--fork-session", "--bg"]);
});

test("passes the questions unchanged and names the session to answer", () => {
  const prompt = open().args.at(-1);
  assert.ok(prompt.endsWith(QUESTIONS));
  assert.ok(prompt.includes('SendMessage to the session named "Main session"'));
});

test("the copy cannot edit files or open another discussion", () => {
  const { args } = open();
  const denied = args[args.indexOf("--disallowedTools") + 1].split(",");
  for (const tool of ["Edit", "Write", "Skill(discuss)", "Skill(third-eye:discuss)"]) assert.ok(denied.includes(tool));
});

test("works when the skill is installed as a symlink", () => {
  assert.equal(JSON.parse(open({ skill: "symlink" }).stdout).id, "abc123");
});

for (const [name, options] of Object.entries({
  "without questions": { input: "" },
  "outside a Claude Code session": { env: { CLAUDE_CODE_SESSION_ID: "" } },
  "in a cloud session": { env: { CLAUDE_CODE_REMOTE: "true" } },
  "when this session has no name": { env: { FAKE_NAME: "" } },
})) {
  test(`fails and opens nothing ${name}`, () => {
    const { status, stderr, args } = open(options);
    assert.equal(status, 1);
    assert.match(stderr, /Could not open a discussion session/);
    assert.equal(args, null);
  });
}
