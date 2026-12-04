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
  const client = {
    realtime:{isConnected:()=>true},
    channel(topic, options) {
      assert.equal(options.config.private, true);
      assert.ok(!channels.has(topic), `Attempted to reuse a subscribed topic ${topic}`);
      const channel = {
        topic, state:'closed',
        on(_type, _filter, callback) { this.broadcast = callback; return this; },
        subscribe(callback) { this.state = 'joined'; callback('SUBSCRIBED'); return this; }
      };
      channels.set(topic, channel);
      events.push(`join:${topic}`);
      return channel;
    },
    async removeChannel(channel) {
      events.push(`leave:${channel.topic}`);
      channels.delete(channel.topic);
      channel.state = 'closed';
      return 'ok';
    }
  };
  return {client,channels,events};
}

function app(stream) {
  const state = vm.createContext({supabaseClient:stream.client});
  vm.runInContext(`
    let snapshot = {client:supabaseClient,actor:'employee',role:'cashier'};
    let rolePermissionsSyncTimer = true;
    let rolePermissionsSyncGeneration = 0;
    let rolePermissionsWasLive = false;
    let okbPermissionChannel = null;
    let okbPermissionEventGeneration = 0;
    let recoveryReads = 0;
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
const account = 'okb:v458:user:employee';

test('20 role changes keep the same private account subscription', ()=>{
  const stream = transport();
  const run = app(stream);
  const userChannel = stream.channels.get(account);
  for(let i=0;i<20;i++) {
    run(`snapshot = {...snapshot,role:'${i%2?'cashier':'secretary'}'}; setupPermissionVersionChannels();`);
    assert.equal(run('rolePermissionsLiveReady()'),true);
    userChannel.broadcast();
  }
  assert.deepEqual([...stream.channels.keys()],[account]);
  assert.equal(stream.channels.get(account),userChannel);
  assert.equal(run('recoveryReads'),1);
  assert.equal(run('okbPermissionEventGeneration'),20);
  assert.deepEqual(stream.events,[`join:${account}`]);
});

test('switching accounts discards events from the old private channel', ()=>{
  const stream = transport();
  const run = app(stream);
  const old = stream.channels.get(account);
  run("snapshot = {...snapshot,actor:'peer'}; setupPermissionVersionChannels();");
  assert.deepEqual([...stream.channels.keys()],['okb:v458:user:peer']);
  old.broadcast();
  assert.equal(run('okbPermissionEventGeneration'),0);
  stream.channels.get('okb:v458:user:peer').broadcast();
  assert.equal(run('okbPermissionEventGeneration'),1);
  assert.equal(run('rolePermissionsLiveReady()'),true);
});

test('logout removes the subscription and ignores an in-flight notification', ()=>{
  const stream = transport();
  const run = app(stream);
  const old = stream.channels.get(account);
  run('rolePermissionsSyncGeneration++; stopPermissionVersionChannels();');
  old.broadcast();
  assert.deepEqual([...stream.channels.keys()],[]);
  assert.equal(run('okbPermissionEventGeneration'),0);
});
