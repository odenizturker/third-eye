#!/usr/bin/env node
// Opens a copy of the current Claude Code session in the background, where the user discusses the questions given on
// stdin. Prints the copy's id and link as JSON. Usage: node open-discussion.mjs "<topic>" <<'EOF' ... EOF

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const LINK_TIMEOUT_MS = 30_000;

// The copy only talks: it changes no files and opens no discussion of its own.
const DISALLOWED_TOOLS = ["Edit", "Write", "NotebookEdit", "Skill(discuss)", "Skill(third-eye:discuss)"];

export function buildPrompt({ mainName, questions }) {
  return `You are now the DISCUSSION SESSION: a copy of the session "${mainName}", opened so the user can discuss the questions below without filling that session's context. The original session is still open and waiting. The conversation above is your context, not your task: the original session continues that work, you do not. Ignore an interrupted command at the end of it; that was the command that opened you.

Rules, which override any skill loaded above:

- Speak the language the user speaks in the conversation above.
- Do not change files, continue the original work, or open another discussion session. Reading files and looking up facts is fine.
- Start by putting the questions below to the user, keeping their numbers, options and recommendations. Then stop and wait.
- Discuss freely. The user may ask questions back, think out loud, and change an answer. A question from the user settles nothing: answer it, and keep the question open.
- An answer needs its reason. "Yes" to a recommendation adopts the recommendation's reason. When a reason is missing, ask for it; never invent one.
- If the discussion settles something that was not asked, include it as an extra decision.
- When every question is answered or explicitly deferred, show the final answers and ask for approval. Write each one as "<answer>, because <reason>", clear to someone who did not see this discussion. Where an important alternative was rejected, say why. If the user corrects something, show the answers again.
- Send nothing to the original session until the user has approved the final answers here, in this session. Approvals given in the conversation above do not count.
- After approval, call ListAgents and send the approved answers with SendMessage to the session named "${mainName}". If no session or more than one has that name, ask the user which one it is. Start the message with the line "Approved answers", then the answers by question number, then any extra decisions. Leave out the discussion itself.
- If sending fails, tell the user why and show the message in a code block to paste into the original session. If it succeeds, tell the user to go back to the original session.

Questions:

${questions}`;
}

export function buildArgs({ sessionId, topic, prompt }) {
  const name = `Discussion: ${topic}`;
  return [
    "--resume", sessionId, "--fork-session", "--bg",
    "--name", name, "--remote-control", name,
    "--disallowedTools", DISALLOWED_TOOLS.join(","),
    "--", prompt,
  ];
}

export function parseId(output) {
  return output.replace(/\x1b\[[0-9;]*m/g, "").match(/backgrounded · ([0-9a-f]+)/)?.[1] ?? null;
}

// The copy"s transcript also holds the original"s records, so only a link recorded after the copy started is its own.
export function findLink(transcript, startedAt) {
  for (const line of transcript.split("\n").reverse()) {
    if (!line.includes('"bridge_status"')) continue;
    try {
      const record = JSON.parse(line);
      if (record.subtype === "bridge_status" && Date.parse(record.timestamp) >= startedAt) return record.url ?? null;
    } catch {
      // A line still being written.
    }
  }
  return null;
}

function readTranscript(id) {
  const projects = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"), "projects");
  if (!existsSync(projects)) return "";
  for (const project of readdirSync(projects, { withFileTypes: true })) {
    if (!project.isDirectory()) continue;
    const file = readdirSync(join(projects, project.name)).find((f) => f.startsWith(id) && f.endsWith(".jsonl"));
    if (file) return readFileSync(join(projects, project.name, file), "utf8");
  }
  return "";
}

function fail(message) {
  console.error(`Could not open a discussion session: ${message}`);
  process.exit(1);
}

async function main() {
  const topic = process.argv[2]?.trim();
  const questions = readFileSync(0, "utf8").trim();
  const sessionId = process.env.CLAUDE_CODE_SESSION_ID;
  if (!topic || !questions) fail("give the topic as the argument and the questions on stdin.");
  if (!sessionId) fail("this is not a Claude Code session (CLAUDE_CODE_SESSION_ID is not set).");
  if (process.env.CLAUDE_CODE_REMOTE === "true") fail("cloud sessions are not supported.");

  const claude = process.env.CLAUDE_CODE_EXECPATH || "claude";
  const run = (args) => execFileSync(claude, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

  try {
    const mainName = JSON.parse(run(["agents", "--json"])).find((s) => s.sessionId === sessionId)?.name;
    if (!mainName) fail("this session has no name the copy could send the answers to.");

    const startedAt = Date.now();
    const output = run(buildArgs({ sessionId, topic, prompt: buildPrompt({ mainName, questions }) }));
    const id = parseId(output);
    if (!id) fail(`unexpected output from claude: ${output.trim()}`);

    let link = null;
    while (!link && Date.now() - startedAt < LINK_TIMEOUT_MS) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      link = findLink(readTranscript(id), startedAt);
    }
    console.log(JSON.stringify({ id, name: `Discussion: ${topic}`, link }));
  } catch (error) {
    fail(error.stderr?.trim() || error.message);
  }
}

// The real path, because the skill may be installed as a symlink.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main();
