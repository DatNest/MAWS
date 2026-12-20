// Coloured speech: markers made from names, rules for the model, and only speech is coloured.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const engine = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(engine, env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = value => JSON.parse(JSON.stringify(value));
const bot = mes => ({ mes, name: 'Рассказчик' }), me = mes => ({ mes, is_user: true });

// Markers are readable and always valid.
for (const [name, id] of [['Катара', 'KATARA'], ['Лея Ветрова', 'LEYA_VETROVA'], ['Щука', 'SHCHUKA'], ['Zoë', 'ZOE'], ["О'Нил", 'ONIL'], ['Ю', 'YU'], ['Я', 'YA'], ['О', 'O_'], ['7-й страж', 'N_7_Y_STRAZH'], ['NPC', 'VOICE_NPC'], ['花', 'VOICE'], ['', 'VOICE']]) {
  assert.equal(A.markerFromName(name), id, name);
  assert.ok(A.validSpeakerMarker(A.markerFromName(name)), name);
}
assert.ok(A.markerFromName('Очень длинное имя с титулами и прозвищами').length <= 24);

// Speakers come from the cast and from the posts.
const marks = chat => [...A.speechMarksIn(chat).keys()];
assert.deepEqual(marks([
  bot('— [LEYA] **Привет,** — сказала она. [ONISIM] "Здравствуй."'), bot('⟦VERA⟧ **Да.** **[GLEB] Нет.** [ANNA] «Ага»'),
  bot('[HUD] **Место** [OOC] "x" [SCENE_BREAK|утро|дом] [LOGS] и текст, [NPC] **Эй!** ⟦MAWS_MEM:x⟧'), me('[ADA] **Не я.**'),
]), ['LEYA', 'ONISIM', 'VERA', 'GLEB', 'ANNA']);
assert.deepEqual(marks([{ ...bot('[LEYA] **Привет.**'), is_system: true }]), ['LEYA'], 'hidden old posts keep their speakers');

let styles = A.syncSpeakers([], { people: [{ name: 'Лея' }, { name: 'Ада' }, { name: 'незнакомец' }], found: ['ONISIM', 'ADA'], player: 'Ада' });
assert.deepEqual(plain(styles.map(x => [x.id, x.name])), [['LEYA', 'Лея'], ['ONISIM', 'Onisim']], 'the player and nameless people get no marker');
assert.notEqual(styles[0].color, styles[1].color);
assert.equal(A.syncSpeakers(styles, { people: [{ name: 'Лея' }], found: ['ONISIM'] }), null, 'nothing new, nothing to save');
const named = A.syncSpeakers(styles, { people: [{ name: 'Лея' }, { name: 'Онисим' }], found: ['ONISIM'] });
assert.deepEqual(plain(named.map(x => x.name)), ['Лея', 'Онисим'], 'a card gives the name, the marker and the colour stay');
assert.equal(named[1].color, styles[1].color);
const full = A.syncSpeakers(named, { people: [{ name: 'Лея Ветрова' }, { name: 'Онисим' }], found: ['LEYA', 'ONISIM'] });
assert.deepEqual(plain(full.map(x => x.id)), ['LEYA', 'ONISIM'], 'a longer name is the same person');
assert.deepEqual(plain(A.syncSpeakers(named, { people: [{ name: 'Лея' }], found: [] }).map(x => x.id)), ['LEYA'], 'a deleted post takes its new speaker away');
const touched = named.map(({ auto, ...x }) => x);
assert.equal(A.syncSpeakers(touched, { people: [], found: [] }), null, 'what the player has edited stays');
assert.equal(A.syncSpeakers([], { found: ['LEYA'], ignored: ['LEYA'] }), null, 'a removed speaker does not come back');
const old = A.syncSpeakers([{ id: 'CUSTOM_1ABC', name: 'Лея', color: '#112233' }], { found: ['CUSTOM_1ABC'] });
assert.deepEqual(plain(old), [{ id: 'LEYA', name: 'Лея', color: '#112233', aliases: ['CUSTOM_1ABC'] }], 'serial numbers turn into names');
const twins = A.syncSpeakers([], { people: [{ name: 'Анна Грей' }, { name: 'Анна-Грей' }, { name: 'Анна Белова' }] });
assert.deepEqual(plain(twins.map(x => x.id)), ['ANNA_GREY', 'ANNA_BELOVA']);
assert.equal(A.speakerOf(twins, 'ANNA'), null, 'two Annas: [ANNA] is nobody');
assert.equal(A.speakerOf(twins.slice(0, 1), 'ANNA').id, 'ANNA_GREY');
assert.equal(A.speakerOf(styles, 'Лея').id, 'LEYA');
const crowd = A.syncSpeakers([], { found: Array.from({ length: 200 }, (_, i) => 'P' + i) });
assert.equal(crowd.length, 90);

// Colours differ from each other, the chosen ones are never changed.
const many = A.syncSpeakers([], { people: Array.from({ length: 24 }, (_, i) => ({ name: 'Герой ' + i })) });
assert.equal(new Set(many.map(x => x.color)).size, 24);
for (let i = 0; i < 12; i++) for (let j = 0; j < i; j++) assert.ok(A.colorDistance(many[i].color, many[j].color) > 45, many[i].color + ' ' + many[j].color);
const hand = { id: 'LEYA', name: 'Лея', color: '#123456' }, mixed = [hand, ...many.slice(0, 5)];
const again = A.recolorSpeakers(mixed, 7);
assert.deepEqual(plain(again[0]), hand);
assert.notDeepEqual(plain(again.slice(1).map(x => x.color)), plain(mixed.slice(1).map(x => x.color)));
for (const color of A.SPEECH_COLORS) {
  assert.equal(A.readableSpeechColor(color, false), color);
  assert.ok(1.05 / (A.luminance(A.readableSpeechColor(color, true)) + 0.05) >= 4.5, 'readable on white ' + color);
}

// Renaming: the older posts still find their speaker.
const renamed = A.renameSpeaker(named, 'LEYA', '[leyla]');
assert.deepEqual([renamed[0].id, plain(renamed[0].aliases)], ['LEYLA', ['LEYA']]);
assert.equal(A.speakerOf(renamed, 'LEYA').id, 'LEYLA');
assert.equal(A.syncSpeakers(renamed, { people: [{ name: 'Лея' }, { name: 'Онисим' }], found: ['LEYA', 'LEYLA', 'ONISIM'] }), null);
assert.deepEqual(plain(A.renameSpeaker(renamed, 'LEYLA', 'LEYA')[0].aliases), ['LEYLA']);
assert.equal(A.renameSpeaker(named, 'LEYA', 'ONISIM').length, 1, 'one person under two markers');
for (const bad of ['Лея', 'A', 'NPC', 'MAWS_X', 'A B', '']) assert.throws(() => A.renameSpeaker(named, 'LEYA', bad), /латинскими/);

// Saved state: broken records disappear, the old colour of [NPC] moves to the common voice.
const state = A.normalize({ version: A.defaultState().version, speakerStyles: [{ id: 'NPC', name: 'NPC', color: '#abcdef' }, { id: 'LEYA', name: 'Лея', color: '#112233', auto: true, aliases: ['OLD', 5, 'bad'] }, null, { id: 'x' }], speakerIgnored: 'x' });
assert.deepEqual(plain(state.speakerStyles), [{ id: 'LEYA', name: 'Лея', color: '#112233', aliases: ['OLD'], auto: true }]);
assert.deepEqual(plain(state.speech), { mode: 'each', format: 'auto', sample: '', color: '#abcdef' });
assert.deepEqual(plain(state.speakerIgnored), []);
assert.deepEqual(plain(A.normalizeSpeech({ mode: 'off', format: 'toString', sample: 5, color: 'red' })), { mode: 'each', format: 'auto', sample: '', color: '' }, 'speech is never switched off');

// The way dialogue is written: looked up in the chat or chosen by hand.
assert.equal(A.guessSpeechFormat([]), 'dash');
assert.equal(A.guessSpeechFormat([bot('— Привет, — сказала она.\nОн читал «Чайку».')]), 'dash');
assert.equal(A.guessSpeechFormat([bot('"Привет", — сказала она. "Как дела?"')]), 'quotes');
assert.equal(A.guessSpeechFormat([bot('«Привет», — сказала она. «Как дела?»')]), 'angle');
assert.equal(A.guessSpeechFormat([bot('«Привет»'), me('"a b" "c d" "e f"')]), 'angle', 'the player may write differently');
assert.ok(A.speechSampleParts('[МАРКЕР] **Речь**, — текст'));
assert.ok(A.speechSampleParts('[маркер] „x“ [МАРКЕР] "Речь"') === null, 'every marker needs a spoken fragment');
for (const bad of ['', 'текст', '[МАРКЕР] Речь', '[МАРКЕР] *Речь*']) assert.equal(A.speechSampleParts(bad), null, bad);
const own = A.normalizeSpeech({ format: 'own', sample: '* [МАРКЕР] **Речь!** *' });
assert.equal(A.speechFormat(own, []).sample, '* [МАРКЕР] **Речь!** *');
assert.equal(A.speechFormat({ ...own, sample: 'сломан' }, []).id, 'dash');

// What the model receives. The marker stands again after the author's words.
const ask = (speech, list = named, chat = []) => A.speechPrompt({ promptOverrides: {}, speech: A.normalizeSpeech(speech), speakerStyles: list }, chat);
const text = ask({});
assert.ok(text.includes('— [MARKER] **Dialogue,** — narration. — [MARKER] **More dialogue!**'));
assert.ok(text.includes('[LEYA] — Лея; [ONISIM] — Онисим.'));
assert.match(text, /put the marker again/);
assert.ok(ask({ format: 'angle' }).includes('[MARKER] «Dialogue», — narration. [MARKER] «More dialogue!»'));
const single = ask({ mode: 'one' });
assert.ok(single.includes('— [NPC] **Dialogue,** — narration. — [NPC] **More dialogue!**') && !single.includes('LEYA'));
assert.equal(A.speechPrompt({ promptOverrides: { 'scene.speech': '' }, speakerStyles: named }, []), '', 'an emptied prompt sends nothing');
const long = ask({}, crowd, [bot('[P88] **Я.**')]);
assert.ok(long.includes('[P88]') && (long.match(/\] — P/g) || []).length === 40, 'a long list is cut, the recent speakers stay');
assert.ok(text.length < 1200, 'the rules are short: ' + text.length);

// Reading a lorebook entry.
const table = A.parseSpeakerTable('ДОПУСТИМЫЕ МАРКЕРЫ\nLEYA = Лея Ветрова\nNPC = Other NPC\n- ONISIM = Онисим\n\nПАЛИТРА\n[LEYA] → #A0D4CD\n[NPC] -> #c5cbd6\n[GLEB]: #E7C18E\nFORMAT — просто текст\nMAWS_X = нет');
assert.deepEqual(plain(table.map(x => [x.id, x.name, x.color])), [['LEYA', 'Лея Ветрова', '#a0d4cd'], ['NPC', 'Other NPC', '#c5cbd6'], ['ONISIM', 'Онисим', ''], ['GLEB', 'Gleb', '#e7c18e']]);
const taken = A.importSpeakers(named, table);
assert.equal(taken.voice, '#c5cbd6');
assert.deepEqual(plain(taken.styles.map(x => [x.id, x.name, !!x.auto])), [['LEYA', 'Лея', false], ['ONISIM', 'Онисим', false], ['GLEB', 'Gleb', false]]);
assert.equal(taken.styles[0].color, '#a0d4cd');
assert.equal(A.importSpeakers([{ id: 'LEYA_VETROVA', name: 'Лея Ветрова', color: '#111111' }], table).styles[0].id, 'LEYA', 'the marker of the book replaces ours');

// A tiny copy of the page: paragraphs, bold text and quotes the way SillyTavern draws them.
function page(raw) {
  const make = (tagName, parent) => ({ nodeType: 1, tagName, parent, childNodes: [], dataset: {}, classList: { add() {} }, matches: selector => selector.split(',').includes(tagName.toLowerCase()), get textContent() { return this.childNodes.map(x => x.nodeType === 3 ? x.nodeValue : x.textContent).join(''); }, get nextSibling() { return after(this); } });
  const after = node => node.parent.childNodes[node.parent.childNodes.indexOf(node) + 1] || null;
  const html = raw.replace(/(«.*?»|".*?")/g, '<q>$1</q>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>').replace(/`(.+?)`/g, '<code>$1</code>').split('\n\n').map(x => '<p>' + x.replace(/\n/g, '<br>') + '</p>').join('');
  const root = make('DIV', null);let at = root;
  for (const [piece, close, name] of html.matchAll(/<(\/?)([a-z]+)>|[^<]+/g)) {
    if (!name) { const node = { nodeType: 3, nodeValue: piece, parent: at, get nextSibling() { return after(this); } }; at.childNodes.push(node); } else if (close) at = at.parent;
    else { const node = make(name.toUpperCase(), at); at.childNodes.push(node); if (name !== 'br') at = node; }
  }
  return root;
}
const view = node => node.nodeType === 3 ? node.nodeValue : node.tagName === 'BR' ? '/' : (inner => node.dataset.mwSpeaker ? '{' + node.dataset.mwSpeaker + ':' + inner + '}' : node.tagName === 'STRONG' ? '<' + inner + '>' : inner)(node.childNodes.map(view).join(''));
const draw = (raw, list = named) => { const root = page(raw); A.markSpeech(root, list); const once = view(root); A.markSpeech(root, list); assert.equal(view(root), once, 'a second pass changes nothing'); return once.trim(); };
for (const [raw, expected, why] of [
  ['— [LEYA] **Диалог,** — текст. — [LEYA] **Снова диалог!**', '— {LEYA:Диалог,} — текст. — {LEYA:Снова диалог!}', 'the format the author asked for'],
  ['— [LEYA] **Диалог,** — текст. — **Снова диалог!**', '— {LEYA:Диалог,} — текст. — {LEYA:Снова диалог!}', 'the second marker was forgotten'],
  ['— [LEYA] **Диалог,** — **очень** тихо сказала она.', '— {LEYA:Диалог,} — <очень> тихо сказала она.', 'bold in the words of the author'],
  ['— [LEYA] **Да.** Он увидел **дверь**. **Нет.**', '— {LEYA:Да.} Он увидел <дверь>. <Нет.>', 'bold narration'],
  ['[LEYA] "Диалог", — текст. [LEYA] "Снова!"', '{LEYA:"Диалог"}, — текст. {LEYA:"Снова!"}', 'quotes'],
  ['[LEYA] «Диалог», — сказала она про «Чайку». «Снова!»', '{LEYA:«Диалог»}, — сказала она про «Чайку». {LEYA:«Снова!»}', 'a title in quotes is not speech'],
  ['— [LEYA] **«Да»** и «нет»', '— {LEYA:«Да»} и «нет»', 'bold quotes'],
  ['[LEYA] "**Да**"', '{LEYA:"<Да>"}', 'quoted bold'],
  ['**[LEYA] Да**', '{LEYA:Да}', 'the marker inside bold text'],
  ['"[LEYA] Да"', '{LEYA:"Да"}', 'the marker inside quotes'],
  ['— [LEYA] **Да.**\n— **Нет.**', '— {LEYA:Да.}/— <Нет.>', 'the next line may be another speaker'],
  ['— [LEYA] **Да.**\n\n— **Нет.**', '— {LEYA:Да.}— <Нет.>', 'the next paragraph too'],
  ['— [LEYA] **Раз.** — [ONISIM] **Два.** — **Три.**', '— {LEYA:Раз.} — {ONISIM:Два.} — {ONISIM:Три.}', 'two speakers in one line'],
  ['[LEYA] Она молча кивнула.', 'Она молча кивнула.', 'no speech: the marker goes, nothing is coloured'],
  ['— [LEYA] Она кивнула. — **Да.**', '— Она кивнула. — {LEYA:Да.}', 'the marker stands too early'],
  ['— [Лея] **Да.**', '— {LEYA:Да.}', 'the name instead of the marker'],
  ['— [GLEB] **Да.** — [GLEB] текст', '— {GLEB:Да.} — [GLEB] текст', 'an unknown marker is hidden only at speech'],
  ['[HUD] **Место:** дом [OOC] "привет" [1] **раз**', '[HUD] <Место:> дом [OOC] "привет" [1] <раз>', 'foreign brackets stay'],
  ['[USER] **Я.** [NPC] **Эй!**', '{NPC:Я.} {NPC:Эй!}', 'the player and the crowd'],
  ['`[LEYA] **x**` [LEYA] **Да**', '[LEYA] **x** {LEYA:Да}', 'code is not touched'],
  ['*— [LEYA] **Да,** — текст*', '— {LEYA:Да,} — текст', 'inside italics'],
  ['Слово[LEYA] **Да**', 'Слово {LEYA:Да}', 'the space is kept'],
  ['**[TROPHY]** Меч и щит', '<[TROPHY]> Меч и щит', 'a heading in brackets stays on the screen'],
  ['"[ERROR]"', '"[ERROR]"', 'a quoted bracket stays'],
  ['**[LEYA]** **Привет,** — сказала она.', '<> {LEYA:Привет,} — сказала она.', 'a bold marker before bold speech'],
  ['**[GLEB]** "Привет"', '<> {GLEB:"Привет"}', 'a bold marker before quotes'],
  ['[Лея] доверие: 40', '[Лея] доверие: 40', 'a name in brackets is a part of the text'],
  ['[LEYA]: **Да.**', '{LEYA:Да.}', 'a colon after the marker'],
  ['**[GLEB]**: **Да.**', '<>: {GLEB:Да.}', 'a colon after a bold marker'],
  ['[GLEB]: "Да"', '{GLEB:"Да"}', 'a colon after a new marker'],
  ['Счёт [ALPHA] **100**', 'Счёт [ALPHA] <100>', 'a number is not speech'],
  ['[LEYA] Она открыла записку: **Не входить.**', 'Она открыла записку: <Не входить.>', 'an inscription after a colon'],
  ['— [LEYA] **Да.** На стене висела табличка — **«Не входить!»**', '— {LEYA:Да.} На стене висела табличка — <«Не входить!»>', 'an inscription after a dash'],
  ['— [LEYA] **Да,** — и добавила: **Нет.**', '— {LEYA:Да,} — и добавила: {LEYA:Нет.}', 'the speaker goes on after a colon'],
]) assert.equal(draw(raw.replace(/`(.+?)`/, (_, x) => '`' + x.replace(/\*/g, '∗') + '`')).replace(/∗/g, '*'), expected, why);
const voices = { styles: named, speech: A.normalizeSpeech({}), light: false };
assert.equal(A.voiceColor(voices, 'LEYA'), named[0].color);
assert.equal(A.voiceColor(voices, 'GLEB'), A.SPEECH_VOICE_COLOR);
assert.equal(A.voiceColor({ ...voices, speech: A.normalizeSpeech({ mode: 'one', color: '#ffeedd' }) }, 'LEYA'), '#ffeedd');
assert.notEqual(A.voiceColor({ ...voices, light: true }, 'LEYA'), named[0].color);

// MAWS reads lorebooks for markers but never writes rules there.
assert.doesNotMatch(engine, /ДОПУСТИМЫЕ|CUSTOM_'\+|mawsInstallSpeechMarker/);
// Technical words are not people, and the old built-in markers keep their colours.
assert.deepEqual(marks([bot('[HP] **100** [QUEST] **Маяк** [MOOD] "ровно" [LEYA] **Привет.**')]), ['LEYA']);
assert.equal(A.markerFromName('Dream'), 'VOICE_DREAM');
const legacy = A.syncSpeakers([], { found: ['JON', 'KARA', 'NESS', 'LEYA'] });
assert.equal(legacy[0].color, '#98a785');
assert.equal(legacy[1].color, '#a99abf');
assert.notEqual(legacy[2].color, legacy[1].color, 'two speakers never share a colour');

assert.deepEqual(marks([
  bot('**Статус:** [BRAVE] и здоров'), bot('**[TROPHY]** Меч'), bot('[ALPHA] **100**'), bot('```\n[CODE_A] **Да**\n```'),
  bot('<div title="[CARD] **x**">текст</div>'), bot('**[GLEB]** **Да.** [ADA]: "Нет"'),
]), ['GLEB', 'ADA'], 'only voices become speakers');
assert.equal(A.guessSpeechFormat([bot('— Привет, — сказала она.\n<div class="card" style="color:red"><img src="a.png" alt="b"></div>\n```json\n{"a":"bb","c":"dd"}\n```')]), 'dash', 'tags and data are not dialogue');

// Names without Latin letters and very long names are still different people.
const east = A.syncSpeakers([], { people: ['花', '月', '지민'].map(name => ({ name })) });
assert.deepEqual(plain(east.map(x => [x.id, x.name])), [['VOICE', '花'], ['VOICE_B', '月'], ['VOICE_C', '지민']]);
assert.equal(A.syncSpeakers(east, { people: ['花', '月', '지민'].map(name => ({ name })) }), null);
assert.equal(A.speakerOf(east, '月').id, 'VOICE_B');
assert.equal(A.speakerOf(east, '月曜日'), null, 'a foreign bracket is nobody');
assert.equal(A.speakerOf(east, '...'), null);
assert.equal(A.syncSpeakers([], { people: [{ name: 'Командир северной стражи Глеб' }, { name: 'Командир северной стражи Онисим' }] }).length, 2);

// One person stays one person.
const picked = [{ id: 'LEYA', name: 'Лея', color: '#112233' }];
assert.equal(A.syncSpeakers(picked, { people: [{ name: 'Лея Ветрова' }], found: ['LEYA'] }), null, 'a colour chosen by hand is enough for the full name too');
assert.equal(A.syncSpeakers([{ id: 'ANNA', name: 'Анна Белова', color: '#112233' }], { people: [{ name: 'Анна Грей' }] }).length, 2, 'a namesake is another person');
const single1 = A.syncSpeakers([], { people: [{ name: 'Анна Грей' }], found: ['ANNA'] });
assert.deepEqual(plain(single1[0].aliases), ['ANNA']);
const both = A.syncSpeakers(single1, { people: [{ name: 'Анна Грей' }, { name: 'Анна Белова' }], found: ['ANNA'] });
assert.deepEqual([both.length, both[0].color, A.speakerOf(both, 'ANNA').name], [2, single1[0].color, 'Анна Грей'], 'old posts keep their colour');
assert.equal(A.syncSpeakers([], { people: [{ name: 'Катара' }], found: ['KAT'], ignored: ['KAT', '=катара', 'KATARA'] }), null, 'a removed speaker does not return under the full name');
assert.equal(A.syncSpeakers([], { people: [{ name: 'Лея Ветрова' }], ignored: ['LEYA'] }), null);
assert.equal(A.syncSpeakers([], { people: [{ name: 'Анна Грей' }], player: 'Анна' }).length, 1, 'the player has a namesake');
assert.equal(A.syncSpeakers([], { found: ['CUSTOM_1ABC'] }), null, 'a serial number is nobody');
assert.equal(A.importSpeakers([{ id: 'ANNA_GREY', name: 'Анна Грей', color: '#111111' }], A.parseSpeakerTable('ANNA = Анна\n[ANNA] → #a0d4cd')).styles.length, 1);
assert.deepEqual(plain(A.parseSpeakerTable('LEYA = Лея Ветрова → #A0D4CD\nHP = 100\nMANA = 50').map(x => [x.id, x.name, x.color])), [['LEYA', 'Лея Ветрова', '#a0d4cd']]);

assert.deepEqual(plain(A.syncSpeakers([], { people: [{ name: 'Лея' }], found: new Map([['GLEB', 3], ['ADA', 5]]).keys() }).map(x => x.id)), ['LEYA', 'GLEB', 'ADA'], 'the posts are read once, as in the real call');

// Whatever the story brings, the second look changes nothing and no marker is used twice.
let seed = 7;const pick = list => list[(seed = seed * 48271 % 2147483647) % list.length];
const pool = ['Анна', 'Анна Грей', 'Анна Белова', 'Лея', 'Лея Ветрова', 'Leya', '花', '月', 'Сон Ён', 'Старый Лис', 'Dream', 'Командир северной стражи Глеб', 'Командир северной стражи Онисим', '...', 'О'];
const ids = ['ANNA', 'LEYA', 'ANNA_GREY', 'VOICE', 'KAT', 'CUSTOM_1ABC', 'STARYY', 'VOICE_B', 'CONSTRUCTOR', 'OLD_ONE'];
for (let n = 0, state = []; n < 3000; n++) {
  if (n % 12 === 0) state = [];
  const input = { people: Array.from({ length: n % 5 }, () => ({ name: pick(pool) })), found: new Set(Array.from({ length: n % 4 }, () => pick(ids))), ignored: n % 3 ? [] : [pick(ids), '=' + A.speakerNameKey(pick(pool))], player: n % 4 ? '' : pick(pool) };
  if (state.length && n % 5 === 0) state = state.map((x, i) => i ? x : { id: x.id, name: x.name, color: x.color, ...(x.aliases ? { aliases: x.aliases } : {}) });
  const saved = list => A.normalize({ version: A.defaultState().version, speakerStyles: plain(list) }).speakerStyles;
  state = saved(A.syncSpeakers(state, input) || state);
  assert.equal(A.syncSpeakers(state, input), null, JSON.stringify([input.people, [...input.found], state]));
  const all = state.flatMap(x => [x.id, ...(x.aliases || [])]);
  assert.equal(new Set(all).size, all.length, all.join());
}

console.log('speech markers: passed');
