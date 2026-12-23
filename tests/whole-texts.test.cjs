// No text is ever shortened by MAWS: neither what the model writes nor what the player types.
// How much goes into a request is a number of the player.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const engine = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(engine, env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = value => JSON.parse(JSON.stringify(value));
const words = (start, n = 400) => start + ' ' + Array.from({ length: n }, (_, i) => 'слово' + i).join(' ') + ' конец.';

assert.doesNotMatch(engine, /maxlength/i, 'no field stops the player');

// ── Marks of the narrator ──
{
  const tag = body => A.parsedTags('Лея ждала.\n⟦MAWS_' + body + '⟧\nДождь кончился.')[0], long = words('Начало');
  for (const [body, read] of [
    ['MEM:' + long, x => x.text], ['END:Q1|completed|' + long, x => x.summary], ['SUMMARY:Q1|' + long, x => x.text], ['GOAL:Q1|' + long, x => x.text],
    ['REGEN:Q1|s1|' + long, x => x.text], ['NEWS:Газета|' + long, x => x.text], ['NEWS:' + long + '|Шторм', x => x.source], ['THOUGHT:LEYA|SCENE|' + long, x => x.text],
    ['ROMANCE_THOUGHT:LEYA|' + long, x => x.text], ['ROMANCE_OFFER:LEYA|' + long, x => x.reason], ['INIT:LEYA|Прогулка|' + long, x => x.reason], ['GESTURE:LEYA|' + long, x => x.name],
    ['STAGE:Q1|' + long + '|Подсказка|Условие', x => x.title], ['STAGE:Q1|Этап|' + long + '|Условие', x => x.prompt], ['STAGE:Q1|Этап|Подсказка|' + long, x => x.complete_when],
    ['NPC:ONISIM|' + long + '|NPC|boy', x => x.name], ['TIME:' + long, x => x.value], ['SCENE:21:40|' + long + '|Тихо|Лея', x => x.parts[1]], ['RECON:Q1:one|OBSOLETE|' + long, x => x.reason],
  ]) assert.equal(read(tag(body) || {}), long, body.slice(0, 30));
  assert.equal(tag('NPC:ONISIM|Онисим|NPC|' + 'grey hair, '.repeat(200) + 'beard').fixed.split(', ').length, 201);
  // Closed on another line: still one mark, and the story around it stays.
  assert.equal(A.dropMarks('Лея ждала.\n⟦MAWS_SCENE:вечер|Маяк\n|' + long + '|Лея⟧\nДождь.').trim(), 'Лея ждала.\n\nДождь.');
  assert.equal(A.parsedTags('⟦MAWS_SCENE:вечер|Маяк\n|' + long + '|Лея⟧')[0].parts[2], long);
}

// ── Achievements: the text that was cut in the middle of a word on the award of a story ──
{
  const long = words('Лея нашла дорогу'), v = { display: {}, quests: { Q1: { status: 'completed', summary: long } }, defs: { Q1: { title: long, short: 'x', type: 'side' } }, mysteries: {}, mysteryDefs: {}, completions: [{ id: 'Q1', at: 0 }], at: 0 };
  const chat = [{ is_user: false, is_system: false, name: 'Лея', mes: 'Конец.', extra: {}, swipe_id: 0, send_date: 'd1' }];
  const award = plain(A.achShelf(chat, A.defaultState(), v))[0];
  assert.equal(award.text, long); assert.ok(award.title.includes(long));
  const own = plain(A.normalizeAchievements({ serial: 1, items: [{ id: 'a1', title: long, text: long, how: long, source: long, art: 'key', got: { by: 'manual', at: -1, quote: long, when: long, where: long, who: [long] } }], plan: { wish: long } }));
  for (const key of ['title', 'text', 'how', 'source']) assert.equal(own.items[0][key], long, key);
  for (const key of ['quote', 'when', 'where']) assert.equal(own.items[0].got[key], long, key);
  assert.equal(own.items[0].got.who[0], long); assert.equal(own.plan.wish, long);
}

// ── What is asked and how much is read ──
{
  const card = words('Описание', 6000), c = { name1: 'Игрок', name2: 'Лея', getCharacterCardFields: () => ({ description: card, personality: card, scenario: card, persona: card }) };
  for (const line of A.planCast(c, A.normalizePlanSources({ card: true, persona: true }))) assert.ok(line.includes(card));
  assert.equal(A.normalizePlanSources({ book: 'Мир', entries: Array.from({ length: 900 }, (_, i) => i) }).entries.length, 900);
  assert.deepEqual(plain(A.normalizeReading({ lore: 0, achLore: 500000, goals: 1 })), { posts: 14, tokens: 1000, strip: '', lore: 0, achLore: 500000, goals: 1 }, 'the numbers of the player are kept as they are');
  assert.equal(A.normalizeReading({ lore: -1, goals: 'x' }).lore, 8000);
  // The numbers used to be characters: what the player had set is carried over once.
  assert.deepEqual(plain(A.normalizeReading({ posts: 9, chars: 1900 })), { posts: 9, tokens: 1000, strip: '', lore: 8000, achLore: 30000, goals: 18000 });
  const moved = A.normalizeReading({ posts: 14, chars: 5001, strip: 'x', lore: 16000, achLore: 0, goals: 90000 });
  assert.deepEqual(plain(moved), { posts: 14, tokens: 2501, strip: 'x', lore: 8000, achLore: 0, goals: 45000 });
  assert.deepEqual(plain(A.normalizeReading(moved)), plain(moved)); assert.equal(A.normalizeReading({ chars: 0 }).tokens, 0, 'the whole post stays the whole post');

  // Some models wrap the whole scene in the tags of reasoning, or close them at the very end: the story stays.
  assert.equal(A.achNoCode('<thinking>Лея зажгла лампу.<style>.a{}</style></thinking>').trim(), 'Лея зажгла лампу.');
  assert.equal(A.achNoCode('Лея зажгла лампу. <!-- конец --></thinking>\n[HUD]{"a":1}[/HUD]').trim(), 'Лея зажгла лампу.');
  assert.equal(A.achNoCode('надо зажечь лампу</think>Лея ушла.').trim(), 'Лея ушла.');
  assert.equal(A.achNoCode('<think>надо зажечь лампу</think>').trim(), '', 'thoughts alone are not a scene');
  assert.equal(A.achNoCode('<think>надо зажечь лампу</think><p>Лея ушла.</p>').trim(), '<p>Лея ушла.</p>');
  for (const size of [1, 2, 3]) assert.ok(A.textPieces('😀😀😀😀', size).every(x => x.isWellFormed()), 'an emoji is never halved');

  // ── A damaged mark never takes the story with it ──
  const story = 'Лея шла вдоль берега и слушала волны. '.repeat(40).trim();
  for (const [text, kept] of [
    ['⟦MAWS_MEET:LEYA ' + story + ' ⟦MAWS_MEM:нашла ключ⟧ Дождь.', 1],
    ['[MAWS_MEM:нашла ключ. ' + story + ' [звон] Дождь.', 1],
    ['⟦MAWS_MEM:нашла ключ] ' + story + ' [звон] Дождь.', 1],
    ['⟦MAWS_SCENE⟧\n\n' + story + '\n\n' + story + '\n\n⟦/MAWS_SCENE⟧\nДождь.', 2],
  ]) assert.equal(A.dropMarks(text).split(story).length - 1, kept, text.slice(0, 40));
  assert.deepEqual(plain(A.parsedTags('⟦MAWS_MEM:нашла ключ] ' + story + ' [звон]')).map(x => x.text), ['нашла ключ'], 'the first bracket without a pair closes the mark');
  assert.equal(A.parsedTags('⟦MAWS_MEM:' + story + '⟧')[0].text, story, 'a closed mark is read whole');
  assert.equal(A.parsedTags('[MAWS_MEM:' + story + ']')[0].text, story);

  // ── Pictures and tags of cards ──
  const picture = '<img src="data:image/png;base64,' + 'iVBOR'.repeat(20000) + '==">Лея ушла.';
  assert.ok(A.achNoCode(picture).length < 100); assert.ok(A.readablePost({ mes: picture }, {}).length < 100);
  assert.equal(A.achAwards([{ id: 'a1', quote: '<font color="#abc">Я нашла старый ключ</font>, — сказала' }], 'Я нашла старый ключ, — сказала Лея', [{ id: 'a1' }])[0].quote, 'Я нашла старый ключ, — сказала');
  assert.ok(!/\(\?<[=!]/.test(engine.replace(/new RegExp\([^\n]*/g, '')), 'no lookbehind in a literal: Safari before 16.4 would not load the file');
  assert.equal(A.topicalEntries([{ name: 'Очень длинное название записи про маяк', content: '', keys: ['маяк'] }], A.topicFocus([['маяк', 3]]), 2).length, 1);

  // ── The quick count of tokens ──
  const ru = 'Лея поднялась на маяк, постояла у погасшей лампы и тихо спросила: «Кто здесь был?» '.repeat(40), en = 'Lea climbed the lighthouse, stood by the dead lamp and quietly asked: "Who was here?" '.repeat(40);
  assert.ok(ru.length / A.textTokens(ru) > 1.7 && ru.length / A.textTokens(ru) < 2.6, 'Russian'); assert.ok(en.length / A.textTokens(en) > 3.2 && en.length / A.textTokens(en) < 4.8, 'English');
  assert.equal(A.textTokens(''), 0); assert.equal(A.textTokens(null), 0); assert.ok(A.textTokens('灯台守は静かだった') >= 8);
  assert.equal(A.tokenTail(ru, 0), ru); assert.equal(A.tokenTail(ru, 1e9), ru); assert.equal(A.tokenTail('', 5), '');
  for (const n of [1, 10, 300]) {
    const tail = A.tokenTail(ru, n); assert.ok(ru.endsWith(tail) && tail.length && A.textTokens(tail) <= n + 1, 'tail ' + n);
    assert.ok(!/^\p{L}/u.test(tail) || !/\p{L}$/u.test(ru.slice(0, ru.length - tail.length)), 'not from the middle of a word');
  }
  assert.ok(A.tokenTail('щ'.repeat(9000), 100).length > 100, 'one endless word is not lost');

  const text = 'Первая строка.\n' + 'Лея шла вдоль берега. '.repeat(400) + 'безпробелов'.repeat(500);
  for (const size of [1, 7, 100, 5600, 1e6]) assert.equal(A.textPieces(text, size).join(''), text, 'nothing is lost, size ' + size);
  assert.match(A.textPieces('Лея шла вдоль берега. '.repeat(400), 1000)[0], /берега\. $/);
  assert.deepEqual(plain(A.textPieces('', 10)), []);

  const rows = Array.from({ length: 40 }, (_, i) => ({ message: i, role: 'NARRATOR', text: 'Дорога тянулась. '.repeat(500) })), part = [{ text: 'Лея нашла клад у маяка', goalTitle: '', questTitle: '', arcTitle: '' }];
  rows[20].text = 'Сокровище: клад Лея нашла возле маяка. ' + rows[20].text;
  assert.deepEqual(A.mawsAuditHistoryBatch(rows, part, 0), rows, '0 takes everything');
  assert.deepEqual(A.mawsAuditHistoryBatch(rows, part, 1e9), rows);
  const some = A.mawsAuditHistoryBatch(rows, part, 18000);
  assert.ok(some.reduce((n, x) => n + A.textTokens(x.text), 0) <= 18000); assert.ok(some.some(x => x.message === 20 && x.text.startsWith('Сокровище')), 'the beginning of a long post is found');
  assert.ok(A.mawsAuditHistoryBatch(rows, part, 40).length <= 40, 'a tiny number does not hang');
}

// ── The input limit of the player still holds for the scene, and the scene is not lost because of it ──
(async () => {
  const posts = [{ role: 'player', text: words('Игрок', 3000) }, { role: 'reply', text: words('Ответ', 3000) }], ask = 'rules Messages: ' + JSON.stringify([{ role: 'reply', text: words('Старое', 3000) }, ...posts]);
  assert.equal(await A.mawsFitRequestInput({}, 's', ask, { inputTokens: 0 }, 'scene-scan'), ask, 'no limit, nothing is taken away');
  const fitted = await A.mawsFitRequestInput({}, 's', ask, { inputTokens: 20000 }, 'scene-scan'), left = JSON.parse(fitted.slice(fitted.indexOf('Messages: ') + 10));
  assert.ok(Buffer.byteLength(fitted) <= 20000); assert.deepEqual(left.map(x => x.role), ['player', 'reply']); assert.match(left[1].text, /^слово\d+ [\s\S]*конец\.$/);
  await assert.rejects(A.mawsFitRequestInput({}, 's', 'x'.repeat(5000) + ' Messages: ' + JSON.stringify(posts), { inputTokens: 100 }, 'scene-scan'), e => e.code === 'MAWS_INPUT_LIMIT');
  await assert.rejects(A.mawsFitRequestInput({}, 's', 'x'.repeat(5000), { inputTokens: 100 }, 'scene-scan'), e => e.code === 'MAWS_INPUT_LIMIT', 'a request without posts');
  console.log('PASS: texts are never shortened, the numbers of reading belong to the player');
})().catch(err => { console.error(err); process.exit(1); });
