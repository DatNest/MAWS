'use strict';
// The HUD of a message says how much a person trusts the player: MAWS takes that number instead of counting its own.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8'), env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = value => JSON.parse(JSON.stringify(value));
const player = mes => ({ is_user: true, is_system: false, name: 'Игрок', mes, extra: {}, swipe_id: 0 });
const bot = mes => ({ is_user: false, is_system: false, name: 'Лея', mes, extra: {}, swipe_id: 0 });
const block = data => '\n\n[HUD]\n```json\n' + JSON.stringify(data) + '\n```\n[/HUD]';
const hud = (trust, rel, more = []) => block({ sc: { T: '10:00' }, us: { N: 'Игрок' }, cs: [{ N: 'Лея', ...(trust === undefined ? {} : { Tr: 'Игрок: ' + trust }), ...(rel ? { Rl: 'Игрок: ' + rel } : {}) }, ...more] });
const say = (...posts) => posts.flatMap(mes => [player('Дальше'), bot(mes)]);
const anchorOf = id => ({ id, sig: '0:stable' });
const state = (extra = {}) => ({ ...A.defaultState(), identity: { player: 'Игрок', user: 'Игрок', character: 'Лея' }, ...extra });
const view = (chat, extra) => A.project(chat, state(extra), chat.length - 1);
const lead = v => v.people[0];

// ── Reading a block ──
const cast = mes => plain(A.hudCast(bot(mes)));
assert.equal(cast('Просто текст'), null);
assert.equal(cast('[HUD]{"sc":{"T":"10:00"}}[/HUD]'), null);
assert.deepEqual(cast('Текст' + hud('+35 (!)', 'подруга, тепло')), { player: 'Игрок', people: [{ name: 'Лея', trust: [['Игрок', 35]], ties: [['Игрок', 'подруга, тепло']] }] });
const number = trust => lead(view(say('Текст' + hud(trust)))).score;
for (const [text, want] of [['35', 35], ['−20 ★', -20], ['–5', -5], ['- 7', -7], ['60 [locked: 40]', 60], ['[held 10] 12', 12], ['100', 100], [0, 0]]) assert.equal(number(text), want, String(text));
for (const text of ['много', '1234', '', '???']) assert.equal(Number.isFinite(lead(view(say('Текст' + hud(text)))).hudScore), false, String(text));
// Broken JSON of a real answer: a lost bracket, a spare comma, a raw line break in a string.
for (const body of ['{"us":{"N":"Игрок"},"cs":[{"N":"Лея","Tr":"Игрок: 44"}]', '{"us":{"N":"Игрок"},"cs":[{"N":"Лея","Tr":"Игрок: 44",},],}', '{"us":{"N":"Игрок"},"cs":[{"N":"Лея","A":"раз\nдва","Tr":"Игрок: 44"}]}', '{"us":{"N":"Игрок"},"cs":[{"N":"Лея","Tr":"Игрок: 44"}}'])
  assert.equal(lead(view(say('Текст\n[HUD]\n' + body + '\n[/HUD]'))).score, 44, body);
for (const body of ['{', '{{{{', '[]', '"', '{"cs":null}', '{"cs":[null,5,"x"]}', '{"cs":[{"N":5,"Tr":{}}]}']) view(say('Текст\n[HUD]' + body + '[/HUD]'));
const heavy = Date.now(); A.hudCast(bot('[HUD]{"cs":[' + '{"N":"Лея","Tr":"Игрок: 1'.repeat(4000) + '[/HUD]')); assert.ok(Date.now() - heavy < 1500, 'a long broken block is quick');

// ── The number and the status come from the HUD ──
let v = view(say('Раз' + hud(20, 'соседка, настороже'), 'Два' + hud(26, 'подруга, тепло')));
assert.deepEqual([lead(v).score, lead(v).relationshipStatus, v.hudRelations], [26, 'подруга, тепло', true]);
assert.equal(view(say('Раз' + hud(20)), { hudRelations: false }).hudRelations, false);
assert.notEqual(lead(view(say('Раз' + hud(20)), { hudRelations: false })).score, 20, 'the switch gives the relations back to MAWS');
const offAll = state(); A.setTracked(offAll, 'relations', false);
assert.equal(A.project(say('Раз' + hud(20)), offAll, 1).hudRelations, false, 'relations are not tracked at all');
// Full names, letter case, {{user}} and a second person beside the player.
for (const label of ['игрок', '{{user}}', 'Игрок Орлов', 'user', 'Онисим и Игрок']) assert.equal(lead(view(say('Раз' + block({ us: { N: 'Игрок' }, cs: [{ N: 'Лея Орлова', Tr: label + ': 31' }] })))).score, 31, label);
assert.equal(Number.isFinite(lead(view(say('Раз' + block({ us: { N: 'Игрок' }, cs: [{ N: 'Лея', Tr: 'Онисим: 90' }] })))).hudScore), false, 'the trust towards somebody else is not about the player');
assert.equal(Number.isFinite(lead(view(say('Раз' + block({ us: { N: 'Игрок', Tr: 'Лея: 90' }, cs: [] })))).hudScore), false, 'the player themself is not a character');

// ── The own counting of MAWS does not come on top ──
const scored = (mes, delta, id) => ({ kind: 'rel', person: 'A', delta, anchor: anchorOf(id), serial: 1 });
const twice = say('Раз' + hud(20));
const id = lead(view(twice)).id;
assert.equal(lead(view(twice, { ledger: [{ ...scored('', 3, 1), person: id }] })).score, 20);

// ── The player has set a number in MAWS ──
const edit = (id, value, at, serial = 1) => ({ kind: 'mainEdit', person: id, value, anchor: anchorOf(at), serial });
const base = say('Раз' + hud(20, 'соседка'));
const wished = (rest, value = { score: 60, relationshipStatus: 'соседка', hud: 20 }) => lead(view([...base, ...say(...rest)], { ledger: [edit(id, value, 1)] }));
assert.deepEqual([wished([]).score, wished([]).hudScore, wished([]).hudWish], [60, 20, true]);
assert.equal(wished(['Два' + hud(20)]).score, 60, 'the HUD repeats its old number');
assert.equal(wished(['Два' + hud(15)]).score, 55, 'what is lost meanwhile still counts');
assert.equal(wished(['Два' + hud(25)]).score, 60, 'a step towards the wish is not added to it');
const adopted = wished(['Два' + hud(58)]); assert.deepEqual([adopted.score, !!adopted.hudWish], [58, false], 'the model has taken the number over');
assert.equal(wished(['Два' + hud(58), 'Три' + hud(50)]).score, 50, 'after that the HUD leads again');
assert.equal(wished(['Два без HUD']).score, 60);
// Saving the form without a change is no wish.
const same = lead(view(base, { ledger: [edit(id, { score: 20, relationshipStatus: 'соседка', hud: 20 }, 1)] }));
assert.deepEqual([same.score, !!same.hudWish, !!same.hudStatusWish], [20, false, false]);
// A later pencil in the HUD wins over an earlier one in MAWS: the later hand is right.
const pencil = say('Раз' + hud(35, 'соседка'));
assert.equal(lead(view(pencil, { ledger: [edit(id, { score: 60, hud: 20 }, 1)] })).score, 35);
// The number was set before the HUD wrote anything about this person: the first block does not wipe it out.
const early = (value, ...posts) => { const chat = say('Раз', ...posts); return lead(view(chat, { ledger: [edit(id, value, 1)] })); };
const was = { score: 0, relationshipStatus: 'Знакомство' };
assert.deepEqual([early({ score: -15, relationshipStatus: 'поссорились', was }, 'Два' + hud(60, 'подруга'))].map(p => [p.score, p.relationshipStatus, p.hudScore, p.hudWish])[0], [-15, 'поссорились', 60, true]);
assert.equal(early({ score: -15 }, 'Два' + hud(60)).score, -15, 'an edit saved by an older version');
assert.deepEqual([early({ score: 0, relationshipStatus: 'Знакомство', note: 'только заметка', was }, 'Два' + hud(60, 'подруга'))].map(p => [p.score, p.relationshipStatus, !!p.hudWish])[0], [60, 'подруга', false]);
// The same with a HUD that came later into the very post the edit belongs to.
const inPost = value => lead(view(say('Раз' + hud(60, 'подруга')), { ledger: [edit(id, value, 1)] }));
assert.deepEqual([inPost({ score: 0, relationshipStatus: 'Знакомство', was }).score, inPost({ score: 0, relationshipStatus: 'Знакомство', was }).relationshipStatus], [60, 'подруга']);
assert.deepEqual([inPost({ score: -15, relationshipStatus: 'Знакомство', was }).score, inPost({ score: -15, relationshipStatus: 'Знакомство', was }).relationshipStatus], [-15, 'подруга']);
assert.equal(!!view(say('Раз'), { hudRelations: false, ledger: [edit(id, { score: 9, was }, 1)] }).people[0].hudWish, false);

// The HUD marks what the player set in it by hand: such a number is final, even on the way to the wish.
const byHand = A.hudNotes({ chatMetadata: { tavernosHudTrust: { пары: [], ручные: [{ кто: 'Лея', к: 'Игрок', i: 3, v: 45 }] } } });
const penned = lead(view([...base, ...say('Два' + hud(45, 'соседка'))], { hudNotes: byHand, ledger: [edit(id, { score: 60, hud: 20 }, 1)] }));
assert.deepEqual([penned.score, !!penned.hudWish], [45, false]);
const samePost = A.hudNotes({ chatMetadata: { tavernosHudTrust: { пары: [], ручные: [{ кто: 'Лея', к: 'Игрок', i: 1, v: 35 }] } } });
assert.equal(lead(view(pencil, { hudNotes: samePost, ledger: [edit(id, { score: 60, hud: 20 }, 1)] })).score, 35, 'the pencil came after the edit in MAWS');
assert.equal(lead(view(pencil, { hudNotes: samePost, ledger: [edit(id, { score: 60, hud: 35 }, 1)] })).score, 60, 'the edit in MAWS came after the pencil');
// A status of the player stays until the HUD writes something new.
const status = rest => lead(view([...base, ...say(...rest)], { ledger: [edit(id, { score: 20, relationshipStatus: 'тайная союзница', hud: 20 }, 1)] })).relationshipStatus;
assert.equal(status([]), 'тайная союзница');
assert.equal(status(['Два' + hud(20, 'соседка')]), 'тайная союзница');
assert.equal(status(['Два' + hud(20, 'соседка'), 'Три' + hud(20, 'соседка'), 'Четыре' + hud(20, 'соседка'), 'Пять' + hud(20, 'подруга')]), 'подруга');

// ── A person added later takes what the HUD already says ──
const onisim = { N: 'Онисим', Tr: 'Игрок: -12', Rl: 'Игрок: смотритель, ворчит' };
const crowd = say('Раз' + hud(20, 'соседка', [onisim]), 'Два без блока');
const born = value => view(crowd, { ledger: [{ kind: 'npcManualCreate', person: 'ONISIM', value: { name: 'Онисим', role: 'NPC', score: 0, relationshipStatus: 'Знакомство', ...value }, anchor: anchorOf(3), serial: 1 }] }).npcs.find(p => p.name === 'Онисим');
assert.deepEqual([born({}).score, born({}).relationshipStatus], [-12, 'смотритель, ворчит']);
assert.deepEqual([born({ score: 40 }).score, born({ score: 40 }).hudScore], [40, -12], 'a number typed while adding is kept');

// ── What the HUD has really shown, from its own notes of the chat ──
const notes = more => A.hudNotes({ chatMetadata: { tavernosHudTrust: { пары: [{ кто: 'Лея', к: 'Игрок', шаги: [{ i: 1, v: 24, с: 40 }], ...more }] } } });
assert.equal(lead(view(say('Раз' + hud(40)), { hudNotes: notes() })).score, 24, 'the card shows 24 and so does MAWS');
assert.equal(lead(view(say('Раз' + hud(41)), { hudNotes: notes() })).score, 41, 'the note is about another number');
assert.equal(lead(view(say('Раз' + hud(40)), { hudNotes: notes({ замок: { v: 10, с: 0 } }) })).score, 10);
assert.equal(lead(view(say('Раз [HUD_OFF:abcd1234] итог [/HUD_OFF]'), { hudNotes: notes() })).score, 24, 'the block was moved out of the chat');
for (const junk of [undefined, null, {}, { chatMetadata: null }, { chatMetadata: { tavernosHudTrust: 5 } }, { chatMetadata: { tavernosHudTrust: { пары: [null, 5], ручные: 'x' } } }]) assert.equal(A.hudNotes(junk), null);
view(say('Раз' + hud(40)), { hudNotes: A.hudNotes({ chatMetadata: { tavernosHudTrust: { пары: [{}, { кто: 5 }, { кто: 'Лея', к: 'Игрок', шаги: 'x', журнал: [null, 5, []] }] } } }) });

// ── The model is not asked for the same thing twice ──
const prompt = (chat, extra) => A.currentFocusPrompt(view(chat, extra), chat, []);
const met = say('Лея ждала.' + hud(20, 'соседка'));
assert.ok(prompt(met, { hudRelations: false }).includes('MAWS_SOCIAL') || !lead(view(met)).met, 'without the HUD the mark is asked for');
assert.ok(!prompt(met).includes('MAWS_SOCIAL'));
const corrected = prompt(met, { ledger: [edit(id, { score: 60, hud: 20 }, 1)] });
assert.ok(lead(view(met)).met);
assert.match(corrected, /CORRECTED BY THE PLAYER/); assert.ok(corrected.includes('is 60 (the HUD still says 20)'));
assert.ok(corrected.includes('If it does not, add no block'), 'a reply without a HUD must not grow one');
assert.ok(!prompt(met).includes('CORRECTED BY THE PLAYER'));
const later = n => prompt([...met, ...say(...Array.from({ length: n }, (_, i) => 'тихо ' + i))], { ledger: [edit(id, { score: 60, hud: 20 }, 1)] }).includes('CORRECTED BY THE PLAYER');
assert.deepEqual([later(4), later(10), later(11)], [true, true, false], 'the next HUD may come only after several replies');
const quiet = [...met, ...say('а', 'б', 'в')];
assert.equal(view(quiet).hudRelations, false, 'three replies without a HUD: MAWS counts by itself again');
assert.equal(lead(view(quiet)).score, 20, 'from the last number of the HUD');

// A HUD once in several replies: MAWS waits for it as long as it took the last time.
const rare = n => ['Раз' + hud(20), ...Array.from({ length: n - 1 }, (_, i) => 'тихо ' + i), 'Снова' + hud(25)];
assert.equal(view(say(...rare(5), 'а', 'б', 'в', 'г', 'д')).hudRelations, true);
assert.equal(view(say(...rare(5), 'а', 'б', 'в', 'г', 'д', 'е')).hudRelations, false, 'it did not come');
assert.equal(view(say(...rare(1), 'а', 'б', 'в')).hudRelations, false);
assert.equal(view(say(...rare(40), ...'абвгдежзийк')).hudRelations, false, 'never longer than ten replies');

// ── The HUD written by a request of its own ──
const task = '<hud_instructions>\n## TASK\n "Rl": "[relationships]",\n "Tr": "[trust]",\n</hud_instructions>\nfacts';
const ask = (messages, more = {}) => JSON.stringify({ model: 'm', messages, ...more });
const wish = () => '«Лея»: trust is 60';
const sent = JSON.parse(A.hudRequestBody(ask([{ role: 'assistant', content: 'Лея ждала.' }, { role: 'user', content: task }], { stream: true }), wish));
assert.match(sent.messages[1].content, /<\/hud_instructions>\nCORRECTED BY THE PLAYER.*«Лея»: trust is 60\.\nfacts$/);
assert.deepEqual([sent.messages[0].content, sent.model, sent.stream], ['Лея ждала.', 'm', true]);
// The head of the task is kept apart for the cache of the provider: it must stay the same from reply to reply.
const head = task.replace('\nfacts', ''), tail = '<hud_turn>\n## NOW\n</hud_turn>\nfacts';
const cached = JSON.parse(A.hudRequestBody(ask([{ role: 'system', content: head }, { role: 'assistant', content: 'Лея ждала.' }, { role: 'user', content: tail }]), wish));
assert.equal(cached.messages[0].content, head); assert.ok(cached.messages[2].content.includes('</hud_turn>\nCORRECTED'));
assert.ok(JSON.parse(A.hudRequestBody(JSON.stringify({ prompt: '### Лея ждала.\n' + task }), wish)).prompt.includes('CORRECTED'), 'text completion');
assert.ok(JSON.parse(A.hudRequestBody(ask([{ role: 'user', content: [{ type: 'text', text: task }] }]), wish)).messages[0].content[0].text.includes('CORRECTED'));
// Everything else leaves as it was, letter for letter.
for (const body of [undefined, null, '', '{', ask([{ role: 'user', content: 'Привет' }]), ask([{ role: 'user', content: '<hud_instructions> phone "Msg": "[text]" </hud_instructions>' }]),
  ask([{ role: 'user', content: task.replace('</hud_instructions>', '') }]), ask([{ role: 'system', content: 'CORRECTED BY THE PLAYER.' }, { role: 'user', content: task }]), '<hud_instructions> \\"Tr\\": \\"['])
  assert.equal(A.hudRequestBody(body, wish), body);
assert.equal(A.hudRequestBody(ask([{ role: 'user', content: task }]), () => ''), ask([{ role: 'user', content: task }]), 'nothing was corrected');
// Which reply it is for: the button works on old ones too.
const many = say('Лея ждала.' + hud(20), 'Да.', 'Лея ушла.\n\nДа.' + hud(30));
assert.equal(A.hudRequestTarget(many, 'Дальше\nЛея ждала.\n'), 1);
assert.equal(A.hudRequestTarget(many, 'Лея ждала.\nДальше\nДа.'), 3);
assert.equal(A.hudRequestTarget(many, 'Лея ждала.\nДа.\nДальше\nЛея ушла. Да.\n### Task:\n'), 5);
assert.equal(A.hudRequestTarget(many, 'Совсем другой чат'), -1);
assert.equal(A.hudRequestTarget([], 'x'), -1);
// Number and status, only what differs from the HUD.
const wishesOf = (value, posts = []) => A.hudWishes(view([...met, ...say(...posts)], { ledger: [edit(id, { hud: 20, ...value }, 1)] }));
assert.equal(wishesOf({ score: 60 }), '«Лея»: trust towards Игрок is 60 (the HUD still says 20)');
assert.equal(wishesOf({ score: 20, relationshipStatus: 'лучшая подруга' }), '«Лея»: relationship with Игрок is «лучшая подруга»');
assert.equal(wishesOf({ score: 20, relationshipStatus: 'соседка' }), '');
assert.equal(A.hudWishes(view(say('Раз'), { ledger: [edit(id, { score: -15, was }, 1)] })), '«Лея»: trust towards Игрок is -15', 'for the very first HUD of the chat');
assert.equal(A.hudWishes(view(say('Раз'))), '');
assert.equal(wishesOf({ score: 60, relationshipStatus: 'лучшая подруга' }, ['Два' + hud(60, 'лучшая подруга, тепло')]), '', 'the HUD has taken it over');
assert.ok(wishesOf({ score: 60 }, ['а', 'б', 'в', 'г']).includes('60'), 'the button is pressed long after the last HUD');

// ── A saved old post follows an edit of its own HUD, and only that ──
const old = say('Раз' + hud(20, 'соседка'), 'Два' + hud(30, 'подруга'));
const kept = (score, more = {}) => ({ sig: '0:stable', questStartedAt: {}, ...more, data: { scene: {}, deltas: {}, npcs: [], people: [{ ...plain(lead(view(old.slice(0, 2)))), score, relationshipStatus: 'как было', hudWish: true, note: 'своя заметка' }] } });
const follow = (record, extra = {}) => {
  const st = state({ timeline: { 1: record }, ...extra }), before = JSON.stringify(record);
  A.followHud({ chat: old, chatMetadata: {}, characterId: 0, getCurrentChatId: () => 'проба' }, st);
  assert.equal(JSON.stringify(record), before, 'the saved record itself is not changed in place');
  return st.timeline[1].data.people[0];
};
const fresh = follow(kept(5, { hudSig: '|before' }));
assert.deepEqual([fresh.score, fresh.relationshipStatus, 'hudWish' in fresh, fresh.note], [20, 'соседка', false, 'своя заметка']);
assert.equal(follow(kept(5, { hudSig: '|before' }), { hudRelations: false }).score, 5);
assert.equal(follow(kept(5, { hudSig: '|before' }), { hudScene: false }).score, 20, 'the two switches do not depend on each other');
assert.equal(follow(kept(5)).score, 5, 'a post saved by an older version stays as it was');

// ── A long sentence is cut at a comma ──
assert.equal(A.hudStatus('  друг \n детства '), 'друг детства');
assert.equal(A.hudStatus('подруга детства, тепло, ' + 'но настороже после ссоры '.repeat(4)), 'подруга детства, тепло');
assert.ok(A.hudStatus('слово '.repeat(40)).length <= 64 && !/\s$/.test(A.hudStatus('слово '.repeat(40))));
assert.equal(A.hudStatus(null), '');

// The reply is found whatever its old block looks like, and a short reply is not taken for the end of a long one.
{
 const block = '[HUD]\n{"cs":[{"N":"Лея","Tr":"[Игрок: 20]"}]}\n[/HUD]', chat = [
  { is_user: false, mes: 'Она вздохнула и ответила: да.' },
  { is_user: true, mes: 'Хорошо' },
  { is_user: false, mes: 'да.' },
  { is_user: false, mes: 'В середине строки ' + block },
  { is_user: false, mes: 'Оборванный блок\n[HUD]\n{"cs":[{"N":"Лея' },
  { is_user: false, mes: 'Со сводкой\n[HUD_SUMMARY]\nбыло\n[/HUD_SUMMARY]' }];
 const story = ['Она вздохнула и ответила: да.', 'Хорошо', 'да.', 'В середине строки', 'Оборванный блок', 'Со сводкой\n[HUD_SUMMARY]\nбыло\n[/HUD_SUMMARY]'];
 assert.deepEqual([1, 3, 4, 5, 6].map(n => A.hudRequestTarget(chat, story.slice(0, n).join('\n') + '\n')), [0, 2, 3, 4, 5]);
 assert.equal(A.hudRequestTarget(chat, 'Совсем другой чат'), -1);
}
console.log('hud relations ok');
