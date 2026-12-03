const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require(process.env.OKB_PLAYWRIGHT_MODULE || 'playwright');
(async()=>{
const browser=await chromium.launch({executablePath:process.env.OKB_CHROME_PATH || undefined,headless:true,chromiumSandbox:true});const out={};
try {
 for(const version of ['v457','v458']){
  const ctx=await browser.newContext({timezoneId:'Africa/Cairo',serviceWorkers:'block'});
  await ctx.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8811/')?r.continue():r.abort());
  const p=await ctx.newPage();await p.goto('http://127.0.0.1:8811/'+version+'/');
  try{
   await p.waitForFunction(()=>isLivePageVisible('ordersPage')&&ordersDataScope.startsWith('range:'));
   await p.evaluate(()=>openBranchPage('طنطا'));
   await p.locator('#bCustomerName').fill('Fixture v458 COD');
   await p.locator('#bPhone').fill('01000000099');
   await p.locator('#bOrderNumber').fill('QA-458');
   await p.locator('#bArea').fill('Tanta fixture');
   await p.evaluate(()=>{
    for(const [id,label] of [['bDoctorName','QA Doctor'],['branchProductNameInput','QA Product']]){
      const s=document.getElementById(id); const o=[...s.options].find(x=>x.textContent.includes(label));
      if(!o)throw Error('Missing fixture option '+id);
      s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}));
    }
   });
   await p.locator("#branchOrderForm button[onclick*=addProductItem]").click();
   await p.locator('#branchOrderForm button[type=submit]').click();
   await p.waitForFunction(()=>branchOrders.some(x=>x.order_number==='QA-458'),null,{timeout:7500});
   const row=p.locator('#branchPage tr').filter({hasText:'Fixture v458 COD'});
   await row.locator('button[onclick^="openCollectModal"]').click();
   await p.locator('#collectShippingInput').fill('55');
   await p.locator('#collectConfirmBtn').click();
   await p.waitForFunction(()=>branchOrders.some(x=>x.order_number==='QA-458'&&x.status==='Signed'),null,{timeout:7500});
   const result=await p.evaluate(async()=>{
    const o=branchOrders.find(x=>x.order_number==='QA-458');
    const {data}=await supabaseClient.from('orders').select('id,status,price,notes').eq('id',o.id).maybeSingle();
    const entry=getLatestCollectEntry(data);
    return {status:data.status,price:Number(data.price),net:Number(entry.net),shipping:Number(entry.shipping)};
   });
   assert.deepEqual(result,{status:'Signed',price:250,net:195,shipping:55});out[version]={result:'PASS',...result};
  } catch(e) {out[version]={result:'FAIL',error:e.message.split('\n')[0],diagnostic:await p.evaluate(()=>({alerts:QA.alerts.slice(-4),errors:QA.errors.slice(-2)})).catch(()=>({}))};process.exitCode=1;}
  await ctx.close();
 }
 if(out.v457.result==='PASS'&&out.v458.result==='PASS')assert.deepEqual(out.v457,out.v458);
} finally {await browser.close();fs.writeFileSync('OKB_v458_Phase1_Chrome_COD.json',JSON.stringify(out,null,2));console.log(JSON.stringify(out));}
})().catch(e=>{console.error(e.stack);process.exitCode=1});

