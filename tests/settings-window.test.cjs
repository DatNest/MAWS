const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const engine = fs.readFileSync(path.join(root, 'engine.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const env = { window: { __MAWS_UNIVERSAL_TEST_ONLY__: true }, console };
vm.runInNewContext(engine, env, { filename: 'engine.js' });
const A = env.window.__MAWS_UNIVERSAL_API__;
const plain = value => JSON.parse(JSON.stringify(value));

// One prompt is edited at a time: the others must survive the save.
const saved = { 'planning.next': 'Мой текст арки.', 'service.skip': '' };
assert.deepEqual(plain(A.mergePromptOverrides(saved, { 'scene.core': 'Другая сцена.' })), { ...saved, 'scene.core': 'Другая сцена.' });
assert.deepEqual(plain(A.mergePromptOverrides(saved, { 'planning.next': A.PROMPT_FIELDS['planning.next'].value })), { 'service.skip': '' }, 'the original text is not stored');
assert.deepEqual(plain(A.mergePromptOverrides(saved, { 'planning.next': '' })), { 'planning.next': '', 'service.skip': '' }, 'an empty prompt stays switched off');
assert.deepEqual(plain(A.mergePromptOverrides(undefined, { 'scene.core': 'А\r\nБ' })), { 'scene.core': 'А\nБ' });
const multiline = Object.keys(A.PROMPT_FIELDS).find(id => A.PROMPT_FIELDS[id].value.includes('\n'));
if (multiline) assert.deepEqual(plain(A.mergePromptOverrides({}, { [multiline]: A.PROMPT_FIELDS[multiline].value.replace(/\n/g, '\r\n') })), {}, 'form line breaks are not a change');
assert.deepEqual(plain(A.mergePromptOverrides(saved, { unknown: 'x', toString: 'x' })), saved);
assert.equal(A.mergePromptOverrides(saved, { 'scene.core': 'я'.repeat(50000) })['scene.core'].length, 50000, 'a prompt of any length is saved');
assert.deepEqual(saved, { 'planning.next': 'Мой текст арки.', 'service.skip': '' }, 'the saved object is not changed in place');

// The same for the limits of one request.
const limits = { summary: { outputTokens: 900 }, skip: { temperature: 1 } };
assert.deepEqual(plain(A.mergeRequestOverrides(limits, 'skip', { outputTokens: '300', temperature: '', topP: '0.5' })), { summary: { outputTokens: 900 }, skip: { outputTokens: 300, topP: 0.5 } });
assert.deepEqual(plain(A.mergeRequestOverrides(limits, 'skip', {})), { summary: { outputTokens: 900 } }, 'cleared fields return the request to the preset');
assert.deepEqual(plain(A.mergeRequestOverrides(limits, 'skip', { inputTokens: 0 })).skip, { inputTokens: 0 }, 'zero means no limit and is kept');
for (const bad of [{ topP: '3' }, { outputTokens: '1.5' }, { temperature: 'тепло' }]) assert.throws(() => A.mergeRequestOverrides(limits, 'skip', bad), /нужно/);

// Every control of the window has a handler, and nothing points to the old place.
const block = engine.slice(engine.indexOf('const SETTINGS_SECTIONS='), engine.indexOf('function panelTabs(s){'));
assert.ok(block.length > 5000);
const actions = new Set([...block.matchAll(/data-action="([a-zA-Z]+)"/g)].map(m => m[1]).concat('pin', 'unpin'));
assert.ok(actions.size > 25);
for (const action of actions) {
  const handled = ["a==='" + action + "'", "dataset.action==='" + action + "'", "dataset?.action==='" + action + "'", "'" + action + "',", "(action==='" + action + "'"];
  assert.ok(handled.some(x => engine.replace(block, '').includes(x)), 'no handler for ' + action);
}
assert.doesNotMatch(engine, /[Пп]анел[а-я]+ разработчика/);
assert.doesNotMatch(css, /mw-director|mw-dev-toggle/);

// No unreadably small text inside the window.
for (const [, size] of css.slice(css.indexOf('/* Settings window')).matchAll(/(?:font|font-size):[^;}]*?(\d+(?:\.\d+)?)px/g)) assert.ok(Number(size) >= 12, size);
console.log('settings window: passed');

// A swiped or a regenerated reply takes the number of the old one: its panel must not be built already open.
assert.match(engine, /name==='MESSAGE_SWIPED'\)ui\.expandedPanels\.delete\(/);
assert.match(engine, /name==='MESSAGE_DELETED'\)ui\.expandedPanels\.clear\(\)/);
// The theme may change while MAWS is off: the remembered colours are dropped before anything else.
{
  const body = engine.slice(engine.indexOf('function tavernThemeChanged(){'));
  const forget = body.indexOf('tavernMemo=null'), leave = body.indexOf('!mawsEnabled(c)');
  assert.ok(forget > 0 && leave > forget);
}
