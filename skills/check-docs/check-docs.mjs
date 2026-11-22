#!/usr/bin/env node
// Deterministic integrity checks for the docs/specs and docs/architecture bundles.
// The rules it enforces are the ones written in to-spec/FORMAT.md and
// to-architecture/FORMAT.md: when a format changes, change this file with it.
// No dependencies: Node's standard library only.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const USAGE = `Usage:
  check-docs.mjs check [--root <dir>] [--in-scope <spec-file>]...
  check-docs.mjs coverage [--root <dir>] [<domain>...]

  check      Report every broken format rule. Exits 1 if there is any.
  coverage   Print the rule -> module -> seam table, for the given domains or all of them.

  --root      Project root holding docs/. Default: the current directory.
  --in-scope  A spec being architected right now. Its rules must all be owned,
              even though its lifecycle still says draft.`;

const SPEC_SECTIONS = ["Purpose", "Actors", "User stories", "Rules", "Out of scope"];
const MODULE_SECTIONS = ["Purpose", "Interface", "Seam and dependencies", "Data", "Rules owned", "Left to implementation"];
const GUARDRAILS_SECTIONS = ["Gate", "Layout", "Protected", "Banned markers", "Review only"];
const DEPENDENCY_CATEGORIES = ["in process", "local substitutable", "remote but owned", "true external"];
const SPEC_LIFECYCLES = ["draft", "architected", "ticketed", "implemented", "deprecated"];
const ARCH_LIFECYCLES = ["architected", "ticketed", "implemented"];
const STATUSES = ["stable", "deprecated"];
const PENDING_VALUES = ["new", "changed", "retired"];
const RULE_NAME = /^[a-z][a-z0-9_]*$/;
const RULE_REF = /^([a-z0-9][a-z0-9-]*)\.([a-z][a-z0-9_]*)$/;

// ---------------------------------------------------------------- arguments

function parseArgs(argv) {
  const args = { command: argv[0], root: process.cwd(), inScope: [], domains: [] };
  if (args.command !== "check" && args.command !== "coverage") usageError();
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
    } else {
      usageError(`unexpected argument ${arg}`);
    }
  }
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
let root = "";

function problem(file, message) {
  problems.push({ file: relative(root, file), message });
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
    const heading = /^# +(.+?)\s*$/.exec(line);
    if (heading) {
      section = { title: heading[1], lines: [], raw: [] };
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
  if (!generated || typeof generated !== "object" || !generated.by || !generated.at) {
    problem(doc.file, "generated must be { by: <skill>/<model-id>, at: <ISO 8601> }");
  }
  const verified = fm.verified;
  if (!Array.isArray(verified) || verified.length !== 1 || !verified[0]?.by || !verified[0]?.at) {
    problem(doc.file, "verified must be a list with exactly one { by, at } entry: replace it on every write, never append");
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
    const heading = /^## +(.+?)\s*$/.exec(line);
    if (heading) {
      rule = { name: heading[1], statement: false, examples: [] };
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

// ---------------------------------------------------------------- architecture

function tableCells(line) {
  return line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
}

function isSeparatorCell(cell) {
  return /^:?-+:?$/.test(cell);
}

function resolveLink(target, file, bundleRoot) {
  const path = target.split("#")[0];
  return path.startsWith("/") ? join(bundleRoot, path) : join(dirname(file), path);
}

function readDependencies(module, archRoot) {
  const lines = section(module, "Seam and dependencies")?.lines;
  if (!lines) return;
  const file = module.file;
  if (!lines.some((line) => line.includes("**Seam:**"))) {
    problem(file, 'Seam and dependencies has no "**Seam:**" line saying where the module is tested');
  }
  let rows = 0;
  for (const line of lines) {
    if (!line.trim().startsWith("|")) continue;
    const [dependency, category = "", adapters = ""] = tableCells(line);
    if (dependency === "Dependency" || isSeparatorCell(dependency)) continue;
    rows++;
    const name = dependency.replace(/\[([^\]]*)\]\([^)]*\)/, "$1") || "(unnamed)";
    if (!DEPENDENCY_CATEGORIES.includes(category.toLowerCase().replace(/-/g, " "))) {
      problem(file, `dependency ${name}: category must be In-process, Local-substitutable, Remote but owned or True external, found "${category}"`);
    }
    if (!adapters) problem(file, `dependency ${name} has no adapters: name the production and test adapters, or write "None."`);
    const link = /\[[^\]]*\]\(([^)\s]+)\)/.exec(dependency);
    if (link) module.dependencies.push({ name, target: resolveLink(link[1], file, archRoot) });
  }
  if (rows === 0 && !lines.some((line) => line.trim() === "No dependencies.")) {
    problem(file, 'Seam and dependencies lists no dependencies: add the dependency table, or the line "No dependencies."');
  }
}

// A linked dependency is an allowed import edge, so it has to end at a module
// that exists in the target state.
function checkDependencies(modules) {
  const byFile = new Map(modules.map((module) => [module.file, module]));
  for (const module of modules) {
    const seen = new Set();
    for (const { name, target } of module.dependencies) {
      const dependency = byFile.get(target);
      if (seen.has(target)) problem(module.file, `dependency ${name} is listed more than once`);
      seen.add(target);
      if (target === module.file) {
        problem(module.file, "lists itself as a dependency");
      } else if (!dependency) {
        problem(module.file, `dependency ${name} links to something that is not a module doc: only a link to a module's doc allows reaching it`);
      } else if (dependency.frontmatter.status === "deprecated" && module.frontmatter.status !== "deprecated") {
        problem(module.file, `dependency ${name} is marked for removal: the target state cannot depend on it`);
      }
    }
  }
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
  if (layout.length && !(isCommand(layout[0]) && layout[0].includes("<module>"))) {
    problem(file, "Layout: the first line must be the path pattern for a module's code, alone on the line and in backticks, with <module> in it");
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

function readModule(file, domain, archRoot) {
  const doc = readDoc(file);
  const module = { ...doc, domain, owned: [], dependencies: [] };
  checkCommonFrontmatter(module, { types: ["Module"], lifecycles: ARCH_LIFECYCLES });
  checkSections(module, MODULE_SECTIONS);
  readDependencies(module, archRoot);

  for (const line of section(module, "Rules owned")?.lines ?? []) {
    if (!line.trim().startsWith("|")) continue;
    const cells = tableCells(line);
    const ref = cells[0].replace(/`/g, "");
    if (ref === "Rule" || isSeparatorCell(ref)) continue;
    const match = RULE_REF.exec(ref);
    if (!match) {
      problem(file, `Rules owned: "${cells[0]}" is not a rule reference of the form <domain>.<rule_name>`);
      continue;
    }
    const seam = (cells[1] ?? "").replace(/`/g, "");
    if (!seam) problem(file, `Rules owned: ${ref} has no seam`);
    module.owned.push({ ref, domain: match[1], name: match[2], seam });
  }
  const refs = module.owned.map((owned) => owned.ref);
  for (const ref of new Set(refs)) {
    if (refs.filter((candidate) => candidate === ref).length > 1) problem(file, `Rules owned lists ${ref} more than once`);
  }
  return module;
}

function loadArchitecture(archRoot, specDomains, hasSpecs) {
  const modules = [];
  const decisions = [];
  if (!existsSync(archRoot)) return { modules, decisions };

  const guardrailsFile = join(archRoot, "guardrails.md");
  const guardrails = existsSync(guardrailsFile) ? readGuardrails(guardrailsFile) : null;
  if (guardrails) checkLinks(guardrails, archRoot);

  for (const file of listMarkdown(archRoot)) {
    if (file === guardrailsFile) continue;
    const decision = readDoc(file);
    checkCommonFrontmatter(decision, { types: ["Decision"], lifecycles: ARCH_LIFECYCLES });
    if (!decision.prose.some((line) => line.trim())) problem(file, "has no body: say what was decided and why");
    checkLinks(decision, archRoot);
    decisions.push(decision);
  }

  const domains = listDirs(archRoot);
  for (const domain of domains) {
    if (hasSpecs && domain !== "shared" && !specDomains.includes(domain)) {
      problem(join(archRoot, domain), `is not a domain under docs/specs/: domain folders use the same names, or "shared"`);
    }
    const dir = join(archRoot, domain);
    const domainModules = listMarkdown(dir).map((file) => readModule(file, domain, archRoot));
    for (const module of domainModules) checkLinks(module, archRoot);
    checkDomainIndexHasNoFrontmatter(checkIndexLists(join(dir, "index.md"), null, domainModules, archRoot));
    modules.push(...domainModules);
  }

  checkDependencies(modules);
  if (modules.length && !guardrails) {
    problem(guardrailsFile, "is missing: once there is a module doc, the guardrails file says what the gate is and where modules live");
  }

  checkRootIndex(archRoot, domains);
  checkIndexLists(join(archRoot, "index.md"), "Decisions", decisions, archRoot);
  if (guardrails) checkIndexLists(join(archRoot, "index.md"), "Guardrails", [guardrails], archRoot);
  return { modules, decisions };
}

// ---------------------------------------------------------------- rule ownership

function ownership(specs, modules) {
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
  for (const module of modules) {
    if (module.frontmatter.status === "deprecated") continue;
    for (const owned of module.owned) {
      const rule = rules.get(owned.ref);
      if (rule) rule.owners.push({ module, seam: owned.seam });
      else unknown.push({ module, ref: owned.ref });
    }
  }
  return { rules, unknown };
}

// Architecture has not processed a spec yet while it is draft or deprecated,
// unless the caller says this session is architecting it.
function awaitsArchitecture(spec, inScope) {
  return ["draft", "deprecated"].includes(spec.frontmatter.lifecycle) && !inScope.has(spec.file);
}

function checkOwnership(specs, modules, inScope) {
  const { rules, unknown } = ownership(specs, modules);
  for (const { module, ref } of unknown) {
    problem(module.file, `Rules owned: there is no rule ${ref} in docs/specs/`);
  }
  for (const [ref, { spec, name, retired, owners }] of rules) {
    const waiting = awaitsArchitecture(spec, inScope);
    const names = owners.map((owner) => relative(root, owner.module.file)).join(", ");
    if (retired) {
      if (owners.length && !waiting) {
        for (const owner of owners) {
          problem(owner.module.file, `Rules owned: ${ref} is retired or its spec is deprecated: remove it from the table`);
        }
      }
      continue;
    }
    if (owners.length > 1) {
      problem(spec.file, `rule ${ref} is owned by ${owners.length} modules (${names}): every rule is owned by exactly one`);
    }
    const pending = spec.frontmatter.pending;
    const isNew = !pending || pending[name] === "new";
    if (owners.length === 0 && !(waiting && isNew)) {
      problem(spec.file, `rule ${ref} is owned by no module: add it to one module's Rules owned table`);
    }
  }
}

function printCoverage(specs, modules, domains) {
  const { rules } = ownership(specs, modules);
  const known = [...new Set(specs.map((spec) => spec.domain))].sort();
  for (const domain of domains) {
    if (!known.includes(domain)) usageError(`no domain "${domain}" under docs/specs/`);
  }
  for (const domain of domains.length ? domains : known) {
    console.log(`## ${domain}\n`);
    console.log("| Rule | Module | Seam |");
    console.log("| --- | --- | --- |");
    for (const [ref, { spec, retired, owners }] of rules) {
      if (spec.domain !== domain || retired) continue;
      const moduleCell = owners.length
        ? owners.map((owner) => relative(join(root, "docs", "architecture"), owner.module.file)).join(", ")
        : "UNOWNED";
      const seamCell = owners.map((owner) => owner.seam).join(", ") || "-";
      console.log(`| \`${ref}\` | ${moduleCell}${owners.length > 1 ? " (OWNED TWICE)" : ""} | ${seamCell} |`);
    }
    console.log("");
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
  const { modules, decisions } = loadArchitecture(archRoot, domains, existsSync(specsRoot));

  if (args.command === "coverage") {
    printCoverage(specs, modules, args.domains);
    return;
  }

  const inScope = new Set();
  for (const path of args.inScope) {
    const file = [resolve(path), resolve(root, path)].find((candidate) => specs.some((spec) => spec.file === candidate));
    if (!file) usageError(`--in-scope ${path} is not a spec under docs/specs/`);
    inScope.add(file);
  }
  checkOwnership(specs, modules, inScope);

  if (problems.length === 0) {
    const ruleCount = specs.reduce((count, spec) => count + spec.rules.length, 0);
    console.log(`check-docs: OK (${specs.length} specs, ${ruleCount} rules, ${modules.length} modules, ${decisions.length} decisions)`);
    return;
  }
  const seen = new Set();
  const unique = problems.filter(({ file, message }) => !seen.has(`${file}\n${message}`) && seen.add(`${file}\n${message}`));
  unique.sort((a, b) => a.file.localeCompare(b.file));
  for (const { file, message } of unique) console.log(`${file}: ${message}`);
  console.log(`\ncheck-docs: ${unique.length} problem${unique.length === 1 ? "" : "s"}`);
  process.exitCode = 1;
}

main();
