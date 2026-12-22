#!/usr/bin/env bash
# Publish the local code to GitHub as a new version: main + branch vX.Y.Z + tag vX.Y.Z.
#
#   bash scripts/github-release.sh                      # version from package.json (now v0.4.0)
#   DRY_RUN=1 bash scripts/github-release.sh            # show what would happen, push nothing
#   NEW=v0.5.0 OLD=v0.4.0 bash scripts/github-release.sh  # pick the versions yourself
#
# What it does, in order:
#   1. checks: inside the repo, remote is github.com/longtokit/longtokit, no .env / .data / keys staged
#   2. keeps the current origin/main as branch + tag OLD (skipped if they already exist)
#   3. commits the local code as NEW on top of main, tags it NEW
#   4. pushes main, branch NEW and tag NEW
# Uses the git login you already have on this Mac (the one you pushed with before).
set -euo pipefail

cd "$(dirname "$0")/.."
PKG_VERSION="$(sed -n 's/^  "version": "\(.*\)",$/\1/p' package.json | head -1)"
NEW="${NEW:-v$PKG_VERSION}"
OLD="${OLD:-v0.3.0}"
[ "$NEW" != "$OLD" ] || { echo "NEW and OLD are both $NEW: bump package.json first" >&2; exit 1; }
REPO_URL="https://github.com/longtokit/longtokit.git"
DRY="${DRY_RUN:-}"

cd "$(dirname "$0")/.."
say() { printf '\033[1;34m▸ %s\033[0m\n' "$*"; }
die() { printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }
run() { if [ -n "$DRY" ]; then printf '  (dry run) %s\n' "$*"; else "$@"; fi; }

# ---------- 1. checks ----------
command -v git >/dev/null || die "git is not installed"
[ -d .git ] || die "no .git here: run this from longtokit-on-sol-n-evm (git init + git remote add origin $REPO_URL first)"
origin="$(git remote get-url origin 2>/dev/null || true)"
case "$origin" in
  *github.com/longtokit/longtokit*) ;;
  *) die "origin is '$origin', expected $REPO_URL" ;;
esac
branch="$(git rev-parse --abbrev-ref HEAD)"
[ "$branch" = "main" ] || die "you are on '$branch': switch to main first (git checkout main)"

say "Fetching GitHub"
git fetch origin --tags --prune
git rev-parse --verify -q origin/main >/dev/null || die "origin/main not found on GitHub"
git merge-base --is-ancestor origin/main HEAD || die "local main is not based on GitHub main: run 'git pull --rebase origin main' and try again"

# ---------- 2. freeze GitHub main as v0.2.0 ----------
old_sha="$(git rev-parse origin/main)"
if git ls-remote --exit-code --heads origin "$OLD" >/dev/null 2>&1; then
  say "Branch $OLD already exists on GitHub: kept as it is"
else
  say "Branch $OLD ← current GitHub main ($(git log -1 --format='%h %s' "$old_sha"))"
  run git push origin "$old_sha:refs/heads/$OLD"
fi
if git ls-remote --exit-code --tags origin "refs/tags/$OLD" >/dev/null 2>&1; then
  say "Tag $OLD already exists on GitHub"
else
  git rev-parse -q --verify "refs/tags/$OLD" >/dev/null || run git tag -a "$OLD" "$old_sha" -m "LongToKit $OLD (GitHub main before $NEW)"
  run git push origin "refs/tags/$OLD"
fi

# ---------- 3. commit the local code as v0.3.0 ----------
grep -q "\"version\": \"${NEW#v}\"" package.json || die "package.json version is not ${NEW#v}: set it first"
git add -A
bad="$(git diff --cached --name-only | grep -E '(^|/)\.env($|\.)|(^|/)\.data/|\.pem$|\.key$|id_rsa|(^|/)node_modules/' | grep -v '\.env\.example$' || true)"
if [ -n "$bad" ]; then
  git reset -q
  die "these files must not be pushed (check .gitignore):
$bad"
fi
# a last look for anything that looks like a secret in the staged changes
if git diff --cached -U0 | grep -E '^\+' | grep -Eq 'ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|CG-[A-Za-z0-9]{16,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY'; then
  git reset -q
  die "a staged change looks like it holds a key or token: remove it and try again"
fi
if git diff --cached --quiet; then
  say "Nothing new to commit"
else
  say "Committing $(git diff --cached --name-only | wc -l | tr -d ' ') changed files as $NEW"
  if [ -n "$DRY" ]; then git diff --cached --stat | tail -5; git reset -q; else
  msg="${COMMIT_MSG:-$(awk -v v="## $NEW" 'index($0,v)==1{f=1;next} f&&/^## /{exit} f' CHANGELOG.md | sed '/^$/d' | head -20)}"
  git commit -q -m "$NEW" -m "${msg:-LongToKit $NEW}"; fi
fi
if git ls-remote --exit-code --tags origin "refs/tags/$NEW" >/dev/null 2>&1; then
  die "tag $NEW already exists on GitHub: bump the version instead of moving a published tag"
fi
git rev-parse -q --verify "refs/tags/$NEW" >/dev/null && run git tag -d "$NEW" >/dev/null
run git tag -a "$NEW" -m "LongToKit $NEW"

# ---------- 4. push ----------
say "Pushing main, branch $NEW and tag $NEW"
run git push origin main
run git push origin "HEAD:refs/heads/$NEW"
run git push origin "refs/tags/$NEW"

say "Done"
echo "  main     → $NEW   https://github.com/longtokit/longtokit"
echo "  $OLD   → https://github.com/longtokit/longtokit/tree/$OLD (unchanged)"
echo "  $NEW   → https://github.com/longtokit/longtokit/tree/$NEW"
echo "  Optional: create a GitHub release from tag $NEW (gh release create $NEW --notes-file CHANGELOG.md)"
