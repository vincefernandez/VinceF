var NOW='2027-01-01T01:00:00Z',PROPS={},SENT=[],TRIG=[],MAILS=[],BOOK={},uid=0;
var RealDate=Date;
function mkSheet(name,rows){return {name,rows,
 getLastRow(){for(let i=this.rows.length;i>0;i--)if((this.rows[i-1]||[]).some(x=>x!==''&&x!=null))return i;return 0},getMaxRows(){return 1000},insertRowsAfter(){},insertRowBefore(n){this.rows.splice(n-1,0,[])},setColumnWidth(){},setFrozenRows(){},deleteRow(n){this.rows.splice(n-1,1)},
 getDataRange(){const w=Math.max(...this.rows.map(r=>r.length),1);return this.getRange(1,1,this.getLastRow()||1,w)},
 getRange(r,c,h=1,w=1){const t=this;const g=()=>{const o=[];for(let i=0;i<h;i++){const a=[];for(let j=0;j<w;j++){const v=(t.rows[r-1+i]||[])[c-1+j];a.push(v==null?'':v)}o.push(a)}return o};
  return {getValues:g,getValue:()=>g()[0][0],getDisplayValues:()=>g().map(a=>a.map(x=>String(x))),setNumberFormat(){return this},setFontWeight(){return this},setBackground(){return this},setFontColor(){return this},
  setValues(v){if(v.length!==h||v[0].length!==w)throw new Error('size mismatch '+name);v.forEach((a,i)=>{while(t.rows.length<r+i)t.rows.push([]);a.forEach((x,j)=>{if(x===undefined)throw new Error('undefined value');t.rows[r-1+i][c-1+j]=typeof x==='string'&&x[0]==="'"?x.slice(1):x})});return this}}}}}
var SpreadsheetApp={create(){return Object.assign(SpreadsheetApp.openById(),{getId:()=>'new',getUrl:()=>'https://sheet'})},openById:()=>({getSheetByName:n=>BOOK[n]||null,insertSheet:n=>(BOOK[n]=mkSheet(n,[])),getUrl:()=>'https://sheet'}),flush(){}};
var LockService={getScriptLock:()=>({waitLock(){},releaseLock(){}})};
var PropertiesService={getScriptProperties:()=>({getProperty:k=>PROPS[k]||null,setProperty(k,v){PROPS[k]=v},deleteProperty(k){delete PROPS[k]}})};
var Utilities={getUuid:()=>('0000000'+(++uid)).slice(-8)+'-x',formatDate(d,tz,f){const x=new RealDate((d.__real?+d:(Math.abs(+d-RealDate.now())<5000?+new RealDate(NOW):+d))+8*3600e3).toISOString();return f==='yyyy-MM-dd HH:mm'?x.slice(0,10)+' '+x.slice(11,16):x}};
var Session={getEffectiveUser:()=>({getEmail:()=>'me@example.com'})};
var MailApp={sendEmail(a,b,c){SENT.push([a,b,c])}};
var ScriptApp={getProjectTriggers:()=>TRIG,deleteTrigger(t){TRIG=TRIG.filter(x=>x!==t)},newTrigger(f){const o={getHandlerFunction:()=>f};const p=new Proxy({},{get:(_,k)=>k==='create'?()=>{TRIG.push(o)}:()=>p});return p},getService:()=>({getUrl:()=>'https://script.example/app'})};
var GmailApp={search(q,a){GmailApp.q=q;return a?[]:[{getMessages:()=>MAILS}]}};
function mail(id,at,from,sub,body){MAILS.push({getId:()=>id,getDate:()=>new RealDate(at+'+08:00'),getFrom:()=>from,getSubject:()=>sub,getPlainBody:()=>body,getBody:()=>body})}
function seedBook(S){for(const t in TABS)BOOK[t]=mkSheet(t,[TABS[t].slice()].concat(JSON.parse(JSON.stringify(S[t]||[]))))}

var CALS={},CALFAIL=false,OPS=0;
var CalendarApp={getCalendarById:id=>{if(CALFAIL)throw new Error('no access');return CALS[id]||null},createCalendar(n){if(CALFAIL)throw new Error('no access');const id='cal'+(++uid),c={n,ev:{},getId:()=>id,getEventById:i=>c.ev[i]||null,createAllDayEvent(t,d){OPS++;const i='e'+(++uid);c.ev[i]={t,d:new RealDate(+d+8*3600e3).toISOString().slice(0,10),getId:()=>i,setTitle(x){OPS++;this.t=x},deleteEvent(){OPS++;delete c.ev[i]}};return c.ev[i]}};CALS[id]=c;return c}};
Utilities.parseDate=(x)=>new RealDate(x.replace(' ','T')+':00+08:00');Session.getScriptTimeZone=()=>'Asia/Manila';
