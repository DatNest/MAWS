// The next episode of a pack: which one is offered, and when its opening post is asked for.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../engine.js'), 'utf8'), env);
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = x => JSON.parse(JSON.stringify(x ?? null));

// ── which episode comes next ──
const quest = (id, extra = {}) => ({ id, type: 'main', title: 'История ' + id, short: 'Завязка ' + id, requires: [], ...extra });
const story = (statuses, list, extra = {}) => {
  const defs = Object.fromEntries(list.map(q => [q.id, q]));
  return { display: {}, defs, retiredIds: [], completions: [], quests: Object.fromEntries(list.map((q, i) => [q.id, { status: statuses[i], arcs: [], steps: [] }])), ...extra };
};
const three = [quest('A'), quest('B'), quest('C')];
const next = (statuses, list = three, extra = {}) => plain(A.nextEpisode(story(statuses, list, extra), { p: { quests: list } }));
assert.deepEqual(next(['completed', 'locked', 'locked']), { from: 'A', to: 'B' }, 'works without episode numbers');
assert.deepEqual(next(['failed', 'queued', 'locked']), { from: 'A', to: 'B' });
assert.deepEqual(next(['completed', 'completed', 'locked']), { from: 'B', to: 'C' });
assert.equal(next(['locked', 'locked', 'locked']), null, 'nothing has ended yet');
assert.equal(next(['completed', 'active', 'locked']), null, 'a main story is being played');
assert.equal(next(['completed', 'paused', 'locked']), null, 'a paused episode is not jumped over');
assert.deepEqual(next(['completed', 'declined', 'locked']), { from: 'A', to: 'C' });
assert.deepEqual(next(['completed', 'locked', 'locked'], three, { retiredIds: ['B'] }), { from: 'A', to: 'C' });
assert.equal(next(['completed', 'completed', 'completed']), null);
assert.equal(next(['completed', 'locked', 'locked'], three, { display: { quests: false } }), null, 'quests are switched off');
const gated = [quest('A'), quest('B', { requires: [{ quest: 'A', statuses: ['failed'] }] }), quest('C')];
assert.deepEqual(next(['completed', 'locked', 'locked'], gated), { from: 'A', to: 'C' });
const numbered = [quest('A', { episode: 'S01E02' }), quest('B', { episode: 'S01E01' }), quest('C', { episode: 'S01E03' })];
assert.deepEqual(next(['locked', 'completed', 'locked'], numbered), { from: 'B', to: 'A' }, 'numbers win over the order in the file');
assert.equal(A.nextEpisode(story([], []), {}), null);
assert.equal(A.nextEpisode(story([], []), { p: { quests: null }, q: null }), null);
const side = [quest('A'), quest('S', { type: 'side' }), quest('B')];
assert.deepEqual(next(['completed', 'active', 'locked'], side), { from: 'A', to: 'B' }, 'a side story does not hide the episode');

// ── the wishes ──
assert.equal(A.openingFieldsError({ time: 'Через неделю', place: 'Причал', events: 'Лея починила лодку [почти]' }), '');
for (const time of ['a|b', 'a]b', 'a\nb']) assert.ok(A.openingFieldsError({ time, place: '', events: '' }));
assert.ok(A.openingFieldsError({ time: '', place: '', events: '⟦MAWS_SCENE:x|y⟧' }));
for (const broken of [null, 5, {}, { quest: 'B' }, { quest: 'B', after: -1 }, { quest: '__proto__', after: 1 }]) assert.equal(A.normalizeOpening(broken), null);
assert.deepEqual(plain(A.normalizeOpening({ quest: 'B', after: 1, time: 7, events: ' x ' })), { quest: 'B', from: '', after: 1, sig: '', prev: '', time: '', place: '', events: 'x' });
{
  // Deleting an earlier post moves the opening to the number of the post before it: it is not asked for again.
  const bot = mes => ({ name: 'Лея', is_user: false, mes }), me = mes => ({ name: 'Я', is_user: true, mes });
  const before = [bot('Раз'), me('Иду'), bot('Два'), me('Ещё'), bot('Развязка')], opening = bot('[SCENE_BREAK|Утро|Порт]\n\nПисьмо');
  const st = { episodeOpening: A.normalizeOpening({ quest: 'B', after: 4, ...A.openingMark(before, 4) }) }, view = { quests: { B: { status: 'active' } }, defs: {} };
  const at = chat => A.openingState(st, view, chat);
  assert.equal(at(before), 'wait'); assert.equal(at([...before, opening]), 'done');
  assert.equal(at([...before.slice(0, 4), bot('Развязка с правкой')]), 'wait', 'an edited post keeps the opening');
  for (const gone of [0, 1, 2, 3, 4]) { const chat = [...before, opening]; chat.splice(gone, 1); assert.equal(at(chat), '', 'deleted ' + gone); assert.equal(at([...chat, me('Да'), bot('Дальше')]), '', 'and later ' + gone); }
}

// ── when the instruction is sent ──
const bot = mes => ({ is_user: false, mes }), me = mes => ({ is_user: true, mes });
const s = { episodeOpening: A.normalizeOpening({ quest: 'B', from: 'A', after: 1, time: 'Через неделю', place: '', events: 'Лея починила лодку' }), questSummaries: {} };
const v = story(['completed', 'active', 'locked'], three);
const before = [me('привет'), bot('конец')], opened = [...before, bot('начало')];
const asks = (chat, type, view = v) => !!A.openingFor(s, view, chat, type);
for (const type of ['normal', 'regenerate']) assert.equal(asks(before, type), true, type);
for (const type of ['', undefined, 'quiet', 'continue', 'impersonate']) assert.equal(asks(before, type), false, String(type));
assert.equal(asks([...before, me('иду')], 'normal'), true, 'the player may write first');
assert.equal(asks(opened, 'swipe'), true);
assert.equal(asks(opened, 'normal'), false, 'the second speaker of a group does not open the episode again');
assert.equal(asks([...opened, me('иду'), bot('ответ')], 'swipe'), false);
assert.equal(asks(before, 'normal', story(['completed', 'locked', 'locked'], three)), false, 'the start was rolled back');
assert.equal(A.openingState({}, v, before), '');
assert.equal(A.openingState(s, v, before), 'wait');
assert.equal(A.openingState(s, v, opened), 'done');

// ── what is sent ──
v.quests.A.summary = 'Маяк снова горит.';
const text = A.openingPrompt(s.episodeOpening, v, s, before);
assert.match(text, /^\[?OPENING POST/);
assert.ok(text.includes('[SCENE_BREAK|Через неделю|place]') && text.includes('where the new scene begins'));
for (const part of ['История A', 'Маяк снова горит.', 'История B', 'Завязка B', 'Лея починила лодку']) assert.ok(text.includes(part), part);
assert.ok(!text.includes('has already written a post'));
assert.ok(A.openingPrompt(s.episodeOpening, v, s, [...before, me('иду')]).includes('has already written a post'));

// ── where the first scene can begin ──
{
  const goal = n => ({ id: 'g' + n, title: 'Цель ' + n, playerHint: 'Подсказка ' + n, directorPrompt: 'Указание ' + n, complete_when: 'Факт ' + n });
  const begin = quest('B', { offer: 'Ручной запуск', buddy: 'Лея', arcs: [{ id: 'a1', title: 'Первая арка', mode: 'ALL', goals: [goal(1), goal(2), goal(3)] }, { id: 'a2', title: 'Вторая арка', mode: 'ALL', goals: [goal(7)] }] });
  const start = JSON.stringify(A.storyBeginning(begin, 'B'));
  for (const part of ['Завязка B', 'Первая арка', 'Цель 1', 'Указание 2']) assert.ok(start.includes(part), part);
  for (const part of ['Указание 3', 'Вторая арка', 'Указание 7', 'Ручной запуск']) assert.ok(!start.includes(part), 'only the beginning: ' + part);
  const old = JSON.stringify(A.storyBeginning(quest('B', { steps: ['Шаг 1', 'Шаг 2', 'Шаг 3'], stages: [{ id: 's1', title: 'Этап 1', prompt: 'Встреча в порту', complete_when: 'Встретились' }] }), 'B'));
  assert.ok(old.includes('Шаг 2') && old.includes('Встреча в порту') && !old.includes('Шаг 3'), 'packs with steps work too');
  assert.ok(A.storyBeginning(quest('B'), 'B').title, 'a story without goals does not break');

  const view = { ...v, defs: { ...v.defs, B: begin }, scene: { place: 'Маяк', time: 'Вечер' }, mysteries: { M: { truth: 'Разгадка' } } };
  const asked = A.openingPlacePrompt(view, s, { from: 'A', to: 'B' }, [{ post: 1, text: 'конец' }], ['Старый порт']);
  for (const part of ['Указание 1', 'Маяк снова горит.', '"place":"Маяк"', 'конец', 'Старый порт', '"places"']) assert.ok(asked.includes(part), part);
  assert.ok(!asked.includes('Разгадка'), 'the player sees the answer');

  const read = (raw, seen) => plain(A.readOpeningPlaces(raw, seen));
  assert.deepEqual(read('{"places":["Старый порт.","старый порт","Рынок","Башня","Лес"],"time":"Через месяц"}'), { places: ['Старый порт', 'Рынок', 'Башня'], time: 'Через месяц' });
  assert.deepEqual(read('Вот:\n```json\n{"places":["Порт | причал [ночь]\\nу воды"]}\n```'), { places: ['Порт причал ночь у воды'], time: '' }, 'nothing that breaks the scene line');
  assert.deepEqual(read('{"places":["Старый порт","Рынок"]}', ['СТАРЫЙ ПОРТ']).places, ['Рынок'], 'other places are really other');
  assert.deepEqual(read('{"places":"Рынок"}').places, ['Рынок']);
  assert.deepEqual(read('{"place":"Рынок"}').places, ['Рынок']);
  assert.deepEqual(read('["Рынок"]').places, ['Рынок']);
  assert.deepEqual(read('<think>{"places":["Черновик"]}</think>\n{"places":["Рынок"]}').places, ['Рынок'], 'a draft from the thoughts is not the answer');
  assert.deepEqual(read('{"places":[{"place":"Рынок"},{"name":"Порт"},null]}').places, ['Рынок', 'Порт']);
  assert.deepEqual(read('{"places":["the best place","another place","Рынок"],"time":""}').places, ['Рынок'], 'the words of the sample are not places');
  assert.deepEqual(plain(A.readOpeningPlaces('{"places":["Дом {{user}}","Комната {{Char}}"]}', [], { user: 'Вера', char: 'Лея' })).places, ['Дом Вера', 'Комната Лея']);
  assert.ok(!asked.includes('The last post is by'));
  assert.ok(A.openingPlacePrompt(view, s, { from: 'A', to: 'B' }, [{ post: 1, author: '{{user}}', text: 'Вхожу на рынок' }]).includes('The last post is by'));
  for (const empty of ['', 'Рынок', '{}', 'null', '5', '{"places":[null,7,{},"","⟦MAWS_SCENE:x⟧"]}', JSON.stringify({ places: ['я'.repeat(200)] })]) assert.deepEqual(read(empty), { places: [], time: '' }, empty);
  for (const place of read('{"places":["a|b","c]d","e\\nf"],"time":"x|y"}').places) assert.equal(A.openingFieldsError({ time: '', place, events: '' }), '');
}

// ── lorebook entries that follow the story ──
const mark = name => plain(A.arcBookMark({ name }));
assert.deepEqual(mark('[MAWS_SHARED] Мир'), { shared: true });
assert.deepEqual(mark('[MAWS_ARC:P_ONE] Порт'), { quest: 'P_ONE', arc: '' });
assert.deepEqual(mark('[MAWS_ARC:P_ONE:storm] Порт'), { quest: 'P_ONE', arc: 'storm' });
assert.deepEqual(mark('[MAWS_GATE:P_ONE:storm:lamp] Лампа'), { quest: 'P_ONE', arc: 'storm', goal: 'lamp' });
assert.equal(mark('Обычная запись'), null);
assert.equal(A.arcBookMark(null), null);
const lore = story(['active', 'active'], [quest('P_ONE'), quest('P_SIDE', { type: 'side' })]);
lore.quests.P_ONE.arcs = [{ id: 'calm', status: 'done', goals: [{ id: 'lamp', status: 'done' }] }, { id: 'storm', status: 'open', goals: [{ id: 'boat', status: 'open' }] }];
const on = name => A.arcBookWants(A.arcBookMark({ name }), lore);
assert.equal(on('[MAWS_SHARED]'), true);
assert.equal(on('[MAWS_ARC:P_ONE]'), true);
assert.equal(on('[MAWS_ARC:P_ONE:storm]'), true);
assert.equal(on('[MAWS_ARC:P_ONE:calm]'), false);
assert.equal(on('[MAWS_ARC:P_TWO]'), false);
assert.equal(on('[MAWS_GATE:P_ONE:calm:lamp]'), true);
assert.equal(on('[MAWS_GATE:P_ONE:storm:boat]'), false);
lore.quests.P_ONE.status = 'paused';
assert.equal(on('[MAWS_ARC:P_ONE]'), true, 'a side story keeps the lore of the paused main one');
lore.quests.P_ONE.status = 'completed'; lore.completions = [{ id: 'P_ONE' }];
assert.equal(on('[MAWS_ARC:P_ONE]'), true, 'between episodes the lore of the finished one stays');

console.log('Next episode: offer, opening post and lorebook entries passed');
