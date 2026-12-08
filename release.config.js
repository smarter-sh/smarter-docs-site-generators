// semantic-release versions the repository, and every package with the same version (doc/adr/010-ci-cd.md), from the
// conventional commit messages, with the same rules and release notes as Smarter's other repositories. It runs on each
// push to main, and to alpha and beta, whose releases are prereleases (.github/workflows/pushMain.yml). Publishing to
// npm and PyPI is done by hand, with `make publish`, from main.
//
// Only main commits release files. Every release writes its version into each package (setVersion), tags the commit
// v<version> and creates a GitHub release. On main, it also updates CHANGELOG.md, and @semantic-release/git commits it
// with the versions before it tags. A prerelease from alpha or beta commits nothing: it tags the pushed commit as it
// is, so its tag carries main's last version. When both main and alpha committed these files, each release on main and
// each prerelease on alpha changed the same lines, and every pull request from alpha to main conflicted on them. alpha
// now never changes them, so neither that pull request nor the merge of main back into alpha after a release
// (pushMain.yml) can conflict on them.
//
// A prerelease doesn't move HEAD, so @semantic-release/exec's successCmd tells pushMain.yml that a release was
// published, and its version, in $GITHUB_OUTPUT (unset in a local run).
import { execSync } from "node:child_process";
import process from "node:process";

const RELEASE_BRANCH = "main";

/** The branch being released: the workflow's ref, or the checkout's branch, e.g. for a local dry run. */
function currentBranch() {
  return process.env.GITHUB_REF_NAME || execSync("git rev-parse --abbrev-ref HEAD").toString().trim();
}

const commitsReleaseFiles = currentBranch() === RELEASE_BRANCH;

const setVersion = [
  "npm version --no-git-tag-version --allow-same-version ${nextRelease.version}",
  "(cd docusaurus && npm version --no-git-tag-version --allow-same-version ${nextRelease.version})",
  'sed -i -E \'s/^version = "[^"]+"/version = "${nextRelease.version}"/\' mkdocs/pyproject.toml sphinx/pyproject.toml',
  'sed -i -E \'s/^__version__ = "[^"]+"/__version__ = "${nextRelease.version}"/\' mkdocs/src/mkdocs_smarter_chat/__init__.py sphinx/src/sphinx_smarter_chat/__init__.py',
].join(" && ");

const reportRelease =
  'if [ -n "$GITHUB_OUTPUT" ]; then ' +
  '{ echo new_release_published=true; echo version=${nextRelease.version}; } >> "$GITHUB_OUTPUT"; fi';

const changelog = [
  "@semantic-release/changelog",
  {
    changelogFile: "CHANGELOG.md",
    changelogTitle: `# Change Log\n\nAll notable changes to this project will be documented in this file.\n\nThe format is based on [Keep a Changelog](http://keepachangelog.com/) and this project adheres to [Semantic Versioning](http://semver.org/).\n\n`,
  },
];
const commit = [
  "@semantic-release/git",
  {
    assets: [
      "CHANGELOG.md",
      "package.json",
      "package-lock.json",
      "docusaurus/package.json",
      "docusaurus/package-lock.json",
      "mkdocs/pyproject.toml",
      "sphinx/pyproject.toml",
      "mkdocs/src/mkdocs_smarter_chat/__init__.py",
      "sphinx/src/sphinx_smarter_chat/__init__.py",
    ],
    message: "chore(release): ${nextRelease.version} [skip ci]\n\n${nextRelease.notes}",
  },
];

export default {
  branches: [RELEASE_BRANCH, { name: "beta", prerelease: true }, { name: "alpha", prerelease: true }],
  plugins: [
    [
      "@semantic-release/commit-analyzer",
      {
        preset: "conventionalcommits",
        releaseRules: [
          { type: "docs", release: false },
          { type: "test", release: false },
          { type: "style", release: false },
          { type: "refactor", release: false },
        ],
        parserOpts: { noteKeywords: ["BREAKING CHANGE", "BREAKING CHANGES"] },
      },
    ],
    [
      "@semantic-release/release-notes-generator",
      {
        preset: "conventionalcommits",
        presetConfig: {
          types: [
            { type: "feat", section: "Features", hidden: false },
            { type: "fix", section: "Bug Fixes", hidden: false },
            { type: "refactor", section: "Refactoring", hidden: false },
            { type: "perf", section: "Performance", hidden: false },
          ],
        },
      },
    ],
    ...(commitsReleaseFiles ? [changelog] : []),
    ["@semantic-release/exec", { prepareCmd: setVersion, successCmd: reportRelease }],
    "@semantic-release/github",
    ...(commitsReleaseFiles ? [commit] : []),
  ],
};
