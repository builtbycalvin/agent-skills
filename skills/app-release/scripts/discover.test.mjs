import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./discover.mjs', import.meta.url));

function repoFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'whats-new-discovery-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  function git(...args) {
    return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();
  }

  function write(path, contents) {
    writeFileSync(join(root, path), contents);
  }

  function commit(subject) {
    git('add', '--all');
    git('commit', '--quiet', '-m', subject);
    return git('rev-parse', 'HEAD');
  }

  git('init', '--quiet', '--initial-branch=main');
  git('config', 'user.name', 'Test Author');
  git('config', 'user.email', 'test@example.com');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'tag.gpgSign', 'false');
  git('config', 'core.autocrlf', 'false');
  write('settings.txt', 'Original settings\n');
  const base = commit('Initial release');
  return { root, git, write, commit, base };
}

function discover(repo, ...args) {
  const result = spawnSync(process.execPath, [script, '--repo', repo, ...args], { encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

function expectSuccess(result) {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  return result.stdout;
}

function expectFailure(result, message) {
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, message);
}

test('resolves an annotated tag and branch to full IDs and compares committed trees', (t) => {
  const { root, git, write, commit, base } = repoFixture(t);
  git('tag', '--annotate', 'v1.0.0', '-m', 'First release');
  const addedPath = process.platform === 'win32' ? 'New 名稱.txt' : 'New\t名稱\n.txt';
  write(addedPath, 'A feature\n');
  git('rm', '--quiet', 'settings.txt');
  const target = commit('新增功能');
  write('settings.txt', 'Uncommitted change\n');
  git('add', 'settings.txt');

  const output = expectSuccess(discover(root, '--base', 'v1.0.0', '--target', 'main'));
  assert.deepEqual(JSON.parse(output), {
    base,
    target,
    sourceRange: `${base}..${target}`,
    commits: [{ commit: target, subject: '新增功能' }],
    changedPaths: [addedPath, 'settings.txt'],
  });

  const patch = expectSuccess(discover(root, '--base', base, '--target', target, '--patch'));
  assert.match(patch, /^\+A feature$/m);
  assert.match(patch, /^-Original settings$/m);
  assert.doesNotMatch(patch, /Uncommitted change/);
});

test('keeps reverted subjects as candidates while reporting an empty net change', (t) => {
  const { root, git, write, commit, base } = repoFixture(t);
  write('settings.txt', 'Temporary feature\n');
  const temporary = commit('Add temporary feature');
  git('revert', '--no-edit', temporary);
  const target = git('rev-parse', 'HEAD');

  const args = ['--base', base, '--target', 'HEAD'];
  const report = JSON.parse(expectSuccess(discover(root, ...args)));
  assert.deepEqual(report.commits, [
    { commit: target, subject: 'Revert "Add temporary feature"' },
    { commit: temporary, subject: 'Add temporary feature' },
  ]);
  assert.deepEqual(report.changedPaths, []);
  assert.equal(expectSuccess(discover(root, ...args, '--patch')), '');
});

test('includes changes from merged branches', (t) => {
  const { root, git, write, commit, base } = repoFixture(t);
  git('switch', '--quiet', '--create', 'feature');
  write('feature.txt', 'Feature\n');
  const feature = commit('Add feature');
  git('switch', '--quiet', 'main');
  git('merge', '--quiet', '--no-ff', '-m', 'Merge feature', 'feature');
  const target = git('rev-parse', 'HEAD');

  const report = JSON.parse(expectSuccess(discover(root, '--base', base, '--target', target)));
  assert.deepEqual(report.commits, [
    { commit: target, subject: 'Merge feature' },
    { commit: feature, subject: 'Add feature' },
  ]);
  assert.deepEqual(report.changedPaths, ['feature.txt']);
});

test('supports a linked working tree and an empty range', (t) => {
  const { root, git, base } = repoFixture(t);
  const worktree = join(root, 'worktree');
  git('worktree', 'add', '--quiet', '--detach', worktree, base);

  const output = expectSuccess(discover(worktree, '--base', base, '--target', 'HEAD'));
  assert.deepEqual(JSON.parse(output), {
    base,
    target: base,
    sourceRange: `${base}..${base}`,
    commits: [],
    changedPaths: [],
  });
  mkdirSync(join(worktree, 'nested'));
  expectFailure(discover(join(worktree, 'nested'), '--base', base, '--target', 'HEAD'), /root of a Git working tree/);
});

test('rejects incomparable histories and accepts a fully qualified ref for an ambiguous name', (t) => {
  const { root, git, write, commit, base } = repoFixture(t);
  git('switch', '--quiet', '--create', 'earlier');
  write('branch.txt', 'Earlier branch\n');
  const earlier = commit('Advance other branch');
  git('switch', '--quiet', 'main');
  write('main.txt', 'Main branch\n');
  const target = commit('Advance main');
  git('tag', 'earlier', base);

  expectFailure(discover(root, '--base', 'earlier', '--target', target), /Ambiguous --base "earlier"/);
  expectFailure(discover(root, '--base', earlier, '--target', target), /--base must be an ancestor/);
  const output = expectSuccess(discover(root, '--base', 'refs/tags/earlier', '--target', target));
  assert.equal(JSON.parse(output).base, base);
});

test('rejects malformed CLI arguments and revisions that do not resolve to one commit', (t) => {
  const { root, base } = repoFixture(t);
  expectFailure(discover(root, '--base', base), /Missing --target/);
  expectFailure(discover(root, '--base', base, '--target', 'HEAD', '--target', base), /Duplicate --target/);
  expectFailure(discover(root, '--base', base, '--target', 'HEAD', '--unknown'), /Unknown option/);
  expectFailure(discover(root, '--base', base, '--target=--all'), /--target must be a Git commit or ref/);
  expectFailure(discover(root, '--base', 'missing', '--target', 'HEAD'), /resolve --base "missing"/);
  expectFailure(discover(root, '--base', base, '--target', 'HEAD..HEAD'), /resolve --target "HEAD\.\.HEAD"/);
  expectFailure(discover(root, '--base', base, '--target', 'HEAD^{tree}'), /resolve --target "HEAD\^\{tree\}"/);
});

test('patch review bypasses configured diff programs and text conversion', (t) => {
  const { root, git, write, commit } = repoFixture(t);
  write('.gitattributes', '*.txt diff=application\n');
  const base = commit('Set attributes');
  write('settings.txt', 'New settings\n');
  const target = commit('Update settings');
  git('config', 'diff.external', 'false');
  git('config', 'diff.application.textconv', 'false');

  const output = expectSuccess(discover(root, '--base', base, '--target', target, '--patch'));
  assert.match(output, /^\+New settings$/m);
});

test('review separates the path inventory from one selected patch and omits commit prose', (t) => {
  const { root, write, commit, base } = repoFixture(t);
  const path = 'changes[1].txt';
  write(path, 'Visible product change\n');
  write('changes1.txt', 'Unrelated content\n');
  const target = commit('Commit prose');
  const range = ['--base', base, '--target', target];
  const inventory = JSON.parse(expectSuccess(discover(root, '--base', base, '--target', 'HEAD', '--review')));
  assert.deepEqual(inventory, {
    base, target, sourceRange: base + '..' + target,
    files: [{ id: 1, path: 'changes1.txt' }, { id: 2, path }],
  });
  const selected = JSON.parse(expectSuccess(discover(root, ...range, '--review-file', '2')));
  assert.equal(selected.path, path);
  assert.match(selected.patch, /Visible product change/);
  assert.doesNotMatch(JSON.stringify(selected), /Unrelated content|Commit prose/);
  expectFailure(discover(root, ...range, '--review', '--patch'), /one output mode/);
  expectFailure(discover(root, ...range, '--review-file', '3'), /file number/);
  expectFailure(discover(root, '--base', base, '--target', 'HEAD', '--review-file', '1'), /full commit/);
});

test('review does not expand a former file into a whole directory', (t) => {
  const { root, git, write, commit, base } = repoFixture(t);
  git('rm', '--quiet', 'settings.txt');
  mkdirSync(join(root, 'settings.txt'));
  write('settings.txt/current.txt', 'Current settings\n');
  const target = commit('Move settings');
  const range = ['--base', base, '--target', target, '--review-file'];
  expectFailure(discover(root, ...range, '1'), /directory/);
  assert.match(JSON.parse(expectSuccess(discover(root, ...range, '2'))).patch, /Current settings/);
});
