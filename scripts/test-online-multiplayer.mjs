#!/usr/bin/env node
/**
 * Headless smoke test for Online Multiplayer — co-op rooms, PvP matches, share codes.
 */
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const JS = join(ROOT, 'js');

function loadScript(name) {
  const src = readFileSync(join(JS, name), 'utf8');
  vm.runInThisContext(src, { filename: name });
}

globalThis.document = {
  getElementById: () => null,
  querySelectorAll: () => [],
};
globalThis.localStorage = {
  _data: {},
  getItem(k) {
    return this._data[k] ?? null;
  },
  setItem(k, v) {
    this._data[k] = v;
  },
};
loadScript('save-registry.js');
loadScript('game-modes.js');
loadScript('online-multiplayer.js');

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    failed++;
  }
}

GameModes.init();

const room = OnlineMultiplayer.createCoopRoom({ seed: 'test-coop-seed' });
assert(room.id.startsWith('COOP-'), 'coop room id prefix');
assert(room.seed === 'test-coop-seed', 'coop room seed');

const invite = OnlineMultiplayer.exportCoopInvite(room);
assert(invite?.startsWith('COOP:'), 'coop invite prefix');

const fakeState = {
  version: 1,
  wave: 7,
  tactical: 40,
  kills: 12,
  timeOfDay: 'day',
  units: [],
  buildings: [],
};
const handoff = OnlineMultiplayer.handoffKingdom(fakeState);
assert(handoff.ok, 'handoff should succeed');
assert(handoff.code?.startsWith('KINGDOM:'), 'kingdom code prefix');

// The partner takes the code in their own browser; your own code is refused by design.
const partner = vm.createContext({
  console,
  document: globalThis.document,
  localStorage: { ...globalThis.localStorage, _data: {} },
});
for (const f of ['save-registry.js', 'game-modes.js', 'online-multiplayer.js']) {
  vm.runInContext(readFileSync(join(JS, f), 'utf8'), partner, { filename: f });
}
const partnerMp = vm.runInContext('GameModes.init(); OnlineMultiplayer', partner);
const importKingdom = partnerMp.importShareCode(handoff.code);
assert(importKingdom.ok && importKingdom.type === 'kingdom', 'kingdom import');
assert(partnerMp.hasPendingImport(), 'pending kingdom import');

const match = OnlineMultiplayer.createPvpMatch({ seed: 'pvp-test-seed' });
assert(match.id.startsWith('PVP-'), 'pvp match id');
const pvpData = OnlineMultiplayer.exportPvpData(match);
assert(pvpData?.startsWith('PVPDATA:'), 'pvp data export');

localStorage._data = {};
OnlineMultiplayer.load();
const importPvp = OnlineMultiplayer.importShareCode(pvpData);
assert(importPvp.ok && importPvp.type === 'pvp', 'pvp data import');

const pvpResult = OnlineMultiplayer.submitPvpResult({
  wave: 42,
  kills: 100,
  score: 5000,
  victory: false,
});
assert(pvpResult?.entry?.wave === 42, 'pvp score submit');

OnlineMultiplayer.setPlayerName('Test Commander');
const begun = GameModes.beginSession('normal');
GameModes.setMenuMode('pve_horde');
const hordeBegun = GameModes.beginSession('normal');
assert(hordeBegun.session?.forceHorde, 'pve horde forces horde waves');
assert(hordeBegun.session?.hordeCountMult === 1.35, 'pve horde count mult');

GameModes.setMenuMode('pvp_endless');
const pvpBegun = GameModes.beginSession('chad');
assert(pvpBegun.session?.onlinePvp, 'pvp endless sets onlinePvp');
assert(pvpBegun.session?.modeId === 'survival', 'pvp endless runs as survival');

// A pasted share code is untrusted input: bad ids and types are refused, and nothing from a
// code or a stored room reaches innerHTML unescaped.
const XSS = '"><img src=x onerror=alert(1)>';
const code = (kind, obj) => `${kind}:${SaveFormat.toText(obj)}`;
const goodEntry = { commanderId: 'cmd-abc-123', name: 'Ann', wave: 3, kills: 9, score: 70 };
const goodMatch = { id: 'PVP-ABC123-WXYZ', seed: 'seed-1', entries: [goodEntry] };
localStorage._data = {};
OnlineMultiplayer.load();
for (const [label, m] of [
  ['match id', { ...goodMatch, id: `PVP-1${XSS}` }],
  ['prototype id', { ...goodMatch, id: '__proto__' }],
  ['seed type', { ...goodMatch, seed: { x: 1 } }],
  ['entries type', { ...goodMatch, entries: 'nope' }],
  ['entry wave', { ...goodMatch, entries: [{ ...goodEntry, wave: XSS }] }],
  ['entry score', { ...goodMatch, entries: [{ ...goodEntry, score: XSS }] }],
  ['entry commanderId', { ...goodMatch, entries: [{ ...goodEntry, commanderId: XSS }] }],
]) {
  const r = OnlineMultiplayer.importShareCode(code('PVPDATA', { v: 1, match: m }));
  assert(!r.ok, `PVPDATA with bad ${label} is refused`);
}
const badCoop = OnlineMultiplayer.importShareCode(
  code('COOP', { v: 1, room: { id: `COOP-1${XSS}`, seed: 's', commanders: [], wave: 0 } })
);
assert(!badCoop.ok, 'COOP with bad room id is refused');
const okLong = OnlineMultiplayer.importShareCode(
  code('PVPDATA', {
    v: 1,
    match: { ...goodMatch, entries: [{ ...goodEntry, name: `<b>${'x'.repeat(99)}` }] },
  })
);
assert(okLong.ok && okLong.match.entries[0].name.length <= 24, 'long entry name is clamped');

const fakePanel = { innerHTML: '' };
const realGet = globalThis.document.getElementById;
globalThis.document.getElementById = (id) => (id === 'online-multiplayer-panel' ? fakePanel : null);
// Stored data from before the fix may still hold hostile text, so the render must escape it too.
localStorage._data['myth-and-blood-online-v1'] = JSON.stringify({
  playerId: 'cmd-me',
  playerName: XSS,
  rooms: {
    r: {
      id: XSS,
      seed: XSS,
      kingdomName: XSS,
      wave: XSS,
      commanders: [{ id: 'cmd-me', name: XSS }],
      activeCommanderId: 'cmd-me',
    },
  },
  pvpMatches: {
    p: {
      id: XSS,
      seed: XSS,
      status: 'resolved',
      entries: [{ commanderId: 'x', name: XSS, wave: XSS, score: XSS }],
    },
  },
  activeRoomId: 'r',
  activePvpId: 'p',
});
OnlineMultiplayer.load();
GameModes.setMenuMode('pvp_endless');
OnlineMultiplayer.renderMenuPanel();
globalThis.document.getElementById = realGet;
assert(fakePanel.innerHTML.includes('Duel by Code'), 'menu panel rendered the poisoned duel');
assert(!fakePanel.innerHTML.includes('<img'), 'menu panel escapes every interpolation');

if (failed) {
  console.error(`test-online-multiplayer: ${failed} failure(s)`);
  process.exit(1);
}
console.log('test-online-multiplayer: OK');
