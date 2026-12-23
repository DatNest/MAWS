const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const engine = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(engine, env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = value => JSON.parse(JSON.stringify(value));
const chat = extra => ({ display: {}, requestOverrides: {}, promptOverrides: {}, theme: {}, auditorProfileId: '', romanceTracking: true, socialInfluence: 'moderate', sceneAuto: true, speech: A.normalizeSpeech(), episodeOffer: true, reading: A.normalizeReading(), sceneFormat: '', planCheck: true, hudScene: true, noteMemory: A.normalizeNoteMemory(), storyMemory: A.normalizeStoryMemory(), hudRelations: true, look: 'plain', ledger: [1], packs: { own: {} }, ...extra });
let writes = 0;
const tavern = settings => ({ extensionSettings: settings ? { [A.SHARED_KEY]: { version: 1, settings } } : {}, saveSettingsDebounced() { writes++; } });

// Nothing shared: a chat stays exactly as it was.
assert.equal(A.sharedSettings(tavern()), null);
assert.equal(A.sharedSettings({}), null);
assert.equal(A.sharedSettings(undefined), null);
const alone = chat({ theme: { panel: '#111111' } });
assert.equal(A.withSharedSettings(alone, null), alone);
assert.equal(alone.sharedFrom, undefined);

// Only settings are shared: never the story and never the premise of one roleplay.
const picked = plain(A.pickSettings(chat({ promptOverrides: { 'scene.premise': 'Маяк', 'scene.core': 'Моё' }, speakerStyles: [1], avatarOverrides: { A: 'x' }, questMemoryBook: 'Книга' })));
assert.deepEqual(picked.promptOverrides, { 'scene.core': 'Моё' });
for (const field of ['ledger', 'packs', 'speakerStyles', 'avatarOverrides', 'questMemoryBook', 'enabled']) assert.equal(field in picked, false, field);

// A chat shows the shared values and keeps its own ones underneath.
const c = tavern({ ...picked, theme: { panel: '#222222' }, display: { quests: false }, auditorProfileId: 'common' });
const mine = chat({ theme: { panel: '#111111' }, auditorProfileId: 'mine', promptOverrides: { 'scene.premise': 'Своя завязка', 'scene.time': 'Своё время' } });
const before = plain(mine);
const seen = A.withSharedSettings(plain(mine), A.sharedSettings(c));
assert.equal(seen.theme.panel, '#222222');
assert.equal(seen.auditorProfileId, 'common');
assert.deepEqual(plain(seen.promptOverrides), { 'scene.core': 'Моё', 'scene.premise': 'Своя завязка' });
assert.deepEqual(seen.ledger, [1]);

const save = state => { const { sharedFrom, ...saved } = state; A.keepSharedSettings(c, sharedFrom, saved); return plain(saved); };
assert.deepEqual(save(seen), before, 'saving the story does not touch the own settings');
assert.equal(writes, 0, 'nothing is written without a change');

// A change goes to everybody, the premise stays here.
const edited = A.withSharedSettings(plain(mine), A.sharedSettings(c));
edited.theme.panel = '#333333';
edited.promptOverrides = { ...edited.promptOverrides, 'scene.premise': 'Новая завязка' };
const kept = save(edited);
assert.equal(writes, 1);
assert.equal(kept.theme.panel, '#111111');
assert.equal(kept.promptOverrides['scene.premise'], 'Новая завязка');
assert.equal(kept.promptOverrides['scene.time'], 'Своё время');
assert.equal(A.sharedSettings(c).theme.panel, '#333333');
assert.equal('scene.premise' in A.sharedSettings(c).promptOverrides, false);

// A background task with an older copy does not undo a newer change.
const stale = A.withSharedSettings(plain(mine), A.sharedSettings(c));
const fresh = A.withSharedSettings(plain(mine), A.sharedSettings(c));
fresh.socialInfluence = 'soft'; save(fresh);
stale.ledger.push(2); save(stale);
assert.equal(A.sharedSettings(c).socialInfluence, 'soft');
stale.sceneAuto = false; save(stale);
assert.equal(A.sharedSettings(c).socialInfluence, 'soft', 'only the changed field is written');
assert.equal(A.sharedSettings(c).sceneAuto, false);

// A chat with its own settings ignores the shared ones; a removed field is removed everywhere.
assert.equal(A.withSharedSettings(chat({ ownSettings: true, theme: { panel: '#111111' } }), A.sharedSettings(c)).theme.panel, '#111111');
const html = A.withSharedSettings(plain(mine), A.sharedSettings(c)); html.sceneBreakHtml = '<hr>'; save(html);
assert.equal(A.sharedSettings(c).sceneBreakHtml, '<hr>');
const noHtml = A.withSharedSettings(plain(mine), A.sharedSettings(c)); delete noHtml.sceneBreakHtml; save(noHtml);
assert.equal(A.sharedSettings(c).sceneBreakHtml, undefined);

// Broken data in SillyTavern's settings does not break a chat.
for (const broken of ['x', 5, [], { theme: null, display: 'x', promptOverrides: [], requestOverrides: 3, socialInfluence: 'zzz', sceneBreakHtml: 7, speech: 'x' }]) {
  const value = A.sharedSettings(tavern(broken));
  if (value) { assert.equal(value.socialInfluence, 'moderate'); assert.deepEqual(plain(value.promptOverrides), {}); assert.equal(value.sceneBreakHtml, undefined); assert.equal(value.speech.mode, 'each'); }
  A.withSharedSettings(chat(), value);
}
assert.equal(A.hasOwnSettings(A.pickSettings(chat())), false);
assert.equal(A.hasOwnSettings(A.pickSettings(mine)), true);

// Thoughts: a kaomoji before the text, and every older way of writing them.
const thought = payload => { const [tag] = A.parsedTags('⟦MAWS_THOUGHT:LEYA|SCENE|' + payload + '⟧'); return tag && [tag.face, tag.text]; };
assert.deepEqual(thought('(；￣ω￣)|Опять я крайний, ну конечно.'), ['(；￣ω￣)', 'Опять я крайний, ну конечно.']);
assert.deepEqual(thought('Опять я крайний, ну конечно.|(¬_¬)'), ['(¬_¬)', 'Опять я крайний, ну конечно.']);
assert.deepEqual(thought('Опять я крайний, ну конечно.'), ['', 'Опять я крайний, ну конечно.']);
for (const word of ['каомодзи', 'kaomoji']) assert.deepEqual(thought(word + '|Опять я крайний, ну конечно.'), ['', 'Опять я крайний, ну конечно.']);
assert.deepEqual(thought('Сказать ему|или нет, вот вопрос.'), ['', 'Сказать ему|или нет, вот вопрос.']);
assert.equal(thought('(¬_¬)|ну'), undefined, 'a thought without text is not shown');
for (const face of ['(╥﹏╥)', '¯\\_(ツ)_/¯', '(>_<)', '(UwU)', 'ʕ•ᴥ•ʔ', '(；´Д｀)', '٩(◕‿◕)۶', '(｡•́︿•̀｡)', '(>д<)']) assert.ok(A.isKaomoji(face), face);
for (const text of ['', 'х', 'грусть', 'радость!', 'Ну и ладно (¬_¬)', '12:40', 'ок.', 'sadness', 'Да…']) assert.ok(!A.isKaomoji(text), text);
assert.match(A.PROMPT_FIELDS['scene.thoughts'].value, /MAWS_THOUGHT:ID\|SCENE\|kaomoji\|thought/);

// Avatar frame: the picture always covers the box and never leaves it.
const box = { w: 172, h: 208 };
for (const size of [{ w: 1000, h: 1500 }, { w: 1600, h: 900 }, { w: 64, h: 64 }, { w: 172, h: 208 }]) {
  const cover = A.avatarCover(box, size);
  assert.ok(cover.w >= box.w - 1e-6 && cover.h >= box.h - 1e-6);
  let frame = A.avatarFrame();
  for (let i = 0; i < 400; i++) {
    frame = i % 3 ? A.avatarMove(frame, box, size, Math.sin(i * 7) * 90, Math.cos(i * 5) * 90) : A.avatarZoomTo(frame, box, size, 1 + (i * 37 % 60) / 10);
    assert.ok(frame.x >= 0 && frame.x <= 1 && frame.y >= 0 && frame.y <= 1 && frame.z >= 1 && frame.z <= 5);
  }
  // The shown width always gets enough pixels, and the file never grows past the limit.
  const scale = A.avatarBakeScale(frame, box, size);
  assert.ok(scale > 0 && scale <= 1 && Math.max(size.w, size.h) * scale <= 640.001);
}
const wide = { w: 1600, h: 900 }, dragged = A.avatarMove({ x: .5, y: .5, z: 2 }, box, wide, -50, 0);
const left = frame => frame.x * (A.avatarCover(box, wide).w * frame.z - box.w);
assert.ok(Math.abs(left(dragged) - left({ x: .5, z: 2 }) - 50) < 1e-6, 'the picture follows the finger exactly');
const middle = frame => (left(frame) + box.w / 2) / frame.z;
const start = { x: .3, y: .4, z: 1.5 };
assert.ok(Math.abs(middle(A.avatarZoomTo(start, box, wide, 3)) - middle(start)) < 1e-6, 'zoom keeps the middle');
assert.deepEqual(plain(A.avatarFrame({ x: 'a', y: -4, z: 99 })), { x: .5, y: 0, z: 5 });
assert.equal(A.avatarFrameStyle({ x: .25, y: 1, z: 2 }), 'object-position:25% 100%;transform-origin:25% 100%;transform:scale(2)');
// Faces with the separator inside and the plainest ones.
for (const [raw, face, text] of [
  ['(ノ|ω|)ノ|Опять я.', '(ノ|ω|)ノ', 'Опять я.'], ['|･ω･)|Подгляжу.', '|･ω･)', 'Подгляжу.'],
  ['OwO|Ого.', 'OwO', 'Ого.'], [':3|Мяу.', ':3', 'Мяу.'], ['(・_・)|Да|нет', '(・_・)', 'Да|нет'],
  ['Да|нет', '', 'Да|нет'], ['В 10:30|потом', '', 'В 10:30|потом'],
]) assert.deepEqual(plain(A.thoughtParts(raw.split('|'))), { face, text }, raw);

// A backup holds the chat's own settings, not the shared ones shown on top of them.
{
  const mine = A.defaultState(); mine.theme = { panel: '#445566' };
  const common = A.defaultState(); common.theme = { panel: '#112233' };
  const seen = A.withSharedSettings(mine, A.pickSettings(common));
  assert.equal(seen.theme.panel, '#112233');
  assert.equal(A.ownState(seen).theme.panel, '#445566');
  assert.equal(seen.theme.panel, '#112233', 'the state in use is not touched');
}

console.log('shared settings, thoughts and avatars: passed');

// Colours of the SillyTavern theme: whatever the theme is, the panel stays readable.
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const themes = [
  ['dark', { layers: [[23, 23, 23, 1]], text: [220, 220, 210, 1], em: [145, 145, 145, 1], quote: [225, 138, 36, 1], underline: [188, 231, 207, 1], border: [0, 0, 0, .5] }],
  ['light', { layers: [[255, 255, 255, 1], [243, 246, 243, .8]], text: [80, 100, 80, 1], em: [160, 170, 160, 1], quote: [180, 200, 180, 1], underline: [200, 220, 210, 1], border: [220, 220, 220, .3] }],
  ['wallpaper only', { layers: [], text: [20, 20, 20, 1], em: null, quote: null, underline: null, border: null }],
  ['wallpaper, light text', { layers: [], text: [250, 250, 250, 1], em: null, quote: null, underline: null, border: null }],
  ['text as the background', { layers: [[120, 120, 120, 1]], text: [125, 125, 125, 1], em: [120, 120, 120, 1], quote: [120, 120, 120, 1], underline: [120, 120, 120, 1], border: [120, 120, 120, 1] }],
  ['acid', { layers: [[255, 0, 255, 1]], text: [0, 255, 0, 1], em: [255, 0, 0, 1], quote: [0, 0, 255, 1], underline: [255, 255, 0, 1], border: [0, 255, 255, 1] }],
];
for (const [name, colors] of themes) {
  const p = plain(A.tavernPalette(colors)), seen = (a, b) => A.contrastOf(rgb(p[a]), rgb(p[b]));
  for (const value of Object.values(p)) assert.match(value, /^#[0-9a-f]{6}$/, name);
  for (const [front, back, need] of [['text', 'panel', 6], ['text', 'scene', 5], ['text', 'tag', 5], ['text', 'button', 5], ['buttonText', 'button', 5], ['muted', 'panel', 4.4], ['accent', 'panel', 4.4], ['edge', 'panel', 1.6]])
    assert.ok(seen(front, back) >= need, name + ': ' + front + ' / ' + back + ' ' + seen(front, back).toFixed(2));
}
{
  // One light and one dark shade of text (groups 2 and 3), a frame and a surface.
  const keys = ['panel', 'edge', 'text', 'muted', 'accent', 'button', 'buttonText', 'tag', 'scene'];
  const bases = ['#242c35', '#586b78', '#e2e8eb', '#aebeca', '#d8bc87', '#354650', '#f0f5f8', '#536574', '#293743'].map(rgb);
  const tokens = [[2, 255, 255, 255, 1], [3, 150, 160, 170, 1], [1, 100, 120, 130, 1], [0, 20, 24, 30, 1], [0, 0, 0, 0, .3]];
  for (const [name, colors] of themes) {
    const p = plain(A.tavernPalette(colors)), shades = plain(A.paletteShades(tokens, bases, keys.map(key => rgb(p[key]))));
    assert.ok(shades.flat().every(x => x >= 0 && x <= 255), name);
    assert.ok(A.contrastOf(shades[0], rgb(p.panel)) >= 4.4, name + ' light shade of text');
    assert.ok(A.contrastOf(shades[1], rgb(p.panel)) >= 4.4, name + ' dark shade of text');
    assert.ok(A.contrastOf(shades[3], rgb(p.text)) >= 4.8, name + ' surface');
  }
}
{
  // The choice belongs to the chat and lies beside its own colours.
  const state = A.defaultState(); state.theme = { panel: '#445566', source: 'tavern' };
  const saved = plain(A.normalize(plain(state)));
  assert.deepEqual(saved.theme, { panel: '#445566', source: 'tavern' });
  assert.deepEqual(plain(A.withSharedSettings(state, null)).theme, { panel: '#445566', source: 'tavern' });
}
