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
  mes: text + results.map(([goal, quote, answer = 'YES']) => `\n⟦MAWS_RESULT:${goal}:${answer}|${quote}⟧`).join(''),
});
const ID = 'MYS_TEST1';
const clue = (id, title) => ({ id, title, playerHint: 'Подсказка ' + id, directorPrompt: 'Ход ' + id, complete_when: title + ' найдено' });
const plan = (extra = {}) => ({
  title: 'Погасший маяк', hook: 'Кто погасил огонь?', truth: 'СЕКРЕТ: огонь погасил смотритель', avoid: 'Без мистики', topics: ['Маяк'], since: 1,
  steps: [
    { id: 'b1', title: 'Огонь погасили нарочно', question: 'Был ли это случай?', reveal: 'ПРОРЫВ1 фитиль срезан', complete_when: 'Выяснили, что фитиль срезан', clues: [clue('c1', 'Срезанный фитиль'), clue('c2', 'Следы масла')] },
    { id: 'b2', title: 'Смотритель лгал', question: 'Кто лжёт?', reveal: 'ПРОРЫВ2 смотритель был наверху', complete_when: 'Смотритель признался', clues: [clue('c3', 'Мокрый плащ')], final: true },
  ], ...extra,
});
function game(extra) {
  const chat = [player('Привет'), bot('Лея ждала у двери.'), player('Пойдём'), bot('Они поднялись по лестнице.')];
  const s = A.defaultState();
  s.mysteries = A.normalizeMysteries({ [ID]: plan(extra) });
  return { chat, s };
}
const look = g => A.project(g.chat, g.s, g.chat.length - 1);
const state = g => look(g).mysteries[ID];
const play = (g, text, ...results) => {
  g.chat.push(player('Дальше'), bot(text, ...results.map(([id, answer]) => [`${ID}:${id}`, text, answer])));
  return state(g);
};
const act = (g, ev) => { g.s.serial++; g.s.ledger.push({ ...ev, mystery: ID, anchor: anchorOf(g.chat, g.chat.length - 1), serial: g.s.serial }); return state(g); };
const prompt = g => A.currentFocusPrompt(look(g), g.chat);

// A chat without mysteries sends exactly what it sent before.
{
  const g = game(); g.s.mysteries = {};
  assert.doesNotMatch(prompt(g), /MYSTER|MYS_/);
  assert.equal(A.mysteryChecks(look(g)).length, 0);
}

// Clues are found in any order, a breakthrough opens the next one.
let g = game();
assert.equal(state(g).status, 'active');
assert.deepEqual(plain(A.mysteryChecks(look(g)).map(x => x.arc + ':' + x.goal)), ['b1:c1', 'b1:c2', 'b1:reveal']);
assert.match(prompt(g), /СЕКРЕТ/, 'the narrator knows the truth');
assert.match(prompt(g), /MYS_TEST1:b1:c1 \[CLUE\]/);
assert.match(prompt(g), /MYS_TEST1:b1:reveal \[BREAKTHROUGH\]/);
play(g, 'На полке лежал срезанный фитиль.', ['b1:c1']);
assert.deepEqual(Object.keys(plain(state(g).marks)), ['c1']);
assert.equal(state(g).marks.c1.quote, 'На полке лежал срезанный фитиль.');
let p = A.mysteryProgress(look(g).mysteryDefs[ID], state(g));
assert.deepEqual([p.index, p.found, p.clues, p.percent], [0, 1, 2, 17]);
play(g, 'Мокрый плащ висел у печи.', ['b2:c3']);
assert.equal(state(g).marks.c3, undefined, 'a later breakthrough is not checked yet');
play(g, 'Огонь погасили нарочно, сомнений нет.', ['b1:reveal']);
assert.equal(state(g).marks.b1.state, 'done');
assert.deepEqual(plain(A.mysteryChecks(look(g)).map(x => x.arc + ':' + x.goal)), ['b2:c3', 'b2:reveal'], 'missed clues do not hold the story back');
play(g, 'Следы масла вели к лестнице.', ['b1:c2']);
assert.equal(state(g).marks.c2.state, 'done', 'a clue to an earlier breakthrough may still turn up');

// A swiped or deleted reply takes back only its own discoveries.
const saved = g.chat.slice();
g.chat.splice(g.chat.length - 2, 2);
assert.equal(state(g).marks.c2, undefined);
assert.equal(state(g).marks.b1.state, 'done');
g.chat = saved;

play(g, 'Смотритель признался и сел на ступени.', ['b2:reveal']);
assert.equal(state(g).status, 'solved');
assert.equal(state(g).solvedAt, g.chat.length - 1);
assert.equal(A.mysteryProgress(look(g).mysteryDefs[ID], state(g)).percent, 100);
assert.equal(A.mysteryPrompt(look(g)), '', 'a solved mystery is not pushed into the scene');
assert.match(JSON.stringify(A.storyContext(look(g))), /СЕКРЕТ/, 'a solved truth becomes a fact');

// Invented quotes and marks of other mysteries are ignored.
g = game();
g.chat.push(player('Дальше'), bot('Тишина.', [`${ID}:b1:c1`, 'Такой фразы в ответе нет'], ['MYS_OTHER:b1:c1', 'Тишина.']));
assert.deepEqual(plain(state(g).marks), {});
play(g, 'Фитиль давно сгорел в печи.', ['b1:c1', 'OBSOLETE']);
assert.equal(state(g).marks.c1.state, 'obsolete');
assert.equal(A.mysteryProgress(look(g).mysteryDefs[ID], state(g)).clues, 1);

// The truth never reaches the planners unless the player asked for events of this mystery.
g = game();
const context = JSON.stringify(A.storyContext(look(g)));
assert.match(context, /Погасший маяк/);
assert.doesNotMatch(context, /СЕКРЕТ|ПРОРЫВ1|Срезанный фитиль/);
assert.doesNotMatch(A.mainPlanPrompt(look(g), '', [], [], false), /СЕКРЕТ/);
const withEvents = A.mainPlanPrompt(look(g), '', [], [], false, ID);
assert.match(withEvents, /MYSTERY EVENTS[^\n]*СЕКРЕТ/);
assert.match(withEvents, /Recent posts: \[\]$/, 'the posts stay last');

// Own marks: check, uncheck, notes, pause.
g = game();
assert.equal(act(g, { kind: 'mysteryMark', key: 'c1', state: 'done' }).marks.c1.by, 'player');
assert.equal(act(g, { kind: 'mysteryMark', key: 'c1', state: 'open' }).marks.c1, undefined);
assert.equal(act(g, { kind: 'mysteryNote', note: { type: 'hypothesis', text: 'Это сделал кто-то свой' } }).notes.length, 1);
const note = state(g).notes[0].id;
assert.equal(act(g, { kind: 'mysteryNoteDrop', note }).notes.length, 0);
assert.equal(act(g, { kind: 'mysteryStatus', status: 'paused' }).status, 'paused');
assert.equal(A.mysteryPrompt(look(g)), '');
play(g, 'Срезанный фитиль нашёлся сам.', ['b1:c1']);
assert.equal(state(g).marks.c1, undefined, 'a paused mystery stands still');
assert.equal(act(g, { kind: 'mysteryStatus', status: 'active' }).status, 'active');
act(g, { kind: 'mysteryMark', key: 'b1', state: 'done' });
assert.equal(act(g, { kind: 'mysteryMark', key: 'b2', state: 'done' }).status, 'solved');
assert.equal(act(g, { kind: 'mysteryMark', key: 'b2', state: 'open' }).status, 'active', 'unchecking the last breakthrough opens the mystery again');
assert.equal(act(g, { kind: 'mysteryStatus', status: 'solved' }).status, 'solved', 'it can be closed by hand');

// What was learned in play joins the mystery, under its title or any of its topics.
g = game();
const found = (topic, text) => { g.s.serial++; g.s.ledger.push({ kind: 'investigation', entry: { topic, type: 'clue', text, quote: 'цитата из поста', knownBy: ['Лея'] }, anchor: anchorOf(g.chat, 3), serial: g.s.serial }); };
found('погасший  МАЯК', 'На двери царапины'); found('маяк', 'Ключ пропал'); found('маяк', 'Ключ пропал'); found('Пекарня', 'Пропала мука');
assert.deepEqual(plain(state(g).notes.map(x => x.text)), ['На двери царапины', 'Ключ пропал']);
assert.match(prompt(g), /На двери царапины/);
assert.match(prompt(g), /Пропала мука/, 'other topics stay in the usual log');
assert.equal((prompt(g).match(/Ключ пропал/g) || []).length, 1, 'and nothing is sent twice');

// A scene check reports planned clues with exact quotes only.
const checks = A.mysteryChecks(look(g)), text = 'На полке лежал срезанный фитиль.';
assert.equal(A.mysteryReceipts([{ id: ID + ':b1:c1', quote: 'лежал срезанный фитиль' }], text, checks).length, 1);
assert.equal(A.mysteryReceipts([{ id: ID + ':b1:c1', quote: 'фитиль' }, { id: ID + ':b2:c3', quote: 'лежал срезанный фитиль' }, { id: ID + ':b1:c2', quote: 'этого в посте нет' }], text, checks).length, 0);
assert.match(A.sceneScanInstruction(g.s, look(g), look(g).scene, look(g).scene, []), /mystery_found/);

// Hidden part: no prompt, no check, and old marks leave the copy of the chat.
g = game();
g.s.display = { investigation: false };
assert.doesNotMatch(prompt(g), /MYS_|СЕКРЕТ/);
const marked = `Текст.\n⟦MAWS_RESULT:${ID}:b1:c1:YES|Текст.⟧\n⟦MAWS_RESULT:Q1:a1:g1:YES|Текст.⟧`;
assert.doesNotMatch(A.stripUntracked(marked, g.s), /MYS_/);
assert.match(A.stripUntracked(marked, g.s), /Q1:a1:g1/);
assert.match(A.stripUntracked(marked, { display: { quests: false } }), /MYS_/);
assert.doesNotMatch(A.stripUntracked(marked, { display: { quests: false } }), /Q1:a1/);

// Generation: three kinds of truth, spoiler fields, broken answers.
g = game();
const posts = [{ post: 3, author: 'narrator', text: 'Пост' }];
for (const mode of ['ai', 'own', 'open']) {
  const request = A.mysteryPlanPrompt(look(g), { wish: 'Про маяк', steps: 'Пожар', avoid: 'Мистика', truth: 'МОЯ РАЗГАДКА', mode }, [], posts);
  assert.match(request, /Про маяк/); assert.match(request, /Пожар/); assert.match(request, /Мистика/);
  assert.equal(/МОЯ РАЗГАДКА/.test(request), mode === 'own');
  assert.ok(request.endsWith(JSON.stringify(posts)));
}
const answer = { title: 'Чужой ключ', hook: 'Чей он?', truth: 'Ключ от склепа', topics: ['Ключ'], breakthroughs: [{ title: 'Первый', reveal: 'Ключ старый', clues: ['Ржавчина', { title: 'Герб', hint: 'Присмотрись' }] }, { reveal: 'Он от склепа' }] };
let made = plain(A.normalizeMysteryPlan(A.planningReply('Вот:\n```json\n' + JSON.stringify({ mystery: answer }) + '\n```', 'mystery'), { mode: 'ai' }));
assert.equal(made.steps.length, 2);
assert.equal(made.steps[1].final, true);
assert.equal(made.steps[0].clues[1].playerHint, 'Присмотрись');
assert.equal(made.steps[1].title, 'Он от склепа');
made = plain(A.normalizeMysteryPlan(answer, { mode: 'own', truth: 'Моя', avoid: 'Без крови' }));
assert.equal(made.truth, 'Моя'); assert.equal(made.avoid, 'Без крови');
made = plain(A.normalizeMysteryPlan(answer, { mode: 'open' }));
assert.equal(made.truth, ''); assert.equal(made.steps.length, 1); assert.equal(made.steps[0].final, undefined);
assert.throws(() => A.normalizeMysteryPlan({ title: 'Пусто', breakthroughs: [] }, {}), /прорыв/);
assert.throws(() => A.planningReply('{"oops":1}', 'mystery'), /прорыв/);

// An open mystery waits for its next breakthrough; numbers are never reused.
g = game({ truth: '', steps: [{ id: 'b1', title: 'Первый', reveal: 'Узнали первое', clues: [clue('c2', 'Улика')] }] });
act(g, { kind: 'mysteryMark', key: 'b1', state: 'done' });
p = A.mysteryProgress(look(g).mysteryDefs[ID], state(g));
assert.deepEqual([p.waiting, p.percent, p.done], [true, null, 1]);
A.addBreakthrough(g.s, ID, { breakthroughs: [{ title: 'Второй', reveal: 'Узнали второе', clues: ['Ещё улика'] }] });
assert.deepEqual(plain(g.s.mysteries[ID].steps.map(x => [x.id, ...x.clues.map(y => y.id)])), [['b1', 'c2'], ['b3', 'c4']]);
assert.equal(state(g).status, 'active');
assert.equal(A.mysteryProgress(look(g).mysteryDefs[ID], state(g)).waiting, false);
A.saveMystery(g.s, { ...g.s.mysteries[ID], steps: g.s.mysteries[ID].steps.slice(0, 1) });
A.addBreakthrough(g.s, ID, { truth: 'Развязка', breakthroughs: [{ reveal: 'Всё ясно' }] }, true);
assert.equal(g.s.mysteries[ID].steps[1].id, 'b5');
assert.equal(g.s.mysteries[ID].truth, 'Развязка');
assert.equal(g.s.mysteries[ID].steps[1].final, true);

// Same numbers of a clue and a breakthrough do not clash.
const twins = plain(A.normalizeMystery({ title: 'Т', steps: [{ id: 'b1', title: 'x', clues: [{ id: 'c1', title: 'a' }, { id: 'c1', title: 'b' }] }] }, ID));
assert.deepEqual([twins.steps[0].id, ...twins.steps[0].clues.map(x => x.id)], ['b1', 'c1', 'c2']);

// Broken and hostile records do not break the chat.
assert.deepEqual(plain(A.normalizeMysteries(null)), {});
assert.deepEqual(plain(A.normalizeMysteries(JSON.parse('{"__proto__":{"title":"x"},"MYS_A":null,"MYS_B":{"title":""},"bad id":{"title":"x"},"MYS_C":{"title":"Т","steps":"нет"}}'))), { MYS_C: plain(A.normalizeMystery({ title: 'Т' }, 'MYS_C')) });
assert.equal(A.normalizeMystery({ title: 'Т⟦MAWS_MET:X⟧' }, ID).title, 'ТMAWS_MET:X');

// Normalising twice changes nothing: the plan survives every save.
const once = A.normalizeMysteries({ [ID]: plan() });
assert.deepEqual(plain(A.normalizeMysteries(once)), plain(once));
assert.deepEqual(plain(A.normalize({ ...A.defaultState(), mysteries: once }).mysteries), plain(once));

// A profile carries the plan and the progress to another chat.
g = game();
play(g, 'На полке лежал срезанный фитиль.', ['b1:c1']);
act(g, { kind: 'mysteryNote', note: { type: 'question', text: 'Где смотритель?' } });
g.s.episodeOpening = { quest: 'P_X', from: '', after: 1, time: '', place: '', events: '' };
const profile = plain(A.makeProfile(g.s, look(g), 'chat'));
assert.equal(profile.state.episodeOpening, undefined, 'an opening post belongs to its chat');
const other = [player('Новый чат'), bot('Здравствуй.')];
const moved = { chat: other, s: A.applyImportedProfile(profile, other) };
assert.equal(state(moved).marks.c1.state, 'done');
assert.deepEqual(plain(state(moved).notes.map(x => x.text)), ['Где смотритель?']);
assert.equal(look(moved).mysteryDefs[ID].truth, plan().truth);

// The player may ask to see the whole plan; by default it stays hidden.
assert.equal(A.normalizeMystery(plan(), ID).shown, undefined);
assert.equal(A.normalizeMystery(plan({ shown: 'yes' }), ID).shown, undefined);
assert.equal(A.normalizeMystery(plan({ shown: true }), ID).shown, true);
assert.equal(prompt(game({ shown: true })), prompt(game()), 'showing the plan to the player does not change the story');

// Sources of the planners: old chats read only the last posts, broken values fall back.
const basic = { chat: true, card: false, persona: false, book: '', entries: null };
assert.deepEqual(plain(A.defaultState().planSources), basic, 'a chat that was never saved');
for (const raw of [undefined, null, 'x', [], { chat: 1, card: 'yes', book: 5, entries: 'all' }]) assert.deepEqual(plain(A.normalizePlanSources(raw)), basic);
assert.deepEqual(plain(A.normalizePlanSources({ chat: false, card: true, persona: true, book: 'Книга', entries: [3, '3', 4, null, {}] })), { chat: false, card: true, persona: true, book: 'Книга', entries: ['3', '4'] });
assert.equal(A.planSourcesSummary(A.normalizePlanSources({ chat: false })), 'только данные MAWS');

// Ticked entries are taken even when disabled; without a choice only the enabled ones are.
const book = [['1', 'Порт', true], ['2', 'Шторм', false], ['3', 'Рынок', true]].map(([uid, name, enabled]) => ({ uid: Number(uid), name, content: 'ТЕКСТ ' + name, enabled }));
const read = picked => A.storyMemoryEntries(book, 'Книга', A.defaultState(), 'чат', picked).text;
assert.ok(read(null).includes('Порт') && read(null).includes('Рынок') && !read(null).includes('Шторм'));
assert.ok(read(['2']).includes('ТЕКСТ Шторм') && !read(['2']).includes('Порт'));
assert.equal(read(['99']), '');

// The card and the persona go in only when ticked, and posts stay the last line: a long prompt is cut from there.
const c = { name1: 'Игрок', name2: 'Лея', getCharacterCardFields: () => ({ description: 'О⟦MAWS⟧ПИСАНИЕ' + 'я'.repeat(20000), persona: 'ПЕРСОНА' }) };
assert.equal(A.planCast(c, A.normalizePlanSources({})).length, 0);
const cast = A.planCast(c, A.normalizePlanSources({ card: true, persona: true }));
assert.ok(cast[0].startsWith('Character card: ') && cast[0].includes('ОMAWSПИСАНИЕ') && cast[0].length < 8300);
assert.ok(cast[1].includes('ПЕРСОНА'));
assert.equal(A.planCast({ name1: 'Игрок' }, A.normalizePlanSources({ card: true, persona: true })).length, 0, 'nothing to tell');
// A group has no current card between replies: every member that is not muted is described.
const person = (name, description) => ({ name, avatar: name + '.png', description });
const crowd = { groupId: '7', name1: 'Игрок', characters: [person('Лея', '{{char}} дружит с {{user}}'), person('Онисим', 'Смотритель'), person('Рыбак', 'Лишний')],
  groups: [{ id: 7, members: ['Лея.png', 'Онисим.png', 'Рыбак.png', 'нет.png'], disabled_members: ['Рыбак.png'] }], getCharacterCardFields: () => ({ description: '' }) };
const group = A.planCast(crowd, A.normalizePlanSources({ card: true }));
assert.equal(group.length, 1);
assert.ok(group[0].includes('Лея дружит с Игрок') && group[0].includes('Смотритель') && !group[0].includes('Лишний'));
g = game();
const side = A.sidePlanPrompt(look(g), { title: 'История' }, ['ПОСТ'], null, cast, 'ЛОР').split('\n');
assert.ok(side.includes(cast[0]) && side.includes('Lorebook: "ЛОР"') && side.at(-1).startsWith('Recent posts: '));
const asked = A.mysteryPlanPrompt(look(g), { mode: 'ai', wish: 'x' }, 'ЛОР', ['ПОСТ'], cast).split('\n');
assert.ok(asked.includes(cast[0]) && asked.includes(cast[1]));
assert.ok(asked.at(-1).startsWith('Recent posts: '));
assert.equal(A.recentMemory('abc'), 'abc');
assert.ok(A.recentMemory('### Старое\n' + 'x'.repeat(20) + '\n### Новое\nтекст', 25).startsWith('### Новое'));

// A repeated check of the same reply: clues already proved by it stay, its notes are written anew.
const own = kind => ({ kind, source: 'sceneScan' });
assert.equal(A.keptScanReceipt(A.defaultState(), own('mysteryProof')), true);
assert.equal(A.keptScanReceipt(A.defaultState(), own('investigation')), false);
assert.equal(A.keptScanReceipt({ ...A.defaultState(), display: { investigation: false } }, own('investigation')), true);

// The last breakthrough became impossible: the truth stays hidden and another one can be planned.
g = game();
play(g, 'Огонь погасили нарочно, сомнений нет.', ['b1:reveal']);
play(g, 'Смотритель умер этой ночью и унёс всё с собой.', ['b2:reveal', 'OBSOLETE']);
assert.equal(state(g).status, 'active');
assert.doesNotMatch(JSON.stringify(A.storyContext(look(g))), /СЕКРЕТ/);
p = A.mysteryProgress(look(g).mysteryDefs[ID], state(g));
assert.deepEqual([p.waiting, p.percent], [true, null]);
A.addBreakthrough(g.s, ID, { breakthroughs: [{ title: 'Дневник', reveal: 'Всё записано' }] }, true);
assert.equal(state(g).status, 'active');
play(g, 'В дневнике смотрителя всё было записано.', ['b' + g.s.mysteries[ID].steps.at(-1).id.slice(1) + ':reveal']);
assert.equal(state(g).status, 'solved');

// One reply brings one breakthrough at most, and always with a quote that says something.
g = game();
play(g, 'Огонь погасили нарочно, и смотритель признался.', ['b1:reveal'], ['b2:reveal']);
assert.deepEqual(Object.keys(plain(state(g).marks)), ['b1']);
assert.equal(state(g).status, 'active');
play(g, 'Тишина', ['b2:reveal']);
assert.equal(state(g).marks.b2, undefined, 'one word proves nothing');
g.chat.push(player('Дальше'), { ...bot('Смотритель признался во всём.'), mes: 'Смотритель признался во всём.\n⟦MAWS_RESULT:' + ID + ':b2:reveal:YES⟧' });
assert.equal(state(g).marks.b2, undefined, 'no quote');

// A new mystery with the topic of a closed one gets the new records.
g = game();
act(g, { kind: 'mysteryStatus', status: 'dropped' });
g.s.mysteries = A.normalizeMysteries({ ...g.s.mysteries, MYS_NEW: plan({ title: 'Второй пожар', since: 3 }) });
g.s.serial++; g.s.ledger.push({ kind: 'investigation', entry: { topic: 'маяк', type: 'clue', text: 'Новый след', quote: 'цитата', knownBy: [] }, anchor: anchorOf(g.chat, 3), serial: g.s.serial });
assert.deepEqual([state(g).notes.length, look(g).mysteries.MYS_NEW.notes.length], [0, 1]);

// A note can be written again after it was removed.
g = game();
const again = { kind: 'mysteryNote', note: { type: 'question', text: 'Где ключ?' } };
act(g, again); act(g, { kind: 'mysteryNoteDrop', note: state(g).notes[0].id });
assert.equal(act(g, again).notes.length, 1);

// The player's own notes survive a swipe of the last reply; marks and pauses belong to it.
g = game();
assert.equal(A.recordAnchor(g.s, g.chat, { kind: 'mysteryNote' }).id, 1);
assert.equal(A.recordAnchor(g.s, g.chat, { kind: 'mysteryNoteDrop' }).id, 1);
assert.equal(A.recordAnchor(g.s, g.chat, { kind: 'mysteryMark' }).id, 3);
assert.equal(A.recordAnchor(g.s, g.chat.slice(0, 2), { kind: 'mysteryNote' }).id, 1, 'only one reply so far');
assert.equal(A.recordAnchor({ snapshot: { baseIndex: 1 } }, g.chat, { kind: 'mysteryNote' }).id, 3, 'an imported chat does not read older records');

// Dozens of solved mysteries do not fill the request.
g = game();
g.s.mysteries = A.normalizeMysteries(Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['MYS_N' + i, plan({ title: 'Дело номер ' + i })])));
for (let i = 0; i < 28; i++) { g.s.serial++; g.s.ledger.push({ kind: 'mysteryStatus', status: 'solved', mystery: 'MYS_N' + i, anchor: anchorOf(g.chat, 3), serial: g.s.serial }); }
assert.equal((JSON.stringify(A.storyContext(look(g))).match(/Дело номер/g) || []).length, 7);

// Too many breakthroughs: the one that reveals the truth is kept.
const long = A.normalizeMysteryPlan({ title: 'Т', truth: 'П', breakthroughs: Array.from({ length: 20 }, (_, i) => ({ title: 'Ш' + i, reveal: 'Р' + i })) }, { mode: 'ai' });
assert.equal(long.steps.length, 16); assert.equal(long.steps.at(-1).reveal, 'Р19'); assert.equal(long.steps.at(-1).final, true);

// The scale of the story decides how many breakthroughs there are: nothing in the request or the parser fixes the number.
for (const n of [1, 2, 7, 12]) {
  const sized = A.normalizeMysteryPlan({ title: 'Т', truth: 'П', scale: 'Большая', breakthroughs: Array.from({ length: n }, (_, i) => ({ reveal: 'Р' + i })) }, { mode: 'ai' });
  assert.deepEqual([sized.steps.length, sized.steps.filter(x => x.final).length, sized.steps.at(-1).final], [n, 1, true]);
}
for (const mode of ['ai', 'own']) {
  const request = A.mysteryPlanPrompt(look(game()), { wish: '', steps: 'Семь прорывов', truth: 'Р', mode }, [], []);
  assert.doesNotMatch(request, /two to four/); assert.match(request, /at most 12/); assert.match(request, /"scale"/); assert.match(request, /Семь прорывов/);
}
assert.match(A.mysteryPlanPrompt(look(game()), { mode: 'open' }, [], []), /exactly one breakthrough/);
assert.doesNotMatch(A.mysteryPlanPrompt(look(game()), { mode: 'open' }, [], []), /"scale"|at most 12/);
// A long plan does not swell every request.
const share = n => { const x = game({ steps: Array.from({ length: n }, (_, i) => ({ id: 'b' + (i + 1), title: 'Ш' + i, reveal: 'слово '.repeat(150) + i })) }); return A.mysteryPrompt(look(x)).length; };
assert.ok(share(16) - share(7) < 400, 'sixteen: ' + share(16) + ', seven: ' + share(7));

// Long texts come through whole: from the model, through saving, into the request.
const words = (start, n) => start + ' ' + Array.from({ length: n }, (_, i) => 'слово' + i).join(' ') + ' конец.';
const wordy = { title: words('Дело', 8), hook: words('Завязка', 60), truth: words('Разгадка', 400), breakthroughs: [
  { title: words('Шаг', 10), question: words('Вопрос', 40), reveal: words('Открылось', 200), complete_when: words('Когда', 120), clues: [{ title: words('Улика', 20), playerHint: words('Намёк', 50), directorPrompt: words('Ход', 120), complete_when: words('Нашли', 120) }] },
  { title: 'Второй', reveal: words('Дальше', 200), complete_when: 'Раскрыли', clues: [] }] };
const kept = plain(A.normalizeMysteries(plain({ MYS_L: A.normalizeMysteryPlan(A.planningReply(JSON.stringify(wordy), 'mystery'), { mode: 'ai' }) }))).MYS_L;
assert.equal(kept.title, wordy.title); assert.equal(kept.hook, wordy.hook); assert.equal(kept.truth, wordy.truth);
for (const key of ['title', 'question', 'reveal', 'complete_when']) assert.equal(kept.steps[0][key], wordy.breakthroughs[0][key], key);
for (const key of ['title', 'playerHint', 'directorPrompt', 'complete_when']) assert.equal(kept.steps[0].clues[0][key], wordy.breakthroughs[0].clues[0][key], key);
g = game(); g.s.mysteries = A.normalizeMysteries({ [ID]: kept });
const request = A.mysteryPrompt(look(g));
assert.ok(request.includes(kept.steps[0].reveal), 'the current breakthrough goes in full');
assert.ok(!request.includes(kept.steps[1].reveal) && request.includes('Дальше слово0'), 'the next one goes as its beginning');

// The safety limit never splits a word, and the beginning stays verbatim.
assert.equal(A.mysteryText('один два три', 9), 'один два');
assert.equal(A.mysteryText('один два три', 8), 'один два');
assert.equal(A.mysteryText('абвгдежз', 4), 'абвг');
assert.ok(words('x', 3000).startsWith(A.mysteryText(words('x', 3000), 5000)));

// Notes hidden before the limits were raised keep their IDs.
const longNote = words('Запись', 120);
assert.equal(A.mysteryNoteId({ type: 'fact', text: longNote }), A.mysteryNoteId({ type: 'fact', text: longNote.slice(0, 400) }));

// A reply that stopped halfway is refused at any point, never taken for a smaller plan.
const whole = JSON.stringify(wordy), story = JSON.stringify({ arcs: [{ title: 'Арка', goals: [{ text: 'Цель { " один' }, { text: 'Цель два' }] }, { title: 'Арка 2', goals: [{ text: 'Цель' }] }] });
for (let i = 2; i < whole.length; i += 97) assert.throws(() => A.planningReply(whole.slice(0, i), 'mystery'), /оборвался/, 'mystery ' + i);
// Without the very last brace the list of arcs is still complete.
for (let i = 2; i < story.length - 1; i++) assert.throws(() => A.planningReply('План: ' + story.slice(0, i), 'plan'), /оборвался/, 'plan ' + i);
assert.equal(A.planningReply('План: ' + story + ' Готово {', 'plan').arcs.length, 2);
// A broken quote is not a cut-off: the usual message stays.
const broken = whole.replace('слово5 ', 'сло"во5 ');
assert.equal(A.replyCutOff(broken), false); assert.throws(() => A.planningReply(broken, 'mystery'), /нет тайны/);
assert.equal(A.replyCutOff(whole), false); assert.equal(A.replyCutOff('Нет плана'), false);

// A cut-off reply is asked for once more with a larger limit, and only once.
(async () => {
  const ask = async (replies, alive = () => true, ...room) => {
    const budgets = [], status = {};
    const reply = await A.plannerReply(async (_text, budget) => { budgets.push(budget); const next = replies.shift(); if (next instanceof Error) throw next; return next; }, 'память', alive, status, 'mystery', ...room);
    return { raw: reply.raw, budgets, status: status.textContent || '' };
  };
  const half = whole.slice(0, 900);
  let got = await ask([whole]); assert.deepEqual(got.budgets, [4000]); assert.equal(got.raw, whole);
  got = await ask([half, whole]); assert.deepEqual(got.budgets, [4000, 8000]); assert.equal(got.raw, whole); assert.match(got.status, /оборвался/);
  got = await ask([half, whole], undefined, 8000); assert.deepEqual(got.budgets, [8000, 16000]);
  const empty = Object.assign(Error('пусто'), { code: 'MAWS_EMPTY_REPLY', limitReached: true });
  got = await ask([empty, whole], undefined, 8000); assert.deepEqual(got.budgets, [8000, 16000]);
  got = await ask([empty, whole]); assert.deepEqual(got.budgets, [4000, 8000]);
  got = await ask([half, whole], undefined, 6500, 12000); assert.deepEqual(got.budgets, [6500, 12000]);
  got = await ask([half, half]); assert.equal(got.budgets.length, 2); assert.throws(() => A.planningReply(got.raw, 'mystery'), /оборвался/);
  got = await ask([half, Error('limit is too large')]); assert.equal(got.raw, half);
  // A whole plan after an unfinished draft in the model's thoughts is not asked for twice.
  const thought = 'Думаю: {"title": "Чернов\n\n```json\n' + whole + '\n```';
  got = await ask([thought]); assert.equal(got.budgets.length, 1); assert.equal(A.planningReply(thought, 'mystery').breakthroughs.length, 2);
  // Side stories and their plans are asked the same way.
  const tries = []; const choices = JSON.stringify({ choices: [{ title: 'Раз' }, { title: 'Два' }] }), queue = [choices.slice(0, 30), choices];
  assert.equal(await A.wholeReply(async n => { tries.push(n); return queue.shift(); }, 'choices', 5200, () => true), choices); assert.deepEqual(tries, [5200, 10400]);
  got = await ask([half], () => false); assert.equal(got.budgets.length, 1, 'a closed window asks nothing');
  console.log('mysteries: ok');
})().catch(error => { console.error(error); process.exitCode = 1; });
