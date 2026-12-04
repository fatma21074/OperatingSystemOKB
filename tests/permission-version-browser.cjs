const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.OKB_PLAYWRIGHT_MODULE || 'playwright');

const origin='http://127.0.0.1:8811';
const results={};
async function step(name, fn) {
  try { results[name]={status:'PASS',actual:await fn()}; }
  catch (error) { results[name]={status:'FAIL',error:error.message}; process.exitCode=1; }
  console.log(name,results[name].status,results[name].error||'');
}
async function run(){
  const browser=await chromium.launch({executablePath:process.env.OKB_CHROME_PATH || undefined,headless:true,chromiumSandbox:true});
  try {
    async function open(version,query='') {
      const ctx=await browser.newContext({timezoneId:'Africa/Cairo',serviceWorkers:'block'});
      await ctx.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
      const page=await ctx.newPage();
      await page.goto(origin+'/'+version+'/'+query,{waitUntil:'load'});
      await page.waitForFunction(()=>document.querySelector('#loginPage')?.classList.contains('hidden')&&isLivePageVisible('ordersPage'),null,{timeout:15000});
      await page.waitForFunction(()=>ordersDataScope.startsWith('range:'),null,{timeout:12000});
      return page;
    }
    const old=await open('v457');
    const newer=await open('v458');
    await new Promise(r=>setTimeout(r,1200));
    async function metric(page) {
      return page.evaluate(async()=>{
        const start=QA.requests.length;
        const t=performance.now();
        const ok=await syncCurrentUserPermissions();
        const records=QA.requests.slice(start).filter(x=>['user','role_permissions','rpc/okb_permission_sync'].includes(x.table));
        return {ok,paths:records.map(x=>x.table),requests:records.length,
          jsonBytes:records.reduce((n,x)=>n+x.payloadBytes,0),elapsedMs:Math.round(performance.now()-t)};
      });
    }
    await step('permission_requests_before_after',async()=>{
      const baseline=[],after=[];
      for(let i=0;i<5;i++){baseline.push(await metric(old));after.push(await metric(newer));}
      assert.ok(baseline.every(r=>r.ok&&r.requests===2));
      assert.ok(after.every(r=>r.ok&&r.requests===1&&r.jsonBytes<150));
      return {baseline,after};
    });
    await step('permission_matrix_on_demand',async()=>{
      const got=await newer.evaluate(async()=>{
        const at=QA.requests.length;
        await showPermissionPage();
        return {catalog:ROLE_PERMISSION_ROLES.length,calls:QA.requests.slice(at).filter(x=>x.table==='role_permissions').length};
      });
      assert.equal(got.calls,1);return got;
    });
    async function regression(page) {
      await page.locator('#qaRun').click();
      await page.waitForFunction(()=>document.querySelector('#qaResults')?.textContent.startsWith('{'),null,{timeout:18000});
      return JSON.parse(await page.locator('#qaResults').textContent());
    }
    await step('same_dashboard_orders_branch_reports_finance',async()=>{
      await newer.evaluate(()=>showOrdersPage());
      const [before,after]=await Promise.all([regression(old),regression(newer)]);
      assert.equal(before.error,undefined,before.stack);
      assert.equal(after.error,undefined,after.stack);
      assert.equal(before.resultDigest,after.resultDigest);
      assert.equal(before.ordinarySaveOrderReads,0);
      assert.equal(after.ordinarySaveOrderReads,0);
      return {before,after};
    });
    await step('legacy_without_v458_sql',async()=>{
      const olderServer=await open('legacy');
      const got=await olderServer.evaluate(()=>({fallback:supabaseClient===okbPermissionLegacyClient,
        admin:isAdmin(),loadedMatrix:QA.requests.some(x=>x.table==='role_permissions')}));
      assert.deepEqual(got,{fallback:true,admin:true,loadedMatrix:true});
      await olderServer.context().close();return got;
    });
    await newer.evaluate(async()=>{await fetch('/api/fixture',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({variant:'v458',table:'qa_change',args:{id:'qa-cashier',profile:{role:'cashier',active:true,version:'1',system_permissions:{dashboard:true,okb_stores:true,branch_tanta:true}}}})});});
    const cashier=await open('v458','?cashier=1');
    await step('realtime_grant_revoke_on_fixed_account_channel',async()=>{
      const got=await cashier.evaluate(async()=>{
        const wait=async expected=>{
          for(let i=0;i<80;i++){if(expected())return;await new Promise(r=>setTimeout(r,50));}
          throw Error('Fixture permission did not converge '+JSON.stringify({actor:currentUser?.role,v:currentPermissionSnapshot()?.version,feature:hasRoleFeature('subscription'),topic:okbPermissionChannel?.topic,errors:QA.errors,tail:QA.requests.filter(r=>r.table.includes('permission_sync')).slice(-6)}));
        };
        const actor=currentUser.id;
        if(currentUserCanSeeOKBFilter('Returned'))throw Error('Cashier role filter restriction lost');
        const topic='okb:v458:user:'+actor;
        const subscription=okbPermissionChannel;
        const set=async(profile,send=true)=>{
          await fetch('/api/fixture',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
            variant:'v458',table:'qa_change',args:{id:actor,profile}
          })});
          if(send) window.okbFixtureEvent({type:'broadcast',event:'permission_changed',topic});
        };
        const start=QA.requests.length;
        const t=performance.now();
        await set({version:'2',system_permissions:{...currentUser.system_permissions,subscription:true}});
        await wait(()=>hasRoleFeature('subscription'));
        const grantMs=Math.round(performance.now()-t);
        await set({version:'3',system_permissions:{dashboard:true,okb_stores:true,branch_tanta:true}});
        await wait(()=>!hasRoleFeature('subscription'));
        for(let i=0;i<20;i++){
          const role=i%2?'cashier':'agent';
          await set({version:String(4+i),role});
          await wait(()=>currentUser.role===role&&rolePermissionsLiveReady());
          if(okbPermissionChannel!==subscription)throw Error('Account channel changed with role');
        }
        const channels=QA.channels.filter(x=>x.name.startsWith('okb:v458:')).map(x=>x.name);
        const reads=QA.requests.slice(start).map(x=>x.table);
        return {grantMs,channels,fullMatrixReads:reads.filter(x=>x==='role_permissions').length};
      });
      assert.deepEqual(got.channels,['okb:v458:user:qa-cashier']);
      assert.equal(got.fullMatrixReads,0);return got;
    });
    await step('reconnect_hidden_event_and_teardown',async()=>{
      const got=await cashier.evaluate(async()=>{
        for(let i=0;i<60&&(!rolePermissionsLiveReady()||currentUserAccessSyncPromise||rolePermissionsEventRefreshPending);i++) await new Promise(r=>setTimeout(r,50));
        await new Promise(r=>setTimeout(r,250));
        const start=QA.requests.length;
        Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});
        const hidden=()=>QA.requests.slice(start).filter(x=>x.table==='rpc/okb_permission_sync').length;
        requestScheduledRolePermissionsSync();
        await new Promise(r=>setTimeout(r,100));
        if(hidden())throw Error('Unexpected hidden poll');
        window.okbStreamState(false);
        const offlineReady=rolePermissionsLiveReady();
        window.okbStreamState(true);
        for(let i=0;i<60&&!hidden();i++)await new Promise(r=>setTimeout(r,50));
        const recovery=hidden();
        delete document.visibilityState;
        stopRolePermissionsSync();
        return {offlineReady,recovery,permissionChannels:Number(Boolean(okbPermissionChannel)),
          liveChannels:QA.channels.filter(x=>x.name.startsWith('okb:v458:')).length};
      });
      assert.equal(got.offlineReady,false);assert.ok(got.recovery>=1);
      assert.equal(got.permissionChannels,0);assert.equal(got.liveChannels,0);return got;
    });

    await step('stale_response_account_switch',async()=>{
      let release;
      let intercepted;
      const held=new Promise(resolve=>{release=resolve;});
      const observed=new Promise(resolve=>{intercepted=resolve;});
      await cashier.evaluate(async()=>{
        await fetch('/api/fixture',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
          variant:'v458',table:'qa_change',args:{id:'qa-cashier',profile:{version:'5',name:'Stale cashier response'}}
        })});
      });
      await cashier.route('**/api/fixture',async route=>{
        const body=route.request().postDataJSON();
        if(body.table==='rpc/okb_permission_sync'&&body.qaActor==='qa-cashier'){
          intercepted();await held;
        }
        await route.continue();
      });
      await cashier.evaluate(()=>{window.qaOldPending=syncCurrentUserPermissions();});
      try{
        await Promise.race([observed,new Promise((_,reject)=>setTimeout(()=>reject(Error('Old request not observed')),3500))]);
        const updated=await cashier.evaluate(async()=>{
          stopRolePermissionsSync();
          currentUser={id:'qa-peer',username:'admin',name:'QA Peer',role:'admin',active:true,managed_branches:null,system_permissions:{}};
          return syncCurrentUserPermissions({boot:true});
        });
        assert.equal(updated,true);
      }finally{release();}
      const result=await cashier.evaluate(async()=>({oldApplied:await window.qaOldPending,
        actor:currentUser.id,versionActor:currentPermissionSnapshot()?.actor}));
      assert.deepEqual(result,{oldApplied:false,actor:'qa-peer',versionActor:'qa-peer'});
      return result;
    });
  } finally {
    await browser.close();
    fs.writeFileSync(path.resolve('OKB_v458_Phase1_Chrome_Results.json'),JSON.stringify(results,null,2));
  }
}
run().catch(error=>{console.error(error.stack);process.exitCode=1;});

