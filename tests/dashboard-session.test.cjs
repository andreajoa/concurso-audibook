const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { readSession, saveSession } = require('../lib/dashboard-session');

process.env.DASHBOARD_SESSION_SECRET = randomBytes(32).toString('hex');
const password = randomBytes(20).toString('hex');
const mock = (path, exports) => {
  const filename = require.resolve(path);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};
mock('../lib/crm-rpc', { rpc: async (_, args) => {
  if (args.p_admin_key !== password) throw Error('invalid');
  return { since: new Date().toISOString() };
}});
mock('../lib/stripe', { request: async () => ({data:[]}) });
mock('../lib/metricas', { resumo: async () => null });
const dashboard = require('../api/dashboard');

async function post({key,cookie,body={},session='1',site='same-origin'}={}) {
  const headers = {'x-dashboard-key':key, 'x-dashboard-session':session, 'sec-fetch-site':site};
  const res = {
    setHeader(name,v){if(name==='Set-Cookie')this.cookie=v;},
    status(code){this.code=code;return this;},
    json(value){this.value=value;}
  };
  await dashboard({method:'POST', headers, cookies:{'__Host-ta_dashboard':cookie},body},res);
  return res;
}

test('salva somente após validação, restaura e encerra acesso ao painel', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  assert.equal((await post()).code,401);
  const invalid = await post({key:password+'x',body:{remember:true}});
  assert.equal(invalid.code,401);
  assert.equal(invalid.cookie,undefined);
  const login = await post({key:password,body:{remember:true}});
  assert.equal(login.code,200);
  assert.match(login.cookie,/^__Host-ta_dashboard=.+; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=7776000$/);
  assert(!login.cookie.includes(password));
  const cookie=login.cookie.split(';')[0].split('=')[1];
  assert.equal((await post({cookie})).code,200);
  assert.equal((await post({cookie,session:''})).code,401);
  assert.equal((await post({cookie,site:'cross-site'})).code,403);
  assert.equal((await post({cookie,body:{action:'send_coupon_email'}})).code,400);
  assert.match((await post({cookie,body:{action:'logout'}})).cookie,/=; .*Max-Age=0$/);
  assert.doesNotMatch((await post({key:password})).cookie,/Max-Age/);
});

test('sessão expirada ou inválida pede novo login', t => {
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  let value;
  saveSession({setHeader(_,v){value=v.split(';')[0].split('=')[1];}},password,true);
  const req = {cookies:{'__Host-ta_dashboard':value}};
  assert.equal(readSession(req),password);
  assert.equal(readSession({cookies:{'__Host-ta_dashboard':'invalid'}}),'');
  t.mock.timers.tick(90*86400*1000+1);
  assert.equal(readSession(req),'');
});
