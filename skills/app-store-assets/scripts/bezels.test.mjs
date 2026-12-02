import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseKoubouName } from './bezels.mjs';

const cli = fileURLToPath(new URL('./bezels.mjs', import.meta.url));
// Fake bytes with a PNG signature. Real bezels are licensed and never belong in this repository.
const png = label => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(label)]);

async function fixture(t) {
  const root = await mkdtemp(path.join(await realpath(tmpdir()), 'asset-bezels-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = path.join(root, 'store');
  const koubou = path.join(root, 'koubou', 'frames');
  const incoming = path.join(root, 'incoming');
  await mkdir(koubou, { recursive: true });
  await mkdir(incoming);
  await writeFile(path.join(koubou, 'Frames.json'), '{}');
  for (const name of ['iPhone 16 Pro Max - Black Titanium - Portrait', 'iPhone 16 Pro Max - Black Titanium - Landscape', 'iPhone 16 Pro Max - Natural Titanium - Portrait', 'iPhone 14 Pro Max Portrait', 'iPhone 14 Pro Max Portrait_frame_no_island']) {
    await writeFile(path.join(koubou, `${name}.png`), png(name));
  }
  const run = (...args) => {
    // Every run names its store and Koubou folder, so the default discovery paths are never read. HOME is a second guard for the store.
    const result = spawnSync(process.execPath, [cli, ...args, '--store', store, '--koubou-frames', koubou], { encoding: 'utf8', env: { ...process.env, HOME: root } });
    assert.equal(result.stderr, '');
    return { status: result.status, json: JSON.parse(result.stdout) };
  };
  const add = async (name, ...args) => {
    await writeFile(path.join(incoming, name), png(name));
    return run('add', '--file', path.join(incoming, name), '--source-url', 'https://example.com/Bezel.dmg', '--retrieved', '2026-12-01', ...args);
  };
  return { root, store, koubou, incoming, run, add };
}

test('add copies the bezel into the store and resolve returns it by device key', async t => {
  const f = await fixture(t);
  const added = await f.add('iPhone 18 Pro Max - Black - Portrait.png', '--device', 'iPhone 18 Pro Max', '--orientation', 'portrait', '--color', 'Black');
  assert.equal(added.status, 0, JSON.stringify(added.json));
  const index = JSON.parse(await readFile(path.join(f.store, 'index.json'), 'utf8'));
  assert.deepEqual(index.bezels.map(({ sha256, ...rest }) => rest), [{ device: 'iphone-18-pro-max', orientation: 'portrait', color: 'black', file: 'iPhone 18 Pro Max - Black - Portrait.png', sourceUrl: 'https://example.com/Bezel.dmg', retrieved: '2026-12-01' }]);
  const found = f.run('resolve', '--device', 'iphone-18-pro-max');
  assert.equal(found.status, 0);
  assert.equal(found.json.state, 'found');
  assert.equal(found.json.source, 'store');
  assert.equal(found.json.path, path.join(f.store, 'iPhone 18 Pro Max - Black - Portrait.png'));
  assert.match(found.json.sha256, /^[0-9a-f]{64}$/);
  assert.equal(found.json.sha256, index.bezels[0].sha256);
});

test('add is idempotent and refuses to replace a different file of the same name', async t => {
  const f = await fixture(t);
  const args = ['--device', 'ipad-pro-m5-13', '--orientation', 'portrait', '--color', 'space-black'];
  assert.equal((await f.add('iPad.png', ...args)).status, 0);
  assert.equal((await f.add('iPad.png', ...args)).status, 0);
  assert.equal(JSON.parse(await readFile(path.join(f.store, 'index.json'), 'utf8')).bezels.length, 1);
  await writeFile(path.join(f.incoming, 'iPad.png'), png('other bytes'));
  const clash = f.run('add', '--file', path.join(f.incoming, 'iPad.png'), '--source-url', 'https://example.com/x.dmg', ...args);
  assert.equal(clash.status, 1);
  assert.match(clash.json.error, /different file/);
});

test('add rejects a file that is not a PNG and incomplete options', async t => {
  const f = await fixture(t);
  await writeFile(path.join(f.incoming, 'notes.png'), 'plain text');
  const bad = f.run('add', '--file', path.join(f.incoming, 'notes.png'), '--device', 'x', '--orientation', 'portrait', '--color', 'black', '--source-url', 'https://example.com/x.dmg');
  assert.equal(bad.status, 1);
  assert.match(bad.json.error, /PNG/);
  assert.equal(f.run('add', '--file', path.join(f.incoming, 'notes.png'), '--device', 'x').status, 1);
  assert.deepEqual((await readdir(f.root)).sort(), ['incoming', 'koubou']);
});

test('postures of one device are separate bezels and need a selector', async t => {
  const f = await fixture(t);
  await f.add('Duo Outer.png', '--device', 'iphone-duo', '--posture', 'outer-closed', '--orientation', 'portrait', '--color', 'night-sky');
  await f.add('Duo Inner.png', '--device', 'iphone-duo', '--posture', 'inner-open', '--orientation', 'landscape', '--color', 'night-sky');
  const both = f.run('resolve', '--device', 'iphone-duo');
  assert.equal(both.status, 1);
  assert.equal(both.json.state, 'ambiguous');
  assert.deepEqual(both.json.variants, ['outer-closed portrait', 'inner-open landscape']);
  const inner = f.run('resolve', '--device', 'iphone-duo', '--posture', 'inner-open');
  assert.equal(inner.json.state, 'found');
  assert.equal(inner.json.file, 'Duo Inner.png');
});

test('colours of one variant share a key: the first indexed colour is the default', async t => {
  const f = await fixture(t);
  const args = ['--device', 'iphone-18-pro-max', '--orientation', 'portrait'];
  await f.add('Black.png', ...args, '--color', 'black');
  await f.add('Silver.png', ...args, '--color', 'silver');
  const first = f.run('resolve', '--device', 'iphone-18-pro-max');
  assert.equal(first.json.file, 'Black.png');
  assert.deepEqual(first.json.colors, ['black', 'silver']);
  assert.equal(f.run('resolve', '--device', 'iphone-18-pro-max', '--color', 'Silver').json.file, 'Silver.png');
  const gold = f.run('resolve', '--device', 'iphone-18-pro-max', '--color', 'gold').json;
  assert.equal(gold.state, 'missing');
  assert.deepEqual(gold.onThisMachine, ['iphone-18-pro-max portrait black', 'iphone-18-pro-max portrait silver']);
});

test('an installed Koubou frame is reused when the store has no match, by exact device only', async t => {
  const f = await fixture(t);
  const found = f.run('resolve', '--device', 'iphone-16-pro-max', '--orientation', 'portrait');
  assert.equal(found.status, 0);
  assert.equal(found.json.source, 'koubou');
  assert.equal(found.json.file, 'iPhone 16 Pro Max - Black Titanium - Portrait.png');
  assert.deepEqual(found.json.colors, ['black-titanium', 'natural-titanium']);
  assert.equal(f.run('resolve', '--device', 'iphone-16-pro-max').json.state, 'ambiguous');
  const legacy = f.run('resolve', '--device', 'iphone-14-pro-max');
  assert.equal(legacy.json.file, 'iPhone 14 Pro Max Portrait.png');
  // Word order does not matter, but a newer device never falls back to an older model's frame.
  assert.equal(f.run('resolve', '--device', 'iphone-pro-max-16', '--orientation', 'portrait').json.file, 'iPhone 16 Pro Max - Black Titanium - Portrait.png');
  const newer = f.run('resolve', '--device', 'iphone-18-pro-max').json;
  assert.equal(newer.state, 'missing');
  assert.deepEqual(newer.onThisMachine, []);
  assert.deepEqual(f.run('resolve', '--device', 'iphone-16-pro').json.onThisMachine, []);
});

test('the store wins over Koubou for the same device key', async t => {
  const f = await fixture(t);
  await f.add('Mine.png', '--device', 'iphone-16-pro-max', '--orientation', 'portrait', '--color', 'black-titanium');
  const found = f.run('resolve', '--device', 'iphone-16-pro-max', '--orientation', 'portrait');
  assert.equal(found.json.source, 'store');
  assert.equal(found.json.file, 'Mine.png');
});

test('missing names the exact Apple download for known devices and only the page for others', async t => {
  const f = await fixture(t);
  const known = f.run('resolve', '--device', 'iphone-duo', '--posture', 'outer-closed');
  assert.equal(known.status, 1);
  assert.equal(known.json.state, 'missing');
  assert.deepEqual(known.json.download, { file: 'Bezel-iPhone-Duo.dmg', url: 'https://devimages-cdn.apple.com/design/resources/download/Bezel-iPhone-Duo.dmg', bytes: 452785429, checked: '2026-12-01', page: 'https://developer.apple.com/design/resources/' });
  assert.equal(f.run('resolve', '--device', 'ipad-pro-m5-13').json.download.file, 'Bezel-iPad-Pro-(M5).dmg');
  assert.equal(f.run('resolve', '--device', 'ipad-pro-13-m5').json.download.file, 'Bezel-iPad-Pro-(M5).dmg');
  assert.equal(f.run('resolve', '--device', 'iphone-18-pro-max').json.download.file, 'Bezel-iPhone-18.dmg');
  const unknown = f.run('resolve', '--device', 'apple-watch-ultra').json.download;
  assert.equal(unknown.url, undefined);
  assert.equal(unknown.page, 'https://developer.apple.com/design/resources/');
});

test('an indexed entry whose file is gone resolves as missing, and list shows both sources', async t => {
  const f = await fixture(t);
  await f.add('Gone.png', '--device', 'iphone-18-pro-max', '--orientation', 'portrait', '--color', 'black');
  await rm(path.join(f.store, 'Gone.png'));
  assert.equal(f.run('resolve', '--device', 'iphone-18-pro-max').json.state, 'missing');
  await f.add('Here.png', '--device', 'iphone-18-pro-max', '--orientation', 'portrait', '--color', 'silver');
  const listed = f.run('list');
  assert.equal(listed.status, 0);
  assert.deepEqual(listed.json.bezels.map(entry => `${entry.source}:${entry.file}`), ['store:Here.png', 'koubou:iPhone 14 Pro Max Portrait.png', 'koubou:iPhone 16 Pro Max - Black Titanium - Landscape.png', 'koubou:iPhone 16 Pro Max - Black Titanium - Portrait.png', 'koubou:iPhone 16 Pro Max - Natural Titanium - Portrait.png']);
});

test('invalid commands and options fail with JSON and write nothing', async t => {
  const f = await fixture(t);
  for (const args of [['resolve'], ['fetch', '--device', 'x'], ['resolve', '--device', 'x', '--device', 'y'], ['resolve', '--device', 'x', '--file', 'y'], ['resolve', '--unknown', 'x']]) {
    const result = f.run(...args);
    assert.equal(result.status, 1, args.join(' '));
    assert.equal(result.json.state, 'error');
  }
  assert.deepEqual((await readdir(f.root)).sort(), ['incoming', 'koubou']);
});

test('Koubou names parse across their naming generations', () => {
  assert.deepEqual(parseKoubouName('iPad Air 13" - M2 - Space Gray - Landscape'), { device: 'ipad-air-13-m2', color: 'space-gray', orientation: 'landscape' });
  assert.deepEqual(parseKoubouName('iPad - Silver - Portrait'), { device: 'ipad', color: 'silver', orientation: 'portrait' });
  assert.deepEqual(parseKoubouName('iMac 24" - Silver'), { device: 'imac-24', color: 'silver' });
  assert.deepEqual(parseKoubouName('iPhone 12-13 Pro Max Landscape'), { device: 'iphone-12-13-pro-max', orientation: 'landscape' });
  assert.deepEqual(parseKoubouName('Watch Ultra 2022'), { device: 'watch-ultra-2022' });
  assert.equal(parseKoubouName('iPhone 14 Pro Portrait_frame_no_island'), null);
});

test('a hand-edited index cannot override the result or point outside the store', async t => {
  const f = await fixture(t);
  await mkdir(f.store);
  const write = bezels => writeFile(path.join(f.store, 'index.json'), JSON.stringify({ schemaVersion: 1, bezels }));
  await writeFile(path.join(f.store, 'Real.png'), png('real'));
  await write([{ device: 'x', orientation: 'portrait', file: '..' }, { device: 'x', orientation: 'portrait', file: '../koubou/frames/Frames.json' }, { device: 'x', orientation: 'portrait', file: 'index.json' }, { device: 'x', orientation: 'portrait', file: 'Real.png', state: 'hacked', path: '/etc/hosts', source: 'elsewhere' }]);
  const found = f.run('resolve', '--device', 'x').json;
  assert.equal(found.state, 'found');
  assert.equal(found.source, 'store');
  assert.equal(found.path, path.join(f.store, 'Real.png'));
  await write([null]);
  assert.match(f.run('resolve', '--device', 'x').json.error, /Unsupported bezel index/);
});
