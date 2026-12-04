const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../commercial-login-fix.js'), 'utf8');
const start = source.indexOf('  let bootPromise = null;');
const end = source.indexOf('\r\n}\r\n\r\nif (document.readyState', start);
assert.ok(start > 0 && end > start);

const events = [];
const timers = [];
let finishLoad;
let authenticatedCalls = 0;
const nodes = new Map();
function node(id) {
  if (!nodes.has(id)) {
    const classes = new Set(id === 'app' ? ['hidden'] : []);
    nodes.set(id, { classList:{ add:value => classes.add(value), remove:value => classes.delete(value), contains:value => classes.has(value) } });
  }
  return nodes.get(id);
}
const context = {
  window:{
    verifyCarometroSession:async () => true,
    isCarometroPasswordRecovery:() => false,
    refreshCarometroSchoolPermission:async () => {
      assert.equal(node('app').classList.contains('hidden'), true);
      events.push('permission');
    },
    getActiveSchoolId:() => 'school-1',
    load:async () => {
      events.push('load-start');
      await new Promise(resolve => { finishLoad = resolve; });
      assert.equal(context.window.deferCarometroBootEvent('carometro:data-loaded', { requestId:1 }), true);
      events.push('load-done');
      return true;
    },
    loadCarometroInitialPersonalReminders:async () => events.push('reminders'),
    loadCarometroInitialSchoolNotices:async () => events.push('notices'),
    loadCarometroInitialNotifications:async () => events.push('notifications-ready')
  },
  document:{ hidden:true, getElementById:node, dispatchEvent:event => events.push(event.type) },
  CustomEvent:class { constructor(type) { this.type = type; } },
  setTimeout:(callback, ms) => { if (ms === 0) timers.push(callback); else callback(); },
  showBootShield:() => events.push('shield-show'),
  hideBootShield:() => events.push('shield-hide'),
  bootStatus:{ textContent:'' },
  bootRetry:{ classList:{ remove:() => {} }, onclick:null },
  ensureSchoolSwitcherVisibility:async () => {},
  schoolMembership:() => events.push('membership'),
  profile:async () => events.push('profile'),
  authenticatedShowApp:async () => {
    authenticatedCalls++;
    context.user = { id:'user-1' };
    assert.equal(context.window.deferCarometroBootEvent('carometro:school-context-ready'), true);
  },
  consumePendingNotification:async () => events.push('notification'),
  returnToLogin:() => events.push('login'),
  console,
  user:null,
  endingSession:false
};
vm.createContext(context);
vm.runInContext(source.slice(start, end), context);

(async () => {
  const first = context.window.showApp();
  assert.equal(context.window.showApp(), first);
  await new Promise(setImmediate);
  assert.equal(authenticatedCalls, 1);
  assert.equal(node('app').classList.contains('hidden'), true);
  assert.ok(events.includes('load-start'));
  assert.ok(!events.includes('shield-hide'));
  assert.ok(!events.includes('carometro:data-loaded'));
  assert.ok(!events.includes('carometro:school-context-ready'));
  finishLoad();
  await first;
  await new Promise(setImmediate);
  timers.splice(0).forEach(callback => callback());
  assert.equal(node('app').classList.contains('hidden'), false);
  assert.ok(events.indexOf('permission') < events.indexOf('load-start'));
  assert.ok(events.indexOf('load-done') < events.indexOf('shield-hide'));
  assert.ok(events.indexOf('reminders') < events.indexOf('shield-hide'));
  assert.ok(events.indexOf('notices') < events.indexOf('shield-hide'));
  assert.ok(events.indexOf('notifications-ready') < events.indexOf('shield-hide'));
  assert.ok(events.indexOf('load-done') < events.indexOf('carometro:school-context-ready'));
  assert.ok(events.indexOf('carometro:school-context-ready') < events.indexOf('carometro:data-loaded'));
  assert.ok(events.indexOf('carometro:data-loaded') < events.indexOf('notification'));
  console.log('PASS: cortina aguarda alunos, turmas, lembretes e notificações; recursos complementares chegam depois');
})().catch(error => { console.error(error); process.exitCode = 1; });
