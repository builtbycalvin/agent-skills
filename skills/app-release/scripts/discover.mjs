#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { devNull } from 'node:os';
import process from 'node:process';
import { parseArgs } from 'node:util';

const usage = 'Usage: node discover.mjs --repo <root> --base <ref> --target <ref> [--review | --review-file <number> | --patch]';

function readOptions(args) {
  const { values, tokens } = parseArgs({
    args,
    tokens: true,
    options: {
      repo: { type: 'string' },
      base: { type: 'string' },
      target: { type: 'string' },
      patch: { type: 'boolean' },
      review: { type: 'boolean' },
      'review-file': { type: 'string' },
    },
  });

  const seen = new Set();
  for (const { name } of tokens) {
    if (seen.has(name)) throw new Error(`Duplicate --${name}`);
    seen.add(name);
  }
  for (const name of ['repo', 'base', 'target']) {
    if (!values[name]) throw new Error(`Missing --${name}`);
  }
  if (['review', 'review-file', 'patch'].filter(name => seen.has(name)).length > 1) {
    throw new Error('Choose one output mode');
  }
  return values;
}

// Use the repository selected by --repo even when invoked inside a Git hook.
const gitEnvironment = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
);
Object.assign(gitEnvironment, {
  GIT_GRAFT_FILE: devNull,
  GIT_NO_LAZY_FETCH: '1',
  GIT_OPTIONAL_LOCKS: '0',
  GIT_TERMINAL_PROMPT: '0',
  LC_ALL: 'C',
});

function git(repo, args, { showOutput = false } = {}) {
  const result = spawnSync(
    'git',
    ['--no-pager', '--no-replace-objects', '-C', repo, '-c', 'core.warnAmbiguousRefs=true', ...args],
    {
      encoding: 'utf8',
      env: gitEnvironment,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', showOutput ? 'inherit' : 'pipe', 'pipe'],
    },
  );
  if (result.error) throw result.error;
  if (result.signal) throw new Error(`git ${args[0]} was interrupted by ${result.signal}`);
  return result;
}

function gitOutput(repo, args, options) {
  const result = git(repo, args, options);
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || `git ${args[0]} failed with status ${result.status}`);
  }
  return result.stdout;
}

function resolveCommit(repo, name, ref) {
  if (ref.startsWith('-')) throw new Error(`--${name} must be a Git commit or ref`);

  const result = git(repo, ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]);
  if (/\bambiguous\b/.test(result.stderr)) {
    throw new Error(`Ambiguous --${name} ${JSON.stringify(ref)}. Use a fully qualified ref or commit ID.`);
  }

  const commit = result.stdout.trim();
  if (result.status !== 0 || !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(commit)) {
    throw new Error(`Could not resolve --${name} ${JSON.stringify(ref)} to a Git commit.`);
  }
  return commit;
}

function assertAncestry(repo, base, target) {
  const result = git(repo, ['merge-base', '--is-ancestor', base, target]);
  if (result.status === 1) throw new Error('--base must be an ancestor of --target');
  if (result.status !== 0) throw new Error(result.stderr.trim() || 'Could not verify Git ancestry');
}

function listCommits(repo, sourceRange) {
  const output = gitOutput(repo, [
    'log', '--topo-order', '--no-notes', '--no-show-signature', '--encoding=UTF-8',
    '-z', '--format=%H%x00%s', sourceRange, '--',
  ]);

  const fields = output.split('\0');
  fields.pop();
  const commits = [];
  for (let index = 0; index < fields.length; index += 2) {
    commits.push({ commit: fields[index], subject: fields[index + 1] });
  }
  return commits;
}

function main(args) {
  const { repo, base: baseRef, target: targetRef, patch, review, 'review-file': file } = readOptions(args);
  if (gitOutput(repo, ['rev-parse', '--is-inside-work-tree', '--show-prefix']) !== 'true\n\n') {
    throw new Error('--repo must be the root of a Git working tree');
  }
  const base = resolveCommit(repo, 'base', baseRef);
  const target = resolveCommit(repo, 'target', targetRef);
  assertAncestry(repo, base, target);

  const sourceRange = `${base}..${target}`;
  const diffOptions = [
    'diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--no-relative',
    '--ignore-submodules=none', '--color=never',
  ];
  if (patch) {
    gitOutput(repo, [...diffOptions, '--patch', base, target, '--'], { showOutput: true });
    return;
  }

  const changedPaths = gitOutput(repo, [...diffOptions, '--name-only', '-z', base, target, '--'])
    .split('\0')
    .filter(Boolean);
  if (review || file !== undefined) {
    // Stable IDs keep repository filenames out of follow-up shell commands.
    changedPaths.sort();
    const range = { base, target, sourceRange };
    if (review) {
      const files = changedPaths.map((path, index) => ({ id: index + 1, path }));
      process.stdout.write(JSON.stringify({ ...range, files }) + '\n');
      return;
    }
    if (baseRef !== base || targetRef !== target) throw new Error('Use the full commit IDs from --review');
    const path = changedPaths[Number(file) - 1];
    if (!/^[1-9]\d*$/.test(file) || !path) throw new Error('Choose a file number from --review');
    // A literal Git path also matches descendants when a file becomes a directory.
    if (changedPaths.some(other => other.startsWith(path + '/'))) {
      throw new Error('File and directory share this path. Review the individual entries separately.');
    }
    const selected = gitOutput(repo, [...diffOptions, '--patch', base, target, '--', ':(literal)' + path]);
    process.stdout.write(JSON.stringify({ ...range, path, patch: selected }) + '\n');
    return;
  }

  const commits = listCommits(repo, sourceRange);
  process.stdout.write(`${JSON.stringify({ base, target, sourceRange, commits, changedPaths }, null, 2)}\n`);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`app-release: ${error.message}\n${usage}\n`);
  process.exitCode = 1;
}
