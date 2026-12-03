
import json,re,zipfile,datetime,calendar,mimetypes,copy,threading,pathlib,tempfile
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
root=str(pathlib.Path.cwd())+'/'
class Site:
 def __init__(self, archived, overlay=None):
  self.baseline=zipfile.ZipFile(root+archived);self.overlay=zipfile.ZipFile(root+overlay) if overlay else None
  self.prefix=next(n[:-len('index.html')] for n in self.baseline.namelist() if n.endswith('index.html'))
 def read(self,name):
  if self.overlay and name in self.overlay.namelist():return self.overlay.read(name)
  return self.baseline.read(self.prefix+name)
old='OKB_Rollback_Pre_RC2_218ae23.zip'
class LocalSite:
 def __init__(self,path):self.path=pathlib.Path(path)
 def read(self,name):return (self.path/name).read_bytes()
archives={'v457':Site('OKB_v457_Final_Release_Verified.zip'),'v458':LocalSite(pathlib.Path(root)/'okb-v458-phase1'),'legacy':LocalSite(pathlib.Path(root)/'okb-v458-phase1')}
now=datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=2)
first=datetime.datetime(now.year,now.month,1,9,tzinfo=datetime.timezone.utc)
orders=[]
for i in range(1440):
 t=first+datetime.timedelta(minutes=i) if i<40 else first-datetime.timedelta(days=30+(i%90),minutes=i)
 status=['Signed','Delivering','Returned','Cancel'][i%4]
 note='QA fixture'
 if status=='Signed': note+='\n[COLLECT_META:'+json.dumps({'history':[{'sales':420,'shipping':35,'payment_method':'cashtransfer','cash_amount':220,'transfer_amount':200,'proof_url':'fixture-proof','original_price':500}]})+']'
 orders.append(dict(id=f'fixture-{i:04}',employee_name='QA Admin',doctor_name='QA Doctor',customer_name='QA Customer',phone='01000000000',shipping_company='طنطا',area='Tanta',price=500 if i%9 else 0,status=status,created_at=t.isoformat(),fake_doctor=False,notes=note,deposit=80,payment_image='fixture-proof',branch='طنطا' if i%3!=1 else 'مدينة نصر',product_names='QA Product | 250 x 2 = 500',transferred=False,transferred_to=None,ticket_id=f'Q{i:04}',order_barcode=f'981{i:04}',quantity=2,delivery_fee=35,unit_price=250,phone2='',order_number=str(i),doctor_code='QA',customer_id=None,collected_at=t.isoformat() if status=='Signed' else None))
fixture={
 'orders':orders,'khazna_lock':[dict(id=998,branch='طنطا',lock_date=first.date().isoformat(),status='locked',locked_by='QA Seed')],'user':[dict(id='qa-admin',name='QA Admin',username='admin',role='admin',active=True,managed_branches=None,system_permissions={})],
 'branch_sticky_notes':[dict(branch_name='طنطا',display_text='Fixture note',starts_at='2020-01-01T00:00:00Z',ends_at='2099-01-01T00:00:00Z',active=True)],
 'items':[dict(id='item1',item_name='QA Product',name='QA Product',price=250,stock_quantity=15)],'role_permissions':[],
 'shipping_system':[dict(id='q',company_name='طنطا')],'doctors':[dict(id='d',name='QA Doctor',code='QA')]
}
fixture['user'].append(dict(id='qa-peer',name='QA Peer',username='admin',role='admin',active=True,managed_branches=None,system_permissions={}))
fixture['role_permissions']=[
 {'role':role,'permissions':{f'fixture_feature_{i}':i%2==0 for i in range(84)}}
 for role in ['admin','cashier','agent','manager','executive_assistant','secretary','store_manager',
  'account_manager','account_supervisor','chief_financial_officer','doctor','fixture_custom','fixture_custom_two']
]
fixture['user'].append(dict(id='qa-cashier',name='QA Cashier',username='qa-cashier',role='cashier',
 active=True,managed_branches=['طنطا'],system_permissions={'dashboard':True,'okb_stores':True,'branch_tanta':True},
 version='1',profile_tag='11111111111111111111111111111111'))
next(row for row in fixture['role_permissions'] if row['role']=='cashier')['permissions']['okb_filter::Returned']=False
states={name:copy.deepcopy(fixture) for name in archives}
mu=threading.RLock()
STUB=r"""
const QA = {requests:[],alerts:[],errors:[],channels:[],failures:[]};
window.addEventListener('error', e=>QA.errors.push(String(e.message)));
window.addEventListener('unhandledrejection',e=>QA.errors.push(String(e.reason?.message||e.reason)));
window.alert=m=>QA.alerts.push(String(m));
window.confirm=()=>true;
window.Chart=class {static defaults={};destroy(){} update(){} static getChart(){return null}};
const params=new URLSearchParams(location.search);
const reader=params.get('reader')==='peer';
const actor=params.has('cashier')?{id:'qa-cashier',name:'QA Cashier',username:'qa-cashier',role:'cashier',active:true,managed_branches:['طنطا'],system_permissions:{dashboard:true,okb_stores:true,branch_tanta:true}}:{id:reader?'qa-peer':'qa-admin',name:reader?'QA Peer':'QA Admin',username:'admin',role:'admin',active:true,managed_branches:null,system_permissions:{}};
sessionStorage.setItem('okb_current_user',JSON.stringify(actor));
sessionStorage.setItem('okb_access_token','local-qa-only');
sessionStorage.setItem('okb_access_expires_at', String(Math.floor(Date.now()/1000)+7200));
sessionStorage.setItem('okb_silent_restore_once','isolated-fixture');
function qaQuery(table,opts={}) {
  let qrole='admin', actorId=actor.id;try{qrole=currentUser?.role||actor.role;actorId=currentUser?.id||actor.id}catch{}
  const state={qaActor:actorId,qaRole:qrole,table, filters:[],orders:[],...opts,variant:params.get('dataset')||location.pathname.split('/')[1],failLockDelete:Boolean(QA.failLockDelete)};
  let result;
  const chain={};
  for(const m of ['eq','neq','gte','gt','lte','lt','in','is','not','ilike','like','or','contains','filter','match'])chain[m]=(...args)=>{state.filters.push([m,...args]);return chain};
  chain.select=(columns='*',opts={})=>{state.columns=columns;state.select=opts;return chain};
  chain.order=(key,opts={})=>{state.orders.push([key,opts]);return chain};
  for(const m of ['insert','update','upsert','delete'])chain[m]=payload=>{state.mutation=m;state.payload=payload;return chain};
  chain.limit=n=>{state.limit=n;return chain};
  chain.range=(a,b)=>{state.range=[a,b];return chain};
  chain.single=chain.maybeSingle=()=>{state.single=true;return chain};
  chain.abortSignal=()=>chain;
  chain.then=(ok,fail)=>{
    if(!result)result=fetch('/api/fixture',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(state)}).then(async r=>{
      const body=await r.text();const answer=JSON.parse(body);
      QA.requests.push({table,mutation:state.mutation,args:state.args,columns:state.columns,filters:state.filters,range:state.range,payloadBytes:new TextEncoder().encode(JSON.stringify(answer.data)).byteLength,bytes:new TextEncoder().encode(body).byteLength,count:Array.isArray(answer.data)?answer.data.length:null});
      return answer;
    });
    return result.then(ok,fail);
  };return chain;
}
const qaBus=new BroadcastChannel('okb-acceptance-'+location.pathname.split('/')[1]);
function deliverFixtureEvent(msg){
  QA.channels.filter(c=>c.state==='joined'&&(!msg.topic||msg.topic===c.name)).forEach(c=>c.callbacks.filter(x=>x.type===msg.type&&
   (msg.type==='broadcast'?x.options.event===msg.event:x.options.table===msg.table)).forEach(x=>x.fn(msg.payload)));
}
qaBus.onmessage=e=>deliverFixtureEvent(e.data);
window.okbFixtureEvent=msg=>{deliverFixtureEvent(msg);qaBus.postMessage(msg);};
window.okbStreamState=open=>{for (const c of QA.channels){c.state=open?'joined':'closed';c.notify?.(open?'SUBSCRIBED':'CLOSED');}};
window.supabase={createClient(){return {
 from:table=>qaQuery(table),rpc:(table,args)=>qaQuery('rpc/'+table,{args}),auth:{},
 channel(name){
  const callbacks=[]; const ch={name,state:'joined',on(type,options,fn){callbacks.push({type,options,fn});return ch},
   subscribe(fn){ch.notify=fn;if(fn)queueMicrotask(()=>fn('SUBSCRIBED'));return ch},send:async m=>{qaBus.postMessage({type:'broadcast',event:m.event,payload:{payload:m.payload}});return 'ok'},track:async()=>{},untrack:async()=>{},presenceState:()=>({}),callbacks};
  QA.channels.push(ch);return ch;
 },
 removeChannel:async ch=>{ch.state='closed';ch.notify?.('CLOSED');QA.channels=QA.channels.filter(x=>x!==ch)},removeAllChannels:async()=>{},realtime:{setAuth(){},isConnected:()=>true},
 storage:{from:()=>({upload:async path=>({data:{path}}),getPublicUrl:path=>({data:{publicUrl:'http://127.0.0.1:8811/local-proof/'+path}}),remove:async()=>({error:null})})}
}}};
"""

RUN=r"""
const summary=document.createElement('pre'); summary.id='qaResults';summary.textContent='Ready for isolated audit';
const button=document.createElement('button');button.id='qaRun';button.textContent='Run isolated regression audit';
const auditBar=document.createElement('div');auditBar.style.cssText='position:relative;z-index:99999;background:white;color:black;padding:12px';auditBar.append(button,summary);document.body.prepend(auditBar);
button.onclick=async()=>{
 try{
  const waitUntil=async f=>{for(let i=0;i<100&&!f();i++)await new Promise(r=>setTimeout(r,50));if(!f())throw Error('Workspace did not finish booting: '+JSON.stringify(QA.errors))};
  await waitUntil(()=>ordersDataScope.startsWith('range:')&&isLivePageVisible('ordersPage'));
  const details=[];
  const project=xs=>xs.map(x=>String(x.id));
  const frame=page=>({headers:[...document.querySelectorAll('#'+page+' h2')].slice(0,5).map(x=>x.textContent.trim()),totals:(page==='ordersPage'?['totalOrders','totalSigned','totalRevenue','totalDeposit']:['bTotalOrders','bTotalSigned','bTotalRevenue','bTotalDeposit']).map(id=>document.getElementById(id)?.textContent.replace(/\s+/g,' ').trim()||'')});
  details.push(['dashboard',orders.length,project(orders),frame('ordersPage'),calcRevenueBreakdown(orders)]);
  const saved=structuredClone(orders[0]);const startSave=QA.requests.length;
  if(typeof refreshDashboardAfterSave==='function'){
    const saveContext=captureDashboardSaveRefresh(saved.id);await refreshDashboardAfterSave(saved,{},saveContext,true);
  }else await loadDashboardMonthOrders();
  const saveReads=QA.requests.slice(startSave).filter(x=>x.table==='orders').length;
  await openBranchPage('طنطا');
  details.push(['branch',branchOrders.length,project(branchOrders),frame('branchPage'),calcRevenueBreakdown(branchOrders)]);
  const signed=branchOrders.find(row=>row.status==='Signed');const delivering=branchOrders.find(row=>row.status==='Delivering');
  const locked=await fetchDailyLock('طنطا',getOrderAccountingDateKey(signed));
  const stockControl=typeof loadBranchSignedDeductionControl==='function';
  const finance=calculateFinancialSummary(branchOrders);
  const permissionCases=['admin','cashier','agent'].map(role=>{const previous=currentUser;currentUser={...previous,username:role,role,managed_branches:['طنطا'],system_permissions:{}};const permissions=[canAccessBranch('طنطا'),canAccessBranch('مدينة نصر'),hasRoleFeature('dashboard'),canManageDailyLock()];currentUser=previous;return [role,permissions];});
  const financeChecks={signedLocked:isOrderLockedByDaily(signed),otherStatusLocked:isOrderLockedByDaily(delivering),lockRecord:locked?.branch,stockControl,permissionCases,totalSales:finance.totalSales,codCash:finance.codCash,totalTransfers:finance.totalTransfers};
  const result=await fetchOperationReportOrders(getCurrentDashboardMonthRange().from,getCurrentDashboardMonthRange().to,['tanta']);
  details.push(['operation',result.length,getOperationReportMetrics(result)]);
  const start=QA.requests.length;
  await showProductReportsPage();
  const productReads=QA.requests.slice(start).filter(x=>x.table==='orders');
  const prod=Object.fromEntries(['top','returned','cancel','dead','total','signed'].map(key=>[key,productReportRows[key]]));
  details.push(['product',Object.keys(prod).map(k=>[k,prod[k].length]),JSON.stringify(prod)]);
  await showOrdersPage();
  analyticsDateFrom=getCurrentDashboardMonthRange().from;
  analyticsDateTo=getCurrentDashboardMonthRange().to;
  await showAnalyticsPage();
  details.push(['analytics',analyticsDateFrom,analyticsDateTo,project(getAnalyticsOrders())]);
  const serialized=JSON.stringify({details,financeChecks});
  const stability=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized)))).map(x=>x.toString(16).padStart(2,'0')).join('');
  summary.textContent=JSON.stringify({productRequests:productReads.length,productRows:productReads.reduce((n,x)=>n+x.count,0),productHTTPJsonBytes:productReads.reduce((n,x)=>n+x.bytes,0), ordinarySaveOrderReads:saveReads, dashboardRows:details[0][1],branchRows:details[1][1], operation:details[2][2], financeChecks, productTabs:details[3][1], analyticsRows:details[4][3].length, resultDigest:stability, alerts:QA.alerts, errors:QA.errors,channels:QA.channels.filter(c=>c.name.startsWith('role-permissions')).length},null,2);
 }catch(e){summary.textContent=JSON.stringify({error:e.message,stack:e.stack,errors:QA.errors,alerts:QA.alerts},null,2);}
};
"""

def filtered(q):
 table=q['table']
 state=states[q['variant']]
 def rep(data,error=None):return {'data':data,'error':error,'count':None}

 if table=='rpc/okb_permission_sync':
  if q['variant']=='legacy':return rep(None,{'code':'PGRST202','message':'v457 fixture'})
  actor=next((row for row in state['user'] if row['id']==q['qaActor']),None)
  if not actor or not actor['active']:return rep({'active':False})
  version=actor['id']+'-'+actor.get('version','1')+'-1'
  profile_tag=actor.get('profile_tag','11111111111111111111111111111111')
  result={'active':True,'version':version,'profile_tag':profile_tag}
  params=q.get('args') or {}
  if version!=params.get('p_version') or profile_tag!=params.get('p_profile_tag'):
   result['profile']={key:actor[key] for key in ('id','name','username','role','active','managed_branches','system_permissions')}
   result['role_permissions']=next((row['permissions'] for row in state['role_permissions'] if row['role']==actor['role']),{})
   result['treasury_branch']='طنطا' if actor['role']=='cashier' else None
  return rep(result)
 if table=='rpc/okb_permission_role_catalog':return rep([{'role':'fixture_custom','label':'Fixture custom'}])
 if table=='qa_change':
  args=q.get('args') or {}
  actor=next(row for row in state['user'] if row['id']==args['id'])
  actor.update(args['profile'])
  return rep(True)
 if table.startswith('rpc/okb_treasury_v4_'):
  bnames=['المنصورة','مدينة نصر','اسكندرية','طنطا']
  role=q.get('qaRole','admin')
  allowed=bnames if role in ('admin','chief_financial_officer') else [bnames[2]] if role=='cashier' else []
  args=q.get('args') or {}
  locks=state['khazna_lock']
  if table.endswith('_scope'):return rep({'enabled':True,'branches':allowed,'can_lock':bool(allowed)})
  if table.endswith('_states'):
   return rep([dict(k,locked=any(x['branch']==k['branch'] and x['lock_date']==k['day'] for x in locks)) for k in args['p_keys']])
  if table.endswith('_write'):
   b,d,close,x=args['p_branch'],args['p_day'],args['p_close'],args['p_expected_id']
   if b not in allowed:return rep(None,{'code':'42501','message':'auth rejected'})
   old=next((l for l in locks if l['branch']==b and l['lock_date']==d),None)
   if (old and old['id']!=x) or (not old and x is not None) or close==bool(old):return rep(None,{'code':'40001','message':'stale expected id'})
   if close:
    x=max([1000]+[l['id'] for l in locks])+1
    locks.append(dict(id=x,branch=b,lock_date=d,locked_at=datetime.datetime.now(datetime.timezone.utc).isoformat(),locked_by='QA Actor'))
   else:locks.remove(old)
   return rep({'locked':close,'id':x})
  return rep(None)
 if table=='rpc/get_next_order_ticket':return rep({'ticket_id':'90001','order_barcode':'98290001'})
 if table=='rpc/okb_set_branch_signed_deduction':
  args=q['args']; controls=state.setdefault('branch_stock_controls',[])
  controls[:]=[x for x in controls if x['branch']!=args['p_branch']]+[{'branch':args['p_branch'],'signed_deduction_enabled':args['p_enabled']}]
  return rep(args['p_enabled'])
 if table=='rpc/okb_approve_commission':
  state['qa_commission_snapshot']=q['args'];return rep(True)
 if table.startswith('rpc/'): return rep(datetime.datetime.now(datetime.timezone.utc).isoformat() if table.endswith('last_seen') else [])
 if q.get('mutation')=='delete' and table=='khazna_lock' and q.get('failLockDelete'):return rep(None,{'message':'injected delete rejection'})
 rows=list(state.setdefault(table,[]))
 for op,key,*rest in q.get('filters',[]):
  val=rest[0] if rest else None
  if op=='or' and key.startswith('created_at.is.null,'):
   start=re.search(r'created_at.gte.([^,)]+)',key)
   end=re.search(r'created_at.lt.([^,)]+)',key)
   def iso(d):return datetime.datetime.fromisoformat(d.replace('Z','+00:00'))
   rows=[r for r in rows if not r.get('created_at') or ((not start or iso(r['created_at'])>=iso(start[1])) and (not end or iso(r['created_at'])<iso(end[1])))]
  if op=='is': rows=[r for r in rows if r.get(key) is val]
  if op=='eq': rows=[r for r in rows if r.get(key)==val]
  if op=='in': rows=[r for r in rows if r.get(key) in val]
  if op=='neq': rows=[r for r in rows if r.get(key)!=val]
  if op in ('gte','lt','lte','gt'):
   def check(r):
    attr=r.get(key)
    if attr is None:return False
    if key.endswith('_at'):
     try: a,b=datetime.datetime.fromisoformat(attr.replace('Z','+00:00')),datetime.datetime.fromisoformat(val.replace('Z','+00:00'))
     except (TypeError,ValueError):a,b=str(attr),str(val)
    else:a,b=attr,val
    return {'gte':a>=b,'lt':a<b,'lte':a<=b,'gt':a>b}[op]
   rows=[r for r in rows if check(r)]
 operation=q.get('mutation')
 if operation in ('insert','upsert'):
  payload=q['payload'];rows=payload if isinstance(payload,list) else [payload]
  rows=[dict(r) for r in rows]
  if table=='orders':
   for r in rows:
    template=dict(orders[1]);template.update(id='acceptance-new',created_at=datetime.datetime.now(datetime.timezone.utc).isoformat(),payment_image=None,collected_at=None,customer_id=None,notes='',transferred=False)
    template.update(r);r.clear();r.update(template)
  if table=='khazna_lock':
   for row in rows:
    if any(r['branch']==row['branch'] and r['lock_date']==row['lock_date'] for r in state[table]):return rep(None,{'code':'23505','message':'duplicate fixture lock'})
    row['id']=max([1000]+[r['id'] for r in state[table]])+1
  state[table].extend(rows)
 if operation=='update':
  for row in rows:row.update(q['payload'])
 if operation=='delete':
  state[table]=[r for r in state[table] if not any(r is drop for drop in rows)]
 for key,opt in reversed(q.get('orders',[])): rows.sort(key=lambda r:(r.get(key) is None,str(r.get(key) or '')),reverse=not opt.get('ascending',True))
 count=len(rows)
 if q.get('range'):
  a,b=q['range'];rows=rows[a:b+1]
 if q.get('limit') is not None: rows=rows[:q['limit']]
 cols=q.get('columns') or '*'
 if cols!='*':rows=[{k:r.get(k) for k in cols.split(',')} for r in rows]
 return {'data':None if q.get('select',{}).get('head') else (next(iter(rows),None) if q.get('single') else rows),'error':None,'count':count if q.get('select',{}).get('count') else None}
class Handler(BaseHTTPRequestHandler):
 def respond(self,status,body,content_type):
  self.send_response(status);self.send_header('Content-Type',content_type);self.send_header('Content-Length',str(len(body)))
  self.send_header('Content-Security-Policy',"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:;")
  self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(body)
 def do_POST(self):
  if self.path!='/api/fixture':return self.respond(404,b'', 'text/plain')
  q=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
  with mu: result=filtered(q)
  self.respond(200,json.dumps(result,ensure_ascii=False,separators=(',',':')).encode(),'application/json')
 def do_GET(self):
  parsed=urlsplit(self.path); pieces=parsed.path.lstrip('/').split('/',1); version=pieces[0]; rel=pieces[1] if len(pieces)>1 else ''
  if version not in archives: return self.respond(404,b'','text/plain')
  if rel in ('local-xlsx.js','local-exceljs.js'):
   lib='okb-acceptance-xlsx.js' if rel=='local-xlsx.js' else 'okb-acceptance-exceljs.js'
   return self.respond(200,(pathlib.Path(tempfile.gettempdir())/lib).read_bytes(),'text/javascript')
  if rel=='fixture.js':return self.respond(200,STUB.encode(),'text/javascript')
  if rel=='audit.js':return self.respond(200,RUN.encode(),'text/javascript')
  if not rel:rel='index.html'
  try:body=archives[version].read(rel)
  except (KeyError,FileNotFoundError):return self.respond(404,b'','text/plain')
  if rel=='index.html':
   html=body.decode('utf-8-sig')
   html=re.sub(r'<script[^>]+src="https://cdn\.jsdelivr\.net/[^"]+"[^>]*></script>','',html)
   html=re.sub(r'<link[^>]+(?:href="https://[^"]+"|href="[^"]*googleapis[^"]*")[^>]*>','',html)
   html=html.replace('</head>','<script src="local-xlsx.js"></script><script src="local-exceljs.js"></script><script src="fixture.js"></script></head>').replace('</body>','<script src="audit.js"></script></body>')
   body=html.encode()
  self.respond(200,body,(mimetypes.guess_type(rel)[0] or 'application/octet-stream')+('; charset=utf-8' if rel.endswith(('.html','.css','.js')) else ''))
 def log_message(self,*args):pass
print('isolated fixture listening on 127.0.0.1:8811',flush=True)
ThreadingHTTPServer(('127.0.0.1',8811),Handler).serve_forever()


