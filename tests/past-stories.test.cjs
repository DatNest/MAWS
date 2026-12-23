'use strict';
// Finished stories go to the model as short outcomes: the latest ones and those the scene is about.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8'), env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = value => JSON.parse(JSON.stringify(value));
const chat = [{ is_user: true, name: 'Игрок', mes: 'Привет', extra: {} }, { is_user: false, name: 'Лея', mes: 'Лея ждала.', extra: {} }];

// Ten finished stories, one failed, one still going, one not begun.
const outcomes = ['Сеть нашли на причале', 'Книга вернулась', 'Лодка починена', 'Маяк горит', 'Письмо сожгли', 'Ключ отдан', 'Шторм прошёл', 'Крыша цела', 'Мост стоит', 'Колодец чист'];
const make = (extra = {}) => {
  const v = A.project(chat, { ...A.defaultState(), ...extra }, 1);
  v.defs = {}; v.quests = {}; v.completions = [];
  outcomes.forEach((summary, i) => {
    v.defs['Q' + i] = { id: 'Q' + i, title: 'История ' + i, thread: 'Море', arcs: [] };
    v.quests['Q' + i] = { status: i === 4 ? 'failed' : 'completed', summary, arcs: [], proofBank: {} };
    v.completions.push({ id: 'Q' + i, at: i, status: 'completed', summary });
  });
  v.defs.NOW = { id: 'NOW', title: 'Сейчас', arcs: [] }; v.quests.NOW = { status: 'active', summary: '', arcs: [], proofBank: {} };
  v.defs.NEXT = { id: 'NEXT', title: 'Потом', arcs: [] }; v.quests.NEXT = { status: 'locked', arcs: [], proofBank: {} };
  v.scene.place = ''; v.scene.present = [];
  return v;
};
const ids = list => plain(list).map(x => x.id);
let v = make();
assert.deepEqual(ids(A.pastStories(v)), outcomes.map((_, i) => 'Q' + i), 'only finished ones, in the order they ended');
assert.deepEqual(ids(A.storiesForModel(v, chat)).slice(-3), ['Q7', 'Q8', 'Q9'], 'the latest three always');
assert.ok(A.storiesForModel(v, chat).length <= 6);
v.scene.place = 'Причал';
assert.equal(ids(A.storiesForModel(v, chat))[0], 'Q0', 'an old one comes back when the scene is about it');
assert.deepEqual(plain(A.normalizeStoryMemory()), { last: 3, near: 3, vectors: false });
assert.deepEqual(plain(A.defaultState().storyMemory), { last: 3, near: 3, vectors: false });
const chosen = (set, matches) => ids(A.storiesForModel({ ...make(), storyMemory: set }, chat, matches));
assert.deepEqual(chosen({ last: 0, near: 0 }), []);
assert.deepEqual(chosen({ last: 1, near: 0 }), ['Q9']);
assert.equal(chosen({ last: 100, near: 0 }).length, 10);
assert.deepEqual(chosen({ last: 1, near: 2, vectors: true }, new Map([['@stories', ['Q5', 'gone', 'Q2', 'Q1']]])), ['Q2', 'Q5', 'Q9'], 'found by meaning');

// The text the player has edited goes first, the generic line is dropped, a long one is cut at a sentence.
v = make(); v.questSummaries = { Q9: { text: 'Моя правка' } };
v.quests.Q8.summary = 'История завершена. Подробности определяются уже сыгранными событиями.';
v.quests.Q7.summary = 'Они дошли до берега. '.repeat(60);
const last = plain(A.storiesForModel(v, chat)).slice(-3);
assert.equal(last[2].outcome, 'Моя правка');
assert.equal(last[1].outcome, '');
assert.equal(last[0].outcome, 'Они дошли до берега. '.repeat(60).trim(), 'the whole ending');

// ── The ordinary reply ──
const prompt = v => A.currentFocusPrompt(v, chat, []);
v = make();
const text = prompt(v);
assert.ok(text.includes('STORIES ALREADY PLAYED'));
assert.ok(text.includes('Колодец чист') && !text.includes('Книга вернулась'));
assert.ok(!prompt({ ...make(), storyMemory: { last: 0, near: 0 } }).includes('STORIES ALREADY PLAYED'));
const none = make(); for (const id of Object.keys(none.quests)) if (none.quests[id].status !== 'active') delete none.quests[id];
assert.ok(!prompt(none).includes('STORIES ALREADY PLAYED'), 'nothing is added to a chat without finished stories');

// ── Service requests know every title, but only the chosen outcomes ──
const stories = plain(A.storyContext(make())).stories;
assert.equal(stories.length, 11);
assert.equal(stories.find(x => x.id === 'Q9').summary, 'Колодец чист');
assert.equal('summary' in stories.find(x => x.id === 'Q1'), false);
assert.equal(stories.find(x => x.id === 'Q1').title, 'История 1');
assert.equal(stories.find(x => x.id === 'Q4').status, 'failed');
assert.ok('summary' in stories.find(x => x.id === 'NOW'), 'a story that is still going is sent whole');
console.log('past stories ok');
