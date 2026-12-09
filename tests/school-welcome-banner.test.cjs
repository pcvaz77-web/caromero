const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '..', 'school-welcome-banner.js'), 'utf8');

async function mount({ count = 49, enabled = true } = {}) {
  const classes = new Set(['hidden']);
  const listeners = {};
  const link = {};
  const close = {};
  const banner = {
    classList: { add: value => classes.add(value), remove: value => classes.delete(value) },
    setAttribute() {},
    querySelector: selector => selector === '.school-welcome-link' ? link : close
  };
  const top = {};
  const main = { querySelector: () => top, prepend: node => assert.equal(node, banner) };
  const app = { classList: { contains: () => false } };
  const document = {
    addEventListener: (name, callback) => { listeners[name] = callback; },
    querySelector: selector => selector === '#app .main' ? main : null,
    createElement: () => banner,
    getElementById: () => app,
    hidden: false
  };
  const values = {
    platform_settings: { data: { school_welcome_enabled: enabled, school_welcome_video_url: 'https://youtu.be/abcdefghijk' } },
    students: { count }
  };
  const db = { from: table => {
    const result = { ...values[table], error: null };
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: () => Promise.resolve(result),
      then: (resolve, reject) => Promise.resolve(result).then(resolve, reject)
    };
    return query;
  } };
  const window = { getActiveSchoolId: () => 'school-1', addEventListener() {}, setInterval() {} };
  vm.runInNewContext(script, { document, window, db, user: { id: 'user-1' }, URL, Date });
  listeners.DOMContentLoaded();
  await new Promise(resolve => setImmediate(resolve));
  return { classes, link, close, listeners, banner };
}

test('exibe para escola nova com 49 alunos e reabre o tutorial', async () => {
  const view = await mount();
  assert.equal(view.classes.has('hidden'), false);
  assert.equal(view.link.href, 'https://youtu.be/abcdefghijk');
  assert.match(view.banner.innerHTML, /Boas-vindas, seja bem-vindo ao sistema Carômetro!/);
  assert.match(view.banner.innerHTML, /Clique no botão que eu te ensino a usar\./);
  assert.ok(view.banner.innerHTML.indexOf('Ver tutorial') < view.banner.innerHTML.indexOf('school-welcome-mascot'));
  view.close.onclick();
  await view.listeners['carometro:data-loaded']();
  assert.equal(view.classes.has('hidden'), true);
  assert.equal((await mount()).classes.has('hidden'), false);
});

test('não exibe com 50 alunos ou chave desligada', async () => {
  for (const options of [{ count:50 }, { enabled:false }]) {
    assert.equal((await mount(options)).classes.has('hidden'), true);
  }
});
