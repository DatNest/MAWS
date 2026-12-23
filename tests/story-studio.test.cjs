'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const engine = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(engine, env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = value => JSON.parse(JSON.stringify(value));
const bot = mes => ({ name: 'Лея', is_user: false, mes });
const player = mes => ({ name: 'Вы', is_user: true, mes });

async function run() {
  // ── Reading the posts ──
  assert.deepEqual(plain(A.normalizeReading()), { posts: 14, tokens: 1000, strip: '', lore: 8000, achLore: 30000, goals: 18000 });
  assert.deepEqual(plain(A.normalizeReading({ posts: 0, tokens: -1, strip: 5 })), { posts: 14, tokens: 1000, strip: '', lore: 8000, achLore: 30000, goals: 18000 });
  assert.deepEqual(plain(A.normalizeReading({ posts: 60, tokens: 0, strip: 'x' })), { posts: 60, tokens: 0, strip: 'x', lore: 8000, achLore: 30000, goals: 18000 }, 'no upper limit, 0 is the whole post');
  const read = (mes, strip = '', sceneFormat = '') => A.readablePost(bot(mes), { reading: { strip }, sceneFormat });
  assert.equal(read('Дождь.⟦MAWS_SCENE:21:40|Порт|Шторм|Лея⟧\n[MAWS_INTERVAL]\nОни уехали.\n[/MAWS_INTERVAL]'), 'Дождь.\n\nОни уехали.');
  assert.equal(read('[SCENE_BREAK|21:40|Порт]\nДождь.'), '— 21:40 · Порт —\nДождь.', 'the model reads a scene change as words');
  assert.equal(read('<think>\nплан\n</think>\nДождь.', '<think>*</think>'), 'Дождь.');
  assert.equal(read('Дождь. [OOC: потом продолжим] Ветер.', '[ooc:*]'), 'Дождь.  Ветер.', 'letter case does not matter');
  assert.equal(read('Погода: ливень\nДождь.', 'Погода:*'), 'Дождь.', 'a star at the end stops at the end of the line');
  assert.equal(read('Дождь.\nитог — всё *конец*\nВетер.', '*итог'), 'Дождь.\n — всё *конец*\nВетер.');
  assert.equal(read('Дождь (1) и (22).', '/ \\(\\d+\\)/'), 'Дождь и.');
  assert.equal(read('a.b a+b', 'a.b'), 'a+b', 'a plain rule is not an expression');
  for (const bad of ['*', '* *', '**', '/(a+)+$/', '/(a|aa)+/', '/(?:a?)*/', '/((a)*)*b/', '/x*/', '/[/', '/a/y', '/(a)\\1/', '/[\\s\\S]/']) {
    const rules = A.stripRules(bad, true);
    assert.equal(rules.rules.length, 0, bad); assert.equal(rules.errors.length, 1, bad); assert.match(rules.errors[0], /^Строка 1: /);
  }
  for (const good of ['<think>*</think>', '/<b>.*?<\\/b>/s', '/\\[OOC:[^\\]]*\\]/i', '(скобка', 'a*b*c', '/(?:раз|два) /']) assert.deepEqual(plain(A.stripRules(good, true).errors), [], good);
  assert.equal(A.stripRules('/(/\nПогода:*').rules.length, 1, 'a broken rule does not switch off the others');
  assert.equal(read('раз итог\nдва', '*итог*'), 'два', 'stars at both edges take the whole line');
  assert.equal(read('а1 б а2 б', 'а*б'), '', 'every match is cut'); assert.equal(read('x итог y итог z\nитог q', '*итог'), 'y итог z\n q', 'a line is cut from its beginning only once');
  assert.equal(read('раз два один\nраз два', '*раз*два'), 'один', 'the line after a cut one is not skipped');
  assert.equal(read('<a>1\n2</a> <b>', '<a>*</a>'), '<b>', 'between two pieces the text may cover several lines');
  for (const [rule, text] of [['а*а*а*а*б', 'а'], ['а*б*в*г*д', 'абвг'], ['<*>*</*>', '<a>'], ['* * * *я', ' '], ['*а', 'б']]) { const t = Date.now(); read(text.repeat(60000), rule); assert.ok(Date.now() - t < 1500, rule); }
  for (const [format, text] of [['[{{time}} | {{place}}]', '[ '], ['Сцена: {{time}} — {{place}}', 'Сцена: а '], ['[{{time}} {{place}} - ]'.replace('} {', '} | {'), '[a  | b  ']]) { const t = Date.now(); A.sceneBreaks(text.repeat(8000) + ' '.repeat(20000), format); assert.ok(Date.now() - t < 3000, format); }
  for (const bad of ['/.*\\s*.*Погода/', '/[^<]*[^>]*Погода/']) assert.equal(A.stripRules(bad, true).errors.length, 1, 'slow on Cyrillic: ' + bad);
  const slow = Date.now(); A.stripRules('/.*a.*b.*c.*d/', true); assert.ok(Date.now() - slow < 4000, 'the check itself ends');
  const long = 'слово <think> '.repeat(20000), from = Date.now(); read(long, '<think>*</think>\n[OOC:*]'); assert.ok(Date.now() - from < 8000, 'an unclosed mark in a very long post');

  // ── Own wording of a scene change ──
  const marks = (text, format) => plain(A.sceneBreaks(text, format)).map(x => [x.time, x.place]);
  assert.deepEqual(marks('[SCENE_BREAK|21:40|Порт]'), [['21:40', 'Порт']]);
  assert.deepEqual(marks('Было.\n[ 21:40 | Порт ]\nСтало. [SCENE_BREAK|22:00|Маяк]', '[{{time}} | {{place}}]'), [['21:40', 'Порт'], ['22:00', 'Маяк']], 'both ways work together and in order');
  assert.deepEqual(marks('[SCENE_BREAK|21:40|Порт]', '[{{time}}|{{place}}]'), [['21:40', 'Порт']], 'one mark is counted once');
  assert.deepEqual(marks('📍 Порт, 🕰 21:40', '📍 {{place}}, 🕰 {{time}}'), [['21:40', 'Порт']], 'the place may come first');
  assert.deepEqual(marks('Сцена: 12 мая — Старый порт\nДальше.', 'Сцена: {{time}} — {{place}}'), [['12 мая', 'Старый порт']], 'without an ending the mark lasts to the end of the line');
  assert.deepEqual(marks('== Порт @ 21:40 ==', '/== (?<place>.+?) @ (?<time>.+?) ==/'), [['21:40', 'Порт']]);
  assert.deepEqual(marks('#21:40#Порт#', '/#([^#\\n]+)#([^#\\n]+)#/'), [['21:40', 'Порт']]);
  assert.deepEqual(marks('[MAWS_INTERVAL] [a | b]', '[{{time}} | {{place}}]'), [['a', 'b']]);
  assert.deepEqual(marks('⟦MAWS_SCENE:21:40|Порт|Текст⟧', '⟦{{time}}|{{place}}⟧'), [], 'own marks of MAWS are never a scene change');
  assert.deepEqual(marks('[21:40\n| Порт]', '[{{time}} | {{place}}]'), [], 'a mark stays on one line');
  for (const bad of ['просто текст', '{{time}} | {{place}}', '[{{time}}]', '[{{time}} {{place}}]', '[{{time}}|{{time}}]', '/(a)/', '/(?:a)(b)/', '/((a)+)+(b)/']) assert.ok(A.sceneFormatRule(bad, true).error, bad);
  assert.equal(A.sceneFormatRule('', true).error, '');
  assert.deepEqual(marks('[SCENE_BREAK|21:40|Порт]', '/(/'), [['21:40', 'Порт']], 'a broken format does not stop the usual mark');
  // The calendar, the evidence and the whole story follow the own wording in posts of both sides.
  const chat = [bot('Начало.'), player('[21:40 | Порт]\nИду.'), bot('Дождь.'), bot('[08:15 | Маяк]\nУтро.')];
  const at = (until, format) => plain(A.rpCalendar(chat, until, null, format));
  assert.match(at(2, '[{{time}} | {{place}}]').time, /^21:40/); assert.equal(at(2, '[{{time}} | {{place}}]').place, 'Порт');
  assert.match(at(3, '[{{time}} | {{place}}]').time, /^08:15/); assert.notEqual(at(2, '').place, 'Порт');
  assert.equal(A.sceneEvidence(chat, 0, 3, '[{{time}} | {{place}}]').place, true);
  const saved = A.normalize({ ...plain(A.defaultState()), sceneFormat: '[{{time}} | {{place}}]', enabled: true });
  assert.equal(saved.sceneFormat, '[{{time}} | {{place}}]');
  assert.equal(A.project(chat, saved, 3).scene.place, 'Маяк'); assert.notEqual(A.project(chat, A.defaultState(), 3).scene.place, 'Маяк');

  // Saved scenes of the posts follow a new wording, but what the model has analysed stays.
  const played=[bot('Начало.'),player('[21:40 | Порт]\nИду.'),bot('Дождь.'),player('Жду.'),bot('Ветер.'),player('[08:15 | Маяк]'),bot('Утро.')],c={chat:played},state=A.normalize({...plain(A.defaultState()),enabled:true});
  const make=(c,s,id)=>({sig:A.fp(played[id]),data:{scene:plain(A.project(played,s,id).scene)}}),remark=format=>{state.sceneFormat=format;return A.remarkScenes(c,state,make);};
  for(const id of [2,4,6])state.timeline[id]=make(c,state,id);
  const places=()=>Object.entries(state.timeline).map(([id,r])=>[+id,r.data.scene.place]);
  const unknown=state.timeline[2].data.scene.place;
  assert.deepEqual(places().map(x=>x[1]),[unknown,unknown,unknown]);
  assert.equal(remark('[{{time}} | {{place}}]'),true);assert.equal(remark('[{{time}} | {{place}}]'),false);
  assert.deepEqual(places(),[[2,'Порт'],[4,'Порт'],[6,'Маяк']],'posts without a mark take the scene of the previous one');
  assert.match(state.timeline[6].data.scene.time,/^08:15/);
  remark('');assert.deepEqual(places().map(x=>x[1]),[unknown,unknown,unknown],'and back');
  state.timeline[4].sceneScanned=true;state.timeline[4].data.scene.place='Сарай';
  remark('[{{time}} | {{place}}]');assert.deepEqual(places().map(x=>x[1]),['Порт','Сарай','Маяк']);

  // ── The closest entries of a lorebook ──
  assert.deepEqual(plain(A.topicWords('Маяк, маяком маяка МАЯКИ')), ['маяк']);
  assert.deepEqual(plain(A.topicWords('Harbor harbors')), ['harbor']);
  const entry = (name, content, extra = {}) => ({ name, content, ...extra });
  const book = [entry('Порт', 'Старый порт у скал, там стоят лодки.'), entry('Маяк', 'Смотритель живёт наверху маяка один.'), entry('Школа', 'Уроки начинаются в девять утра.'), entry('Кухня', 'Повар печёт хлеб.', { keys: ['пекарня', 'хлеб'] })];
  const names = (focus, room) => plain(A.topicalEntries(book, A.topicFocus(focus), room)).map(x => x.name);
  assert.deepEqual(names([['Кто живёт на маяке?', 3]]), ['Маяк']);
  assert.deepEqual(names([['Они шли от маяков к порту', 1]]), ['Порт', 'Маяк'], 'the order of the book is kept');
  assert.deepEqual(names([['Запахло хлебом', 1]]), ['Кухня'], 'a key of the entry is enough');
  assert.deepEqual(names([['космос', 3]]), []);
  assert.deepEqual(names([['маяк', 3], ['порт', 1]], 25), ['Маяк'], 'the wish weighs more than the posts when the room is short');
  const huge = plain(A.topicalEntries([entry('Маяк', 'маяк '.repeat(5000))], A.topicFocus([['маяк', 1]]), 1000));
  assert.ok(A.textTokens(huge[0].content) <= 1000 && A.textTokens(huge[0].content) > 500, 'one entry larger than the room is cut, not lost');
  const world = [{ uid: 1, name: 'Закон', content: 'Ночью выходить нельзя.', strategy: { type: 'constant', keys: [] } }, { uid: 2, name: 'Маяк', content: 'Высокий.', strategy: { type: 'selective', keys: [/маяк/i, 'башня'] } }, { uid: 3, name: 'Старое', content: 'Нет.', enabled: false }, { uid: 4, name: '[MAWS_ARC:Q] Тайник', content: 'Под полом.' }];
  const list = plain(A.storyMemoryList(world, 'Книга', A.defaultState(), 'чат'));
  assert.deepEqual(list.map(x => [x.name, x.bonus]), [['Закон', 4], ['Маяк', 0], ['[MAWS_ARC:Q] Тайник', 12]]);
  assert.equal(list[1].keys[1], 'башня');
  assert.deepEqual(plain(A.normalizePlanSources({ book: 'Книга', topicTokens: 20000 })).topicTokens, 20000);
  assert.deepEqual(plain(A.normalizePlanSources({ book: 'Книга', topic: 16000 })).topicTokens, 8000, 'the older number was in characters');
  assert.equal(A.normalizePlanSources(A.normalizePlanSources({ topic: 16000 })).topicTokens, 8000, 'converted once');
  assert.equal('topicTokens' in A.normalizePlanSources({ book: 'Книга', topicTokens: 20000, entries: ['1'] }), false, 'marked entries win');
  assert.equal('topicTokens' in A.normalizePlanSources({ topic: 5 }), false);
  assert.match(A.planSourcesSummary(A.normalizePlanSources({ book: 'Книга', topicTokens: 20000 })), /по теме/);
  const many = Array.from({ length: 3000 }, (_, i) => entry('Запись ' + i, ('Слово' + i + ' порт дом улица. ').repeat(20))), start = Date.now();
  A.topicalEntries(many, A.topicFocus([['порт слово77', 1]])); assert.ok(Date.now() - start < 4000, 'a very large lorebook');
  // The empty reply is repeated with what the caller considers the closest.
  const empty = Object.assign(Error('пусто'), { code: 'MAWS_EMPTY_REPLY' }), asked = [];
  const reply = await A.plannerReply(async text => { asked.push(text); if (asked.length === 1) throw empty; return '{"arcs":[]}'; }, 'весь лорбук', () => true, {}, 'plan', 1000, 2000, () => 'главное');
  assert.deepEqual([asked, reply.shortened], [['весь лорбук', 'главное'], true]);

  // ── The plan keeps to the wish ──
  const verdict = (matches, reason = '') => JSON.stringify({ matches, reason });
  assert.deepEqual(plain(A.readPlanCheck('```json\n' + verdict(false, 'Нет маяка') + '\n```')), { matches: false, reason: 'Нет маяка' });
  assert.equal(A.readPlanCheck('{"matches":"нет"}').matches, false); assert.throws(() => A.readPlanCheck('{"matches":"может быть"}'));
  const keep = async (answers, remake = async () => 'новый', pending = () => true) => {
    const reasons = [], checked = [], errors = [];
    const result = await A.keepToWish('первый', { pending, failed: e => errors.push(e.message), check: async plan => { checked.push(plan); const x = answers.shift(); if (x instanceof Error) throw x; return x; }, remake: async why => { reasons.push(why); return remake(why); } });
    return { ...result, none: result === null, reasons, checked, errors };
  };
  let kept = await keep([verdict(true)]);
  assert.deepEqual([kept.plan, kept.checked.length, kept.reasons.length], ['первый', 1, 0]);
  kept = await keep([verdict(false, 'Нет маяка'), verdict(true)]);
  assert.deepEqual([kept.plan, kept.reasons, kept.checked], ['новый', ['Нет маяка'], ['первый', 'новый']]);
  kept = await keep([verdict(false, 'Нет маяка'), verdict(false, 'Маяк только упомянут')]);
  assert.equal(kept.plan, 'новый'); assert.match(kept.note, /Маяк только упомянут\.$/, 'the plan is shown with a warning, not thrown away');
  kept = await keep([verdict(false, 'Нет маяка')], async () => { throw Error('сеть'); });
  assert.equal(kept.plan, 'первый'); assert.match(kept.note, /Нет маяка\. Переделать не вышло/);
  kept = await keep([Error('сеть')]); assert.equal(kept.plan, 'первый'); assert.deepEqual(kept.errors, ['сеть']);
  kept = await keep(['болтовня']); assert.equal(kept.plan, 'первый', 'an unreadable check never loses the plan');
  assert.equal((await keep([verdict(true)], undefined, () => false)).none, true, 'a closed window stops the work');
  const view = A.project([bot('Начало.')], A.defaultState(), 0);
  const prompt = A.mainPlanPrompt(view, 'Хочу на маяк', '', [], false, null, [], { lore: true, stray: 'Нет маяка' });
  for (const part of ['The wish is binding', 'The previous draft strayed', 'Нет маяка', '"after_goal"', 'entries for the lorebook']) assert.ok(prompt.includes(part), part);
  assert.ok(prompt.trim().split('\n').at(-1).startsWith('Recent posts'), 'posts stay last: long prompts are cut from there');
  const bare = A.mainPlanPrompt(view, '', '', []); for (const part of ['The wish is binding', 'after_goal', 'strayed']) assert.equal(bare.includes(part), false, part);
  assert.ok(A.MAWS_REQUESTS['plan-check']); assert.ok(A.planCheckPrompt(view, 'Хочу на маяк', { title: 'Арка' }).includes('Хочу на маяк'));

  // ── Lorebook drafts ──
  const reply2 = { title: 'Маяк', arcs: [{ title: 'Подъём', goals: [{ title: 'Дойти', complete_when: 'Они дошли' }, { title: 'Дойти ещё раз', complete_when: 'Они дошли' }, { title: 'Найти дверь', complete_when: 'Дверь найдена' }], endings: [{ title: 'Открыли', complete_when: 'Дверь открыта' }] }],
    lore: [{ name: '[MAWS_SHARED] Башня', keys: ['башня', 'башня', ' маяк '], content: 'Высокая.', after_goal: 0 }, { name: 'Тайник', content: 'За дверью пусто.', after_goal: 3 }, { name: 'Ошибка', content: 'Рано.', after_goal: 99 }, { name: '', content: 'x' }, { name: 'Пусто' }, null] };
  const arc = A.normalizeGeneratedPlan(reply2, '')[0], lore = plain(A.plannedLore(reply2, arc));
  assert.deepEqual(lore.map(x => [x.name, x.when, x.keys]), [['Башня', 'arc', ['башня', 'маяк']], ['Тайник', 'g2', []], ['Ошибка', 'g2', []]], 'a dropped goal shifts the numbers, an unknown one never opens early');
  assert.deepEqual(plain(A.plannedLore({ arcs: reply2.arcs }, arc)), []);
  const when = after_goal => A.plannedLore({ arcs: reply2.arcs, lore: [{ name: 'Тайник', content: 'Пусто.', after_goal }] }, arc)[0].when;
  for (const [said, expected] of [[0, 'arc'], ['0', 'arc'], [null, 'arc'], ['none', 'arc'], ['1', 'g1'], ['g1', 'g1'], ['goal 3', 'g2'], ['third', 'g2'], [99, 'g2']]) assert.equal(when(said), expected, 'after_goal ' + said);
  {
    const focus = A.topicFocus([['маяк смотритель', 3]]), long = { name: 'Маяк', content: 'Смотритель маяка. '.repeat(90), keys: ['маяк'] }, short = { name: 'Пирог', content: 'Пекут у маяка.', keys: [] };
    const taken = A.topicalEntries([short, long], focus, 1000);
    assert.deepEqual(plain(taken.map(x => x.name)), ['Пирог', 'Маяк'], 'the closest entry is cut, not dropped'); assert.ok(A.textTokens(A.memoryText(taken)) <= 1010);
  }
  const drafts = plain(A.normalizeLoreDrafts([...lore.map((x, i) => ({ ...x, id: 'l' + i, quest: 'MAIN_X1', arc: 'a1' })), { id: 'l0', quest: 'Q' }, { id: 'bad', quest: '__proto__' }, null, { id: 'odd', quest: 'Q', when: '] x' }]));
  assert.deepEqual(drafts.map(x => [x.id, x.when]), [['l0', 'arc'], ['l1', 'g2'], ['l2', 'g2'], ['odd', 'arc']]);
  assert.equal(A.loreTitle(drafts[0]), '[MAWS_ARC:MAIN_X1:a1] Башня'); assert.equal(A.loreTitle(drafts[1]), '[MAWS_GATE:MAIN_X1:a1:g2] Тайник'); assert.equal(A.loreTitle({ ...drafts[0], when: 'always' }), '[MAWS_SHARED] Башня');
  assert.deepEqual(plain(A.arcBookMark({ name: A.loreTitle(drafts[1]) })), { quest: 'MAIN_X1', arc: 'a1', goal: 'g2' }, 'the entry is recognised by the switching of entries');
  assert.equal(A.loreEntry(drafts[0], true).strategy.type, 'selective'); assert.equal(A.loreEntry(drafts[1], false).strategy.type, 'constant');
  const there = [{ name: '[MAWS_ARC:MAIN_X1:a1] Башня', content: 'Высокая.' }, { name: '[MAWS_GATE:MAIN_X1:a1:g2] Тайник', content: 'Другое.' }];
  const fresh = plain(A.loreToCreate(drafts.slice(0, 3), there, e => e.name.includes('ARC')));
  assert.deepEqual(fresh.map(x => [x.name, x.enabled]), [['[MAWS_GATE:MAIN_X1:a1:g2] Тайник 2', false], ['[MAWS_GATE:MAIN_X1:a1:g2] Ошибка', false]], 'a second try does not repeat an entry');
  assert.deepEqual(plain(A.loreToCreate(drafts.slice(0, 3), [...there, ...fresh], () => true)), []);
  const kept2 = A.normalize({ ...plain(A.defaultState()), loreDrafts: drafts, loreWith: true, planCheck: false });
  assert.equal(kept2.loreDrafts.length, 4); assert.equal(kept2.loreWith, true); assert.equal(kept2.planCheck, false); assert.equal(A.normalize({ ...plain(A.defaultState()), planCheck: undefined }).planCheck, true);

  // Reading rules and the format are shared between chats, drafts and their lorebook are not.
  const shared = plain(A.pickSettings(A.normalize({ ...plain(A.defaultState()), loreDrafts: drafts, sceneFormat: 'x' })));
  for (const field of ['reading', 'sceneFormat', 'planCheck']) assert.ok(field in shared, field);
  for (const field of ['loreDrafts', 'loreWith', 'loreAuto', 'arcBook']) assert.equal(field in shared, false, field);
  console.log('Story studio tests passed');
}
run().catch(err => { console.error(err); process.exit(1); });
