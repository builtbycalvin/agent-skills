#!/usr/bin/env node
// Resolves a device key to a real device bezel PNG on this machine.
// Lookup order: the global bezel store, then frames bundled in an installed Koubou package,
// then a "missing" result naming the Apple download to ask the user about. Never downloads.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseJSON } from './strict-json.mjs';

const RESOURCES = 'https://developer.apple.com/design/resources/';
const DOWNLOAD_BASE = 'https://devimages-cdn.apple.com/design/resources/download/';
// Apple Design Resources disk images. Sizes are from HEAD requests on the checked date.
// Add a row only after checking the URL; other devices get the resources page instead of a guess.
const APPLE_DOWNLOADS = [
  { match: /^iphone-duo$/, file: 'Bezel-iPhone-Duo.dmg', bytes: 452785429, checked: '2026-12-01' },
  { match: /^iphone-18(-|$)/, file: 'Bezel-iPhone-18.dmg', bytes: 144149642, checked: '2026-12-01' },
  { match: /^ipad-pro-(.+-)?m5(-|$)/, file: 'Bezel-iPad-Pro-(M5).dmg', bytes: 6787021, checked: '2026-12-01' },
];
const KOUBOU_ROOTS = [
  '~/Library/Python/*/lib/python/site-packages',
  '~/.local/pipx/venvs/koubou/lib/python*/site-packages',
  '~/.local/share/uv/tools/koubou/lib/python*/site-packages',
  '/opt/homebrew/lib/python*/site-packages',
  '/opt/homebrew/Cellar/koubou/*/libexec/lib/python*/site-packages',
  '/usr/local/lib/python*/site-packages',
];
const ORIENTATIONS = ['portrait', 'landscape'];
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const fail = message => { throw new Error(message); };
export const slug = value => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex');
export const defaultStore = () => path.join(homedir(), '.local', 'share', 'app-store-assets', 'bezels');

// Koubou file names: "iPhone 16 Pro Max - Black Titanium - Portrait", "iPad Air 13\" - M2 - Blue - Landscape",
// and older ones without separators such as "iPhone 14 Pro Max Portrait" or "iMac 2021".
export function parseKoubouName(name) {
  if (name.endsWith('_frame_no_island')) return null;
  const parts = name.split(' - ');
  const last = parts.at(-1).toLowerCase();
  if (parts.length >= 3 && ORIENTATIONS.includes(last)) return { device: slug(parts.slice(0, -2).join(' ')), color: slug(parts.at(-2)), orientation: last };
  if (parts.length === 2) return { device: slug(parts[0]), color: slug(parts[1]) };
  const legacy = /^(.+) (Portrait|Landscape)$/.exec(name);
  return legacy ? { device: slug(legacy[1]), orientation: legacy[2].toLowerCase() } : { device: slug(name) };
}

function expand(pattern) {
  const parts = pattern.replace(/^~/, homedir()).split('/').filter(Boolean);
  let found = ['/'];
  for (const part of parts) {
    const test = new RegExp(`^${part.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    found = found.flatMap(dir => {
      if (!part.includes('*')) return existsSync(path.join(dir, part)) ? [path.join(dir, part)] : [];
      try { return readdirSync(dir).filter(name => test.test(name)).sort().reverse().map(name => path.join(dir, name)); } catch { return []; }
    });
  }
  return found;
}

function koubouDirs(override) {
  const dirs = override ? [override] : KOUBOU_ROOTS.flatMap(expand).map(root => path.join(root, 'koubou', 'frames'));
  return dirs.filter(dir => existsSync(path.join(dir, 'Frames.json')));
}

function koubouEntries(override) {
  return koubouDirs(override).flatMap(dir => readdirSync(dir).filter(name => name.endsWith('.png')).sort().flatMap(name => {
    const parsed = parseKoubouName(name.slice(0, -4));
    return parsed ? [{ ...parsed, file: name, path: path.join(dir, name), source: 'koubou' }] : [];
  }));
}

function readIndex(store) {
  const file = path.join(store, 'index.json');
  if (!existsSync(file)) return { schemaVersion: 1, bezels: [] };
  const index = parseJSON(readFileSync(file));
  if (index?.schemaVersion !== 1 || !Array.isArray(index.bezels) || index.bezels.some(entry => entry === null || typeof entry !== 'object' || Array.isArray(entry))) fail('Unsupported bezel index');
  return index;
}

function storeEntries(store) {
  return readIndex(store).bezels
    .filter(entry => typeof entry.device === 'string' && typeof entry.file === 'string' && path.basename(entry.file) === entry.file && entry.file.endsWith('.png'))
    .map(entry => ({ ...entry, path: path.join(store, entry.file), source: 'store' }))
    .filter(entry => existsSync(entry.path));
}

const variant = entry => [entry.posture, entry.orientation].filter(Boolean).join(' ') || 'default';
// Sources order a key's words differently (ipad-pro-m5-13, ipad-pro-13-m5), so compare the words, not their order.
const sameDevice = (a, b) => a.split('-').sort().join('-') === b.split('-').sort().join('-');
const matches = (entry, query) => sameDevice(entry.device, query.device) && ['posture', 'orientation', 'color'].every(key => query[key] === undefined || entry[key] === query[key]);

function download(device) {
  const known = APPLE_DOWNLOADS.find(row => row.match.test(device));
  return known
    ? { file: known.file, url: DOWNLOAD_BASE + known.file, bytes: known.bytes, checked: known.checked, page: RESOURCES }
    : { page: RESOURCES, note: 'No verified download is recorded for this device. Find its bezel on the resources page.' };
}

export function resolve(query, { store = defaultStore(), koubouFrames } = {}) {
  const sources = [storeEntries(store), koubouEntries(koubouFrames)];
  for (const candidates of sources) {
    const found = candidates.filter(entry => matches(entry, query));
    if (!found.length) continue;
    // Colours of one posture and orientation are interchangeable: the first indexed one is the default.
    // Different postures or orientations are different bezels, so the caller must choose.
    const variants = [...new Set(found.map(variant))];
    if (variants.length > 1) return { state: 'ambiguous', ...query, source: found[0].source, variants, hint: 'Pass --posture or --orientation.' };
    const { path: file, source, ...entry } = found[0];
    return { ...entry, state: 'found', source, path: file, sha256: sha256(file), colors: [...new Set(found.map(entry => entry.color).filter(Boolean))] };
  }
  // Other colours, postures, or orientations of this exact device. Never another model.
  const onThisMachine = [...new Set(sources.flat().filter(entry => sameDevice(entry.device, query.device)).map(entry => [entry.device, variant(entry), entry.color].filter(Boolean).join(' ')))];
  return { state: 'missing', ...query, onThisMachine, download: download(query.device), next: 'If onThisMachine lists a usable variant, resolve that instead. Otherwise ask the user once before downloading. The user accepts the disk image license. Then run add.' };
}

function add(options, store) {
  for (const key of ['file', 'device', 'orientation', 'color', 'sourceUrl']) if (!options[key]) fail(`add requires --${key === 'sourceUrl' ? 'source-url' : key}`);
  if (!ORIENTATIONS.includes(options.orientation)) fail('--orientation must be portrait or landscape');
  if (!/^https:\/\//.test(options.sourceUrl)) fail('--source-url must be an https URL');
  const retrieved = options.retrieved ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(retrieved)) fail('--retrieved must be YYYY-MM-DD');
  const source = path.resolve(options.file);
  const bytes = readFileSync(source);
  if (!bytes.subarray(0, 8).equals(PNG)) fail('Bezel file must be a PNG');
  const name = path.basename(source);
  const target = path.join(store, name);
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (existsSync(target) && sha256(target) !== digest) fail(`A different file named ${name} is already in the store`);
  const index = readIndex(store);
  const entry = { device: slug(options.device), ...(options.posture ? { posture: slug(options.posture) } : {}), orientation: options.orientation, color: slug(options.color), file: name, sha256: digest, sourceUrl: options.sourceUrl, retrieved };
  const same = other => ['device', 'posture', 'orientation', 'color'].every(key => other[key] === entry[key]);
  index.bezels = [...index.bezels.filter(other => !same(other)), entry];
  mkdirSync(store, { recursive: true });
  if (!existsSync(target)) copyFileSync(source, target);
  writeFileSync(path.join(store, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  return { state: 'added', store, ...entry };
}

const HELP = `Usage: node bezels.mjs resolve --device KEY [--posture P] [--orientation portrait|landscape] [--color C]
       node bezels.mjs list
       node bezels.mjs add --file PNG --device KEY [--posture P] --orientation O --color C --source-url URL [--retrieved YYYY-MM-DD]
Options for all commands: --store DIR (default ~/.local/share/app-store-assets/bezels), --koubou-frames DIR
Local lookup only. This command never downloads and never opens a disk image.
`;
const FLAGS = { '--device': 'device', '--posture': 'posture', '--orientation': 'orientation', '--color': 'color', '--file': 'file', '--source-url': 'sourceUrl', '--retrieved': 'retrieved', '--store': 'store', '--koubou-frames': 'koubouFrames' };

function main(args) {
  const command = args.shift();
  const options = Object.create(null);
  for (let i = 0; i < args.length; i += 2) {
    const key = FLAGS[args[i]];
    if (!key || !args[i + 1] || key in options) fail('Invalid or duplicate CLI option');
    options[key] = args[i + 1];
  }
  const { store = defaultStore(), koubouFrames, file, sourceUrl, retrieved, ...query } = options;
  if (command === 'add') return add(options, store);
  if (file || sourceUrl || retrieved) fail('--file, --source-url and --retrieved belong to add');
  if (command === 'list') {
    const strip = ({ path: file, ...entry }) => ({ ...entry, path: file });
    return { state: 'listed', store, bezels: [...storeEntries(store), ...koubouEntries(koubouFrames)].map(strip) };
  }
  if (command !== 'resolve') fail('Expected resolve, list, or add');
  if (!query.device) fail('resolve requires --device');
  for (const key of Object.keys(query)) query[key] = slug(query[key]);
  return resolve(query, { store, koubouFrames });
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) process.stdout.write(HELP);
  else {
    let result;
    try { result = main(args); } catch (error) { result = { state: 'error', error: error.message }; }
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (!['found', 'listed', 'added'].includes(result.state)) process.exitCode = 1;
  }
}
