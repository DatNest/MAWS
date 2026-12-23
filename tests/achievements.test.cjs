const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const engine = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(engine, env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = value => JSON.parse(JSON.stringify(value));

let clock = 0;
const player = (text, more = {}) => ({ is_user: true, is_system: false, name: 'Игрок', mes: text, extra: {}, swipe_id: 0, send_date: 'd' + ++clock, ...more });
const bot = (text, more = {}) => ({ is_user: false, is_system: false, name: 'Лея', extra: {}, swipe_id: 0, mes: text, send_date: 'd' + ++clock, ...more });
const story = () => [bot('Лея ждала у двери.'), player('Пойдём на маяк, пока не стемнело!'), bot('«Держи ключ от маяка», — сказала Лея и улыбнулась.'), player('Спасибо.'), bot('Они поднялись по лестнице.')];
const state = (...items) => ({ ...A.defaultState(), achievements: A.normalizeAchievements({ serial: items.length, items }) });
const item = (n, more = {}) => ({ id: 'a' + n, title: 'Достижение ' + n, text: 'Текст ' + n, how: 'Условие ' + n, art: 'key', ...more });
const view = (more = {}) => ({ display: {}, quests: {}, defs: {}, mysteries: {}, mysteryDefs: {}, completions: [], ...more });
const states = (chat, s, v = view()) => plain(A.achShelf(chat, s, v).map(x => x.state));
const give = (chat, s, at, quote, id = 'a1', more = {}) => A.achGive(s, chat, [{ id, proof: A.achProof(chat, at, { quote, ...more }) }]);

// --- Pictures: every one can be drawn, inks and frames are stable and differ between neighbours.
{
  const keys = Object.keys(A.ACH_PRINT.MEANINGS);
  assert.equal(keys.length, 56);
  for (const key of keys) {
    const svg = A.ACH_PRINT.label('a1', key);
    assert.match(svg, /^<svg [\s\S]+<\/svg>$/, key);
    assert.ok(!/undefined|NaN/.test(svg), key);
    assert.match(A.ACH_PRINT.MEANINGS[key], /^[a-z ,']+$/, 'meanings go to the model in English: ' + key);
  }
  assert.equal(A.ACH_PRINT.label('a5', 'gem'), A.ACH_PRINT.label('a5', 'gem'));
  assert.ok(new Set(Array.from({ length: 12 }, (_, i) => Object.values(A.ACH_PRINT.look('a' + (i + 1))).join())).size >= 11);
  assert.doesNotMatch(A.ACH_PRINT.inks('"><b>'), /[<>"]/);
}

// --- Saved state: rubbish does not survive, a normal state does not change.
{
  for (const bad of [undefined, null, 5, 'x', [], { items: 'x', plan: [], lit: 4, reads: [null, { at: -2, body: 'x' }, { at: 1 }] }]) {
    const a = plain(A.normalizeAchievements(bad));
    assert.deepEqual([a.items, a.lit, a.off, a.serial, a.fresh, a.reads, a.plan.count, a.plan.piece], [[], [], [], 0, false, [], 12, 50]);
  }
  const a = A.normalizeAchievements({
    serial: 1, items: [item(1, { art: '__proto__', link: 'evil:1', got: { by: 'story' } }), item(1), { id: '__proto__', title: 'x' }, { id: 'a2', title: '  ' }, null, item('z', { title: 'Я'.repeat(500), secret: 1 })],
    lit: ['quest:A', 'quest:A', 'nope'], plan: { count: 0, piece: 7, books: [{ name: 'Мир', flip: [3, 3] }, { name: ' ' }, null], wish: '⟦MAWS⟧ смешное' },
  });
  assert.deepEqual(plain(a.items.map(x => [x.id, x.art, x.title.length, x.link, x.got, x.secret])), [['a1', 'star', 12, undefined, null, undefined], ['az', 'key', 70, undefined, null, undefined]].map(x => x.map(y => y === undefined ? null : y)));
  assert.equal(a.serial, 35, 'a new box never takes the id of another one');
  assert.deepEqual(plain(a.plan), { wish: 'MAWS смешное', chat: true, cards: true, lore: true, secret: true, old: true, count: 0, piece: 20, books: [{ name: 'Мир', on: true, added: false, flip: ['3'] }] });
  assert.deepEqual(plain(A.normalizeAchievements(plain(a))), plain(a), 'a second pass changes nothing');
  const s = A.normalize({ ...plain(A.defaultState()), achievements: plain(a) });
  assert.deepEqual(plain(s.achievements), plain(a), 'kept in the state of the chat');
  const old = plain(A.defaultState()); delete old.achievements;
  assert.deepEqual(plain(A.normalize(old).achievements.items), [], 'chats saved before the shelf open as usual');
  assert.equal(A.normalizeAchievements({ items: Array.from({ length: 300 }, (_, i) => item(i.toString(36))) }).items.length, 200);
}

// --- A quote has to be there word for word; the marks around it may differ.
{
  const post = A.achFold('*Она сказала:* «Держи ключ — он твой», и ушла за ёлку.');
  assert.ok(A.achQuoted('"держи ключ - он твой"', post));
  assert.ok(A.achQuoted('Ушла за елку.', post));
  assert.ok(!A.achQuoted('держи ключи', post), 'too short');
  assert.ok(!A.achQuoted('держи этот ключ, он твой', post));
  assert.ok(!A.achQuoted('', post));
}

// --- Received, swiped, returned, edited, moved, deleted.
{
  const chat = story(), s = state(item(1), item(2));
  assert.deepEqual(states(chat, s), ['ahead', 'ahead']);
  assert.deepEqual(plain(give(chat, s, 2, 'Держи ключ от маяка')), ['a1']);
  assert.deepEqual(plain(give(chat, s, 2, 'Держи ключ от маяка')), [], 'only once');
  assert.deepEqual(states(chat, s), ['got', 'ahead']);
  assert.equal(A.achShelf(chat, s, view())[0].got.at, 2);

  const first = chat[2], second = { ...first, swipe_id: 1, mes: 'Лея молча покачала головой и отвернулась к морю.' };
  let now = [...chat]; now[2] = second;
  assert.deepEqual(states(now, s), ['ahead', 'ahead'], 'another swipe takes it back');
  assert.deepEqual(plain(give(now, s, 2, 'покачала головой и отвернулась')), ['a1'], 'and may bring it in its own way');
  assert.deepEqual(states(now, s), ['got', 'ahead']);
  assert.deepEqual(states(chat, s), ['got', 'ahead'], 'the first swipe has not forgotten');
  assert.equal(A.achShelf(chat, s, view())[0].got.quote, 'Держи ключ от маяка');
  s.achievements = A.normalizeAchievements(plain(s.achievements));
  assert.deepEqual([...states(chat, s), ...states(now, s)], ['got', 'ahead', 'got', 'ahead'], 'after a reload too');

  now = [...chat]; now[2] = { ...first, mes: first.mes + ' Потом она зажгла фонарь.' };
  assert.equal(states(now, s)[0], 'got', 'an edited reply still has the words');
  now[2] = { ...now[2], send_date: 'continued' };
  assert.equal(states(now, s)[0], 'got', '«Continue» gives the reply a new date');
  assert.deepEqual(plain(give(now, s, 2, 'она зажгла фонарь')), [], 'and it is not received twice');
  assert.equal(states(now.slice(1), s)[0], 'got', 'moved after that');
  now[2] = { ...first, send_date: 'again', mes: 'Другое начало. ' + first.mes };
  assert.equal(states(now, s)[0], 'ahead', 'generated anew: another reply');
  now = [...chat]; now[2] = { ...first, mes: 'Совсем другой текст, написанный рукой.' };
  assert.equal(states(now, s)[0], 'ahead', 'the words are gone');
  now = chat.slice(2);
  assert.deepEqual([states(now, s)[0], A.achShelf(now, s, view())[0].got.at], ['got', 0], 'older posts deleted');
  now = [bot('Новое вступление.'), ...chat]; now[3] = { ...first, mes: first.mes + '!' };
  assert.equal(A.achShelf(now, s, view())[0].got.at, 3, 'moved and edited at once');
  assert.equal(states(chat.slice(0, 2), s)[0], 'ahead', 'the post was deleted');
  assert.deepEqual(states([], s), ['ahead', 'ahead']);
  now = [...chat]; now[2] = { ...first, is_system: true };
  assert.equal(states(now, s)[0], 'got', 'a hidden post has still been played');
}

// --- The words of the player, technical posts.
{
  const chat = story(), s = state(item(1));
  give(chat, s, 1, 'Пойдём на маяк, пока не стемнело');
  assert.equal(A.achShelf(chat, s, view())[0].got.mine, true);
  assert.equal(states(chat, s)[0], 'got');
  const live = state(item(1));
  give(chat, live, 2, 'Пойдём на маяк, пока не стемнело');
  const longer = [...chat]; longer[2] = { ...chat[2], mes: chat[2].mes + ' И всё.' };
  assert.equal(states(longer, live)[0], 'got', 'a phrase of the player proves the reply that answers it');
  assert.ok(!A.achPost(null) && !A.achPost(bot('x', { extra: { type: 'narrator' } })) && !A.achPost(bot('x', { is_system: true, extra: { type: 'help' } })));
  assert.ok(A.achPost(bot('x', { is_system: true })));
}

// --- Marks of the player.
{
  const chat = story(), s = state(item(1, { got: { ...A.achProof(chat, 2, {}), by: 'manual' } }), item(2, { got: { by: 'manual', at: -1 } }));
  assert.deepEqual(states(chat, s), ['got', 'got']);
  assert.deepEqual(states(chat.slice(0, 2), s), ['got', 'got'], 'stay without the message');
  assert.equal(A.achShelf(chat.slice(0, 2), s, view())[0].got.at, -1);
}

// --- «Не засчитывать»: this very text does not bring it again, another one may.
{
  const chat = story(), s = state(item(1, { link: 'quest:Q' }));
  give(chat, s, 2, 'Держи ключ от маяка');
  s.achievements = A.achUndo(s.achievements, 'a1', chat, 2);
  assert.deepEqual([states(chat, s)[0], s.achievements.items[0].link], ['ahead', undefined]);
  assert.deepEqual(plain(give(chat, s, 2, 'Держи ключ от маяка')), []);
  assert.deepEqual(plain(give(chat, s, 4, 'поднялись по лестнице')), ['a1']);
}

// --- Finished quests and solved mysteries come by themselves; the match is struck once.
{
  const chat = story(), s = state(item(1, { link: 'quest:KEY' }), item(2, { link: 'mystery:ATTIC' }));
  const v = view({
    quests: { KEY: { status: 'active' }, SHIP: { status: 'completed', summary: 'Корабль ушёл.', endedAt: { date: '2026-10-05', time: '21:40' } }, LOST: { status: 'failed' } },
    defs: { KEY: { title: 'Ключ' }, SHIP: { title: 'Корабль', type: 'main' }, LOST: { title: 'Потеря' } },
    completions: [{ id: 'SHIP', status: 'completed', at: 4 }], mysteries: { ATTIC: { status: 'active', marks: {} } }, mysteryDefs: { ATTIC: { title: 'Чердак', steps: [{ id: 'b1' }], truth: 'Там жил кот.' } },
  });
  let shelf = A.achShelf(chat, s, v);
  assert.deepEqual(plain(shelf.map(x => [x.title, x.state])), [['Достижение 1', 'ahead'], ['Достижение 2', 'ahead'], ['Корабль', 'ready']]);
  assert.deepEqual([shelf[2].art, shelf[2].got.at, shelf[2].got.auto], ['trophy', 4, true]);
  assert.deepEqual(plain(A.achChecks(chat, s, v)), [], 'waits for the end of its story, the model is not asked');
  s.achievements = A.achLit(s.achievements, [shelf[2]]);
  assert.equal(A.achShelf(chat, s, v)[2].state, 'got');
  v.quests.KEY.status = 'completed';
  v.mysteries.ATTIC = { status: 'solved', marks: { b1: { state: 'done', at: 2, quote: 'Держи ключ от маяка' } } };
  shelf = A.achShelf(chat, s, v);
  assert.deepEqual(plain(shelf.map(x => [x.title, x.state])), [['Достижение 1', 'ready'], ['Достижение 2', 'ready'], ['Корабль', 'got']], 'the invented box stands instead of the usual one');
  assert.equal(shelf[1].got.at, 2);
  v.mysteries.ATTIC.marks.b1.at = 99;
  assert.equal(A.achShelf(chat, s, v)[1].got.at, -1, 'no such message');
  v.quests.KEY.status = 'failed';
  assert.deepEqual(plain(A.achChecks(chat, s, v)), [{ id: 'a1', condition: 'Условие 1' }], 'its story is over another way: an ordinary condition from now on');
  s.achievements = A.achDrop(s.achievements, A.achShelf(chat, s, v)[2]);
  assert.equal(A.achShelf(chat, s, v).length, 2, 'taken off the shelf for good');
  const off = view({ ...v, display: { quests: false, investigation: false } });
  assert.equal(A.achShelf(chat, state(), off).length, 0, 'switched-off quests and mysteries give nothing');
  assert.equal(A.achShelf(chat, state(), v).length, 2);
}

// --- The check of the scene.
{
  const chat = story(), s = state(item(1), item(2, { got: { by: 'manual', at: -1 } }), item(3, { secret: true }));
  const checks = A.achChecks(chat, s, view());
  assert.deepEqual(plain(checks.map(x => x.id)), ['a1', 'a3']);
  const part = A.achScanPart(s, checks);
  assert.match(part, /achieved/); assert.match(part, /Условие 1/); assert.doesNotMatch(part, /Условие 2/);
  assert.equal(A.achScanPart(s, []), '');
  const text = chat[1].mes + '\n' + chat[2].mes;
  assert.deepEqual(plain(A.achAwards([{ id: 'a1', quote: 'Держи ключ от маяка', who: ['Лея', 7, 'Лея'] }, { id: 'a1', quote: 'Держи ключ от маяка' }, { id: 'a2', quote: 'Держи ключ от маяка' }, { id: 'a3', quote: 'этого никто не говорил' }, null], text, checks)), [{ id: 'a1', quote: 'Держи ключ от маяка', who: ['Лея'] }]);
  for (const bad of [undefined, null, 'x', {}, [5]]) assert.deepEqual(plain(A.achAwards(bad, text, checks)), []);
  const crowd = A.achChecks(chat, state(...Array.from({ length: 150 }, (_, i) => item(i.toString(36) + 'q'))), view());
  assert.ok(crowd.length === 60 && crowd.at(-1).id === 'a45q', 'the newest are asked about');
  assert.ok(A.achChecks(chat, state(...Array.from({ length: 60 }, (_, i) => item(i, { how: 'Очень длинное условие '.repeat(12) }))), view()).length < 40, 'long conditions do not blow the request up');
  A.setTracked(s, 'achievements', false);
  assert.deepEqual(plain(A.achChecks(chat, s, view())), [], 'switched off: nothing is asked');
  assert.doesNotMatch(engine.slice(engine.indexOf('function achScanPart'), engine.indexOf('function achAwards')), /director/);
}

// --- Thinking up.
{
  const links = [{ for: 'quest:KEY', title: 'Ключ' }], known = [{ title: 'Первый шаг', how: 'x' }];
  const prompt = A.achPlanPrompt({ ...A.defaultState(), ...view(), scene: {}, world: {}, memories: [], people: [], npcs: [] }, { count: 7, secret: true, wish: 'смешное', known, links }, 'Запись', ['Пост'], []);
  for (const part of [/Return exactly 7/, /quest:KEY/, /Первый шаг/, /смешное/, /Lorebook: /, /Recent posts: \["Пост"\]$/, /lighthouse/]) assert.match(prompt, part);
  const raw = '```json\n' + JSON.stringify({ achievements: [
    { title: 'Первый  шаг!', how: 'повтор' }, { title: 'Кот на крыше', text: 'Снять кота', how: 'Лея снимает кота', art: 'cat', secret: true, for: 'quest:KEY' },
    { title: 'Чужая связь', text: 'x', art: 'nope', for: 'quest:OTHER' }, { title: 'кот на крыше', text: 'повтор' }, { title: 'Без условия' }, null, { title: 'Ещё одно', how: 'y', for: 'quest:KEY' }] }) + '\n```';
  const ideas = A.readAchIdeas(raw, { count: 5, secret: true, links, known });
  assert.deepEqual(plain(ideas.map(x => [x.title, x.art, x.link || '', !!x.secret])), [['Кот на крыше', 'cat', 'quest:KEY', true], ['Чужая связь', 'star', '', false], ['Ещё одно', 'star', '', false]]);
  assert.equal(A.readAchIdeas(raw, { count: 1, links, known }).length, 1);
  assert.equal(A.readAchIdeas(raw, { count: 5, known: [] })[1].secret, undefined);
  assert.throws(() => A.readAchIdeas('{"other":1}', { count: 5 }), /нет достижений/);
  const s = state(item(1));
  let next = A.achAdd(s.achievements, ideas);
  assert.deepEqual([next.added, next.state.items.length, next.state.items[1].id, next.full], [3, 4, 'a2', false]);
  next = A.achAdd(next.state, ideas); assert.deepEqual([next.added, next.full], [0, false]);
  const crowd = A.achAdd(state(...Array.from({ length: 199 }, (_, i) => item(i + 1))).achievements, ideas);
  assert.deepEqual([crowd.added, crowd.full, crowd.state.items.length], [1, true, 200], 'a full shelf says so');
  assert.equal(s.achievements.items.length, 1, 'the old state is not touched');
  const v = view({ quests: { KEY: { status: 'active' }, OLD: { status: 'completed' } }, defs: { KEY: { title: 'Ключ' }, OLD: { title: 'Старое' } } });
  assert.deepEqual(plain(A.achLinks(v, s.achievements)), links);
  assert.deepEqual(plain(A.achLinks(v, state(item(1, { link: 'quest:KEY' })).achievements)), []);
}

// --- Old messages in pieces.
{
  const chat = [...story(), bot('Служебное', { is_system: true, extra: { type: 'help' } }), bot('Лея нашла спрятанный остров на карте.', { is_system: true })];
  const s = A.defaultState(), rows = A.achRows(chat, s);
  assert.deepEqual(plain(rows.map(x => x.post)), [0, 1, 2, 3, 4, 6]);
  assert.equal(rows[1].author, '{{user}}');
  assert.deepEqual(plain(A.achPieces(rows, 4).map(x => x.length)), [4, 2]);
  assert.deepEqual(plain(A.achPieces([], 4)), []);
  const prompt = A.achSearchPrompt(A.defaultState(), { limit: 3, known: [{ title: 'Старое', how: 'секрет' }], checks: [{ id: 'a1', condition: 'Найти остров' }] }, rows);
  for (const part of [/at most 3/, /Старое/, /Найти остров/, /спрятанный остров/]) assert.match(prompt, part);
  assert.doesNotMatch(prompt, /"body"|секрет/);
  const answer = { happened: [
    { title: 'Ключ от маяка', text: 'Получить ключ', post: 0, quote: 'Держи ключ от маяка', who: ['Лея'], art: 'key', place: 'Дом' },
    { title: 'Выдумка', text: 'x', post: 2, quote: 'этого в переписке не было' }, { title: 'Без цитаты', text: 'x', post: 2 }, { title: 'Старое', text: 'x', post: 2, quote: 'Держи ключ от маяка' }],
    achieved: [{ id: 'a1', post: 6, quote: 'спрятанный остров на карте' }, { id: 'a9', post: 6, quote: 'спрятанный остров на карте' }] };
  const found = A.readAchFinds(JSON.stringify(answer), rows, { limit: 9, known: [{ title: 'Старое' }], checks: [{ id: 'a1' }] });
  assert.deepEqual(plain(found.happened.map(x => [x.title, x.post, x.place])), [['Ключ от маяка', 2, 'Дом']], 'a wrong number is corrected by the quote');
  assert.deepEqual(plain(found.achieved.map(x => [x.id, x.post])), [['a1', 6]]);
  assert.deepEqual(plain(A.readAchFinds('{"happened":[]}', rows, { limit: 9 }).happened), []);
  assert.throws(() => A.readAchFinds('Извините, не могу.', rows, { limit: 9 }));
  // Continues from where it stopped, also after deletions.
  const mark = i => ({ at: i, body: A.achBody(chat[i]) }), marks = [mark(0), mark(1), mark(3), mark(4)];
  assert.equal(A.achUnread(chat, []), 0);
  assert.equal(A.achUnread(chat, marks), 5);
  assert.equal(A.achUnread(chat.slice(1), marks), 4);
  const branch = [...chat.slice(0, 3), ...Array.from({ length: 9 }, (_, i) => bot('Новая сцена ' + i))];
  assert.equal(A.achUnread(branch, marks), 2, 'what was played after a branch has not been read');
  const edited = [...chat]; edited[4] = { ...edited[4], mes: 'Переписано рукой.' };
  assert.equal(A.achUnread(edited, marks), 4, 'only the edited one is read again');
  assert.equal(A.achUnread([], marks), 0);
  const list = A.achRows(chat, state());
  assert.deepEqual(plain(A.achRead([], list.slice(0, 2)).map(x => x.at)), plain(list.slice(0, 2).map(x => x.post)));
  assert.equal(A.achRead(Array.from({ length: 90 }, (_, i) => ({ at: i, body: 'b' + i })), list.slice(-1)).length, 40);
  assert.equal(A.achUnread(chat, A.achRead([], list)), list.at(-1).post + 1);
}

// --- Real replies: reasoning, code of cards, long posts.
{
  const page = '<style>.a > b { color: red }</style><div class="card">Лея <b>вернула</b> письмо, и&nbsp;чайка улетела.</div><script>if (a < b) run("Лея утонула в море")</script>';
  assert.equal(A.achScene('<thinking><thinking>1. Лея могла бы сжечь письмо</thinking>\nСцена.'), 'Сцена.');
  assert.equal(A.achScene('План: сжечь письмо.</think>Сцена.'), 'Сцена.', 'the opening tag was in the prefill');
  assert.equal(A.achScene('<thinking><time>21:40</time> Лея ждала.'), '21:40 Лея ждала.', 'never closed: this is the scene itself');
  assert.equal(A.achScene(page), 'Лея вернула письмо, и чайка улетела.');
  assert.equal(A.achScene('Сцена. [HUD]{"sc":1}[/HUD]Дальше про [HUD] вслух.'), 'Сцена.  Дальше про [HUD] вслух.');
  assert.equal(A.achScene('Сердце <3 и 2 < 5, «<Лея>»'), 'Сердце <3 и 2 < 5, «<Лея>»');
  for (const x of [null, undefined, '', '<', '<think>']) assert.equal(typeof A.achScene(x), 'string');
  const chat = [player('Что с письмом?'), bot('<think>Лея могла бы сжечь письмо дотла</think>' + page)], s = state(item(1)), checks = A.achChecks(chat, s, view()), text = A.achExchange(chat, 1);
  assert.equal(A.achAwards([{ id: 'a1', quote: 'могла бы сжечь письмо' }], text, checks).length, 0, 'only thought over');
  assert.equal(A.achAwards([{ id: 'a1', quote: 'утонула в море' }], text, checks).length, 0, 'code of a card');
  assert.equal(A.achAwards([{ id: 'a1', quote: '<b>вернула</b> письмо' }], text, checks).length, 1, 'copied together with a tag');
  const long = bot('Начало. ' + 'Долгая дорога вдоль берега. '.repeat(3200) + 'В самом конце Лея нашла клад.');
  const rows = A.achRows([player('Идём'), long, bot('<think>только мысли</think>')], s);
  assert.deepEqual(plain(rows.map(x => x.post)), [0, 1, 1, 1], 'read whole, in several rows; an empty scene is skipped');
  assert.equal(rows.slice(1).map(x => x.text).join('').length, A.achScene(long.mes).length, 'nothing is cut off');
  assert.equal(A.readAchFinds(JSON.stringify({ happened: [{ title: 'Клад', text: 'x', post: 1, quote: 'В самом конце Лея нашла клад' }] }), rows, { limit: 3 }).happened[0].post, 1);
  const heavy = Array.from({ length: 10 }, (_, i) => ({ post: i, text: 'x'.repeat(30) }));
  assert.deepEqual(plain(A.achPieces(heavy, 50, 100).map(x => x.length)), [3, 3, 3, 1], 'long posts make a request shorter');
  assert.deepEqual(plain(A.achPieces(heavy, 50, 10).map(x => x.length)), Array(10).fill(1));
  for (const x of ['This model\'s maximum context length is 128000 tokens', 'prompt is too long: 210000 tokens', 'context_length_exceeded']) assert.ok(A.achTooLong(Error(x)), x);
  for (const x of ['fetch failed', 'Too many requests', 'Unauthorized']) assert.ok(!A.achTooLong(Error(x)), x);
  s.reading = { ...s.reading, posts: 1, chars: 0 };
  assert.deepEqual(plain(A.achRecent(chat, s).map(x => [x.post, x.text])), [[1, 'Лея вернула письмо, и чайка улетела.']]);
}

// --- Lorebooks: entries switched off in the Tavern stay off until the player turns them on.
{
  const entries = [{ uid: '1', name: 'Маяк', content: 'Маяк на скале', enabled: true }, { uid: '2', name: 'Порт', content: 'Старый порт', enabled: false }];
  const book = (on, ...flip) => [{ on, flip: new Set(flip), entries }];
  assert.match(A.achLoreText(book(true), {}), /Маяк на скале/); assert.doesNotMatch(A.achLoreText(book(true), {}), /порт/);
  assert.match(A.achLoreText(book(true, '1', '2'), {}), /Старый порт/); assert.doesNotMatch(A.achLoreText(book(true, '1', '2'), {}), /скале/);
  assert.equal(A.achLoreText(book(false, '2'), {}), '');
}

// --- A profile carried to another chat keeps what is received.
{
  const chat = story(), s = state(item(1), item(2));
  give(chat, s, 2, 'Держи ключ от маяка', 'a1', { scene: { dateISO: '2026-10-05', time: '21:40', place: 'Причал' }, who: ['Лея'] });
  give(chat, s, 4, 'поднялись по лестнице', 'a2');
  const moved = state(); moved.achievements = A.normalizeAchievements(plain(A.achForProfile(s.achievements, chat.slice(0, 4))));
  const shelf = A.achShelf([bot('Новый чат.')], moved, view());
  assert.deepEqual(plain(shelf.map(x => x.state)), ['got', 'ahead']);
  assert.deepEqual([shelf[0].got.where, shelf[0].got.at, plain(shelf[0].got.who)[0]], ['Причал', -1, 'Лея']);
  assert.match(shelf[0].got.when, /21:40/);
}

assert.deepEqual([1, 2, 5, 11, 21, 22, 112].map(n => A.achPlural(n, 'а', 'б', 'в')).join(''), 'абввабв');
// The settings shared between chats must not carry a shelf from one story to another.
assert.doesNotMatch(engine.match(/const SHARED_FIELDS=[^;]+;/)[0], /achievements/);

// --- The backup made before an import keeps the shelf; the check reads the whole exchange.
{
  const chat = story(), s = state(item(1)); give(chat, s, 2, 'Держи ключ от маяка');
  const kept = profile => A.achShelf(chat, { ...A.defaultState(), achievements: A.normalizeAchievements(plain(profile)) }, view())[0];
  assert.equal(kept(A.achForProfile(s.achievements, chat)).state, 'got');
  assert.doesNotMatch(kept(A.achForProfile(s.achievements, chat)).from || '', /вручную/, 'the player did not mark it');
  const calls = engine.split('\n').filter(x => x.includes('makeProfile(') && !x.includes('function makeProfile')).flatMap(x => x.match(/makeProfile\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g) || []);
  assert.ok(calls.length >= 2);
  for (const call of calls) assert.match(call, /chat(?:\|\|\[\])?\)$/, 'the messages are given: ' + call);
  const long = [player('Иди.'), bot('<think>тайная мысль</think>Начало сцены. ' + 'Дорога. '.repeat(900) + 'Конец.')], whole = plain(A.achWhole(long, 1));
  assert.deepEqual(whole.map(x => x.role), ['player', 'reply']);
  assert.match(whole[1].text, /^Начало сцены[\s\S]*Конец\.$/);
  assert.match(A.achScanPart(s, A.achChecks(long, s, view()), whole), /Начало сцены/);
}
// --- A mark made by mistake is taken back, the box still waits for its story; a received one does not ask for a match again.
{
  const chat = story(), s = state(item(1, { link: 'quest:SIDE_1' })), done = view({ quests: { SIDE_1: { status: 'completed', summary: '' } }, defs: { SIDE_1: { title: 'Лодка', type: 'side', short: 'Починить лодку' } } });
  const mark = () => { s.achievements = A.normalizeAchievements({ ...plain(s.achievements), items: [{ ...plain(s.achievements.items[0]), got: { ...plain(A.achProof(chat, 4, {})), by: 'manual' } }] }); };
  mark(); assert.deepEqual(states(chat, s), ['got']);
  assert.deepEqual(states(chat, s, done), ['got'], 'the story has ended: what stands on the shelf stays there');
  s.achievements = A.achUndo(s.achievements, 'a1', chat, -1, true);
  assert.deepEqual(states(chat, s), ['ahead']);
  assert.deepEqual(states(chat, s, done), ['ready'], 'the end of the story still brings it');
  assert.match(engine, /achUndo\(x,a\.id,c\.chat,[^;]*,!a\.got\.auto\)/);
}

// --- «Не засчитывать» holds after a typo in the post has been corrected.
{
  const chat = story(), s = state(item(1)); give(chat, s, 2, 'Держи ключ от маяка');
  s.achievements = A.normalizeAchievements(plain(A.achUndo(s.achievements, 'a1', chat, 2)));
  chat[2].mes = chat[2].mes.replace('улыбнулась', 'улыбнулась ему');
  assert.equal(give(chat, s, 2, 'Держи ключ от маяка').length, 0, 'the same post');
  chat[2] = bot('«Держи ключ от маяка», — повторила Лея.');
  assert.equal(give(chat, s, 2, 'Держи ключ от маяка').length, 1, 'another swipe');
}

// --- Awards without new events are read; the number of a box must still mean the same condition; long posts keep their end.
{
  const chat = story(), rows = [{ post: 2, author: 'x', text: chat[2].mes }], checks = [{ id: 'a1', condition: 'Условие 1' }], one = { id: 'a1', post: 2, quote: 'Держи ключ от маяка', who: [] };
  for (const happened of [undefined, null]) assert.equal(A.readAchFinds(JSON.stringify({ happened, achieved: [one] }), rows, { limit: 3, checks }).achieved.length, 1);
  for (const bad of ['{}', 'I cannot help with this.', '{"happened":null}']) assert.throws(() => A.readAchFinds(bad, rows, { limit: 3, checks }));
  assert.equal(A.achSame(state(item(1)).achievements, checks).length, 1);
  assert.equal(A.achSame(state(item(1, { how: 'Другое' })).achievements, checks).length, 0);
  const whole = A.achWhole([player('Иди.'), bot('Дорога. '.repeat(9000) + 'Конец.')], 1);
  assert.ok(whole[1].text.length <= 16000 && whole[1].text.endsWith('Конец.'));
}

// --- Lorebooks: an entry the player has taken out stays out whatever is switched in the Tavern later.
{
  const book = { flip: new Set(['-1', '+2', '3']) }, on = (uid, enabled) => A.achEntryOn(book, { uid, enabled });
  assert.deepEqual([on(1, true), on(1, false), on(2, true), on(2, false)], [false, false, true, true]);
  assert.deepEqual([on(3, true), on(3, false), on(4, true), on(4, false)], [false, true, true, false], 'the old way of saving is understood');
}

// --- A restored profile keeps the marks of what has been read.
{
  const chat = story(), s = state(item(1)); s.achievements.reads = [{ at: 2, body: A.achBody(chat[2]) }];
  assert.equal(A.achForProfile(s.achievements, chat).reads.length, 1);
}
// --- Tidying: several go together and come back to their places; what has come since then stays.
{
  const chat = story(), quest = { SIDE_1: { status: 'completed', summary: '' } }, v = view({ quests: quest, defs: { SIDE_1: { title: 'Лодка', type: 'side', short: 'Починить лодку' } } });
  const s = state(item(1), item(2, { link: 'mystery:M1' }), item(3), item(4)); give(chat, s, 2, 'Держи ключ от маяка', 'a3'); s.achievements.off = ['mystery:M1'];
  const before = plain(s.achievements), shelf = A.achShelf(chat, s, v), taken = shelf.filter(x => ['a2', 'a3'].includes(x.id) || x.story), done = A.achDropAll(s.achievements, taken);
  assert.equal(taken.length, 3);
  s.achievements = done.state;
  assert.deepEqual(plain(A.achShelf(chat, s, v).map(x => x.id)), ['a1', 'a4'], 'the story one is gone too');
  assert.deepEqual(plain(A.achBack(s.achievements, done.gone).state), before);
  s.achievements = A.achAdd(s.achievements, [{ title: 'Новое', text: 'Т', how: 'У', art: 'key' }]).state;
  const back = A.achBack(s.achievements, done.gone);
  assert.deepEqual(plain(back.state.items.map(x => x.id)), ['a1', 'a2', 'a3', 'a4', 'a5']); assert.equal(back.left, 0);
  assert.deepEqual(plain(A.achBack(back.state, done.gone).state), plain(back.state), 'twice changes nothing');
  const full = A.normalizeAchievements({ serial: 999, items: Array.from({ length: 199 }, (_, i) => item(100 + i)) }), tight = A.achBack(full, done.gone);
  assert.deepEqual([tight.state.items.length, tight.left], [200, 1], 'the shelf has an end');
  assert.deepEqual(plain(tight.rest.map(x => x.id)), ['a3'], 'what did not fit is not lost');
  // The same one thought up again since then does not stand twice.
  const again = A.achAdd(done.state, [{ title: 'другое', text: 'Т', how: 'У', art: 'key', link: 'mystery:M1' }]).state;
  const one = A.achBack(again, done.gone).state.items;
  assert.equal(one.filter(x => x.link === 'mystery:M1').length, 1); assert(one.some(x => x.id === 'a2'));
  const won = A.achBack({ ...again, items: again.items.map(x => x.link ? { ...x, got: { by: 'manual', at: -1 } } : x) }, done.gone).state.items;
  assert.equal(won.filter(x => x.link === 'mystery:M1').length, 1); assert(!won.some(x => x.id === 'a2'), 'the received one stays');
}
// --- Dates without seconds are shared by posts: refusing one does not refuse its neighbour.
{
  const chat = story(), same = chat.map(m => ({ ...m, send_date: 'December 3, 2026 3:45pm' })), s = state(item(1)); give(same, s, 2, 'Держи ключ от маяка');
  assert(!plain(A.achUndo(s.achievements, 'a1', same, 2)).items[0].not.some(x => x[0] === '@'));
}
console.log('PASS: labels, saved shelf, proofs under swipes, edits and deletions, stories, scene check, ideas, old messages, lorebooks, profile');
