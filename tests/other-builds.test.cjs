// A chat saved by another build of MAWS must open with its story, not as an empty one.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8'), env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = value => JSON.parse(JSON.stringify(value));
const bot = mes => ({ is_user: false, is_system: false, name: 'Лея', extra: {}, swipe_id: 0, mes });
const chat = [bot('Маяк.'), { ...bot('Иду'), is_user: true }, bot('Лея помирилась с гостем.\n⟦MAWS_RESULT:MAIN_X:a1:g1:YES|Лея помирилась с гостем.⟧')];
const goal = (id, required) => ({ id, title: id, complete_when: id, playerHint: 'п', directorPrompt: 'х', subject: 'any', required });
const story = { id: 'MAIN_X', type: 'main', title: 'Маяк', short: 'Огонь', genre: 'mystery', buddy: 'Лея', thread: 'Маяк', steps: [], stages: [], map: [], requires: [],
  arcs: [{ id: 'a1', title: 'Первая', mode: 'ANY', explicitEnding: true, goals: [goal('g1', false), goal('e1', true)] }] };
const saved = version => ({ ...plain(A.defaultState()), version, enabled: true, detachedDefs: { MAIN_X: story }, theme: { panel: '#123456' },
  speakerStyles: [{ id: 'LEYA', name: 'Лея', color: '#ff8800' }], ledger: [{ kind: 'directStart', quest: 'MAIN_X', anchor: { id: 0, sig: '0:stable' }, serial: 1 }] });

const expected = plain(A.project(chat, saved(43), 2).quests.MAIN_X);
assert.equal(expected.arcs[0].goals[0].status, 'done');
for (const version of [11, 30, 42, 43, 44, 45, 60]) {
  const s = A.normalize(saved(version));
  assert.deepEqual([s.enabled, s.version, s.ledger.length, s.speakerStyles.length, s.theme.panel], [true, 43, 1, 1, '#123456'], 'version ' + version);
  assert.deepEqual(plain(A.project(chat, saved(version), 2).quests.MAIN_X), expected, 'the same progress, version ' + version);
}
for (const odd of [null, undefined, 'x', {}, { version: '43' }, { version: 3 }, { version: NaN }]) { assert.equal(A.readableState(odd), false); assert.equal(A.normalize(odd).ledger.length, 0); }
assert.match(fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8'), /!readableState\(before\)\)c\.chatMetadata\[KEY\+'_kept'\]=before/, 'unreadable data is put aside, not erased');

// Settings the branch with Story Studio kept under other names.
const raw = saved(44); for (const key of ['arcBookOn', 'arcBook', 'reading', 'sceneFormat', 'loreAuto', 'loreDrafts']) delete raw[key];
Object.assign(raw, { arcWorldbookEnabled: true, arcWorldbookName: 'Порт', storyPostCount: 20, storyPostChars: 3000, storyStripMarkers: true, storyMarkerPatterns: ['⟦MAWS_[^⟧]*⟧', '<ooc>[^<]*</ooc>', '(a+)+b'],
  sceneBreakPattern: '<<([^|>]+)\\|([^>]+)>>', relationsEnabled: false, storyLoreAutoPublish: true,
  storyLoreDrafts: [{ name: 'Башня', content: 'Высокая.', quest: 'MAIN_X', arc: 'a1', goal: 'g1' }, { name: 'Порт', content: 'Шумный.', quest: 'MAIN_X', arc: 'a1' }, null] });
const s = plain(A.normalize(raw));
assert.deepEqual([s.arcBookOn, s.arcBook, s.loreAuto, s.display.relations, s.romanceTracking], [true, 'Порт', true, false, false]);
assert.deepEqual(s.reading, { posts: 20, tokens: 1500, strip: '/<ooc>[^<]*<\\/ooc>/', lore: 8000, achLore: 30000, goals: 18000 }, 'a rule that may hang the page is left out');
assert.deepEqual(plain(A.sceneBreaks('<<Утро|Порт>>', s.sceneFormat).map(x => [x.time, x.place])), [['Утро', 'Порт']]);
assert.deepEqual(s.loreDrafts.map(x => [x.name, x.when]), [['Башня', 'g1'], ['Порт', 'arc']]);
assert.deepEqual(plain(A.normalize(s)), s, 'converted once');
assert.equal(plain(A.normalize({ ...saved(44), sceneBreakPattern: '\\[SCENE_BREAK\\|([^\\]|]+)\\|([^\\]]+)\\]', sceneFormat: undefined })).sceneFormat, '', 'the standard mark needs no own format');

// A profile file saved there.
const profile = plain(A.makeProfile(A.normalize(raw), A.project(chat, raw, 2), 'chat'));
profile.engine = 44; profile.state = { ...profile.state, version: 44, arcWorldbookName: 'Порт' };
assert.equal(A.applyImportedProfile(profile, chat).snapshot.data.quests.MAIN_X.arcs[0].goals[0].status, 'done');
assert.throws(() => A.applyImportedProfile({ ...profile, engine: 45 }, chat), /новой версии/);
console.log('Chats of other MAWS builds passed');
