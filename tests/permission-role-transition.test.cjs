const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../js/main.v308.js'), 'utf8');
const lifecycle = source.slice(source.indexOf('function rolePermissionsLiveReady()'), source.indexOf('function requestScheduledRolePermissionsSync('));

function transport() {
  const channels = new Map();
  const events = [];
  const leaves = [];
  const client = {
    realtime:{isConnected:()=>true},
    channel(topic, options) {
      assert.equal(options.config.private, true);
      assert.ok(!channels.has(topic), `Attempted to reuse a subscribed topic ${topic}`);
      assert.ok(channels.size < 2, 'Replacement attempted before the old topic left');
      const channel = {
        topic, state:'closed',
        on(_type, _filter, callback) { this.broadcast = callback; return this; },
        subscribe(callback) { this.state = 'joined'; callback('SUBSCRIBED'); return this; }
      };
      channels.set(topic, channel);
      events.push(`join:${topic}`);
      return channel;
    },
    removeChannel(channel) {
      events.push(`leave:${channel.topic}`);
      return new Promise(resolve=>leaves.push(()=>{
        channels.delete(channel.topic);
        channel.state = 'closed';
        resolve('ok');
      }));
    }
  };
  return {client,channels,events,leaves};
}

function app(stream) {
  const state = vm.createContext({supabaseClient:stream.client});
  vm.runInContext(`
    let snapshot = {client:supabaseClient,actor:'employee',role:'cashier'};
    let rolePermissionsSyncTimer = true;
    let rolePermissionsSyncGeneration = 0;
    let rolePermissionsWasLive = false;
    let okbPermissionChannels = [];
    let okbPermissionEventGeneration = 0;
    let recoveryReads = 0;
    const okbPermissionChannelLeaves = new WeakMap();
    const currentPermissionSnapshot = () => snapshot;
    function notifyRolePermissionsRealtimeReady() {
      if (rolePermissionsLiveReady() && !rolePermissionsWasLive) {
        rolePermissionsWasLive = true;
        recoveryReads++;
      }
    }
    function requestScheduledRolePermissionsSync() {}
    ${lifecycle}
    setupPermissionVersionChannels();`, state);
  return code => vm.runInContext(code, state);
}
const settle = () => new Promise(resolve=>setImmediate(resolve));
const account = 'okb:v458:user:employee';
const cashier = 'okb:v458:role:cashier';
const secretary = 'okb:v458:role:secretary';

test('the replacement joins after leaving the original role, with a catch-up read', async()=>{
  const stream = transport();
  const run = app(stream);
  const userChannel = stream.channels.get(account);
  const oldRole = stream.channels.get(cashier);
  run("snapshot = {...snapshot,role:'secretary'}; setupPermissionVersionChannels();");
  assert.equal(run('rolePermissionsLiveReady()'),false);
  assert.equal(stream.channels.has(secretary),false);
  oldRole.broadcast();
  assert.equal(run('okbPermissionEventGeneration'),0);
  stream.leaves.shift()();
  await settle();
  assert.deepEqual([...stream.channels.keys()],[account,secretary]);
  assert.equal(stream.channels.get(account),userChannel);
  assert.equal(run('rolePermissionsLiveReady()'),true);
  assert.equal(run('recoveryReads'),2);
  stream.channels.get(secretary).broadcast();
  assert.equal(run('okbPermissionEventGeneration'),1);
  run('setupPermissionVersionChannels(); setupPermissionVersionChannels();');
  assert.equal(stream.events.length,4);
});

test('rapid A → B → A does not reuse the closing instance or join a stale role', async()=>{
  const stream = transport();
  const run = app(stream);
  const oldRole = stream.channels.get(cashier);
  run("snapshot = {...snapshot,role:'secretary'}; setupPermissionVersionChannels();");
  run("snapshot = {...snapshot,role:'cashier'}; setupPermissionVersionChannels();");
  stream.leaves.shift()();
  await settle();
  assert.notEqual(stream.channels.get(cashier),oldRole);
  assert.equal(stream.channels.has(secretary),false);
  assert.equal(run('rolePermissionsLiveReady()'),true);
});

test('logout prevents a pending role join after the old leaves finish', async()=>{
  const stream = transport();
  const run = app(stream);
  run("snapshot = {...snapshot,role:'secretary'}; setupPermissionVersionChannels();");
  run('rolePermissionsSyncGeneration++; stopPermissionVersionChannels();');
  for (const complete of stream.leaves) complete();
  await settle();
  assert.deepEqual([...stream.channels.keys()],[]);
  assert.ok(!stream.events.includes(`join:${secretary}`));
});
