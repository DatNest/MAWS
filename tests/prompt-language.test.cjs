'use strict';
// The built-in prompts are English, the roleplay may be in any language.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(source, env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = x => JSON.parse(JSON.stringify(x));

// The only Russian left is the sample of a marker made from a Cyrillic name.
const russian = text => String(text).replace('(Вера — [VERA])', '').match(/[^\n]{0,30}[А-Яа-яЁё]+[^\n]{0,30}/g) || [];
for (const [id, field] of Object.entries(A.PROMPT_FIELDS)) {
  assert.deepEqual(russian(field.value), [], id);
  assert.ok(russian(field.label + field.help).length, id + ': the window itself stays Russian');
}

// Every request, built on a story without a single Russian word.
const clue = (id, title) => ({ id, title, playerHint: 'Look', directorPrompt: 'Show', complete_when: title + ' noticed' });
const goal = (id, required) => ({ id, title: 'Goal ' + id, playerHint: 'Hint', directorPrompt: 'Move', complete_when: 'Happened ' + id, subject: 'any', required });
const state = A.defaultState();
state.mysteries = A.normalizeMysteries(Object.fromEntries(['A', 'B', 'C', 'D'].map(k => ['MYS_' + k, { title: 'Light ' + k, hook: 'Who?', truth: 'He did', since: 0,
  steps: [{ id: 'b1', title: 'One', reveal: 'Cut', complete_when: 'Learned', clues: [clue('c1', 'Lamp')] }, { id: 'b2', title: 'Two', reveal: 'Boat', complete_when: 'Confessed', clues: [], final: true }] }])));
const chat = [{ is_user: true, name: 'I', mes: 'Hi', extra: {} }, { is_user: false, name: 'Leya', mes: 'Leya waited.', extra: {} }];
const person = (id, name, extra) => ({ id, name, met: true, score: 40, note: '', short: 'sailor', fixed: 'girl, red hair', role: 'NPC', relationshipStatus: 'close friends', ...extra });
const view = A.project(chat, state, 1);
view.people = [person('LEYA', 'Leya')];
view.npcs = [person('ONISIM', 'Onisim', { score: -30, relationshipStatus: 'one-sided love', manualPriorityAt: 1 })];
view.scene.present = ['Leya', 'Onisim'];
view.identity = { character: 'Leya', user: 'I' };
view.world = { ...view.world, investigation: [{ topic: 'Door', type: 'clue', text: 'Scratches', quote: 'scratches', knownBy: [], at: 1 }] };
view.defs = { P_MAIN: { id: 'P_MAIN', type: 'main', title: 'Quest', short: 'Start', genre: 'Drama', buddy: 'Leya', thread: 'Sea', arcs: [{ id: 'a1', title: 'Arc', mode: 'ANY', explicitEnding: true, goals: [goal('g1', false), goal('e1', true)] }] } };
view.defs.P_DONE = { ...view.defs.P_MAIN, id: 'P_DONE', title: 'Old' };
const arc = { ...view.defs.P_MAIN.arcs[0], status: 'open', goals: view.defs.P_MAIN.arcs[0].goals.map(g => ({ ...g, status: 'available' })) };
view.quests = { P_MAIN: { status: 'active', arcs: [arc], proofBank: {}, awaitingArc: 'a1' }, P_DONE: { status: 'completed', arcs: [], proofBank: {} } };
view.focus = 'P_MAIN';
const posts = [{ post: 1, author: 'narrator', text: 'Text' }], cast = ['Character card: {}'], wish = { wish: 'w', truth: 'T' };
const requests = {
  scene: A.currentFocusPrompt(view, chat),
  main: A.mainPlanPrompt(view, 'wish', [], posts, true, 'MYS_A', cast),
  next: A.nextArcPrompt(view, 'P_MAIN', [], 'wish', [], posts, true, 'MYS_A', cast),
  side: A.sidePlanPrompt(view, { title: 'S' }, posts, 'MYS_A', cast, 'LORE'),
  skip: A.skipDraftPrompt(view, 'evening', 'Pier', posts),
  scan: A.sceneScanInstruction(state, view, view.scene, { place: 'Pier' }, [{ role: 'player', text: 'Hi' }]),
};
for (const mode of ['ai', 'own', 'open']) requests['mystery ' + mode] = A.mysteryPlanPrompt(view, { ...wish, mode }, [], posts, cast);
for (const final of [true, false]) requests['breakthrough ' + final] = A.nextBreakthroughPrompt(view, 'MYS_A', { ...wish, final }, [], posts, cast);
for (const [name, text] of Object.entries(requests)) {
  assert.deepEqual(russian(text), [], name);
  assert.equal(text.split('LANGUAGE. ').length, 2, name + ': the language of the roleplay is asked for once');
  assert.doesNotMatch(text, /undefined|NaN|\[object/, name);
}
for (const part of ['Scene: date not set yet · time not set yet · place not set yet.', 'is between arcs', 'CONSEQUENCES of', 'SET BY THE PLAYER', '[ENDING]', '[CLUE]', '[BREAKTHROUGH]', 'Other open mysteries', '"status":"clue"']) assert.ok(requests.scene.includes(part), part);
view.scene = { ...view.scene, dateISO: '2026-03-04', time: '14:30', place: 'Причал' };
assert.ok(A.currentFocusPrompt(view, chat).includes('Scene: 4 March 2026 · 14:30 · Причал.'));
// An edited prompt keeps its own text, and the language is still asked for.
const own = { ...view, promptOverrides: { 'scene.core': 'Мой текст.' } };
assert.ok(A.currentFocusPrompt(own, chat).startsWith('Мой текст.\n') && A.currentFocusPrompt(own, chat).includes('LANGUAGE. '));

// A phrase about a switched-off part leaves both the English text and an edited Russian one.
const off = key => { const s = A.defaultState(); A.setTracked(s, key, false); return s; };
for (const [key, field, phrase] of A.DISPLAY_PHRASES) {
  if (!russian(phrase).length) assert.ok(A.PROMPT_FIELDS[field].value.includes(phrase), phrase);
  const s = off(key); s.promptOverrides = { [field]: 'Начало.' + phrase };
  assert.equal(A.trackedPrompt(s, field), 'Начало.', phrase);
}

// The answer is understood in both languages.
assert.deepEqual(plain(A.MODEL_GENRES.map(genre => A.genreOf({ genre }))), plain(A.QUEST_GENRES));
assert.deepEqual(plain(A.QUEST_GENRES.map(genre => A.genreOf({ genre }))), plain(A.QUEST_GENRES));
for (const [short, long] of [['Краткий итог', 'Подробный итог'], ['Short summary', 'Detailed summary'], ['**Short summary**', '**Detailed summary:**'], ['## Brief summary', '## Detailed memory']]) {
  const made = A.parseCombinedSummary(short + '\nОни дошли.\n\n' + long + '\nОни дошли до маяка.');
  assert.equal(made.summary, 'Они дошли.', short); assert.equal(made.memoryText, 'Они дошли до маяка.', long); assert.equal(made.error, '');
}

// A status written in English works like the Russian one.
const pairs = [['безответная любовь без взаимности', 'one-sided love'], ['отвращение', 'disgust'], ['вражда', 'sworn enemies'], ['соперники', 'rivals'], ['влюблённость', 'in love'], ['роман', 'a romance'], ['друзья', 'close friends'],
  ['коллеги', 'colleagues'], ['недоверие', 'distrust'], ['настороженность', 'wary'], ['знакомые', 'acquaintances'], ['нечто странное', 'something odd']];
for (const [ru, en] of pairs) assert.deepEqual(plain(A.socialStatusStyle(en)), plain(A.socialStatusStyle(ru)), en);
// The labels MAWS gives by itself are all recognised.
const neutral = plain(A.socialStatusStyle('нечто странное'));
for (const score of [-100, -60, -30, -5, 20, 50, 70, 100]) {
  const label = A.relationshipLabel({ met: true, score });
  assert.notDeepEqual(plain(A.socialStatusStyle(label)), neutral, label);
}
assert.deepEqual(plain(A.socialStatusStyle('unfriendly')), plain(A.socialStatusStyle('неприязнь')), 'unfriendly is not friends');
for (const status of pairs.flat()) for (const score of [-80, -30, 0, 40, 90]) {
  assert.deepEqual(russian([...A.socialStatusStyle(status), ...A.socialIntensity(score)].join()), []);
  assert.equal(new Set(A.socialStatusStyle(status)).size, 4);
}

console.log('PASS: English prompts, the language of the roleplay, answers in either language');
