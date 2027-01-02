#!/usr/bin/env node
// Deterministic integrity checks for the docs/specs and docs/architecture bundles.
// The rules it enforces are the ones written in to-spec/FORMAT.md and
// to-architecture/FORMAT.md: when a format changes, change this file with it.
// No dependencies: Node's standard library only.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

const USAGE = `Usage:
  check-docs.mjs check [--root <dir>] [--in-scope <spec-file>]...
  check-docs.mjs coverage [--root <dir>] [<domain>...]
  check-docs.mjs tickets <dir> [--root <dir>] [--in-scope <spec-file>]...
  check-docs.mjs order [--root <dir>]
  check-docs.mjs setup [--root <dir>] [<account>...]

  check      Report every broken format rule. Exits 1 if there is any. A doc
             that differs from the main branch is listed apart, as not merged yet,
             and does not by itself fail the check.
  coverage   Print the rule -> owner -> tested-at table, for the given domains or all of them.
  tickets    Check a directory of ticket files against the docs. Exits 1 on any problem,
             a doc that is not merged yet included.
  order      Print the specs in build order, from their needs, the specs to architect
             and the specs ready to ticket. Exits 1 if the needs are broken or form a cycle.
  setup      Say which variables of the outside setup file have no value in the environment,
             for the given accounts or all of them. Never prints a value. Exits 1 if any is
             missing. Run it under fnox: fnox exec --if-missing warn -- node check-docs.mjs setup

  --root      Project root holding docs/. Default: the current directory.
  --in-scope  With check: a spec being architected right now. Its rules must all
              be owned, even though its lifecycle still says draft.
              With tickets: a spec being ticketed right now. Every rule of it
              that needs work must be closed by exactly one ticket.`;

const SPEC_SECTIONS = ["Purpose", "Actors", "User stories", "Rules", "Out of scope"];
const DATA_SECTIONS = ["Stores", "Facts"];
const MODULE_SECTIONS = ["Purpose", "Interface", "Rules owned"];
const GUARDRAILS_SECTIONS = ["Gate", "Layout", "Protected", "Banned markers", "Review only"];
const SETUP_SECTIONS = ["Secrets", "Accounts"];
const DATA_FILE = "data.md";
const ENTRY_POINTS_FILE = "entry-points.md";
const SPEC_LIFECYCLES = ["draft", "architected", "ticketed", "implemented", "deprecated"];
const ARCH_LIFECYCLES = ["architected", "ticketed", "implemented"];
const STATUSES = ["stable", "deprecated"];
const PENDING_VALUES = ["new", "changed", "retired"];
const TICKET_STATUSES = ["open", "in-progress", "needs-architecture", "needs-decision"];
const TICKET_KINDS = ["gate", "prefactor", "architecture", "removal", "follow-up", "setup"];
const TICKET_FILE = /^\d{2,}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const RULE_NAME = /^[a-z][a-z0-9_]*$/;
const RULE_REF = /^([a-z0-9][a-z0-9-]*)\.([a-z][a-z0-9_]*)$/;
const SPEC_REF = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/;

// ---------------------------------------------------------------- arguments

function parseArgs(argv) {
  const args = { command: argv[0], root: process.cwd(), inScope: [], domains: [], accounts: [], ticketsDir: null };
  if (!["check", "coverage", "tickets", "order", "setup"].includes(args.command)) usageError();
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--root" || arg === "--in-scope") {
      const value = argv[++i];
      if (value === undefined) usageError(`${arg} needs a value`);
      if (arg === "--root") args.root = value;
      else args.inScope.push(value);
    } else if (arg.startsWith("--")) {
      usageError(`unknown option ${arg}`);
    } else if (args.command === "coverage") {
      args.domains.push(arg);
    } else if (args.command === "setup") {
      args.accounts.push(arg);
    } else if (args.command === "tickets" && args.ticketsDir === null) {
      args.ticketsDir = arg;
    } else {
      usageError(`unexpected argument ${arg}`);
    }
  }
  if (args.command === "tickets" && args.ticketsDir === null) usageError("tickets needs the directory holding the ticket files");
  args.root = resolve(args.root);
  return args;
}

function usageError(message) {
  if (message) console.error(`check-docs: ${message}\n`);
  console.error(USAGE);
  process.exit(2);
}

// ---------------------------------------------------------------- problems

const problems = [];
// Docs that differ from the main branch. The user confirms a doc by merging it, so these
// are not confirmed yet: no problem for check, but one for tickets.
const notices = [];
let root = "";

function problem(file, message) {
  problems.push({ file: relative(root, file), message });
}

function notice(file, message) {
  notices.push({ file: relative(root, file), message });
}

// ---------------------------------------------------------------- parsing

function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let current = "";
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "{" || char === "[") {
      depth++;
    } else if (char === "}" || char === "]") {
      depth--;
    } else if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current);
  return parts;
}

function yamlValue(text) {
  const value = text.trim();
  if (value.startsWith("{") && value.endsWith("}")) {
    const map = {};
    for (const part of splitTopLevel(value.slice(1, -1))) {
      const match = /^\s*([^:]+?)\s*:\s*(.*)$/.exec(part);
      if (!match) throw new Error(`cannot read "${part.trim()}"`);
      map[match[1]] = yamlValue(match[2]);
    }
    return map;
  }
  if (value.startsWith("[") && value.endsWith("]")) {
    return splitTopLevel(value.slice(1, -1)).map(yamlValue);
  }
  const quoted = /^(["'])(.*)\1$/.exec(value);
  return quoted ? quoted[2] : value;
}

// The subset of YAML the formats use: scalars, flow maps and lists, and one
// level of nested block map or block list.
function parseFrontmatter(text) {
  const data = {};
  let key = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (!/^\s/.test(raw)) {
      const match = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
      if (!match) throw new Error(`cannot read "${line}"`);
      key = match[1];
      data[key] = match[2] === "" ? null : yamlValue(match[2]);
    } else if (key === null) {
      throw new Error(`cannot read "${line}"`);
    } else if (line.startsWith("- ")) {
      if (!Array.isArray(data[key])) data[key] = [];
      data[key].push(yamlValue(line.slice(2)));
    } else {
      const match = /^([^:]+?)\s*:\s*(.*)$/.exec(line);
      if (!match) throw new Error(`cannot read "${line}"`);
      if (data[key] === null || typeof data[key] !== "object" || Array.isArray(data[key])) data[key] = {};
      data[key][match[1]] = yamlValue(match[2]);
    }
  }
  return data;
}

// Blank out fenced code blocks, keeping line positions, so that headings,
// links and tables inside code are never read as document structure.
function withoutFences(lines) {
  const result = [];
  let fence = null;
  for (const line of lines) {
    const match = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (match && match[1][0] === fence[0] && match[1].length >= fence.length && line.trim() === match[1]) fence = null;
      result.push("");
    } else if (match) {
      fence = match[1];
      result.push("");
    } else {
      result.push(line);
    }
  }
  return result;
}

// An ATX heading of exactly `level` hashes, as CommonMark reads it: up to three
// spaces before the hashes, a space or tab after them, and optional closing
// hashes. Returns the title, or null when the line is no such heading.
function atxHeading(line, level) {
  const match = new RegExp(`^ {0,3}#{${level}}(?:[ \\t]+(.*?))?[ \\t]*$`).exec(line);
  if (!match) return null;
  return (match[1] ?? "").replace(/(?:^|[ \t]+)#+$/, "").trim();
}

function readDoc(file) {
  const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const doc = { file, frontmatter: null, sections: [], prose: [] };
  let body = text;
  const match = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(text);
  if (match) {
    body = text.slice(match[0].length);
    try {
      doc.frontmatter = parseFrontmatter(match[1]);
    } catch (error) {
      problem(file, `frontmatter: ${error.message}`);
      doc.frontmatter = {};
    }
  }
  const raw = body.split("\n");
  doc.prose = withoutFences(raw);
  let section = null;
  doc.prose.forEach((line, index) => {
    const title = atxHeading(line, 1);
    if (title !== null) {
      section = { title, lines: [], raw: [] };
      doc.sections.push(section);
    } else if (section) {
      section.lines.push(line);
      section.raw.push(raw[index]);
    }
  });
  return doc;
}

function section(doc, title) {
  return doc.sections.find((candidate) => candidate.title === title);
}

function listMarkdown(dir) {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".md") && name !== "index.md")
    .sort()
    .map((name) => join(dir, name));
}

function listDirs(dir) {
  return readdirSync(dir)
    .filter((name) => !name.startsWith(".") && statSync(join(dir, name)).isDirectory())
    .sort();
}

// ---------------------------------------------------------------- shared checks

function checkCommonFrontmatter(doc, { types, lifecycles }) {
  const fm = doc.frontmatter;
  if (fm === null) {
    problem(doc.file, "has no frontmatter");
    doc.frontmatter = {};
    return;
  }
  if (!types.includes(fm.type)) problem(doc.file, `type must be ${types.join(" or ")}, found "${fm.type ?? ""}"`);
  for (const key of ["title", "description"]) {
    if (typeof fm[key] !== "string" || !fm[key]) problem(doc.file, `frontmatter is missing ${key}`);
  }
  if (!STATUSES.includes(fm.status)) problem(doc.file, `status must be ${STATUSES.join(" or ")}, found "${fm.status ?? ""}"`);
  if (!lifecycles.includes(fm.lifecycle)) {
    problem(doc.file, `lifecycle must be one of ${lifecycles.join(", ")}, found "${fm.lifecycle ?? ""}"`);
  }
  const generated = fm.generated;
  const isGenerated = generated && typeof generated === "object" && generated.by && generated.at;
  if (!isGenerated) {
    problem(doc.file, "generated must be { by: <skill>/<model-id>, at: <ISO 8601> }");
  }
  if (fm.verified !== undefined) {
    problem(doc.file, "verified is no longer used, delete it: the user confirms a doc by merging it");
  }
}

function checkSections(doc, required, optional = []) {
  const found = doc.sections.map((candidate) => candidate.title);
  const allowed = [...required, ...optional];
  for (const title of found) {
    if (!allowed.includes(title)) problem(doc.file, `unexpected section "# ${title}": the format has no such section`);
  }
  for (const title of required) {
    if (!found.includes(title)) problem(doc.file, `missing section "# ${title}"`);
  }
  const known = found.filter((title) => allowed.includes(title));
  const expected = allowed.filter((title) => known.includes(title));
  if (new Set(known).size !== known.length) {
    problem(doc.file, "a section appears more than once");
  } else if (known.join("|") !== expected.join("|")) {
    problem(doc.file, `sections are out of order: expected ${expected.join(", ")}`);
  }
  for (const candidate of doc.sections) {
    if (allowed.includes(candidate.title) && !candidate.raw.some((line) => line.trim())) {
      problem(doc.file, `section "# ${candidate.title}" is empty: a section with nothing to say holds the single line "None."`);
    }
  }
}

function checkLinks(doc, bundleRoot) {
  for (const line of doc.prose) {
    const text = line.replace(/`[^`]*`/g, "");
    for (const match of text.matchAll(/\[[^\]]*\]\(\s*<?([^)\s>]+)>?[^)]*\)/g)) {
      const target = match[1].split("#")[0].split("?")[0];
      if (!target || /^[a-z][a-z0-9+.-]*:/i.test(match[1])) continue;
      const path = target.startsWith("/") ? join(bundleRoot, target) : join(dirname(doc.file), target);
      if (!existsSync(path)) problem(doc.file, `link to ${match[1]} points at nothing`);
    }
  }
}

function indexEntries(doc, heading) {
  const lines = heading ? (section(doc, heading)?.lines ?? []) : doc.prose;
  const entries = [];
  for (const line of lines) {
    const match = /^\s*[*-]\s+\[[^\]]*\]\(([^)\s]+)\)(?:\s+-\s+(.*))?$/.exec(line);
    if (match) entries.push({ target: match[1].replace(/^\.\//, ""), description: (match[2] ?? "").trim() });
  }
  return entries;
}

function checkIndexLists(indexFile, heading, docs, bundleRoot) {
  if (!existsSync(indexFile)) {
    if (docs.length) problem(indexFile, "is missing: every folder with docs has an index.md");
    return;
  }
  const index = readDoc(indexFile);
  checkLinks(index, bundleRoot);
  const entries = indexEntries(index, heading);
  const where = heading ? ` under "# ${heading}"` : "";
  for (const doc of docs) {
    const name = relative(dirname(indexFile), doc.file);
    const matching = entries.filter((entry) => entry.target === name);
    if (matching.length === 0) {
      problem(indexFile, `does not list ${name}${where}`);
    } else if (matching.length > 1) {
      problem(indexFile, `lists ${name} more than once`);
    } else if (doc.frontmatter?.description && matching[0].description !== doc.frontmatter.description) {
      problem(indexFile, `description of ${name} differs from the description in its frontmatter`);
    }
  }
  return index;
}

function checkRootIndex(bundleRoot, domains) {
  const indexFile = join(bundleRoot, "index.md");
  if (!existsSync(indexFile)) {
    problem(indexFile, "is missing: the bundle root needs an index.md declaring okf_version");
    return;
  }
  const index = readDoc(indexFile);
  if (!index.frontmatter?.okf_version) problem(indexFile, "frontmatter must declare okf_version");
  const listed = indexEntries(index, "Domains").map((entry) => entry.target.replace(/\/$/, ""));
  for (const domain of domains) {
    if (!listed.includes(domain)) problem(indexFile, `does not list the ${domain}/ folder under "# Domains"`);
  }
}

function checkDomainIndexHasNoFrontmatter(index) {
  if (index && index.frontmatter !== null) problem(index.file, "has frontmatter: only the bundle root index carries any");
}

// ---------------------------------------------------------------- specs

function readSpec(file, domain) {
  const doc = readDoc(file);
  const spec = { ...doc, domain, rules: [], retired: [], stories: [] };

  checkCommonFrontmatter(spec, { types: ["FeatureSpec"], lifecycles: SPEC_LIFECYCLES });
  checkSections(spec, SPEC_SECTIONS, ["Retired"]);
  const fm = spec.frontmatter;

  let rule = null;
  for (const line of section(spec, "Rules")?.lines ?? []) {
    const heading = atxHeading(line, 2);
    if (heading !== null) {
      rule = { name: heading, statement: false, examples: [] };
      spec.rules.push(rule);
    } else if (rule && /^[*-] /.test(line)) {
      rule.examples.push(line);
    } else if (rule && line.trim() && !/^\s/.test(line)) {
      rule.statement = true;
    }
  }
  for (const { name, statement, examples } of spec.rules) {
    if (!RULE_NAME.test(name)) problem(file, `rule name "${name}" must be snake_case, with no prefix and no number in front`);
    if (!statement) problem(file, `rule ${name} has no statement: one sentence between the heading and the examples`);
    if (examples.length === 0) problem(file, `rule ${name} has no examples: at least one "situation → outcome" bullet`);
    for (const example of examples) {
      if (!example.includes("→")) problem(file, `rule ${name}: example "${example.trim()}" is not in the form "situation → outcome"`);
    }
  }

  for (const line of section(spec, "Retired")?.lines ?? []) {
    if (!/^[*-] /.test(line)) continue;
    const match = /^[*-] +`([^`]+)`/.exec(line);
    if (match) spec.retired.push(match[1]);
    else problem(file, `retired entry "${line.trim()}" must start with the rule name in backticks`);
  }

  let story = null;
  for (const line of section(spec, "User stories")?.lines ?? []) {
    const rulesLine = /^\s*Rules:\s*(.*)$/.exec(line);
    if (/^[*-] /.test(line)) {
      story = { text: line.trim(), rules: null };
      spec.stories.push(story);
    } else if (rulesLine && story) {
      story.rules = rulesLine[1].split(",").map((name) => name.trim().replace(/`/g, "")).filter(Boolean);
    }
  }
  for (const { text, rules } of spec.stories) {
    if (!rules || rules.length === 0) problem(file, `user story "${text}" has no "Rules:" line listing the rules it relies on`);
  }
  const ruleNames = spec.rules.map((candidate) => candidate.name);
  const inStories = new Set(spec.stories.flatMap((candidate) => candidate.rules ?? []));
  for (const name of ruleNames) {
    if (!inStories.has(name) && !inStories.has(`${domain}.${name}`)) {
      problem(file, `rule ${name} appears in no user story: every rule is listed on at least one "Rules:" line`);
    }
    if (spec.retired.includes(name)) problem(file, `rule ${name} is both under Rules and under Retired`);
  }

  const pending = fm.pending;
  if (pending !== undefined) {
    if (pending === null || typeof pending !== "object" || Array.isArray(pending)) {
      problem(file, "pending must be a map from rule name to new, changed or retired");
    } else {
      if (fm.lifecycle === "deprecated") problem(file, "a deprecated spec has no pending map: remove it");
      if (fm.lifecycle === "implemented") problem(file, "an implemented spec has no pending map: it is cleared when the work ships");
      for (const [name, value] of Object.entries(pending)) {
        if (!PENDING_VALUES.includes(value)) {
          problem(file, `pending.${name} must be new, changed or retired, found "${value}"`);
        } else if (value === "retired" && !spec.retired.includes(name)) {
          problem(file, `pending.${name} is retired, but ${name} is not listed under Retired`);
        } else if (value !== "retired" && !ruleNames.includes(name)) {
          problem(file, `pending.${name} is ${value}, but there is no rule ${name} under Rules`);
        }
      }
    }
  }
  spec.ref = `${domain}/${basename(file, ".md")}`;
  spec.needs = [];
  if (!("needs" in fm)) {
    problem(file, "frontmatter is missing needs: list the specs this feature cannot be built without, as <domain>/<feature>, or []");
  } else if (!Array.isArray(fm.needs)) {
    problem(file, "needs must be a list of specs as <domain>/<feature>, or []");
  } else {
    for (const ref of fm.needs) {
      if (typeof ref !== "string" || !SPEC_REF.test(ref)) {
        problem(file, `needs entry "${ref}" must name a spec as <domain>/<feature>, without .md`);
      } else if (spec.needs.includes(ref)) {
        problem(file, `needs lists ${ref} more than once`);
      } else {
        spec.needs.push(ref);
      }
    }
  }
  if (fm.lifecycle === "deprecated" && fm.status !== "deprecated") {
    problem(file, "lifecycle is deprecated, so status must be deprecated too");
  }
  return spec;
}

function loadSpecs(specsRoot) {
  const specs = [];
  if (!existsSync(specsRoot)) return { specs, domains: [] };
  const domains = listDirs(specsRoot);
  for (const domain of domains) {
    const dir = join(specsRoot, domain);
    const domainSpecs = listMarkdown(dir).map((file) => readSpec(file, domain));
    specs.push(...domainSpecs);
    for (const spec of domainSpecs) checkLinks(spec, specsRoot);
    checkDomainIndexHasNoFrontmatter(checkIndexLists(join(dir, "index.md"), null, domainSpecs, specsRoot));

    const owners = new Map();
    for (const spec of domainSpecs) {
      for (const { name } of spec.rules) owners.set(name, [...(owners.get(name) ?? []), spec]);
    }
    for (const [name, holders] of owners) {
      if (holders.length > 1) {
        const files = holders.map((spec) => relative(root, spec.file)).join(", ");
        for (const spec of holders) problem(spec.file, `rule name ${name} is used in ${files}: names are unique within a domain`);
      }
    }
    for (const spec of domainSpecs) {
      for (const name of spec.retired) {
        for (const holder of owners.get(name) ?? []) {
          if (holder !== spec) problem(holder.file, `rule name ${name} was retired in ${relative(root, spec.file)}: retired names are never reused`);
        }
      }
    }
  }
  checkRootIndex(specsRoot, domains);
  const rootIndex = join(specsRoot, "index.md");
  if (existsSync(rootIndex)) checkLinks(readDoc(rootIndex), specsRoot);
  return { specs, domains };
}

// ---------------------------------------------------------------- needs

const isDeprecated = (spec) => spec.frontmatter.status === "deprecated";

// Checks every spec's needs against the other specs and returns the graph of the
// specs still in use, as ref -> { spec, needs }, or null when it has a cycle.
function checkNeeds(specs) {
  const byRef = new Map(specs.map((spec) => [spec.ref, spec]));
  const graph = new Map();
  for (const spec of specs) {
    if (isDeprecated(spec)) continue;
    const needs = [];
    for (const ref of spec.needs) {
      const target = byRef.get(ref);
      if (ref === spec.ref) problem(spec.file, "needs lists the spec itself");
      else if (!target) problem(spec.file, `needs ${ref}, but there is no spec docs/specs/${ref}.md`);
      else if (isDeprecated(target)) problem(spec.file, `needs ${ref}, which is deprecated: the feature was removed`);
      else needs.push(ref);
    }
    graph.set(spec.ref, { spec, needs });
  }

  // A cycle is reported once, on every spec in it, with its path.
  const state = new Map();
  const path = [];
  let acyclic = true;
  const visit = (ref) => {
    state.set(ref, "open");
    path.push(ref);
    for (const next of graph.get(ref).needs) {
      if (state.get(next) === "open") {
        const cycle = [...path.slice(path.indexOf(next)), next];
        for (const member of new Set(cycle)) {
          problem(graph.get(member).spec.file, `needs form a cycle: ${cycle.join(" → ")}. Drop a need that is only a mention, or split a spec`);
        }
        acyclic = false;
      } else if (!state.has(next)) {
        visit(next);
      }
    }
    path.pop();
    state.set(ref, "done");
  };
  for (const ref of [...graph.keys()].sort()) if (!state.has(ref)) visit(ref);
  return acyclic ? graph : null;
}

function printOrder(specs, graph) {
  const level = new Map();
  const levelOf = (ref) => {
    if (!level.has(ref)) level.set(ref, Math.max(-1, ...graph.get(ref).needs.map(levelOf)) + 1);
    return level.get(ref);
  };
  const layers = [];
  for (const ref of [...graph.keys()].sort()) (layers[levelOf(ref)] ??= []).push(ref);
  const lifecycleOf = (ref) => graph.get(ref).spec.frontmatter.lifecycle;
  const describe = (ref) => `${ref} (${lifecycleOf(ref)})`;
  const isPast = (ref, done) => done.includes(lifecycleOf(ref));
  const ready = (lifecycle, done) =>
    [...graph.keys()]
      .sort()
      .filter((ref) => lifecycleOf(ref) === lifecycle && graph.get(ref).needs.every((need) => isPast(need, done)));
  const drafts = [...graph.keys()].sort().filter((ref) => lifecycleOf(ref) === "draft");
  const removals = specs.filter((spec) => isDeprecated(spec) && spec.frontmatter.lifecycle === "deprecated").map((spec) => spec.ref).sort();

  const list = (title, refs, line) => {
    console.log(`## ${title}\n`);
    console.log(refs.length ? refs.map(line).join("\n") : "None.");
    console.log("");
  };
  const withNeeds = (ref) => {
    const needs = graph.get(ref).needs;
    return `- ${ref}${needs.length ? `: needs ${needs.map(describe).join(", ")}` : ""}`;
  };
  // to-architecture takes every draft spec at once, so needs do not hold one back.
  list("To architect", [...drafts, ...removals], (ref) =>
    graph.has(ref) ? withNeeds(ref) : `- ${ref}: deprecated, to remove`,
  );
  list("Ready to ticket", ready("architected", ["ticketed", "implemented"]), withNeeds);
  list("Build order", layers.map((_, index) => index), (index) => `${index + 1}. ${layers[index].map(describe).join(", ")}`);
}

// ---------------------------------------------------------------- architecture

// Splits a table row on its unescaped pipes; an escaped pipe, \|, is a pipe in the cell.
function tableCells(line) {
  const cells = [];
  let current = "";
  const text = line.trim();
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\" && text[i + 1] === "|") {
      current += "|";
      i++;
    } else if (text[i] === "|") {
      cells.push(current);
      current = "";
    } else {
      current += text[i];
    }
  }
  cells.push(current);
  if (text.startsWith("|")) cells.shift();
  if (cells.length > 1 && /(?:^|[^\\])\|$/.test(text)) cells.pop();
  return cells.map((cell) => cell.trim());
}

// Splits an owner cell into the entry points or operations it lists, on the
// commas that are outside backticks and brackets, without the backticks.
function ownerParts(cell) {
  const parts = [];
  let depth = 0;
  let code = false;
  let current = "";
  for (const char of cell) {
    if (char === "`") code = !code;
    else if (!code && "([{".includes(char)) depth++;
    else if (!code && ")]}".includes(char)) depth--;
    else if (!code && depth === 0 && char === ",") {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts.map((part) => part.replace(/`/g, "").trim()).filter(Boolean);
}

function isSeparatorCell(cell) {
  return /^:?-+:?$/.test(cell);
}

function readGuardrails(file) {
  const doc = readDoc(file);
  checkCommonFrontmatter(doc, { types: ["Guardrails"], lifecycles: ARCH_LIFECYCLES });
  checkSections(doc, GUARDRAILS_SECTIONS);
  const content = (title) => (section(doc, title)?.lines ?? []).filter((line) => line.trim());
  const bullets = (title) => content(title).filter((line) => /^[*-] /.test(line));
  const isCommand = (line) => /^`[^`]+`$/.test(line.trim());

  const gate = content("Gate");
  if (gate.length && !isCommand(gate[0])) {
    problem(file, "Gate: the first line must be the gate command, alone on the line and in backticks");
  }
  const layout = content("Layout");
  if (layout.length && !(isCommand(layout[0]) && layout[0].includes("<domain>"))) {
    problem(file, "Layout: the first line must be the path pattern for a domain's code, alone on the line and in backticks, with <domain> in it");
  }
  const protectedPaths = [];
  for (const line of bullets("Protected")) {
    const match = /^[*-] +`([^`]+)`/.exec(line);
    if (match) protectedPaths.push(match[1]);
    else problem(file, `Protected: "${line.trim()}" must start with a path or glob in backticks`);
  }
  if (section(doc, "Protected") && !protectedPaths.includes("docs/architecture/guardrails.md")) {
    problem(file, "Protected must list `docs/architecture/guardrails.md`: the guardrails protect themselves");
  }
  for (const line of bullets("Banned markers")) {
    if (!/^[*-] +`[^`]+`/.test(line)) problem(file, `Banned markers: "${line.trim()}" must start with the marker in backticks`);
  }
  for (const title of ["Banned markers", "Review only"]) {
    const lines = content(title);
    if (lines.length && bullets(title).length === 0 && lines.join("").trim() !== "None.") {
      problem(file, `${title} must be a bullet list, or the single line "None."`);
    }
  }
  return doc;
}

// The accounts at outside services, each with the variables that hold its keys.
function readSetup(file) {
  const doc = { ...readDoc(file), accounts: [], links: [] };
  checkCommonFrontmatter(doc, { types: ["Setup"], lifecycles: ARCH_LIFECYCLES });
  checkSections(doc, SETUP_SECTIONS);

  let account = null;
  for (const line of section(doc, "Accounts")?.lines ?? []) {
    const heading = atxHeading(line, 2);
    if (heading !== null) {
      account = { name: heading, variables: [], neededBy: [] };
      doc.accounts.push(account);
      continue;
    }
    if (!account) continue;
    const needed = /^Needed by:(.*)$/.exec(line.trim());
    if (needed) {
      for (const match of needed[1].matchAll(/`([^`]+)`/g)) account.neededBy.push(match[1].trim());
    } else if (line.trim().startsWith("|")) {
      const cell = tableCells(line)[0];
      if (cell === "Variable" || isSeparatorCell(cell)) continue;
      const variable = /^`([A-Z][A-Z0-9_]*)`$/.exec(cell);
      if (variable) account.variables.push(variable[1]);
      else problem(file, `${account.name}: "${cell}" must be the name of an environment variable, in capitals and in backticks`);
    }
  }
  if (section(doc, "Accounts") && doc.accounts.length === 0) {
    problem(file, 'Accounts has no "##" heading: a project that needs no account has no outside setup file');
  }
  const names = doc.accounts.map(({ name }) => name);
  for (const name of new Set(names)) {
    if (names.filter((candidate) => candidate === name).length > 1) problem(file, `account ${name} appears more than once`);
  }
  // fnox.toml says where each value is read from, so a variable it lacks never reaches a program.
  const fnoxFile = join(root, "fnox.toml");
  const fnox = existsSync(fnoxFile) ? readFileSync(fnoxFile, "utf8") : null;
  if (fnox === null) problem(fnoxFile, "is missing: it says where the variables of docs/architecture/outside-setup.md are read from");
  const fnoxFiles = fnox === null ? [] : [fnox, ...readFnoxImports(fnoxFile, fnox)];
  const inFnox = (variable) => fnoxFiles.some((content) => new RegExp(`^\\s*(?:${variable}\\s*=|\\[secrets\\.${variable}\\])`, "m").test(content));
  const holders = new Map();
  for (const { name, variables, neededBy } of doc.accounts) {
    if (variables.length === 0) problem(file, `${name}: has no table of variables, so nothing can tell whether it is set up`);
    if (neededBy.length === 0) problem(file, `${name}: has no "Needed by:" line naming an entry point in backticks`);
    for (const entryPoint of neededBy) doc.links.push({ label: `${name}: Needed by`, name: entryPoint });
    for (const variable of variables) {
      if (fnox !== null && !inFnox(variable)) problem(fnoxFile, `does not name ${variable}, a variable of ${name} in docs/architecture/outside-setup.md`);
      if (holders.has(variable)) problem(file, `${name}: ${variable} is already a variable of ${holders.get(variable)}`);
      else holders.set(variable, name);
    }
  }
  return doc;
}

function readFnoxImports(fnoxFile, fnox) {
  const imports = /^\s*import\s*=\s*\[([^\]]*)\]/m.exec(fnox)?.[1] ?? "";
  return [...imports.matchAll(/["']([^"']+)["']/g)].flatMap(([, path]) => {
    const file = join(dirname(fnoxFile), path);
    if (!existsSync(file)) problem(fnoxFile, `imports ${path}, which does not exist`);
    else if (/^\.?fnox\.[^.]+\.toml$/.test(basename(file))) problem(fnoxFile, `imports ${path}, which fnox takes for the file of a profile and skips: name it with a dash, as in fnox-public.toml`);
    else return [readFileSync(file, "utf8")];
    return [];
  });
}

// The naming rule of the codebase-design skill asks for a verb and its object.
// A script cannot tell a verb from a noun, but a name of one word is always a
// bare verb or a bare noun. Only a signature that starts a line and opens with
// its name is read; anything else in the code block is left alone.
const SIGNATURE = /^(?:(?:export|declare|async|function)\s+)*([A-Za-z_$][\w$]*)\s*(?:<[^()]*>)?\(/;
const SEVERAL_WORDS = /[a-z0-9][A-Z]|[A-Za-z0-9]_[A-Za-z0-9]/;

function checkOperationNames(module) {
  if (module.frontmatter?.status === "deprecated") return;
  let fence = null;
  for (const line of section(module, "Interface")?.raw ?? []) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (!fence) {
      if (marker) fence = marker[1];
      continue;
    }
    if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && line.trim() === marker[1]) {
      fence = null;
      continue;
    }
    const name = SIGNATURE.exec(line)?.[1];
    if (name && !SEVERAL_WORDS.test(name)) {
      problem(module.file, `Interface: operation \`${name}\` is a single word: name it with a verb and what it acts on or answers, as the naming rule of the codebase-design skill says`);
    }
  }
}

// The naming rule of the codebase-design skill asks for whole words. These are
// the abbreviations and catch-all words a name most often hides behind; a word
// of a name is matched whole, in camelCase, PascalCase or snake_case.
const VAGUE_WORDS = new Set(["ref", "refs", "info", "obj", "tmp", "util", "utils", "mgr", "cfg", "ctx"]);

function nameWords(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[\s_$]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

// Reads every name in the code blocks of a section: comments, quoted text and
// Mermaid diagrams are left out, since they are no names.
function checkNameWords(doc, title, reported = new Set()) {
  if (doc.frontmatter?.status === "deprecated") return;
  let fence = null;
  let skipped = false;
  for (const line of section(doc, title)?.raw ?? []) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (!fence) {
      if (marker) {
        fence = marker[1];
        skipped = /mermaid/i.test(line);
      }
      continue;
    }
    if (skipped) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && line.trim() === marker[1]) fence = null;
      continue;
    }
    if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && line.trim() === marker[1]) {
      fence = null;
      continue;
    }
    const code = line
      .replace(/\/\/.*$|--.*$/, "")
      .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`/g, "");
    for (const [name] of code.matchAll(/[A-Za-z_$][\w$]*/g)) {
      const word = nameWords(name).find((candidate) => VAGUE_WORDS.has(candidate));
      if (!word || reported.has(name)) continue;
      reported.add(name);
      problem(doc.file, `${title}: \`${name}\` holds the word "${word}": name it with whole words that say what it holds, as the naming rule of the codebase-design skill says`);
    }
  }
}

// A part of an owner cell that names an entry point or operation of another
// file, as a link to it: [`GET /orders/{orderId}`](entry-points.md).
const LINKED_PART = /^\[(.+)\]\(\s*<?([^)\s>]+)>?\s*\)$/;

// Reads a Rules owned table: | Rule | <where its examples are tested> |. The
// second cell may list several entry points or operations, separated by commas.
// Those of this file are kept in `parts`; those of another file, written as
// links, in `linked`, with the file resolved from this one.
// `column` is the second column's header; `alias` is an older header still read.
function readRulesOwned(doc, column, alias) {
  const owned = [];
  const what = column.toLowerCase();
  for (const line of section(doc, "Rules owned")?.lines ?? []) {
    if (!line.trim().startsWith("|")) continue;
    const cells = tableCells(line);
    const ref = cells[0].replace(/`/g, "");
    if (isSeparatorCell(ref)) continue;
    if (ref === "Rule") {
      const header = cells[1] ?? "";
      if (header !== column && header !== alias) problem(doc.file, `Rules owned: the second column is "${header}": name it "${column}"`);
      continue;
    }
    const match = RULE_REF.exec(ref);
    if (!match) {
      problem(doc.file, `Rules owned: "${cells[0]}" is not a rule reference of the form <domain>.<rule_name>`);
      continue;
    }
    const parts = [];
    const linked = [];
    for (const part of ownerParts(cells[1] ?? "")) {
      const link = LINKED_PART.exec(part);
      if (!link) {
        parts.push(part);
        continue;
      }
      const target = link[2].split("#")[0];
      linked.push({ name: link[1].trim(), target, file: resolve(dirname(doc.file), target) });
    }
    if (parts.length + linked.length === 0) problem(doc.file, `Rules owned: ${ref} has no ${what}`);
    owned.push({ ref, domain: match[1], name: match[2], parts, linked });
  }
  const refs = owned.map((candidate) => candidate.ref);
  for (const ref of new Set(refs)) {
    if (refs.filter((candidate) => candidate === ref).length > 1) problem(doc.file, `Rules owned lists ${ref} more than once`);
  }
  return owned;
}

// A data file or an entry points file is never marked for removal: what it no
// longer holds is deleted from it.
function checkNotDeprecated(doc) {
  if (doc.frontmatter?.status === "deprecated") {
    problem(doc.file, "status: deprecated is for shared modules and decisions; remove an entry point, store or column by deleting it");
  }
}

const isFence = (line) => /^ {0,3}(`{3,}|~{3,})/.test(line);
const STORE_REF = /(?<![\w./])([a-z0-9][a-z0-9-]*)\.([a-z][a-z0-9_]*)(?![\w.])/g;

function readData(file, domain) {
  const doc = { ...readDoc(file), domain, kind: "Data", storeRefs: [] };
  checkCommonFrontmatter(doc, { types: ["Data"], lifecycles: ARCH_LIFECYCLES });
  checkSections(doc, DATA_SECTIONS);
  checkNotDeprecated(doc);
  checkNameWords(doc, "Stores");
  const stores = section(doc, "Stores");
  if (stores) {
    const content = stores.raw.filter((line) => line.trim());
    if (content.length && !content.some(isFence) && !(content.length === 1 && content[0].trim() === "None.")) {
      problem(file, 'Stores must hold the definitions in a fenced code block, or the single line "None."');
    }
    // Rule references: in prose, and in code only after a comment marker (-- or //), because a
    // schema-qualified name such as orders.refunds looks like a rule reference.
    let fence = null;
    for (const line of stores.raw) {
      if (isFence(line)) {
        fence = fence === null ? line.trim().replace(/^[`~]+/, "").trim().toLowerCase() : null;
        continue;
      }
      const comment = /(?:--|\/\/)(.*)$/.exec(line);
      const text = fence !== null ? (comment ? comment[1] : "") : line;
      for (const match of text.matchAll(STORE_REF)) doc.storeRefs.push({ ref: match[0], domain: match[1] });
      // In SQL, every reference says what a deletion does to it, on the same line.
      const code = comment ? line.slice(0, comment.index) : line;
      if (fence !== null && fence.includes("sql") && /\breferences\b/i.test(code) && !/\bon\s+delete\b/i.test(code)) {
        problem(file, `Stores: "${code.trim()}" references a table without saying what a deletion does: add on delete on the same line`);
      }
      // A closed set of values is an enum type, never a check that lists the values.
      const listed = fence !== null && fence.includes("sql") ? /\bcheck\s*\(\s*([\w"]+)\s+in\s*\(/i.exec(code) : null;
      if (listed) {
        problem(file, `Stores: the check on ${listed[1]} lists its values: declare them once as an enum type and use it as the column's type, as the rule on closed sets of values in the codebase-design skill says`);
      }
    }
  }
  return doc;
}

// A rule named in a data file's Stores exists in docs/specs/ and is in use, or
// its spec still awaits architecture. Only names whose first part is a domain
// are read as rule references.
function checkStoreRefs(specs, domainDocs, inScope) {
  const { rules } = ownership(specs, []);
  const domains = new Set(specs.map((spec) => spec.domain));
  for (const doc of domainDocs) {
    for (const { ref, domain } of doc.storeRefs ?? []) {
      if (!domains.has(domain)) continue;
      const rule = rules.get(ref);
      if (!rule) problem(doc.file, `Stores: names ${ref}, but there is no rule ${ref} in docs/specs/`);
      else if (rule.retired && !awaitsArchitecture(rule.spec, inScope)) problem(doc.file, `Stores: names ${ref}, which is retired or its spec is deprecated`);
    }
  }
}

// An entry points file has an optional Types section first, one free section per
// kind of entry point, each made of ## headings or the line "None.", and Rules owned last.
const ENTRY_POINT_LINKS = /^(Calls|Sent by):(.*)$/;

function readEntryPoints(file, domain) {
  const doc = { ...readDoc(file), domain, kind: "EntryPoints", entryPoints: [], owned: [], links: [] };
  checkCommonFrontmatter(doc, { types: ["EntryPoints"], lifecycles: ARCH_LIFECYCLES });
  checkNotDeprecated(doc);
  const titles = doc.sections.map((candidate) => candidate.title);
  if (new Set(titles).size !== titles.length) problem(file, "a section appears more than once");
  if (!titles.includes("Rules owned")) problem(file, 'missing section "# Rules owned"');
  else if (titles[titles.length - 1] !== "Rules owned") problem(file, 'section "# Rules owned" must be the last');
  const namesReported = new Set();
  for (const candidate of doc.sections) {
    const content = candidate.raw.filter((line) => line.trim());
    if (content.length === 0) {
      problem(file, `section "# ${candidate.title}" is empty: a section with nothing to say holds the single line "None."`);
      continue;
    }
    if (candidate.title === "Rules owned") continue;
    checkNameWords(doc, candidate.title, namesReported);
    if (candidate.title === "Types") {
      if (doc.sections[0] !== candidate) problem(file, 'section "# Types" must be the first');
      if (!candidate.raw.some(isFence)) problem(file, 'section "# Types" must hold the types in a fenced code block');
      continue;
    }
    // Calls: and Sent by: name other entry points, in backticks, read outside code blocks.
    for (const line of candidate.lines) {
      const match = ENTRY_POINT_LINKS.exec(line.trim());
      if (!match) continue;
      const names = [...match[2].matchAll(/`([^`]+)`/g)].map((name) => name[1].trim());
      if (names.length === 0) problem(file, `${match[1]}: names no entry point: name each in backticks`);
      for (const name of names) doc.links.push({ label: match[1], name });
    }
    const headings = candidate.lines
      .map((line) => atxHeading(line, 2)?.replace(/`/g, "").trim())
      .filter(Boolean);
    for (const heading of headings) {
      if (heading === "Flow") problem(file, `section "# ${candidate.title}": "## Flow" is no entry point: a flow is a Mermaid block under its entry point, with no heading`);
    }
    const entryPoints = headings.filter((heading) => heading !== "Flow");
    if (entryPoints.length === 0 && !(content.length === 1 && content[0].trim() === "None.")) {
      problem(file, `section "# ${candidate.title}" has no entry point: one "##" heading per entry point, or the single line "None."`);
    }
    doc.entryPoints.push(...entryPoints);
  }
  for (const name of new Set(doc.entryPoints)) {
    if (doc.entryPoints.filter((candidate) => candidate === name).length > 1) problem(file, `entry point ${name} appears more than once`);
  }
  doc.owned = readRulesOwned(doc, "Entry point");
  for (const { ref, parts } of doc.owned) {
    for (const part of parts) {
      if (!doc.entryPoints.includes(part)) {
        problem(file, `Rules owned: ${ref} names the entry point "${part}", which is not a "##" heading in this file`);
      }
    }
  }
  return doc;
}

function readModule(file, domain) {
  const module = { ...readDoc(file), domain, kind: "Module", owned: [] };
  checkCommonFrontmatter(module, { types: ["Module"], lifecycles: ARCH_LIFECYCLES });
  checkSections(module, MODULE_SECTIONS);
  checkOperationNames(module);
  checkNameWords(module, "Interface");
  module.owned = readRulesOwned(module, "Operation", "Seam");
  for (const { ref, parts } of module.owned) {
    for (const part of parts) {
      const name = operationName(part);
      if (name && !hasOperation(module, name)) {
        problem(module.file, `Rules owned: ${ref} names the operation "${name}", which does not appear in the Interface section`);
      }
    }
  }
  return module;
}

// An operation is named without backticks and without a trailing argument list.
function operationName(part) {
  return part.replace(/\s*\(.*\)$/, "").trim();
}

// An operation is a name in the Interface section, read as plain text.
function hasOperation(module, name) {
  const interfaceText = (section(module, "Interface")?.raw ?? []).join("\n");
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w$])${escaped}(?![\\w$])`).test(interfaceText);
}

// A Rules owned row may link to an entry point or operation of another file,
// where some of the rule's examples fall. The file must be an entry points file
// or a shared module of a domain, and must hold the name.
function checkLinkedParts(owners, domainDocs) {
  const byFile = new Map(domainDocs.map((doc) => [doc.file, doc]));
  for (const doc of owners) {
    for (const { ref, linked } of doc.owned) {
      for (const { name, target, file } of linked) {
        const linkedDoc = byFile.get(file);
        if (!linkedDoc || !["EntryPoints", "Module"].includes(linkedDoc.kind)) {
          problem(doc.file, `Rules owned: ${ref} links "${name}" to ${target}, which is not an entry points file or a shared module file under docs/architecture/<domain>/`);
        } else if (linkedDoc.kind === "EntryPoints" && !linkedDoc.entryPoints.includes(name)) {
          problem(doc.file, `Rules owned: ${ref} links the entry point "${name}" to ${target}, which has no such "##" heading`);
        } else if (linkedDoc.kind === "Module" && !hasOperation(linkedDoc, operationName(name))) {
          problem(doc.file, `Rules owned: ${ref} links the operation "${operationName(name)}" to ${target}, whose Interface section does not name it`);
        }
      }
    }
  }
}

// Every entry point, and every shared module not marked for removal, is a place
// some rule is tested at: a Rules owned row names it, in its own file or as a
// link from another. A place no row names is tested by no rule, so no ticket
// builds it. The rows of a shared module marked for removal name nothing.
function checkPlacesTested(owners) {
  const named = new Map(owners.map((doc) => [doc.file, new Set()]));
  for (const doc of owners) {
    if (doc.kind === "Module" && doc.frontmatter.status === "deprecated") continue;
    for (const { parts, linked } of doc.owned) {
      for (const part of parts) named.get(doc.file).add(part);
      for (const { name, file } of linked) named.get(file)?.add(name);
    }
  }
  for (const doc of owners) {
    const names = named.get(doc.file);
    if (doc.kind === "EntryPoints") {
      for (const name of doc.entryPoints) {
        if (!names.has(name)) problem(doc.file, `entry point \`${name}\` is named in no Rules owned row, so no rule tests it`);
      }
    } else if (doc.frontmatter.status !== "deprecated" && names.size === 0) {
      problem(doc.file, "no Rules owned row names an operation of this shared module, so no rule tests it");
    }
  }
}

function readDomainFile(file, domain) {
  const name = basename(file);
  if (name === DATA_FILE) return readData(file, domain);
  if (name === ENTRY_POINTS_FILE) return readEntryPoints(file, domain);
  return readModule(file, domain);
}

function loadArchitecture(archRoot, specDomains, hasSpecs) {
  const domainDocs = [];
  const decisions = [];
  if (!existsSync(archRoot)) return { domainDocs, owners: [], modules: [], decisions, guardrails: null, setup: null, domains: [] };

  const guardrailsFile = join(archRoot, "guardrails.md");
  const guardrails = existsSync(guardrailsFile) ? readGuardrails(guardrailsFile) : null;
  if (guardrails) checkLinks(guardrails, archRoot);
  const setupFile = join(archRoot, "outside-setup.md");
  const setup = existsSync(setupFile) ? readSetup(setupFile) : null;
  if (setup) checkLinks(setup, archRoot);

  for (const file of listMarkdown(archRoot)) {
    if (file === guardrailsFile || file === setupFile) continue;
    const decision = readDoc(file);
    checkCommonFrontmatter(decision, { types: ["Decision"], lifecycles: ARCH_LIFECYCLES });
    if (!decision.prose.some((line) => line.trim())) problem(file, "has no body: say what was decided and why");
    checkLinks(decision, archRoot);
    decisions.push(decision);
  }

  const domains = listDirs(archRoot);
  for (const domain of domains) {
    const dir = join(archRoot, domain);
    if (hasSpecs && !specDomains.includes(domain)) {
      problem(dir, "is not a domain under docs/specs/: domain folders use the same names");
    }
    const docs = listMarkdown(dir).map((file) => readDomainFile(file, domain));
    for (const required of [DATA_FILE, ENTRY_POINTS_FILE]) {
      if (!existsSync(join(dir, required))) {
        problem(join(dir, required), "is missing: every domain folder has a data file and an entry points file, holding None. when there is nothing to say");
      }
    }
    for (const doc of docs) checkLinks(doc, archRoot);
    checkDomainIndexHasNoFrontmatter(checkIndexLists(join(dir, "index.md"), null, docs, archRoot));
    domainDocs.push(...docs);
  }

  // Calls:, Sent by: and Needed by: name entry points of any domain.
  const allEntryPoints = new Set(domainDocs.flatMap((doc) => doc.entryPoints ?? []));
  for (const doc of setup ? [...domainDocs, setup] : domainDocs) {
    for (const { label, name } of doc.links ?? []) {
      if (!allEntryPoints.has(name)) problem(doc.file, `${label}: names "${name}", which is no "##" heading in any entry points file`);
    }
  }

  if (domainDocs.length && !guardrails) {
    problem(guardrailsFile, "is missing: once a domain is architected, the guardrails file says what the gate is and where each domain's code lives");
  }

  checkRootIndex(archRoot, domains);
  checkIndexLists(join(archRoot, "index.md"), "Decisions", decisions, archRoot);
  if (guardrails) checkIndexLists(join(archRoot, "index.md"), "Guardrails", [guardrails], archRoot);
  if (setup) checkIndexLists(join(archRoot, "index.md"), "Outside setup", [setup], archRoot);
  const owners = domainDocs.filter((doc) => doc.kind === "EntryPoints" || doc.kind === "Module");
  checkLinkedParts(owners, domainDocs);
  checkPlacesTested(owners);
  const modules = domainDocs.filter((doc) => doc.kind === "Module");
  return { domainDocs, owners, modules, decisions, guardrails, setup, domains };
}

// ---------------------------------------------------------------- rule ownership

// Owners are entry points files and shared modules. A shared module marked
// for removal owns nothing any more.
function ownership(specs, owners) {
  const rules = new Map();
  for (const spec of specs) {
    const specRetired = spec.frontmatter.status === "deprecated";
    for (const { name } of spec.rules) rules.set(`${spec.domain}.${name}`, { spec, name, retired: specRetired, owners: [] });
    for (const name of spec.retired) {
      const ref = `${spec.domain}.${name}`;
      if (!rules.has(ref)) rules.set(ref, { spec, name, retired: true, owners: [] });
    }
  }
  const unknown = [];
  for (const doc of owners) {
    if (doc.kind === "Module" && doc.frontmatter.status === "deprecated") continue;
    for (const owned of doc.owned) {
      const rule = rules.get(owned.ref);
      if (rule) rule.owners.push({ doc, at: testedAt(owned) });
      else unknown.push({ doc, ref: owned.ref });
    }
  }
  return { rules, unknown };
}

// The tested-at cell as the coverage table prints it: the names of this file
// as written, and each linked name followed by its file, from docs/architecture.
function testedAt({ parts, linked }) {
  const archRoot = join(root, "docs", "architecture");
  return [...parts, ...linked.map(({ name, file }) => `${name} (${relative(archRoot, file)})`)].join(", ");
}

// Architecture has not processed a spec yet while it is draft or deprecated,
// unless the caller says this session is architecting it.
function awaitsArchitecture(spec, inScope) {
  return ["draft", "deprecated"].includes(spec.frontmatter.lifecycle) && !inScope.has(spec.file);
}

function checkOwnership(specs, owners, inScope) {
  const { rules, unknown } = ownership(specs, owners);
  for (const { doc, ref } of unknown) {
    problem(doc.file, `Rules owned: there is no rule ${ref} in docs/specs/`);
  }
  for (const [ref, { spec, name, retired, owners }] of rules) {
    const waiting = awaitsArchitecture(spec, inScope);
    const names = owners.map((owner) => relative(root, owner.doc.file)).join(", ");
    if (retired) {
      if (owners.length && !waiting) {
        for (const owner of owners) {
          problem(owner.doc.file, `Rules owned: ${ref} is retired or its spec is deprecated: remove it from the table`);
        }
      }
      continue;
    }
    if (owners.length > 1) {
      problem(spec.file, `rule ${ref} is owned ${owners.length} times (${names}): every rule is owned exactly once, by an entry point or a shared module`);
    }
    const pending = spec.frontmatter.pending;
    const isNew = !pending || pending[name] === "new";
    if (owners.length === 0 && !(waiting && isNew)) {
      problem(spec.file, `rule ${ref} is owned by no entry point or shared module: add it to the Rules owned table of the entry point that carries it, or of the shared module that decides it`);
    }
  }
}

function printCoverage(specs, owners, domains) {
  const { rules } = ownership(specs, owners);
  const known = [...new Set(specs.map((spec) => spec.domain))].sort();
  for (const domain of domains) {
    if (!known.includes(domain)) usageError(`no domain "${domain}" under docs/specs/`);
  }
  for (const domain of domains.length ? domains : known) {
    console.log(`## ${domain}\n`);
    console.log("| Rule | Owner | Tested at |");
    console.log("| --- | --- | --- |");
    for (const [ref, { spec, retired, owners }] of rules) {
      if (spec.domain !== domain || retired) continue;
      const ownerCell = owners.length
        ? owners.map((owner) => relative(join(root, "docs", "architecture"), owner.doc.file)).join(", ")
        : "UNOWNED";
      const atCell = owners.map((owner) => owner.at).join(", ") || "-";
      console.log(`| \`${ref}\` | ${ownerCell}${owners.length > 1 ? " (OWNED TWICE)" : ""} | ${atCell} |`);
    }
    console.log("");
  }
}

// ---------------------------------------------------------------- outside setup

// Says which variables have a value in the environment, which fnox fills. Names only, never a value.
function printSetup(setup, wanted) {
  if (!setup) {
    if (wanted.length) usageError("there is no docs/architecture/outside-setup.md, so it has no accounts");
    console.log("check-docs: no docs/architecture/outside-setup.md here, no account is needed");
    return;
  }
  const broken = problems.filter(({ file }) => file === relative(root, setup.file));
  if (broken.length) {
    problems.splice(0, problems.length, ...broken);
    reportProblems();
    return;
  }
  for (const name of wanted) {
    if (!setup.accounts.some((account) => account.name === name)) usageError(`${name} is not an account of docs/architecture/outside-setup.md`);
  }
  for (const { name, variables } of setup.accounts) {
    if (wanted.length && !wanted.includes(name)) continue;
    const missing = variables.filter((variable) => !process.env[variable]?.trim());
    console.log(missing.length ? `${name}: missing ${missing.join(", ")}` : `${name}: set up`);
    if (missing.length) process.exitCode = 1;
  }
}

// ---------------------------------------------------------------- tickets

// The rules of a spec that still need work, as rule name -> new, changed or retired.
// Empty unless architecture has dealt with the spec and the work has not shipped.
function rulesNeedingWork(spec) {
  const work = new Map();
  const { lifecycle, status, pending } = spec.frontmatter;
  if (!["architected", "ticketed"].includes(lifecycle)) return work;
  if (status === "deprecated") {
    for (const { name } of spec.rules) work.set(name, "retired");
  } else if (pending && typeof pending === "object") {
    for (const [name, change] of Object.entries(pending)) work.set(name, change);
  } else {
    for (const { name } of spec.rules) work.set(name, "new");
  }
  return work;
}

function readTicket(file) {
  const doc = readDoc(file);
  const fm = doc.frontmatter ?? {};
  const name = file.split(/[\\/]/).pop();
  const list = (key) => {
    if (fm[key] === undefined) return [];
    if (Array.isArray(fm[key]) && fm[key].every((item) => typeof item === "string")) return fm[key];
    problem(file, `${key} must be a list, as in ${key}: [a, b]`);
    return [];
  };
  const ticket = { file, id: name.replace(/\.md$/, ""), closes: list("closes"), blockedBy: list("blocked_by"), kind: fm.kind, subject: fm.subject, account: fm.account };

  if (doc.frontmatter === null) problem(file, "has no frontmatter");
  if (!TICKET_FILE.test(name)) problem(file, "must be named <NN>-<slug>.md: a number, then the title in kebab-case");
  if (fm.type !== "Ticket") problem(file, `type must be Ticket, found "${fm.type ?? ""}"`);
  if (typeof fm.title !== "string" || !fm.title) problem(file, "frontmatter is missing title");
  if (!TICKET_STATUSES.includes(fm.status)) problem(file, `status must be one of ${TICKET_STATUSES.join(", ")}, found "${fm.status ?? ""}"`);
  if (fm.status === "needs-architecture" && (typeof fm.reason !== "string" || !fm.reason.trim())) {
    problem(file, "status is needs-architecture, so reason must say what the contract lacks");
  }
  if (fm.reason !== undefined && fm.status !== "needs-architecture") problem(file, "reason belongs only to status: needs-architecture");
  if (fm.kind === "follow-up" && (typeof fm.why !== "string" || !fm.why.trim())) {
    problem(file, "is a follow-up, so why must say what has to be done or decided");
  }
  if (fm.why !== undefined && fm.kind !== "follow-up") problem(file, "why belongs only to kind: follow-up");
  if (fm.status === "needs-decision" && fm.kind !== "follow-up") problem(file, "status needs-decision belongs only to kind: follow-up");
  if (fm.status === "needs-decision" && (typeof fm.recommendation !== "string" || !fm.recommendation.trim())) {
    problem(file, "status is needs-decision, so recommendation must give the answer you would choose, and why");
  }
  if (fm.recommendation !== undefined && fm.kind !== "follow-up") problem(file, "recommendation belongs only to kind: follow-up");
  if (fm.account !== undefined && fm.kind !== "setup") problem(file, "account belongs only to kind: setup");
  if (doc.prose.some((line) => line.trim()) || doc.sections.length) {
    problem(file, "has a body: a ticket is its frontmatter only. What to build is in the spec, the shape is in the architecture docs");
  }
  return ticket;
}

function checkTickets(dir, specs, architecture, inScope) {
  if (!existsSync(dir)) usageError(`no directory ${dir}`);
  const tickets = listMarkdown(dir).map(readTicket);
  const ids = new Set(tickets.map((ticket) => ticket.id));

  const rules = new Map();
  for (const spec of specs) {
    const work = rulesNeedingWork(spec);
    for (const name of [...spec.rules.map((rule) => rule.name), ...spec.retired]) {
      rules.set(`${spec.domain}.${name}`, { spec, change: work.get(name) });
    }
  }
  const archDocs = new Map(
    [...architecture.domainDocs, ...architecture.decisions, ...(architecture.guardrails ? [architecture.guardrails] : [])].map((doc) => [doc.file, doc]),
  );
  const guardrailsFile = architecture.guardrails?.file;
  const { setup } = architecture;

  const closedBy = new Map();
  const setUpBy = new Map();
  for (const ticket of tickets) {
    const { file, closes, kind, subject } = ticket;
    for (const ref of closes) {
      const rule = rules.get(ref);
      if (!rule) {
        problem(file, `closes ${ref}, but there is no such rule in docs/specs/`);
      } else if (!rule.change) {
        const lifecycle = rule.spec.frontmatter.lifecycle;
        const why = ["architected", "ticketed"].includes(lifecycle) ? "it is not in the spec's pending map" : `its spec is ${lifecycle}`;
        problem(file, `closes ${ref}, but that rule needs no work: ${why}`);
      }
      closedBy.set(ref, [...(closedBy.get(ref) ?? []), ticket]);
    }

    if (closes.length) {
      if (kind !== undefined || subject !== undefined) problem(file, "closes rules, so it has no kind and no subject");
    } else if (!TICKET_KINDS.includes(kind)) {
      problem(file, `closes no rule, so it needs a kind (${TICKET_KINDS.join(", ")}) and a subject. There is no ticket for building a layer`);
    } else if (kind === "follow-up") {
      if (typeof subject !== "string" || !subject || !existsSync(resolve(root, subject))) {
        problem(file, `subject must be a file that exists, as a path from the project root, found "${subject ?? ""}"`);
      }
    } else if (kind === "setup") {
      if (!setup || typeof subject !== "string" || resolve(root, subject) !== setup.file) {
        problem(file, "a setup ticket's subject is docs/architecture/outside-setup.md");
      } else if (!setup.accounts.some(({ name }) => name === ticket.account)) {
        problem(file, `account must be an account of ${subject}, found "${ticket.account ?? ""}"`);
      } else if (setUpBy.has(ticket.account)) {
        problem(file, `account ${ticket.account} is already set up by ${setUpBy.get(ticket.account)}`);
      } else {
        setUpBy.set(ticket.account, ticket.id);
      }
    } else {
      const doc = typeof subject === "string" ? archDocs.get(resolve(root, subject)) : undefined;
      if (!doc) {
        problem(file, `subject must be an architecture doc, as a path from the project root, found "${subject ?? ""}"`);
      } else if (kind === "gate" && doc.file !== guardrailsFile) {
        problem(file, "a gate ticket's subject is docs/architecture/guardrails.md");
      } else if (kind === "removal" && !["Data", "EntryPoints"].includes(doc.kind) && doc.frontmatter.status !== "deprecated") {
        // A removed entry point, store or column is deleted from its file, so
        // that file is the subject; a shared module or decision stays, marked.
        problem(file, "a removal ticket's subject is a data or entry points file, or a shared module or decision marked for removal (status: deprecated)");
      }
    }

    for (const blocker of ticket.blockedBy) {
      if (/^#\d+$/.test(blocker)) continue;
      if (blocker === ticket.id) problem(file, "is blocked by itself");
      else if (!ids.has(blocker)) problem(file, `blocked_by names ${blocker}, which is not a ticket in this directory or an issue number`);
    }
  }

  for (const [ref, holders] of closedBy) {
    if (holders.length > 1) {
      const names = holders.map((ticket) => ticket.id).join(", ");
      for (const ticket of holders) problem(ticket.file, `rule ${ref} is closed by ${names}: every rule is closed by exactly one ticket`);
    }
  }
  for (const spec of specs) {
    if (!inScope.has(spec.file)) continue;
    const work = rulesNeedingWork(spec);
    if (!["architected", "ticketed"].includes(spec.frontmatter.lifecycle)) {
      problem(spec.file, `is in scope but its lifecycle is ${spec.frontmatter.lifecycle}: tickets are cut from specs that are architected`);
    }
    for (const name of work.keys()) {
      const ref = `${spec.domain}.${name}`;
      if (!closedBy.has(ref)) problem(spec.file, `rule ${ref} is closed by no ticket: every rule that needs work goes into exactly one`);
    }
  }

  const byId = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  const state = new Map();
  const visit = (ticket, trail) => {
    if (state.get(ticket.id) === "done") return;
    if (state.get(ticket.id) === "open") {
      const cycle = [...trail.slice(trail.indexOf(ticket.id)), ticket.id].join(" -> ");
      problem(ticket.file, `blocking edges form a cycle: ${cycle}`);
      return;
    }
    state.set(ticket.id, "open");
    for (const blocker of ticket.blockedBy) {
      if (byId.has(blocker) && blocker !== ticket.id) visit(byId.get(blocker), [...trail, ticket.id]);
    }
    state.set(ticket.id, "done");
  };
  for (const ticket of tickets) visit(ticket, []);

  if (architecture.guardrails?.frontmatter.lifecycle === "architected" && !tickets.some((ticket) => ticket.kind === "gate")) {
    problem(guardrailsFile, "is architected, so the gate is not in place yet: cut a gate ticket");
  }
  return tickets;
}

// ---------------------------------------------------------------- merged or not

function git(...args) {
  const { status, stdout } = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
  return status === 0 ? stdout : null;
}

function findMainBranch() {
  const candidates = ["origin/HEAD", "origin/main", "origin/master", "main", "master"];
  const found = candidates.find((name) => git("rev-parse", "--verify", "--quiet", `${name}^{commit}`) !== null);
  return found && git("rev-parse", "--abbrev-ref", found).trim();
}

// Without git, or without a main branch, there is nothing to compare with and nothing to say.
function noticeUnmergedDocs() {
  const mainBranch = findMainBranch();
  if (!mainBranch) return;
  const folders = ["docs/specs", "docs/architecture"];
  // A change of lifecycle alone is a skill's own bookkeeping: there is nothing in it to confirm.
  const changed = git("diff", "--name-only", "--relative", "-z", "-I^lifecycle: ", mainBranch, "--", ...folders) ?? "";
  const added = git("ls-files", "--others", "--exclude-standard", "-z", "--", ...folders) ?? "";
  for (const file of `${changed}${added}`.split("\0")) {
    if (file.endsWith(".md") && basename(file) !== "index.md") notice(join(root, file), `not merged yet (differs from ${mainBranch})`);
  }
}

// ---------------------------------------------------------------- main

function main() {
  const args = parseArgs(process.argv.slice(2));
  root = args.root;
  const specsRoot = join(root, "docs", "specs");
  const archRoot = join(root, "docs", "architecture");
  if (!existsSync(specsRoot) && !existsSync(archRoot)) {
    console.log("check-docs: no docs/specs or docs/architecture here, nothing to check");
    return;
  }

  const { specs, domains } = loadSpecs(specsRoot);

  const graph = checkNeeds(specs);
  if (args.command === "order") {
    // Only broken needs stop the order; other problems are check's business.
    const broken = problems.filter(({ message }) => /^(needs|frontmatter is missing needs)/.test(message));
    if (broken.length === 0) {
      printOrder(specs, graph);
      return;
    }
    problems.splice(0, problems.length, ...broken);
    reportProblems();
    return;
  }
  const architecture = loadArchitecture(archRoot, domains, existsSync(specsRoot));
  const { owners, modules, decisions } = architecture;

  if (args.command === "setup") {
    printSetup(architecture.setup, args.accounts);
    return;
  }
  if (args.command === "coverage") {
    printCoverage(specs, owners, args.domains);
    return;
  }

  const inScope = new Set();
  for (const path of args.inScope) {
    const file = [resolve(path), resolve(root, path)].find((candidate) => specs.some((spec) => spec.file === candidate));
    if (!file) usageError(`--in-scope ${path} is not a spec under docs/specs/`);
    inScope.add(file);
  }
  checkOwnership(specs, owners, inScope);
  checkStoreRefs(specs, architecture.domainDocs, inScope);
  const tickets = args.command === "tickets" ? checkTickets(resolve(root, args.ticketsDir), specs, architecture, inScope) : null;
  noticeUnmergedDocs();
  if (args.command === "tickets") {
    // Tickets are cut only from a design the user has confirmed.
    for (const { file, message } of notices.splice(0)) problems.push({ file, message: `${message}: tickets are cut only from merged docs` });
  }

  if (problems.length === 0) {
    printNotices();
    const ruleCount = specs.reduce((count, spec) => count + spec.rules.length, 0);
    const counted = tickets
      ? `${tickets.length} tickets closing ${new Set(tickets.flatMap((ticket) => ticket.closes)).size} rules`
      : `${specs.length} specs, ${ruleCount} rules, ${architecture.domains.length} architected domains, ${modules.length} shared modules, ${decisions.length} decisions`;
    console.log(`check-docs: OK (${counted})${unmergedCount()}`);
    return;
  }
  reportProblems();
}

// Notices come after any problems, in a block of their own, so they are never read as one.
function printNotices() {
  if (notices.length === 0) return;
  notices.sort((a, b) => a.file.localeCompare(b.file));
  for (const { file, message } of notices) console.log(`${file}: ${message}`);
  console.log("");
}

function unmergedCount() {
  return notices.length ? `, ${notices.length} doc${notices.length === 1 ? "" : "s"} not merged yet` : "";
}

function reportProblems() {
  const seen = new Set();
  const unique = problems.filter(({ file, message }) => !seen.has(`${file}\n${message}`) && seen.add(`${file}\n${message}`));
  unique.sort((a, b) => a.file.localeCompare(b.file));
  for (const { file, message } of unique) console.log(`${file}: ${message}`);
  console.log("");
  printNotices();
  console.log(`check-docs: ${unique.length} problem${unique.length === 1 ? "" : "s"}${unmergedCount()}`);
  process.exitCode = 1;
}

main();
