const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");

// Runs the real release.sh against a local git remote. Only the build, signing, and GitHub are faked.
const tools = {
  // releases holds "<published|draft> <tag>" lines, newest first.
  gh: `case "$1 $2" in
  "release list")
    if [[ "$*" == *--exclude-drafts* ]]; then sed -n 's/^published //p' "$FIXTURE/releases" | head -n 1
    else sed 's/^[a-z]* //' "$FIXTURE/releases" | head -n 1; fi ;;
  "release view") grep -q " $3$" "$FIXTURE/releases" ;;
  "release create")
    git ls-remote --exit-code origin "refs/tags/$3" >/dev/null || exit 1
    if [[ -e "$FIXTURE/fail" ]]; then
      if [[ "$(cat "$FIXTURE/fail")" == draft ]]; then sed -i.bak "1s/^/draft $3\\\\
/" "$FIXTURE/releases"; fi
      rm "$FIXTURE/fail"; echo "HTTP 502" >&2; exit 1
    fi
    sed -i.bak "1s/^/published $3\\\\
/" "$FIXTURE/releases" ;;
  *) exit 2 ;;
esac`,
  vp: `while [[ "$1" != --build-version ]]; do shift; done
mkdir -p release && echo zip >"release/HYR-Code-$2-arm64.zip"`,
  ditto: `if [[ "$1" == -x ]]; then
  mkdir -p "$4/HYR Code.app/Contents/Resources"
  echo "owner: HYRMedia-LLC" >"$4/HYR Code.app/Contents/Resources/app-update.yml"
else echo zip >"$5"; fi`,
  security: `echo '1) "Developer ID Application: HYRMedia, LLC"'`,
  asc: `echo '{"status": "Accepted"}'`,
  stat: "echo 4",
  codesign: "",
  xcrun: "",
  spctl: "",
};

function fixture(t) {
  const root = fs.mkdtempSync(join(tmpdir(), "t3-hardened-release-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const checkout = join(root, "checkout");
  const hardened = join(checkout, ".github/hardened");
  const osxSign = "node_modules/.pnpm/@electron+osx-sign@2.0.0/node_modules/@electron/osx-sign";
  for (const directory of [join(root, "bin"), hardened, join(checkout, osxSign)]) {
    fs.mkdirSync(directory, { recursive: true });
  }
  for (const [name, body] of Object.entries(tools)) {
    fs.writeFileSync(join(root, "bin", name), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
  }
  fs.copyFileSync(join(__dirname, "../hardened/release.sh"), join(hardened, "release.sh"));
  fs.writeFileSync(join(hardened, "sign.mjs"), "");
  fs.writeFileSync(
    join(hardened, "hardened.patch"),
    "--- a/app.txt\n+++ b/app.txt\n@@ -1 +1 @@\n-app\n+hardened\n",
  );
  fs.writeFileSync(join(checkout, "app.txt"), "app\n");
  fs.writeFileSync(join(checkout, ".gitignore"), "node_modules\nrelease\n");
  fs.writeFileSync(join(root, "releases"), "published v1.0.5\n");

  const env = {
    PATH: `${join(root, "bin")}:${process.env.PATH}`,
    HOME: root,
    FIXTURE: root,
    T3_HARDENED_OUT: join(root, "out"),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.com",
    GIT_COMMITTER_NAME: "fixture",
    GIT_COMMITTER_EMAIL: "fixture@example.com",
  };
  const git = (...args) => {
    const result = spawnSync("git", args, { cwd: checkout, env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const commit = (message) => {
    git("add", ".");
    git("commit", "--quiet", "--allow-empty", "-m", message);
    return git("rev-parse", "HEAD");
  };
  git("init", "--quiet", "--bare", join(root, "remote.git"));
  git("init", "--quiet", ".");
  git("remote", "add", "origin", join(root, "remote.git"));
  return {
    commit,
    git,
    head: commit("initial"),
    failNextPublication: (how) => fs.writeFileSync(join(root, "fail"), how),
    notes: (version) => fs.readFileSync(join(root, "out", version, "notes.md"), "utf8"),
    releases: () => fs.readFileSync(join(root, "releases"), "utf8").trim().split("\n"),
    release: (...args) =>
      spawnSync("bash", [join(hardened, "release.sh"), ...args], { env, encoding: "utf8" }),
    remoteTag: (tag) =>
      git("ls-remote", "origin", `refs/tags/${tag}^{}`).split("\t")[0] || undefined,
  };
}

test("publishes the version whose publication failed when the commit is the same", (t) => {
  const f = fixture(t);
  f.failNextPublication("no draft");
  assert.notEqual(f.release().status, 0);
  assert.equal(f.remoteTag("v1.0.6"), f.head);

  const retry = f.release();
  assert.equal(retry.status, 0, retry.stderr);
  assert.deepEqual(f.releases(), ["published v1.0.6", "published v1.0.5"]);
  assert.equal(f.remoteTag("v1.0.6"), f.head);
});

test("publishes the next free version when the failed publication tagged another commit", (t) => {
  const f = fixture(t);
  f.failNextPublication("no draft");
  assert.notEqual(f.release().status, 0);
  const repaired = f.commit("repair");

  const explicit = f.release("--version", "1.0.6");
  assert.notEqual(explicit.status, 0);
  assert.match(explicit.stderr, /Tag v1\.0\.6 already exists on another commit/);
  assert.doesNotMatch(explicit.stdout, /Building/);

  const retry = f.release();
  assert.equal(retry.status, 0, retry.stderr);
  assert.deepEqual(f.releases(), ["published v1.0.7", "published v1.0.5"]);
  assert.equal(f.remoteTag("v1.0.6"), f.head);
  assert.equal(f.remoteTag("v1.0.7"), repaired);
});

test("publishes the next free version when the failed publication left a draft", (t) => {
  const f = fixture(t);
  f.failNextPublication("draft");
  assert.notEqual(f.release().status, 0);

  const retry = f.release();
  assert.equal(retry.status, 0, retry.stderr);
  assert.deepEqual(f.releases(), ["published v1.0.7", "draft v1.0.6", "published v1.0.5"]);
  assert.match(f.notes("1.0.7"), /compare\/v1\.0\.5\.\.\.v1\.0\.7/);
});
