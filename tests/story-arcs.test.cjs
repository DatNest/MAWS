const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const engine = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(engine, env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = value => JSON.parse(JSON.stringify(value));
const anchorOf = (chat, id) => ({ id, sig: A.fp(chat[id]) });

const player = text => ({ is_user: true, is_system: false, name: 'Игрок', mes: text, extra: {}, swipe_id: 0 });
const bot = (text, ...results) => ({
  is_user: false, is_system: false, name: 'Лея', extra: {}, swipe_id: 0,
  mes: text + results.map(([goal, quote]) => `\n⟦MAWS_RESULT:${goal}:YES|${quote}⟧`).join(''),
});
const goal = (id, title, required) => ({ id, title, complete_when: title + ' сыграно', playerHint: 'Подсказка', directorPrompt: 'Ход', subject: 'any', required });
const arc = (id, title, extra = {}) => ({
  id, title, mode: 'ANY', explicitEnding: true,
  goals: [goal('g1', title + ': шаг', false), goal('e1', title + ': мир', true), goal('e2', title + ': ссора', true)], ...extra,
});
const ID = 'MAIN_TEST';
function story(arcs, extra = { serial: true }) {
  return { id: ID, type: 'main', title: 'Маяк', short: 'Огонь погас', genre: 'mystery', buddy: 'Лея', thread: 'Маяк', steps: [], stages: [], map: [], requires: [], arcs, ...extra };
}
function game(def) {
  const chat = [player('Привет'), bot('Лея ждала у двери.'), player('Пойдём'), bot('Они поднялись по лестнице.')];
  const s = A.defaultState();
  s.detachedDefs[ID] = def;
  s.ledger.push({ kind: 'directStart', quest: ID, anchor: anchorOf(chat, 1), serial: 1 });
  return { chat, s };
}
const look = g => A.project(g.chat, g.s, g.chat.length - 1);
const quest = g => look(g).quests[ID];
const play = (g, text, ...results) => {
  g.chat.push(player('Дальше'), bot(text, ...results.map(id => [`${ID}:${id}`, text])));
  return quest(g);
};

// A new story has one arc. Its ending closes the arc, not the story.
let g = game(story([arc('a1', 'Первая')]));
assert.equal(quest(g).status, 'active');
assert.deepEqual(plain(quest(g).arcs.map(a => a.status)), ['open']);
let q = play(g, 'Лея помирилась с гостем.', 'a1:e1');
assert.equal(q.arcs[0].status, 'open', 'an ending without the steps of its own arc does not count');
assert.equal(q.awaitingArc, undefined);
q = play(g, 'Вдвоём они починили фонарь.', 'a1:g1');
assert.equal(q.status, 'active');
assert.equal(q.awaitingArc, 'a1');
assert.equal(q.arcs[0].status, 'resolved');
assert.equal(q.arcEndedAt, g.chat.length - 1);
assert.equal(A.progress(q), 100);
assert.equal(look(g).completions.length, 0, 'no celebration between arcs');
assert.equal(A.questGoalChecks(look(g)).length, 0, 'nothing is asked about a finished arc');
const rest = A.currentFocusPrompt(look(g), g.chat);
assert.match(rest, /is between arcs/);
assert.match(rest, /Первая: мир/);

// What the next request is told: the real outcome, the quotes, the branches that did not happen.
const journal = plain(A.arcJournal(quest(g), A.arcQuotes(g.chat, g.s.ledger, ID)));
assert.equal(journal.length, 1);
assert.equal(journal[0].ending.title, 'Первая: мир');
assert.equal(journal[0].ending.quote, 'Лея помирилась с гостем.');
assert.deepEqual(journal[0].played, [{ title: 'Первая: шаг', quote: 'Вдвоём они починили фонарь.' }]);
assert.deepEqual(journal[0].not_happened, ['Первая: ссора']);
const ask = A.nextArcPrompt(look(g), ID, journal, 'спокойный день', [{ text: 'лорбук' }], [{ post: 3, text: 'последний пост' }]);
for (const part of ['Маяк', 'Первая: мир', 'Вдвоём они починили фонарь.', 'спокойный день', 'лорбук', 'последний пост', 'exactly one arc']) assert.ok(ask.includes(part), part);
assert.ok(!ask.includes('final arc'));
assert.ok(A.nextArcPrompt(look(g), ID, journal, '', [], [], true).includes('final arc'));
assert.ok(ask.lastIndexOf('\nRecent posts: ') > 0, 'the posts stay last, so a small context trims them and nothing else');
assert.ok(A.mainPlanPrompt(look(g), '', [], []).includes('exactly one arc'));

// The next arc continues this very ending.
const generated = title => plain(A.normalizeGeneratedPlan({ title, arcs: [{ title, goals: [{ title: title + ': шаг', complete_when: 'шаг сыгран' }], endings: [{ title: title + ': итог', complete_when: 'итог сыгран' }] }] }))[0];
assert.equal(A.addSerialArc(g.s, look(g), ID, { ...generated('Вторая'), short: 'С моря пришёл ответ' }), 'a2');
assert.equal(g.s.detachedDefs[ID].arcs[1].after, 'a1__e1');
q = quest(g);
assert.equal(q.awaitingArc, undefined);
assert.equal(q.activeArcId, 'a2');
assert.equal(q.arcs[1].short, 'С моря пришёл ответ');
assert.deepEqual(plain(q.arcs.map(a => [a.id, a.status])), [['a1', 'resolved'], ['a2', 'open']]);
assert.equal(A.progress(q), 0, 'progress is counted for the current arc');
assert.deepEqual([...new Set(plain(A.questGoalChecks(look(g))).map(x => x.arc))], ['a2']);
assert.throws(() => A.addSerialArc(g.s, look(g), ID, generated('Лишняя')), /ещё не завершена/);

// Deleting the reply with the ending hides the next arc; the same ending brings it back.
const tail = g.chat.splice(-2);
q = quest(g);
assert.deepEqual(plain(q.arcs.map(a => a.id)), ['a1']);
assert.equal(q.status, 'active');
assert.equal(q.awaitingArc, undefined);
g.chat.push(...tail);
assert.equal(quest(g).activeArcId, 'a2');

// Another ending leads elsewhere: the old branch steps aside and stays stored.
const other = { chat: g.chat.slice(0, 4), s: plain(g.s) };
play(other, 'Гость хлопнул дверью.', 'a1:g1', 'a1:e2');
q = quest(other);
assert.equal(q.awaitingArc, 'a1');
assert.deepEqual(plain(q.arcs.map(a => a.id)), ['a1']);
assert.equal(A.addSerialArc(other.s, look(other), ID, generated('Иная')), 'a3', 'ids are never reused');
assert.equal(quest(other).activeArcId, 'a3');
assert.equal(other.s.detachedDefs[ID].arcs.length, 3);

// The final arc ends the story with the usual celebration.
q = play(g, 'Они зажгли огонь и вернулись.', 'a2:g1', 'a2:e1');
assert.equal(q.awaitingArc, 'a2');
A.addSerialArc(g.s, look(g), ID, generated('Финал'), true);
assert.equal(quest(g).arcs[2].final, true);
q = play(g, 'Корабли снова видят берег.', 'a3:g1', 'a3:e1');
assert.equal(q.status, 'completed');
assert.equal(q.awaitingArc, undefined);
assert.deepEqual(plain(look(g).completions.map(c => c.id)), [ID]);
for (const title of ['Первая: мир', 'Вторая: итог', 'Финал: итог']) assert.ok(q.summary.includes(title), title);
assert.ok(!q.summary.includes('ссора'));

// Leaving, pausing and finishing by hand between arcs.
const between = () => { const x = game(story([arc('a1', 'Первая')])); play(x, 'Мир восстановлен у маяка.', 'a1:g1', 'a1:e1'); return x; };
const act = (x, kind) => { x.s.ledger.push({ kind, quest: ID, anchor: anchorOf(x.chat, x.chat.length - 1), serial: x.s.ledger.length + 1 }); return quest(x); };
g = between();
assert.equal(act(g, 'pause').status, 'paused');
assert.equal(quest(g).awaitingArc, 'a1');
assert.equal(act(g, 'focus').status, 'active');
assert.equal(act(g, 'quit').status, 'offscreen', 'a story left between arcs can be picked up again');
assert.equal(act(g, 'rejoin').status, 'active');
assert.equal(quest(g).summary, '', 'coming back forgets the note about leaving');
assert.equal(quest(g).awaitingArc, 'a1');
q = act(g, 'finishQuest');
assert.equal(q.status, 'completed');
assert.equal(q.awaitingArc, undefined);

// A goal unticked by hand reopens the arc.
g = between();
g.s.ledger.push({ kind: 'goalCheck', quest: ID, arc: 'a1', goal: 'e1', checked: false, anchor: anchorOf(g.chat, g.chat.length - 1), serial: 9 });
assert.equal(quest(g).arcs[0].status, 'open');
assert.equal(quest(g).awaitingArc, undefined);

// Stories made before: every arc closes on its own, and the last one ends the story.
g = game(story([arc('a1', 'Первая'), arc('a2', 'Вторая')], {}));
assert.equal(quest(g).arcs.length, 2);
q = play(g, 'Они спустились к берегу вдвоём.', 'a1:g1', 'a1:e1');
assert.deepEqual(plain(q.arcs.map(a => a.status)), ['resolved', 'open'], 'the first arc no longer waits for the second');
assert.equal(q.activeArcId, 'a2');
assert.equal(q.status, 'active');
assert.equal(q.awaitingArc, undefined);
assert.deepEqual([...new Set(plain(A.questGoalChecks(look(g))).map(x => x.arc))], ['a2']);
assert.equal(A.progress(q), 33);
assert.equal(play(g, 'Буря прошла мимо их дома.', 'a2:g1', 'a2:e2').status, 'completed');
g = game(story([arc('a1', 'Первая')], {}));
assert.equal(play(g, 'Вечер закончился миром.', 'a1:g1', 'a1:e1').status, 'completed', 'a story of one arc ends as before');

// The road survives a profile file and a story pack.
g = between();
A.addSerialArc(g.s, look(g), ID, generated('Вторая'), true);
const profile = A.makeProfile(g.s, look(g), 'chat');
const moved = { chat: g.chat, s: A.applyImportedProfile(plain(profile), g.chat) };
q = quest(moved);
assert.equal(q.activeArcId, 'a2');
assert.equal(q.arcs[1].final, true);
const finished = plain(A.storyDefinitionForExport(g.s.detachedDefs[ID], { status: 'completed', questId: ID }));
assert.equal(finished.serial, true);
assert.equal(finished.arcs[1].after, 'a1__e1');
assert.equal(finished.arcs[1].final, true);

// Strange stored data does not break the chat.
for (const after of ['__proto__', 5, {}, 'a1__нет']) {
  g = game(story([arc('a1', 'Первая'), arc('a2', 'Вторая', { after })]));
  play(g, 'Мир восстановлен у маяка.', 'a1:g1', 'a1:e1');
  assert.ok(quest(g).arcs.length >= 1);
}

// The ending that closed the arc stays, even if another one is confirmed later.
g = game(story([arc('a1', 'Первая')]));
play(g, 'Они поссорились у фонаря.', 'a1:g1', 'a1:e2');
const closedAt = quest(g).arcEndedAt;
q = play(g, 'Потом они помирились.', 'a1:e1', 'a1:e2');
assert.equal(q.arcEndedAt, closedAt, 'a late confirmation does not move the end');
assert.equal(plain(A.arcJournal(q))[0].ending.title, 'Первая: ссора');
A.addSerialArc(g.s, look(g), ID, arc('a1', 'Вторая'));
assert.equal(look(g).defs[ID].arcs[1].after, 'a1__e2');
assert.equal(quest(g).activeArcId, 'a2');
assert.equal(plain(A.arcJournal(quest(g)))[0].ending.title, 'Первая: ссора');
// The player takes the ending back and marks another one: that one counts.
g = game(story([arc('a1', 'Первая')]));
play(g, 'Они поссорились у фонаря.', 'a1:g1', 'a1:e2');
const manual = (id, checked, serial) => g.s.ledger.push({ kind: 'goalCheck', quest: ID, arc: 'a1', goal: id, checked, anchor: anchorOf(g.chat, g.chat.length - 1), serial });
manual('e2', false, 5);
assert.equal(quest(g).arcs[0].status, 'open');
manual('e1', true, 6);
assert.equal(plain(A.arcJournal(quest(g)))[0].ending.title, 'Первая: мир');

// The scale of a story decides how many goals, endings and arcs it has.
const many = (n, name) => Array.from({ length: n }, (_, i) => ({ title: name + ' ' + (i + 1), complete_when: name + ' ' + (i + 1) + ' сыграно', playerHint: 'Подсказка', directorPrompt: 'Ход' }));
const sized = (goals, endings, arcs = 1) => plain(A.normalizeGeneratedPlan({ arcs: Array.from({ length: arcs }, (_, i) => ({ title: 'Арка ' + (i + 1), goals: many(goals, 'Цель'), endings: many(endings, 'Итог') })) }));
for (const [goals, endings] of [[1, 1], [4, 2], [12, 5], [16, 8]]) assert.equal(sized(goals, endings)[0].goals.length, goals + endings);
assert.equal(sized(40, 20)[0].goals.length, A.MAX_ARC_GOALS);
assert.equal(sized(40, 20)[0].goals.filter(x => x.required).length, 8, 'endings are not pushed out by goals');
assert.equal(sized(2, 1, 30).length, 10);
assert.doesNotThrow(() => A.validateQuestArcPlan(sized(40, 20, 30)), 'the largest generated story can be edited and saved');
for (const id of ['planning.main', 'planning.next', 'planning.side']) { assert.match(A.PROMPT_FIELDS[id].value, /scale/); assert.doesNotMatch(A.PROMPT_FIELDS[id].value, /Give (?:3–5|2–3)/); }
assert.match(A.mainPlanPrompt(look(g), '', [], []), /at most 16 goals and 8 endings/);
assert.match(A.sidePlanPrompt(look(g), {}, []), /as many arcs, goals and endings/);

// A large side story is played arc by arc and ends after its last one.
g = game({ ...story(sized(2, 2, 3), {}), type: 'side' });
assert.equal(quest(g).arcs.filter(x => x.status === 'open').length >= 1, true);
for (const n of [1, 2, 3]) {
  assert.equal(quest(g).status, 'active'); assert.equal(quest(g).activeArcId, 'a' + n);
  q = play(g, 'Лея нашла новый след номер ' + n + '.', 'a' + n + ':g1', 'a' + n + ':g2');
  q = play(g, 'Эта часть истории закончилась, номер ' + n + '.', 'a' + n + ':e2');
}
assert.equal(q.status, 'completed');

// As many side stories as the player's own prompt asks for.
const choices = n => ({ choices: many(n, 'История').map(x => ({ title: x.title, short: x.complete_when })) });
assert.equal(A.validateSideChoices(choices(3)).length, 3);
assert.equal(A.validateSideChoices(choices(6)).length, 6);
assert.equal(A.validateSideChoices(choices(20)).length, 8);
assert.equal(A.validateSideChoices(choices(6), 3).length, 3);

console.log('PASS: the next arc grows from the ending that was played, old stories keep their arcs');
