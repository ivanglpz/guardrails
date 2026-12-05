import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { compareVersions, parseVersion, planRelease } from "../dist/core/domain/release.js";

const run = (command, args) => execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tryRun = (command, args) => {
  try {
    return run(command, args);
  } catch {
    return null;
  }
};

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const published = tryRun("npm", ["view", pkg.name, "version"]);
const tags = run("git", ["tag", "--list", "v*"]).split("\n").filter((tag) => parseVersion(tag) !== null);

function ensureTag(version) {
  const tag = `v${version}`;
  if (tags.includes(tag)) return { tag, rev: tag };
  const introduced = run("git", ["log", "--reverse", "--format=%H", `-S"version": "${version}"`, "--", "package.json"]).split("\n")[0];
  if (introduced === undefined || introduced === "" || tryRun("git", ["merge-base", "--is-ancestor", introduced, "HEAD"]) === null) return null;
  if (process.env.RELEASE_DRY_RUN) {
    console.log(`release: would tag ${tag} at ${introduced.slice(0, 8)} (published to npm without a tag)`);
    return { tag, rev: introduced };
  }
  run("git", ["tag", tag, introduced]);
  run("git", ["push", "origin", tag]);
  console.log(`release: tagged ${tag} at ${introduced.slice(0, 8)} (published to npm without a tag)`);
  return { tag, rev: tag };
}

const healed = published === null || parseVersion(published) === null ? null : ensureTag(published);
const known = [...tags.map((tag) => ({ tag, rev: tag })), ...(healed === null || tags.includes(healed.tag) ? [] : [healed])];
const last = known.toSorted((a, b) => compareVersions(parseVersion(a.tag), parseVersion(b.tag))).at(-1) ?? null;
const lastTag = last === null ? null : last.tag;
const range = last === null ? "HEAD" : `${last.rev}..HEAD`;
const messages = run("git", ["log", range, "--format=%B%x00"])
  .split("\0")
  .map((message) => message.trim())
  .filter((message) => message !== "");
const plan = planRelease(published, lastTag, messages);
const alreadyOnNpm = plan.next !== null && tryRun("npm", ["view", `${pkg.name}@${plan.next}`, "version"]) !== null;

console.log(JSON.stringify({ published, lastTag, commits: messages.length, ...plan, alreadyOnNpm }));
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, [`release=${String(plan.next !== null)}`, `version=${plan.next ?? ""}`, `skip_publish=${String(alreadyOnNpm)}`, ""].join("\n"));
}
