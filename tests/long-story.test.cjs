const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const engine = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(engine, env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = value => JSON.parse(JSON.stringify(value));
const player = mes => ({ is_user: true, is_system: false, name: 'Игрок', mes, extra: {}, swipe_id: 0 });
const bot = mes => ({ is_user: false, is_system: false, name: 'Лея', mes, extra: {}, swipe_id: 0 });

// ── A mark closed right after its name ──
const story = 'Лея открыла дверь.';
const scene = '⟦MAWS_SCENE⟧ джунгли, ясный жаркий день, рядом шумит река';
assert.equal(A.dropMarks(story + '\n\n' + scene).trim(), story);
assert.equal(A.dropMarks('⟦MAWS_SCENE⟧ вечер|Маяк|Тихо|Лея\n\n' + story).trim(), story, 'only its own line goes');
assert.equal(A.mendMarks('⟦MAWS_SCENE⟧ вечер|Маяк|Тихо|Лея'), '⟦MAWS_SCENE:вечер|Маяк|Тихо|Лея⟧');
assert.equal(A.mendMarks('⟦MAWS_SCENE:вечер|Маяк|Тихо|Лея'), '⟦MAWS_SCENE:вечер|Маяк|Тихо|Лея⟧', 'never closed');
assert.equal(A.mendMarks('⟦MAWS_SCENE|вечер|Маяк⟧'), '⟦MAWS_SCENE:вечер|Маяк⟧', 'no colon');
assert.equal(A.mendMarks('⟦MAWS_SCENE⟧вечер|Маяк⟦/MAWS_SCENE⟧ Лея ждала.'), '⟦MAWS_SCENE:вечер|Маяк⟧ Лея ждала.', 'written as a pair');
assert.equal(A.mendMarks('⟦MAWS_MEM⟧ ключ лежит под половицей'), '⟦MAWS_MEM:ключ лежит под половицей⟧');
const [mended] = A.parsedTags('Текст\n⟦MAWS_SCENE⟧ вечер|Маяк|Тихо|Лея'); assert.equal(mended.kind, 'scene');
// The story behind a broken mark stays.
for (const kept of ['⟦MAWS_SCENE⟧ «Пойдём», — сказала Лея.', '⟦MAWS_SCENE⟧ **Лея** обернулась.', '⟦MAWS_MEET⟧ Лея подала руку.', '⟦MAWS_THOUGHT⟧ — Кто здесь?', '⟦MAWS_CHECKED⟧ Лея ушла.']) {
  assert.equal(A.dropMarks(kept).trim(), kept.slice(kept.indexOf('⟧') + 1).trim(), kept);
}
const long = 'Лея шла вдоль берега. '.repeat(20).trim();
assert.equal(A.dropMarks('⟦MAWS_SCENE⟧ ' + long).trim(), long, 'a whole paragraph is the story');
// A mark that was never closed takes only its own contents, not the line of the story behind it.
assert.equal(A.dropMarks('⟦MAWS_MEET:LEA Она подошла к окну и сказала: «Привет».').trim(), 'Она подошла к окну и сказала: «Привет».');
assert.equal(A.dropMarks('⟦MAWS_MEM:Лея взяла ключ. «Пойдём», — сказала она.').trim(), 'Лея взяла ключ. «Пойдём», — сказала она.');
assert.equal(A.dropMarks('⟦MAWS_AUDIT:P_ONE:g1:0:YES'), '');
assert.equal(A.mendMarks('⟦MAWS_MEM:ключ лежит под половицей'), '⟦MAWS_MEM:ключ лежит под половицей⟧');
assert.equal(A.dropMarks('⟦MAWS_SCENE:' + long + ' ' + long + ' ' + long).trim(), long + ' ' + long + ' ' + long);
// Closed on the next line. An empty line in between means it is a different thing.
assert.equal(A.dropMarks(story + '\n⟦MAWS_SCENE:вечер|Маяк\n|Тихо|Лея⟧').trim(), story);
assert.equal(A.parsedTags('⟦MAWS_SCENE:вечер|Маяк\n|Тихо|Лея⟧')[0].parts[3], 'Лея');
assert.ok(A.dropMarks('⟦MAWS_SCENE:вечер|Маяк\n\n' + story + '\n\nКонец⟧').includes(story));
// The answer to the check behind its mark is no part of the story either.
assert.equal(A.dropMarks(story + '\n⟦MAWS_CHECKED⟧ YES').trim(), story);
assert.equal(A.parsedTags('⟦MAWS_CHECKED⟧ YES')[0].kind, 'questChecked');
assert.equal(A.dropMarks('⟦MAWS_CHECKED⟧ YESTERDAY').trim(), 'YESTERDAY');
// Healthy text is not touched at all, whatever brackets it has.
for (const ok of [story, '', '[HUD] MAWS_ [/HUD]', '⟦MAWS_SCENE:вечер|Маяк⟧ Лея.', '[MAWS_INTERVAL]\nа\n[/MAWS_INTERVAL]', '[LEYA] «Да» ⟦MAWS_MEM:факт⟧']) assert.equal(A.mendMarks(ok), ok);
for (const junk of [null, undefined, 5, '⟦MAWS_', '⟦MAWS_⟧', '⟦/MAWS_SCENE⟧', '⟦MAWS_SCENE', '⟦MAWS_SCENE⟧']) { A.mendMarks(junk); assert.ok(!/⟦\/?MAWS/.test(A.dropMarks(junk)), String(junk)); }
const many = ('⟦MAWS_SCENE⟧ вечер\n' + story + '\n').repeat(600), started = Date.now();
A.dropMarks(many); assert.ok(Date.now() - started < 1500, 'a long broken text is still quick');

// ── Date, time and place of the HUD ──
const hud = (sc, extra = {}) => '\n\n[HUD]\n```json\n' + JSON.stringify({ sc, ...extra }) + '\n```\n[/HUD]';
const seen = mes => plain(A.hudScene(bot(mes)));
assert.deepEqual(seen(story + hud({ T: '21:40 | поздний вечер', Dt: 'Пятница, 17.10.2025' }, { us: { L: 'Кухня маяка' }, cs: [{ N: 'Лея', L: 'Причал' }] })),
  { time: '21:40 · Поздний вечер', dateISO: '2025-10-17', dateText: '', place: 'Кухня маяка' });
assert.equal(seen(story + hud({ T: '08:05' }, { cs: [{ N: 'Лея', L: 'Причал' }] })).place, 'Причал', 'without the player the place of the first character is used');
assert.equal(A.hudScene(bot(story)), null);
assert.equal(A.hudScene(bot(story + '\n[HUD_OFF:abcd1234] 21:40 [/HUD_OFF]')), null, 'an unloaded block has no data');
assert.equal(A.hudScene(bot('<think>\n[HUD]\n{"sc":{"T":"01:00"}}\n[/HUD]\n</think>' + story)), null, 'a draft in the reasoning is not the answer');
assert.equal(seen(story + '\n[HUD]\n```json\n{"sc":{"T":"21:40","Dt":"17.10.2025",},"us":{"L":"Маяк"}\n```\n[/HUD]').time, '21:40', 'slightly broken JSON');
assert.equal(seen(story + '\n[HUD]\nsc:\n  T: 21:40 | вечер\n  Dt: Пятница, 17.10.2025\nus:\n  N: Игрок\n  L: Маяк\n[/HUD]').dateISO, '2025-10-17', 'written as plain lines');
for (const [text, iso] of [['17.10.2025', '2025-10-17'], ['Friday, October 17, 2025', '2025-10-17'], ['17 октября 2025', '2025-10-17'], ['2025-10-17', '2025-10-17'], ['31.02.2025', ''], ['5 лет назад', ''], ['12 день Месяца Туманов', ''], ['', ''], [null, '']]) assert.equal(A.hudDate(text), iso, String(text));

const project = (chat, extra = {}) => A.project(chat, { ...A.defaultState(), ...extra }, chat.length - 1).scene;
const twoClocks = [player('Привет'), bot('[SCENE_BREAK|18:00|Берег]\nЛея ждала.' + hud({ T: '21:40 | вечер', Dt: 'Пятница, 17.10.2025' }, { us: { L: 'Маяк' } }))];
assert.deepEqual([project(twoClocks).time, project(twoClocks).place, project(twoClocks).dateISO], ['21:40 · Вечер', 'Маяк', '2025-10-17']);
assert.equal(project(twoClocks, { hudScene: false }).place, 'Берег', 'the switch gives the scene back to MAWS');
const later = [...twoClocks, player('Дальше'), bot('Они спустились.' + hud({ T: '00:20', Dt: 'Суббота, 18.10.2025' }, { us: { L: 'Причал' } }))];
assert.deepEqual([project(later).dateISO, project(later).place], ['2025-10-18', 'Причал']);
const own = [...twoClocks, player('Дальше'), bot('Они спустились.' + hud({ T: '10:00', Dt: '12 день Месяца Туманов' }, { us: { L: 'Причал' } }))];
assert.equal(project(own).dateText, '12 день Месяца Туманов', 'an invented calendar is shown as it is');
assert.ok(A.sceneLine(project(own)).includes('12 день Месяца Туманов'));
assert.equal(project([...own, player('Дальше'), bot('Утро.' + hud({ T: '09:00', Dt: '19.10.2025' }))]).dateText, undefined);

// ── Date, time and place are separate parts ──
const without = (...keys) => { const s = A.defaultState(); for (const key of keys) A.setTracked(s, key, false); return s; };
const now = { dateISO: '2025-10-17', time: '21:40', place: 'Маяк' };
assert.equal(A.sceneLine(now, without('time')), 'Scene: 17 October 2025 · Маяк.');
assert.equal(A.sceneLine(now, without('date', 'time', 'place')), '');

// ── Notes of a mystery ──
const note = (i, text, knownBy = []) => ({ id: 'n' + i, type: 'clue', text, knownBy, quote: '', at: i, by: 'story' });
const notes = [note(0, 'На причале нашли обрывок сети', ['Онисим']), ...Array.from({ length: 24 }, (_, i) => note(i + 1, 'Запись про библиотеку и книгу ' + i))];
const state = { notes }, set = A.normalizeNoteMemory();
assert.deepEqual(plain(set), { last: 10, near: 5, vectors: false });
const pick = (over, focus, matches = null) => plain(A.notesForModel('M', state, A.normalizeNoteMemory(over), focus, matches)).map(x => x.id);
const focus = A.noteFocus({ quests: {}, defs: {}, scene: { place: 'Причал', present: [] } }, []);
const got = pick({}, focus);
assert.equal(got[0], 'n0', 'the old note about this place comes back');
assert.deepEqual(got.slice(-10), notes.slice(-10).map(x => x.id));
assert.ok(got.length <= 15);
assert.deepEqual(pick({ near: 0 }, focus), notes.slice(-10).map(x => x.id));
assert.deepEqual(pick({ last: 0, near: 0 }, focus), []);
assert.equal(pick({ last: 100 }, focus).length, notes.length);
assert.deepEqual(pick({ last: 2, near: 2, vectors: true }, focus, new Map([['M', ['n7', 'gone', 'n3', 'n5']]])), ['n3', 'n7', 'n23', 'n24'], 'found by meaning, in the order of the story');
assert.deepEqual(pick({ last: 2, near: 2 }, focus, new Map([['M', ['n7']]])).includes('n0'), true, 'with vectors off old results are ignored');
for (const junk of [null, 5, [], { last: -1, near: 'x', vectors: 'yes' }]) assert.deepEqual(plain(A.normalizeNoteMemory(junk)), { last: 10, near: 5, vectors: false });
assert.deepEqual(plain(A.normalizeNoteMemory({ last: 9999, near: 9999 })), { last: 100, near: 50, vectors: false });

// ── What is sent to Vector Storage ──
const setup = (vectors, more = {}) => plain(A.vectorSettings({ extensionSettings: { vectors, apiUrl: 'http://extras' }, ...more }));
assert.deepEqual(setup({ source: 'transformers', score_threshold: 0.4 }), { source: 'transformers', body: {}, threshold: 0.4, batch: 1 });
assert.deepEqual(setup({ source: 'openai', openai_model: 'text-embedding-3-small' }), { source: 'openai', body: { model: 'text-embedding-3-small' }, threshold: 0.25, batch: 5 });
assert.equal(setup({ source: 'ollama', ollama_model: 'm' }, { textCompletionSettings: { server_urls: { ollama: 'http://127.0.0.1:11434' } } }).body.apiUrl, 'http://127.0.0.1:11434');
assert.equal(setup({ source: 'palm', google_model: 'g' }).body.api, 'makersuite');
assert.throws(() => setup({ source: 'ollama' }), /не указан адрес/);
assert.throws(() => setup({ source: 'webllm' }), /WebLLM/);
assert.throws(() => A.vectorSettings({ extensionSettings: {} }), /не найдены настройки/);
assert.equal(new Set(notes.map(x => A.noteNumber(x.text))).size, notes.length);
assert.ok(Number.isSafeInteger(A.noteNumber('Запись')) && A.noteNumber('Запись') === A.noteNumber('Запись'));

// ── A new story after the last one ──
const v = (quests, completions = []) => ({ display: {}, defs: Object.fromEntries(Object.keys(quests).map(id => [id, { type: id[0] === 'S' ? 'side' : 'main', title: id, requires: [] }])),
  quests: Object.fromEntries(Object.entries(quests).map(([id, status]) => [id, { status, arcs: [] }])), completions: completions.map((id, at) => ({ id, at })), retiredIds: [] });
const over = (...args) => A.storyOver(v(...args), {})?.id ?? null;
assert.equal(over({ A: 'completed' }, ['A']), 'A');
assert.equal(over({ A: 'completed', S: 'active' }, ['A']), 'A', 'a side story does not stand in the way');
assert.equal(over({ A: 'completed', S: 'completed' }, ['A', 'S']), 'A');
for (const status of ['active', 'queued', 'paused', 'offscreen', 'locked']) assert.equal(over({ A: 'completed', B: status }, ['A']), null, status);
assert.equal(over({ S: 'completed' }, ['S']), null);
assert.equal(over({}), null);
assert.equal(A.storyOver({ ...v({ A: 'completed' }, ['A']), display: { quests: false } }, {}), null, 'quests are switched off');

const ideas = A.readStoryIdeas({ choices: [{ title: 'Письмо', short: 'Пришло письмо без подписи.', genre: 'Mystery' }, { title: 'письмо!', short: 'Повтор.' }, { title: 'Пусто' }, null, { name: 'Ярмарка', premise: 'В город приехала ярмарка.', genre: 'Slice of life' }] }, ['Шторм']);
assert.deepEqual(plain(ideas).map(x => [x.title, x.genre]), [['Письмо', 'Расследование'], ['Ярмарка', 'Повседневность']]);
assert.equal(A.readStoryIdeas({ choices: [{ title: 'Шторм', short: 'Снова.' }] }, ['Шторм']).length, 0);
for (const junk of [null, {}, [], 'x', { choices: null }]) assert.equal(A.readStoryIdeas(junk).length, 0);

// The HUD's block may stand right behind the text; a mention of it is not a block.
const beside = A.hudScene(bot('Лея ждала. [HUD]{"sc":{"T":"12:00","Dt":"01.05.2028"},"us":{"L":"Причал"}}[/HUD]'));
assert.deepEqual([beside.time, beside.dateISO, beside.place], ['12:00', '2028-05-01', 'Причал']);
assert.ok(A.hudScene(bot('Текст.<!--конец-->[HUD]\n```json\n{\n "sc": {"T": "02:26", "Dt": "09.11.2024"}\n}\n```\n[/HUD]')));
assert.equal(A.hudScene(bot('Потом идёт `[HUD]` одной строкой, и всё закрывает `[/HUD]`.')), null);

// A part that is switched off is not handed to the model with the memory of the story.
const told = display => Object.keys(plain(A.storyContext({ display, scene: { dateISO: '2025-10-17', time: '21:40', place: 'Маяк', present: ['Лея'], summary: 'Ужин' }, memories: [], people: [], npcs: [], quests: {}, defs: {} })).scene).join();
assert.equal(told({}), 'dateISO,time,place,present,summary');
assert.equal(told({ date: false, time: false, attendance: false }), 'place,summary');

console.log('PASS: broken marks, HUD clock, separate parts, notes for the model, the next story');
