const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const engine = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(engine, env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = value => JSON.parse(JSON.stringify(value));
const without = (...keys) => {
  const s = A.defaultState();
  for (const key of keys) A.setTracked(s, key, false);
  return s;
};

// Stored settings: everything is on by default, junk is ignored, only "off" is saved.
const parts = Object.keys(A.DISPLAY_PARTS);
assert.deepEqual(parts, ['relations', 'thoughts', 'romance', 'npcs', 'date', 'time', 'place', 'attendance', 'summary', 'quests', 'investigation', 'memory', 'achievements']);
for (const key of parts) assert.equal(A.tracks(A.defaultState(), key), true, key);
for (const junk of [null, undefined, 5, 'off', [], [false], { relations: 'no', extra: false, thoughts: 0, npcs: true }]) {
  assert.deepEqual(plain(A.normalizeDisplay(junk)), {});
}
assert.deepEqual(plain(A.normalizeDisplay({ memory: false, relations: true })), { memory: false });
assert.equal(A.tracks({}, 'npcs'), true, 'chats saved before this setting keep every part');

// The romance switch keeps using the setting older chats already have.
const romance = without('romance');
assert.equal(romance.romanceTracking, false);
assert.deepEqual(plain(romance.display), {});
A.setTracked(romance, 'romance', true);
assert.equal(romance.romanceTracking, true);
A.setTracked(romance, '__proto__', false);
A.setTracked(romance, 'unknown', false);
assert.deepEqual(plain(romance.display), {});

// Marks in earlier replies.
const reply = 'Лея открыла дверь.\n\n⟦MAWS_NPC:ONISIM|Онисим|NPC|boy⟧ ⟦MAWS_SCENE:вечер|Маяк|Гость пришёл|Лея, Онисим⟧ ⟦MAWS_SOCIAL:ONISIM:+6⟧ ⟦MAWS_THOUGHT:LEA|SCENE|Хм⟧ ⟦MAWS_MEM:Фонарь сломан⟧';
assert.equal(A.stripUntracked(reply, A.defaultState()), reply, 'nothing changes while everything is on');
const gone = { relations: 'MAWS_SOCIAL', thoughts: 'MAWS_THOUGHT', npcs: 'MAWS_NPC', memory: 'MAWS_MEM' };
for (const [key, mark] of Object.entries(gone)) {
  const text = A.stripUntracked(reply, without(key));
  assert.ok(!text.includes(mark), key);
  for (const other of Object.values(gone)) if (other !== mark) assert.ok(text.includes(other), key + ' must keep ' + other);
  assert.ok(text.startsWith('Лея открыла дверь.'));
}
assert.match(A.stripUntracked(reply, without('summary')), /⟦MAWS_SCENE:вечер\|Маяк\|\|Лея, Онисим⟧/);
assert.match(A.stripUntracked(reply, without('attendance')), /⟦MAWS_SCENE:вечер\|Маяк\|Гость пришёл⟧/);
assert.match(A.stripUntracked(reply, without('summary', 'attendance')), /⟦MAWS_SCENE:вечер\|Маяк⟧/);
assert.match(A.stripUntracked(reply, without('place')), /⟦MAWS_SCENE:вечер\|\|Гость пришёл\|Лея, Онисим⟧/);
assert.match(A.stripUntracked(reply, without('time')), /⟦MAWS_SCENE:вечер\|Маяк\|/, 'the first field also holds the date');
assert.match(A.stripUntracked(reply, without('date', 'time')), /⟦MAWS_SCENE:\|Маяк\|Гость пришёл\|Лея, Онисим⟧/);
assert.ok(!A.stripUntracked(reply, without('date', 'time', 'place', 'summary', 'attendance')).includes('MAWS_SCENE'));
assert.equal(A.stripUntracked('Текст ⟦MAWS_MEM:факт⟧', without('memory')), 'Текст');
assert.equal(A.stripUntracked('Просто текст, без меток.  \n', without('memory')), 'Просто текст, без меток.  \n');
for (const empty of [null, undefined, '']) assert.equal(A.stripUntracked(empty, without('memory')), '');
assert.ok(!A.stripUntracked('Да. [MAWS_MEM:факт]', without('memory')).includes('MAWS_MEM'), 'square brackets are marks too');

// A player's own prompt wording survives; only the default phrase goes away.
const custom = without('attendance');
custom.promptOverrides = { 'service.sceneScan': 'Мой текст про присутствующих.' };
assert.equal(A.trackedPrompt(custom, 'service.sceneScan'), 'Мой текст про присутствующих.');
assert.ok(A.promptValue(A.defaultState(), 'scene.core').includes('Advance only the active quest.'), 'the default phrase must still exist');
assert.ok(!A.trackedPrompt(without('quests'), 'scene.core').includes('active quest'));

// The scene scan neither asks for switched-off parts nor accepts them.
const view = { identity: {}, people: [{ id: 'LEA', name: 'Лея', met: true, score: 4 }], npcs: [], world: { investigation: [{ topic: 'Маяк', type: 'clue', text: 'Сажа' }] } };
const scan = s => A.sceneScanInstruction(s, view, { place: 'Маяк', present: ['Лея'], summary: 'Тихо' }, { place: 'Маяк' }, []);
const fields = { date: ['"dateISO"'], time: ['"time"'], place: ['"place"'], relations: ['social_changes', '"score"'], npcs: ['new_npcs'], attendance: ['present'], summary: ['summary'], investigation: ['investigation', 'Сажа'] };
for (const [key, words] of Object.entries(fields)) for (const word of words) {
  assert.ok(scan(A.defaultState()).includes(word), word);
  assert.ok(!scan(without(key)).includes(word), key + ' still asks for ' + word);
}
const answer = { place: 'Маяк', new_npcs: [1], social_changes: [2], investigation: [3] };
assert.deepEqual(plain(A.sceneReceiptsAllowed(A.defaultState(), answer)), answer);
assert.deepEqual(plain(A.sceneReceiptsAllowed(without('npcs', 'relations', 'investigation'), answer)), { place: 'Маяк', new_npcs: [], social_changes: [], investigation: [] });
assert.equal(A.keptScanReceipt(without('relations'), { kind: 'social' }), true);
assert.equal(A.keptScanReceipt(A.defaultState(), { kind: 'social' }), false);
assert.equal(A.keptScanReceipt(without('relations'), { kind: 'npcCandidate' }), false);

console.log('PASS: switched-off parts leave the panel settings, the request, the scan and the history copy');
