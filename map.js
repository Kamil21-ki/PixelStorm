const $=id=>document.getElementById(id);
const c=$('map');let g=c.getContext('2d');const gMain=g;
function initInc(o){let a=[NEED[o.kind]];if(level>=2)(EXTRA[o.kind]||[]).forEach(k=>{if(k!==a[0]&&(o.kind==='pileup'||Math.random()<.6))a.push(k)});o.needs=a;o.todo=a.slice();o.doing=[];o.qs=[];o.xt=20*(a.length-1);return o}
function needDots(i,t){let by=-64+Math.sin(t*3)*3,n=i.needs.length,x0=-(n-1)*8;i.needs.forEach((k,j)=>{g.globalAlpha=i.todo.includes(k)?1:.3;g.fillStyle=T[k].color;g.strokeStyle='#fff';g.lineWidth=1.5;g.beginPath();g.arc(x0+j*16,by-30,6,0,7);g.fill();g.stroke()});g.globalAlpha=1}
function camEvent(){
  let src=cams.map(k=>({x:k.x,y:k.y,r:CAMTYPES[k.type].r})).concat(vehicles.filter(v=>v.kind==='drone'&&v.manual).map(v=>({x:v.x,y:v.y,r:150})));
  if(!src.length)return false;let i=null;
  for(let n=0;n<8&&!i;n++){let sc=pick(src),a=Math.random()*6.283,d=Math.random()*sc.r*.85,p=snap({x:sc.x+Math.cos(a)*d,y:sc.y+Math.sin(a)*d}),k=pick(CAMKINDS),
      o={kind:k,title:TITLE[k],need:NEED[k],x:p.x,y:p.y,active:true,time:Math.round(40*(1-diff()*.45)),camOnly:true};initInc(o);
    if(p.t==='h')o.y+=Math.random()<.5?-12:12;else o.x+=Math.random()<.5?-12:12;
    if(camFor(o)||Math.hypot(o.x-sc.x,o.y-sc.y)<sc.r)i=o}
  if(!i)return false;i.time+=i.xt||0;camBonus(i);incidents.push(i);target=i;SFX.alert();
  say(i.cam?'Kamera '+CAMTYPES[i.cam.type].name+' CAM-'+i.cam.n+' wykry\u0142a zdarzenie: '+i.title+' (+'+CAMTYPES[i.cam.type].bonus+' s)':'Dron Motorola wykry\u0142 zdarzenie: '+i.title+'.');renderUI();return true}
function drawCamBadge(i,t){needDots(i,t);let p=1+Math.sin(t*4)*.12;g.strokeStyle='rgba(255,90,82,.85)';g.lineWidth=2;g.setLineDash([5,5]);g.beginPath();g.arc(0,0,38*p,0,7);g.stroke();g.setLineDash([]);
  let by=-64+Math.sin(t*3)*3;g.fillStyle='#ff5a52';g.beginPath();g.moveTo(-8,by+15);g.lineTo(8,by+15);g.lineTo(0,by+28);g.fill();g.beginPath();g.arc(0,by,20,0,7);g.fill();g.strokeStyle=T[i.need].color;g.lineWidth=4;g.stroke();
  g.fillStyle='#fff';g.font='18px sans-serif';g.textAlign='center';g.fillText('📹',0,by+6);
  g.fillStyle='rgba(7,17,28,.9)';g.beginPath();g.roundRect(-72,44,144,20,6);g.fill();g.fillStyle='#fff';g.font='bold 11px system-ui';g.fillText('Obraz z kamery • '+i.time+' s',0,58);
  if(i.working){rr(-50,68,100,8,4,'rgba(7,17,28,.9)','#527080');rr(-50,68,Math.max(6,100*i.prog/i.dur),8,4,'#6fe08f')}}
function gap(){return Math.max(4,9-level)+Math.floor(Math.random()*6)}
function promote(){let msg='AWANS! Poziom '+level+': '+RANKS[Math.min(level-1,RANKS.length-1)]+'.';
  if(level===CAMLVL)msg+=' Odblokowano kamery Motorola!';
  if(level===DRONELVL){vehicles.push(newVehicle('drone','Motorola SkyEye D1',5.5));msg+=' Dostajesz drona Motorola SkyEye D1 z kamerą – możesz nim sterować ręcznie!'}
  FX.party();say(msg)}
function drawDrone(v,t){let hv=v.path.length?0:Math.sin(t*3)*2;g.save();g.translate(v.x,v.y);
  g.fillStyle='rgba(0,0,0,.3)';g.beginPath();g.ellipse(4,16,12,5,0,0,7);g.fill();
  if(v.manual){g.strokeStyle='rgba(111,208,255,.85)';g.lineWidth=2;g.setLineDash([8,6]);g.strokeRect(-120,-67,240,135);g.setLineDash([])}
  g.translate(0,-10+hv);g.strokeStyle='#9fb3c0';g.lineWidth=3;g.beginPath();g.moveTo(-11,-11);g.lineTo(11,11);g.moveTo(11,-11);g.lineTo(-11,11);g.stroke();
  [[-11,-11],[11,-11],[-11,11],[11,11]].forEach((o,n)=>{g.fillStyle='rgba(180,220,255,.35)';g.beginPath();g.arc(o[0],o[1],7,0,7);g.fill();g.strokeStyle='rgba(255,255,255,.8)';g.lineWidth=1.5;let a=t*40+n;g.beginPath();g.moveTo(o[0]+Math.cos(a)*7,o[1]+Math.sin(a)*7);g.lineTo(o[0]-Math.cos(a)*7,o[1]-Math.sin(a)*7);g.stroke()});
  rr(-7,-7,14,14,3,'#0b4fd6','#cfe3ea');g.fillStyle='#fff';g.font='bold 10px system-ui';g.textAlign='center';g.fillText('M',0,3.5);
  g.fillStyle='#10171e';g.beginPath();g.arc(0,8,3.5,0,7);g.fill();g.fillStyle='#6fd0ff';g.beginPath();g.arc(0,8,1.5,0,7);g.fill();
  g.fillStyle=Math.floor(t*4)%2?'#6fd0ff':'#ff5a52';g.beginPath();g.arc(0,-10,2,0,7);g.fill();g.restore()}
let level,score,lives,solved,vehicles,incidents,traffic,selected,target,nextId,spawnIn,over,animTime=0,phone=null,started=false,cams=[],hov=null,peds=[];

function nC(){return 2+level}
function nR(){return 2+level}
function hy(r){return 174+180*r}
function vx(c){return 234+240*c}
function size(){return{w:240*nC()+30,h:180*nR()+30}}
function isBase(col,row){return bases.some(b=>b.x===26+240*col&&b.y===18+180*row)}
function roadsY(){let s=size(),a=[];for(let y=150;y+48<=s.h;y+=180)a.push(y);return a}
function setup(){let s=size();c.width=s.w;c.height=s.h;traffic=makeTraffic(s);
  peds=[];for(let n=0;n<Math.min(30,6+level*3);n++){let dir=n%2?1:-1;peds.push({x:Math.random()*s.w,y:hy(n%nR())+(dir>0?29:-29)+(Math.random()*4-2),dir,v:9+Math.random()*10,col:['#e0566f','#4a90d9','#e0b84a','#8fc46f','#b88be0'][n%5]})}}
// --- trasy po drogach ---
function snap(p){let s=size(),best=null,d;
  for(let r=0;r<nR();r++){d=Math.abs(p.y-hy(r));if(!best||d<best.d)best={d,x:Math.min(Math.max(p.x,30),s.w-30),y:hy(r),t:'h',i:r}}
  for(let c=0;c<nC();c++){d=Math.abs(p.x-vx(c));if(d<best.d)best={d,x:vx(c),y:Math.min(Math.max(p.y,30),s.h-30),t:'v',i:c}}
  return best}
function bestIdx(n,f,a,b){let k=0,m=1e9;for(let i=0;i<n;i++){let d=Math.abs(a-f(i))+Math.abs(b-f(i));if(d<m){m=d;k=i}}return k}
function route(S,E){let p=[{x:S.x,y:S.y}],J=(x,y)=>p.push({x,y});
  if(S.t==='h'&&E.t==='h'){if(S.i!==E.i){let c=bestIdx(nC(),vx,S.x,E.x);J(vx(c),S.y);J(vx(c),E.y)}}
  else if(S.t==='h'){J(E.x,S.y)}
  else if(E.t==='h'){J(S.x,E.y)}
  else if(S.i!==E.i){let r=bestIdx(nR(),hy,S.y,E.y);J(S.x,hy(r));J(E.x,hy(r))}
  J(E.x,E.y);return p}
// ---------- kamery Motorola ----------
let camType='lite',placing=false,mx=0,my=0;
function slots(){let a=[];for(let r=0;r<nR();r++)for(let col=0;col<nC();col++)if((col+2*r)%3===1)a.push({key:col+','+r,x:vx(col)+34,y:hy(r)-34});return a}
function camFor(i){let best=null;
  cams.forEach(cm=>{let Tp=CAMTYPES[cm.type];
    if(Math.hypot(cm.x-i.x,cm.y-i.y)<Tp.r&&(!best||Tp.bonus>CAMTYPES[best.type].bonus))best=cm});
  return best}
function camBonus(i){let cm=camFor(i);if(cm){i.time+=CAMTYPES[cm.type].bonus;i.cam=cm}}
function buyCam(sl){if(over)return;let Tp=CAMTYPES[camType];
  if(score<Tp.cost){say(Tp.name+' kosztuje '+Tp.cost+' pkt.');return}
  score-=Tp.cost;cams.push({x:sl.x,y:sl.y,n:cams.length+1,type:camType});placing=false;markCam();
  SFX.ok();say('Zamontowano '+Tp.name+' CAM-'+cams.length+' (+'+Tp.bonus+' s).');saveGame();renderUI()}
function placeCam(x,y){if(cams.some(k=>Math.hypot(k.x-x,k.y-y)<40)){say('Za blisko innej kamery – wybierz inne miejsce.');return}buyCam({x,y})}
function eta(v,i){let p=plan(v,{x:i.x,y:i.y},true),d=0,x=v.x,y=v.y;p.forEach(q=>{d+=Math.hypot(q.x-x,q.y-y);x=q.x;y=q.y});return Math.max(1,Math.round(d/(v.speed*60)))}
function toggleManual(v){
  if(v.manual){v.manual=false;goHome(v);say(v.name+' wraca do bazy.');renderUI();return}
  if(v.bat<15){say('Za niska bateria drona.');return}
  vehicles.forEach(w=>{if(w!==v&&w.manual){w.manual=false;goHome(w)}});
  v.manual=true;v.inc=null;v.status='Sterowany';v.path=[];selected=v.id;
  say('Sterujesz dronem '+v.name+': WASD / strzałki lub kliknięcie na mapie. Obraz w panelu kamer.');renderUI()}
const KEYS={};
addEventListener('keydown',e=>{KEYS[e.code]=true;if(!mg&&e.code.indexOf('Arrow')===0&&vehicles.some(v=>v.manual))e.preventDefault()});
addEventListener('keyup',e=>{KEYS[e.code]=false});
addEventListener('blur',()=>{for(const k in KEYS)KEYS[k]=false});
function droneOf(){return vehicles.find(v=>v.kind==='drone'&&v.manual&&v.id===selected)||vehicles.find(v=>v.kind==='drone'&&v.manual)}
function recall(v){if(v.status!=='W drodze')return;goHome(v);say(v.name+' wraca do bazy.');renderUI()}
function plan(v,dest,onRoad){let S=snap(v),E=snap(dest);
  if(onRoad){let o=((v.id%3)-1)*14;if(E.t==='h')E.x+=o;else E.y+=o}
  let p=route(S,E);if(!onRoad)p.push({x:dest.x,y:dest.y});return p}
function parkPos(kind){let b=bases.find(b=>b.kind===(kind==='drone'?'police':kind)),n=vehicles.filter(v=>v.kind===kind).length;return kind==='drone'?[b.x+30+(n%4)*38,b.y+60]:[b.x+30+(n%4)*38,b.y+98]}
function newVehicle(kind,name,speed){let p=parkPos(kind);return{id:nextId++,kind,name,x:p[0],y:p[1],home:p,speed,status:'Postój',path:[],ang:0,inc:null,bat:100,manual:false}}
function reset(){gt=0;cams=[];level=1;score=0;lives=3;solved=0;vehicles=[];incidents=[];selected=null;target=null;nextId=1;spawnIn=3;over=false;
  [['fire','Scania P360',3.1],['police','Škoda Octavia',3.7],['medical','Mercedes Sprinter',3.4]].forEach(a=>vehicles.push(newVehicle(a[0],a[1],a[2])));
  setup();say('Zmiana rozpoczęta. Czekaj na pierwsze zgłoszenie.');renderUI()}
function say(t){$('msg').textContent=t}

function build(){
  let s=size(),kind=Math.random()<.4?pick(ROAD):pick(CITY),x,y;
  if(ROAD.includes(kind)){let ys=roadsY();y=ys[Math.floor(Math.random()*ys.length)]+24;x=60+Math.random()*(s.w-120)}
  else{let C=Math.floor((s.w-26)/240),R=Math.floor((s.h-18)/180),col,row;
    do{col=Math.floor(Math.random()*C);row=Math.floor(Math.random()*R)}while(isBase(col,row)||26+240*col+176>s.w||18+180*row+116>s.h);
    x=26+240*col+88;y=18+180*row+58}
  let i=initInc({kind,title:TITLE[kind],need:NEED[kind],x,y,active:true,time:90});
  return i}

const pick=a=>a[Math.floor(Math.random()*a.length)];
const GEN=[k=>({who:'Przypadkowy świadek',p:1.05,open:'Jestem na miejscu i widzę: '+TITLE[k].toLowerCase()+'. Proszę o pomoc!',res:'Zostanę tu i będę obserwować.'}),k=>({who:'Ochroniarz z pobliskiego sklepu',p:.8,open:'Tu ochrona. Mamy sytuację: '+TITLE[k].toLowerCase()+'. Odgrodziłem teren.',res:'Nikogo nie wpuszczam, czekam na służby.'}),k=>({who:'Przestraszona nastolatka',p:1.6,open:'Nie wiem, co robić... '+TITLE[k]+'! Ludzie krzyczą!',res:'Dobrze, spróbuję się uspokoić. Proszę się pospieszyć!'}),k=>({who:'Kierowca autobusu',p:.85,open:'Zgłaszam z trasy: '+TITLE[k].toLowerCase()+'. Pasażerowie się niepokoją.',res:'Stoimy na poboczu. Proszę o szybką pomoc.'})];
Object.keys(DIAL).forEach(k=>GEN.slice().sort(()=>Math.random()-.5).slice(0,2).forEach(f=>DIAL[k].push(f(k))));
function reply(k){
  let D=phone.D,R=phone.R[k],bad=R[1]<60;$('ph-btns').innerHTML='';
  if(bad){lives--;SFX.fail();renderUI();say(lives>0?'Skarga dzwoniącego! Zaufanie spadło'+(lives===1?' – jeszcze jedna i cię zwolnią!':'.'):'Skarga dzwoniącego!')}
  bubble('p',R[0],()=>bubble('c',bad?pick(ANGRY):D.res,()=>{
    if(bad&&lives<=0){setTimeout(fired,900);return}
    bubble('c',pick(DET),()=>{let R2=pick(REP2).slice().sort(()=>Math.random()-.5);phone.R2=R2;phone.s1=R[1];phone.bad1=bad;
      $('ph-btns').innerHTML=R2.map((r,j)=>'<button data-ph="r2" data-k="'+j+'">'+r[0]+'</button>').join('')},D.p)},bad?1:D.p))}
function reply2(j){
  let D=phone.D,R=phone.R2[j],bad=R[1]<60,s1=phone.s1,b1=phone.bad1;$('ph-btns').innerHTML='';
  if(bad){lives--;SFX.fail();renderUI();say(lives>0?'Skarga dzwoniącego! Zaufanie spadło.':'Skarga dzwoniącego!')}
  bubble('p',R[0],()=>bubble('c',bad?pick(ANGRY):pick(OKC),()=>{
    if(bad&&lives<=0){setTimeout(fired,900);return}
    bubble('p',pick(CLOSE),()=>setTimeout(()=>finishCall(Math.round((s1+R[1])/2),bad||b1),350))},bad?1:D.p))}
function fired(){
  if(!phone)return;phone=null;endPhone();over='fired';SFX.fail();say('Zostałeś zwolniony z dyspozytorni!');renderUI()}
function endPhone(){$('phone').hidden=true;$('ph-ico').textContent='📞';if('speechSynthesis' in window)speechSynthesis.cancel();SFX.hang()}
function camTxt(i){return i.cam?' • '+CAMTYPES[i.cam.type].name+' CAM-'+i.cam.n+': +'+CAMTYPES[i.cam.type].bonus+' s':''}
function finishCall(time,bad){
  if(!phone)return;let i=phone.inc;i.time=Math.round(time*.65*(1-diff()*.45));i.time+=i.xt||0;camBonus(i);phone=null;endPhone();
  incidents.push(i);target=i;SFX.alert();
  say('Nowe zgłoszenie: '+i.title+(bad?' (po skardze masz mniej czasu)':time<90?' (rozmowa skróciła czas)':'')+camTxt(i));renderUI()}
function missed(rejected){
  if(!phone)return;stopRing();let i=phone.inc;i.time=Math.round(26*(1-diff()*.45));i.time+=i.xt||0;camBonus(i);phone=null;endPhone();
  incidents.push(i);target=i;SFX.alert();
  say((rejected?'Odrzucono połączenie.':'Nieodebrane połączenie!')+' Zgłoszenie: '+i.title+' (mało czasu).'+camTxt(i));renderUI()}
$('ph-btns').onclick=e=>{let b=e.target.closest('button');if(!b||!phone)return;let a=b.dataset.ph;
  if(a==='ans')answer();else if(a==='rej')missed(true);else if(a==='r')reply(+b.dataset.k);else if(a==='r2')reply2(+b.dataset.k)};
function dispatch(v,i){if(!v||!i||!i.active||v.status==='Pracuje'||phone||over)return;if(v.kind==='drone'&&v.bat<15){say('Za niska bateria drona '+v.name+' – poczekaj na naładowanie w bazie.');return}
  v.manual=false;v.inc=i;v.status='W drodze';v.path=v.kind==='drone'?[{x:i.x,y:i.y-30}]:plan(v,{x:i.x,y:i.y},true);SFX.radio();SFX.siren();speak(v.name+', wyjazd do zgłoszenia.',.75);say(v.name+' wyjeżdża do zgłoszenia.');renderUI()}
function goHome(v){v.inc=null;v.status='Wraca';v.path=v.kind==='drone'?[{x:v.home[0],y:v.home[1]}]:plan(v,{x:v.home[0],y:v.home[1]},false)}
function act(){
  let i=incidents.find(i=>i.active);if(!i){say('Brak aktywnego zgłoszenia.');return}
  let ok=w=>w.inc===i&&w.status==='Na miejscu'&&w.kind!=='drone'&&i.todo.includes(w.kind),v=vehicles.find(w=>w.id===selected);
  if(!(v&&ok(v)))v=vehicles.find(ok)||v;
  if(!v||v.inc!==i||v.status!=='Na miejscu'){say(v&&v.status==='Pracuje'?'Ta jednostka już pracuje.':'Wybrana jednostka musi najpierw dojechać na miejsce.');return}
  if(v.kind==='drone'||!i.todo.includes(v.kind)){say('Ta jednostka nie pomoże. Potrzebne: '+i.todo.map(k=>T[k].n).join(', ')+'.');return}
  startMini(v,i)}
function unitDone(v,i){
  v.work=null;i.qs.push(v.q==null?.55:v.q);i.todo=i.todo.filter(k=>k!==v.kind);i.doing=i.doing.filter(w=>w!==v);i.working=i.doing.length>0;goHome(v);
  if(!i.todo.length)finishInc(i);
  else{say('Zadanie wykonane: '+T[v.kind].n+'. Zostało: '+i.todo.map(k=>T[k].n).join(', ')+'.');SFX.ok();renderUI()}}
function finishInc(i){
  let q=i.qs.reduce((a,b)=>a+b,0)/i.qs.length,pts=Math.round((100+i.time)*GMULT[gradeOf(q)]*(1+.4*(i.needs.length-1))),
  vd=VERD[gradeOf(q)];
  score+=pts;if(q>=.25)solved++;if(q<.25){lives--;if(lives<=0)over='fired'}else if(q>=.99&&lives<3)lives++;
  i.active=false;i.working=false;i.doing=[];vehicles.forEach(w=>{if(w.inc===i)goHome(w)});
  say(vd+(i.needs.length>1?' (współpraca służb)':'')+': +'+pts+' pkt'+(q<.25?' (zaufanie spadło)':'')+'.');spawnIn=gap();if(q<.25)SFX.fail();else SFX.ok();FX.burst(i.x,i.y,q<.25?'smoke':'conf');
  if(q>=.25&&solved%4===0){level++;setup();SFX.lvl();promote()}
  saveGame();renderUI()}
function buy(k){let a=SHOP[k];if(score<a[2]||(a[0]==='drone'&&level<DRONELVL))return;score-=a[2];vehicles.push(newVehicle(a[0],a[1].split(' • ')[0],a[3]));say('Kupiono: '+a[1]);SFX.ok();saveGame();renderUI()}

// ---------- mini gry: realistyczne procedury ratunkowe (zbliżenie + przeciąganie) ----------
let mg=null,gt=0;
function diff(){return Math.min(1,(level-1)*.18+gt/600)}
const MW=640,MH=400,clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const GMULT={S:1.6,A:1.25,B:1,C:.7,D:.4,F:0},GFAC={S:.5,A:.6,B:.8,C:1,D:1.2,F:1.4},GCOL={S:'#ffd34a',A:'#4fe08f',B:'#9be86f',C:'#ffe08a',D:'#ff9f4a',F:'#ff4b45'};
const VERD={S:'Akcja wzorowa',A:'Akcja udana',B:'Akcja zakończona',C:'Akcja z trudem',D:'Akcja ledwo się udała',F:'Ratunek nieudany'};
function gradeOf(q){return q>=.92?'S':q>=.78?'A':q>=.6?'B':q>=.4?'C':q>=.25?'D':'F'}
function poolFor(v,i){let sv=v.kind,k=i.kind;
  if(sv==='fire'){if(k==='gas')return['gas'];if(k==='power')return['power'];if(k==='flood')return['flood'];if(k==='lift')return['lift'];if(k==='rescue')return['cat'];
    if(['crash','pileup','truck'].includes(k))return['crashFire'];if(k==='carfire')return['fireCar'];if(k==='smoke')return['fireBin'];return['fireBuilding']}
  if(sv==='medical'){if(k==='heart')return['cardiac'];if(['hitrun','bike','crash','pileup'].includes(k))return['trauma'];return['collapse','trauma']}
  if(['crash','pileup','truck'].includes(k))return['crashPolice'];if(k==='wrongway')return['wrongway'];if(k==='drunk')return['drunk'];if(k==='burglary')return['burglary'];if(k==='fight')return['fight'];return['theft']}
function beginWork(v,i,f){v.status='Pracuje';v.work=i;v.prog=0;v.dur=DUR[i.kind]*f;i.doing.push(v);i.working=true;say(ACT[i.kind]+'… to potrwa chwilę.');SFX.pick();renderUI()}
// --- pomocnicze ---
function mP(M,x,y,col,n,sp,life,gr){for(let k=0;k<n;k++){let a=Math.random()*6.283,sv=(sp||80)*(.3+Math.random());M.pt.push({x,y,vx:Math.cos(a)*sv,vy:Math.sin(a)*sv,l:0,m:(life||.7)*(.6+Math.random()*.6),c:col,r:2+Math.random()*2.5,g:gr||0})}}
function mT(M,x,y,txt,col){M.ft.push({x,y,txt,col,l:0})}
function mHit(M,x,y,txt,col){M.combo++;M.best=Math.max(M.best,M.combo);M.bonus=Math.min(40,M.bonus+Math.min(M.combo,8)*.8);mT(M,x,y,txt,col||'#4fe08f')}
function mMiss(M,x,y,txt){M.combo=0;M.shake=.35;SFX.fail();mT(M,x,y,txt||'Pudło!','#ff4b45')}
function dang(M,x){M.danger=Math.min(1,(M.danger||0)+x)}
function rr2(m,x,y,w,h,r,f,st){m.beginPath();m.roundRect(x,y,w,h,r);if(f){m.fillStyle=f;m.fill()}if(st){m.strokeStyle=st;m.lineWidth=1.5;m.stroke()}}
function tx(m,t,x,y,sz,col,al){m.font='bold '+sz+'px system-ui';m.fillStyle=col||'#fff';m.textAlign=al||'left';m.fillText(t,x,y)}
function wrap(m,text,x,y,w,lh,col,sz,al){m.font=sz+'px system-ui';m.fillStyle=col;m.textAlign=al||'left';let line='';
  text.split(' ').forEach(wd=>{let t2=line?line+' '+wd:wd;if(m.measureText(t2).width>w&&line){m.fillText(line,x,y);y+=lh;line=wd}else line=t2});if(line)m.fillText(line,x,y);return y}
function bgGrad(m,a,b){let gr=m.createLinearGradient(0,0,0,MH);gr.addColorStop(0,a);gr.addColorStop(1,b);m.fillStyle=gr;m.fillRect(0,0,MW,MH)}
function road(m,y1,y2){bgGrad(m,'#27331f','#1d2a1a');m.fillStyle='#2f353c';m.fillRect(0,y1,MW,y2-y1);m.fillStyle='#c9cfc4';m.fillRect(0,y1-6,MW,6);m.fillRect(0,y2,MW,6);
  m.strokeStyle='rgba(235,228,160,.55)';m.lineWidth=3;m.setLineDash([30,22]);m.beginPath();m.moveTo(0,(y1+y2)/2);m.lineTo(MW,(y1+y2)/2);m.stroke();m.setLineDash([])}
function sPanel(m,t){bgGrad(m,'#1a2028','#10151b');rr2(m,40,52,MW-80,MH-70,16,'#2a323c','#4a5866');if(t)tx(m,t,MW/2,86,15,'#9fb3c0','center')}
function sYard(m){bgGrad(m,'#2d4a2a','#1f3320');m.fillStyle='#3a3f46';m.fillRect(0,310,MW,90)}
function sRoom(m){bgGrad(m,'#2b323b','#232930');m.strokeStyle='rgba(255,255,255,.05)';m.lineWidth=1;for(let x=0;x<MW;x+=40){m.beginPath();m.moveTo(x,0);m.lineTo(x,MH);m.stroke()}for(let y=0;y<MH;y+=40){m.beginPath();m.moveTo(0,y);m.lineTo(MW,y);m.stroke()}}
function sFacade(m,x,y,w,h,glow){rr2(m,x,y,w,h,6,'#3a3036','#5b4a52');let cols=Math.floor(w/68),rows=Math.floor(h/76);for(let r=0;r<rows;r++)for(let c2=0;c2<cols;c2++)rr2(m,x+22+c2*68,y+18+r*76,46,54,3,glow?'#3a1a14':'#1a1218','#6a5860');
  if(glow){let gr=m.createRadialGradient(x+w/2,y+h/2,10,x+w/2,y+h/2,w*.7);gr.addColorStop(0,'rgba(255,90,40,'+glow+')');gr.addColorStop(1,'rgba(255,90,40,0)');m.fillStyle=gr;m.fillRect(x-60,y-40,w+120,h+80)}}
function person(m,x,y,col,sz,ph){sz=sz||1;let sw=Math.sin(ph||0)*3*sz;m.fillStyle='rgba(0,0,0,.35)';m.beginPath();m.ellipse(x+2,y+12*sz,10*sz,4*sz,0,0,7);m.fill();m.fillStyle='#222';m.fillRect(x-5*sz,y+5*sz,4*sz,8*sz+sw);m.fillRect(x+sz,y+5*sz,4*sz,8*sz-sw);m.fillStyle=col;m.beginPath();m.arc(x,y,10*sz,0,7);m.fill();m.fillStyle='#f0c8a0';m.beginPath();m.arc(x,y-10*sz,5.5*sz,0,7);m.fill()}
function coneS(m,x,y,s){s=s||1;m.fillStyle='rgba(0,0,0,.4)';m.beginPath();m.ellipse(x+3,y+14*s,13*s,4*s,0,0,7);m.fill();m.fillStyle='#ff7a2e';m.beginPath();m.moveTo(x,y-20*s);m.lineTo(x+13*s,y+13*s);m.lineTo(x-13*s,y+13*s);m.closePath();m.fill();m.fillStyle='#fff';m.fillRect(x-8*s,y-3*s,16*s,5*s);m.fillStyle='#222';m.fillRect(x-15*s,y+13*s,30*s,4*s)}
function triS(m,x,y,s){s=s||1;m.fillStyle='rgba(0,0,0,.35)';m.beginPath();m.ellipse(x+3,y+12*s,18*s,5*s,0,0,7);m.fill();m.fillStyle='#d9322b';m.beginPath();m.moveTo(x,y-22*s);m.lineTo(x+22*s,y+14*s);m.lineTo(x-22*s,y+14*s);m.closePath();m.fill();m.fillStyle='#fff';m.beginPath();m.moveTo(x,y-12*s);m.lineTo(x+13*s,y+9*s);m.lineTo(x-13*s,y+9*s);m.closePath();m.fill();m.fillStyle='#ff9a2e';m.beginPath();m.moveTo(x,y-6*s);m.lineTo(x+7*s,y+6*s);m.lineTo(x-7*s,y+6*s);m.closePath();m.fill()}
function flame(m,x,y,s,t,k){for(let l=0;l<3;l++){let sc=s*(1-l*.28),fl=Math.sin(t*9+k+l*1.7)*.12;m.fillStyle=['#e8432a','#ff8a2a','#ffd45a'][l];m.beginPath();m.moveTo(x-14*sc,y+12*sc);m.quadraticCurveTo(x-22*sc,y-14*sc,x+fl*22*sc,y-46*sc*(1+fl));m.quadraticCurveTo(x+20*sc,y-14*sc,x+14*sc,y+12*sc);m.closePath();m.fill()}
  let gr=m.createRadialGradient(x,y,2,x,y,60*s);gr.addColorStop(0,'rgba(255,160,60,.35)');gr.addColorStop(1,'rgba(255,160,60,0)');m.fillStyle=gr;m.fillRect(x-60*s,y-60*s,120*s,120*s)}
function miniCar(m,x,y,len,w,col,tp,flip,ang){m.save();m.translate(x,y);if(ang)m.rotate(ang);if(flip)m.scale(-1,1);m.fillStyle='rgba(0,0,0,.35)';m.beginPath();m.ellipse(3,w/2,len/2,w/2.3,0,0,7);m.fill();
  rr2(m,-len/2,-w/2,len,w,tp==='bus'||tp==='truck'?5:10,col,'rgba(255,255,255,.6)');m.fillStyle='rgba(30,50,60,.9)';
  if(tp==='bus'){for(let k=-3;k<=2;k++)m.fillRect(k*len/8-3,-w/2+5,len/9,w-10)}
  else if(tp==='truck'){rr2(m,-len/2+5,-w/2+5,len*.6,w-10,3,'#e8e8e0');rr2(m,len*.12,-w/2+5,len*.26,w-10,4,'#27414d')}
  else rr2(m,-len*.2,-w/2+5,len*.5,w-10,5,'#27414d');
  m.fillStyle='#fff6c8';m.fillRect(len/2-4,-w/2+4,4,6);m.fillRect(len/2-4,w/2-10,4,6);m.restore()}
function projPath(pts,x,y){let tot=0,segs=[];for(let k=0;k<pts.length-1;k++){let l=Math.hypot(pts[k+1][0]-pts[k][0],pts[k+1][1]-pts[k][1]);segs.push(l);tot+=l}
  let best={d:1e9,s:0},cum=0;for(let k=0;k<segs.length;k++){let ax=pts[k][0],ay=pts[k][1],bx=pts[k+1][0],by=pts[k+1][1],dx=bx-ax,dy=by-ay,t=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1),0,1),px=ax+dx*t,py=ay+dy*t,d=Math.hypot(x-px,y-py);
    if(d<best.d)best={d,s:(cum+t*segs[k])/tot};cum+=segs[k]}return best}
function pathAt(pts,s){let tot=0,segs=[];for(let k=0;k<pts.length-1;k++){let l=Math.hypot(pts[k+1][0]-pts[k][0],pts[k+1][1]-pts[k][1]);segs.push(l);tot+=l}
  let d=s*tot;for(let k=0;k<segs.length;k++){if(d<=segs[k]||k===segs.length-1){let t=clamp(d/segs[k],0,1);return[pts[k][0]+(pts[k+1][0]-pts[k][0])*t,pts[k][1]+(pts[k+1][1]-pts[k][1])*t,Math.atan2(pts[k+1][1]-pts[k][1],pts[k+1][0]-pts[k][0])]}d-=segs[k]}return[pts[0][0],pts[0][1],0]}
const TRI=[
['Poszkodowany nie oddycha i nie reaguje. Co robisz najpierw?',['Zaczynasz uciskać klatkę piersiową','Dajesz mu pić','Układasz go do snu'],'Przy braku oddechu natychmiast zaczynamy uciski klatki piersiowej (RKO).'],
['Silne krwawienie z ramienia. Co robisz?',['Uciskasz ranę opatrunkiem','Zdejmujesz opatrunek, by obejrzeć','Polewasz ranę alkoholem'],'Bezpośredni ucisk jałowym opatrunkiem to podstawa zatrzymania krwotoku.'],
['Podejrzenie urazu kręgosłupa po wypadku. Co robisz?',['Nie ruszasz poszkodowanego','Sadzasz go dla wygody','Prowadzisz go do karetki'],'Bez potrzeby nie poruszamy osoby z urazem kręgosłupa – ryzyko uszkodzenia rdzenia.'],
['Ból w klatce piersiowej i duszność. Co robisz?',['Sadzasz, uspokajasz, czekasz na pomoc','Każesz biegać','Dajesz jeść'],'Półsiedząca pozycja i spokój odciążają serce do przyjazdu zespołu.'],
['Osoba nieprzytomna, ale oddycha. Co robisz?',['Układasz w pozycji bocznej ustalonej','Układasz na plecach z poduszką','Potrząsasz za ramiona'],'Pozycja boczna chroni drogi oddechowe przed zachłyśnięciem.'],
['Udar: opada kącik ust, mowa niewyraźna. Co robisz?',['Wzywasz pomoc i zapamiętujesz godzinę','Czekasz, aż przejdzie','Dajesz aspirynę'],'Udar to walka z czasem – ważna jest godzina początku objawów.'],
['Osoba zasłabła, jest blada i spocona. Co robisz?',['Kładziesz i unosisz nogi','Stawiasz na nogi','Dajesz zimny prysznic'],'Uniesienie nóg poprawia dopływ krwi do mózgu.'],
['Podejrzenie złamania nogi. Co robisz?',['Unieruchamiasz kończynę','Nastawiasz kość','Każesz stanąć na nogi'],'Unieruchomienie ogranicza ból i dalsze uszkodzenia.']];
const CCOL=[['czerwony','#d9534f'],['niebieski','#4a90d9'],['żółty','#e0b84a'],['zielony','#4c9b70'],['biały','#e8e8e0']];
const CTYP=[['sedan','sedan',42],['van','van',48],['bus','autobus',78],['truck','ciężarówka',66],['hatch','hatchback',36]];
// ===== klasyczne gry (używane jako kroki procedur) =====
function hoseSpawn(M,x,y){let z=M.zone;M.spawned++;M.fl.push({x:clamp(x===undefined?z[0]+Math.random()*(z[1]-z[0]):x,z[0],z[1]),y:clamp(y===undefined?z[2]+Math.random()*(z[3]-z[2]):y,z[2],z[3]),hp:1,age:0,size:.8})}
function triQ(M){let q=M.qs[M.qi];M.opts=q[1].map((a,k)=>({a,c:k===0})).sort(()=>Math.random()-.5);M.q0=M.t;M.fb=0;M.ans=-2}
function triAns(M,j){if(M.fb>0)return;let ok=j>=0&&M.opts[j].c;M.ans=j;M.fb=ok?1.4:2.6;
  if(ok){let left=1-(M.t-M.q0)/M.tl;M.sc+=.7+.3*clamp(left,0,1);mHit(M,MW/2,120,'Dobrze!');SFX.ok()}else{mMiss(M,MW/2,120,j<0?'Czas minął!':'Źle!');dang(M,.08)}}
function chPerson(M,sus,k){let a=Math.random()*6.283,sp=sus?80+M.d*70:44+Math.random()*34;
  return{x:30+Math.random()*(MW-60),y:80+Math.random()*(MH-120),vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,sp,sus,ph:Math.random()*6,ch:1+Math.random()*2,
    col:sus?'#e0443f':['#4a90d9','#e0b84a','#8fc46f','#b88be0','#e8e8e0','#4cc3c3'][k%6]}}
const OLD={
hose:{desc:'Przytrzymaj przycisk myszy (lub spację) i celuj strumieniem u podstawy płomieni. Pilnuj zbiornika – ogień się rozprzestrzenia!',
 init(M){let k=M.i.kind;M.th=k==='carfire'?'car':k==='smoke'?'bin':'building';
  M.zone=M.th==='car'?[250,430,200,300]:M.th==='bin'?[300,380,250,310]:[150,490,110,300];
  M.T=13-2*M.d;M.fl=[];M.spawned=0;M.ext=0;M.tank=100;M.nx=.3;M.maxSp=(M.th==='bin'?4:6)+Math.round(M.d*4);hoseSpawn(M);hoseSpawn(M)},
 update(M,dt){let on=M.ptr.down&&M.tank>3;M.spray=on;M.tank=clamp(M.tank+(on?-24:12)*dt,0,100);
  if(M.spawned<M.maxSp&&M.t>=M.nx){M.nx=M.t+1.2-.5*M.d;hoseSpawn(M)}
  if(on){let dx=M.ptr.x-MW/2,dy=M.ptr.y-(MH-30),dist=Math.hypot(dx,dy)||1,sp=520;for(let k=0;k<3;k++)M.pt.push({x:MW/2,y:MH-30,vx:dx/dist*sp+(Math.random()-.5)*40,vy:dy/dist*sp+(Math.random()-.5)*40,l:0,m:Math.max(.12,dist/sp),c:'#8fdcff',r:2.8,g:0})}
  M.fl.forEach(f=>{if(f.hp<=0)return;f.age+=dt;f.size=.8+Math.min(1,f.age/7)*.5;
    if(!f.child&&f.age>4.8&&M.spawned<M.maxSp+4){f.child=true;hoseSpawn(M,f.x+(Math.random()*90-45),f.y+(Math.random()*50-25))}
    if(on&&Math.hypot(f.x-M.ptr.x,f.y-M.ptr.y)<46){f.hp-=1.7*dt;if(f.hp<=0){M.ext++;mHit(M,f.x,f.y-34,'Ugaszone!');mP(M,f.x,f.y-10,'#cfd8dc',14,70,.9,-30);SFX.blip()}}});
  let alive=M.fl.filter(f=>f.hp>0).length;
  if(M.t>=M.T||(M.spawned>=M.maxSp&&alive===0))finishMini(M,M.ext/Math.max(1,M.spawned)-alive*.06)},
 draw(M,m){bgGrad(m,'#1b0f17','#2a1620');
  if(M.th==='building')sFacade(m,110,60,420,250,.15);
  else if(M.th==='car'){m.fillStyle='#2f353c';m.fillRect(0,170,MW,170);miniCar(m,340,255,200,86,'#7b8793','sedan',false);m.fillStyle='rgba(0,0,0,.4)';m.fillRect(330,215,90,80)}
  else{m.fillStyle='#34393f';m.fillRect(0,150,MW,200);rr2(m,290,230,100,90,8,'#3f5a47','#6a8a72')}
  m.fillStyle='#2b2a2e';m.fillRect(0,MH-44,MW,44);rr2(m,260,MH-40,120,30,6,'#df4936','#f7d36b');
  M.fl.forEach(f=>{if(f.hp>0)flame(m,f.x,f.y,f.size*(.5+.5*f.hp),M.t,f.x)});
  m.strokeStyle=M.spray?'#8fdcff':'rgba(255,255,255,.6)';m.lineWidth=2;m.setLineDash(M.spray?[]:[6,6]);m.beginPath();m.arc(M.ptr.x,M.ptr.y,46,0,7);m.stroke();m.setLineDash([]);
  rr2(m,16,MH-130,20,96,5,'rgba(0,0,0,.55)');m.fillStyle=M.tank<25?'#ff4b45':'#4fb4ff';m.fillRect(18,MH-128+92*(1-M.tank/100),16,92*M.tank/100);tx(m,'H2O',12,MH-138,11,'#fff')}},
cpr:{desc:'Naciskaj przycisk / spację / klik dokładnie, gdy ucisk jest na zielonej linii. Rytm: 100–120 uciśnięć na minutę.',
 init(M){let bpm=104+16*M.d;M.iv=60/bpm;M.N=14;M.notes=[];for(let k=0;k<M.N;k++)M.notes.push({t:1.3+k*M.iv,res:null});M.T=1.3+M.N*M.iv+.4;M.ecg=[];M.pulse=0;M.score=0;M.pw=.07-.02*M.d;M.gw=.15-.03*M.d},
 update(M,dt){M.pulse=Math.max(0,M.pulse-dt*4);
  M.notes.forEach(n=>{if(n.res===null&&M.t>n.t+M.gw){n.res=0;mMiss(M,440,330,'Za późno!')}});
  M.ecg.push(M.pulse>.6?-1:Math.sin(M.t*30)*.05);if(M.ecg.length>150)M.ecg.shift();
  if(M.notes.every(n=>n.res!==null))finishMini(M,M.score/M.N)},
 down(M){let n=M.notes.find(n=>n.res===null&&Math.abs(M.t-n.t)<=M.gw+.07);
  if(!n){mMiss(M,440,330,'Za wcześnie!');M.score=Math.max(0,M.score-.15);return}
  let e=Math.abs(M.t-n.t);
  if(e<=M.pw){n.res=1;M.score+=1;mHit(M,440,330,'Perfect!','#ffd34a');SFX.pick()}
  else if(e<=M.gw){n.res=.65;M.score+=.65;mHit(M,440,330,'Dobrze','#4fe08f');SFX.blip()}
  else{n.res=0;mMiss(M,440,330,M.t<n.t?'Za wcześnie!':'Za późno!')}
  M.pulse=1;mP(M,440,320,'#ff6b8a',8,80,.5)},
 draw(M,m){bgGrad(m,'#0b1a2a','#10283d');
  rr2(m,30,52,580,84,8,'rgba(0,0,0,.45)','#1f4a63');m.strokeStyle='#4fe08f';m.lineWidth=2;m.beginPath();M.ecg.forEach((v,k)=>{let x=36+k*3.8,y=94+v*30;if(k)m.lineTo(x,y);else m.moveTo(x,y)});m.stroke();
  rr2(m,50,190,230,150,16,'#2e4a5e','#4b6c82');let ch=1-.12*M.pulse;m.fillStyle='#f0c8a0';m.beginPath();m.ellipse(165,240,70,40*ch,0,0,7);m.fill();
  m.fillStyle='#e8ece9';m.fillRect(130,200+(M.pulse*10),70,24);m.fillStyle='#4a90d9';m.beginPath();m.arc(165,200+(M.pulse*14),22,0,7);m.fill();
  let hs=1+.28*M.pulse;m.save();m.translate(165,300);m.scale(hs,hs);m.fillStyle='#e0566f';m.beginPath();m.moveTo(0,18);m.bezierCurveTo(-36,-4,-20,-30,0,-14);m.bezierCurveTo(20,-30,36,-4,0,18);m.fill();m.restore();
  tx(m,Math.round(60/M.iv)+' uciśnięć/min',165,370,14,'#9fd0dc','center');
  rr2(m,392,150,96,230,12,'rgba(255,255,255,.06)','rgba(255,255,255,.18)');
  m.strokeStyle='rgba(79,224,143,.3)';m.lineWidth=14;m.beginPath();m.arc(440,320,24,0,7);m.stroke();m.strokeStyle='#4fe08f';m.lineWidth=3;m.beginPath();m.arc(440,320,24,0,7);m.stroke();
  M.notes.forEach(n=>{if(n.res!==null)return;let y=320-(n.t-M.t)*190;if(y<158||y>372)return;m.fillStyle='#ff6b8a';m.beginPath();m.arc(440,y,17,0,7);m.fill();m.strokeStyle='#fff';m.lineWidth=2;m.stroke()});
  tx(m,'Uciśnięcia: '+M.notes.filter(n=>n.res!==null).length+'/'+M.N,540,260,13,'#cfe3ef','center')}},
triage:{desc:'Wybierz właściwą decyzję, zanim skończy się czas.',
 init(M){M.nq=M.nq||2;M.qs=TRI.slice().sort(()=>Math.random()-.5).slice(0,M.nq);M.qi=0;M.tl=9-3*M.d;M.sc=0;triQ(M)},
 frac(M){return M.fb>0?null:1-(M.t-M.q0)/M.tl},
 update(M,dt){if(M.fb>0){M.fb-=dt;if(M.fb<=0){M.qi++;if(M.qi>=M.nq)finishMini(M,M.sc/M.nq);else triQ(M)}}else if(M.t-M.q0>M.tl)triAns(M,-1)},
 down(M,x,y){if(M.fb>0)return;let j=Math.floor((y-150)/62);if(x>50&&x<590&&j>=0&&j<3&&(y-150)%62<52)triAns(M,j)},
 draw(M,m){bgGrad(m,'#0f1f2e','#14293b');if(M.qi>=M.nq)return;let q=M.qs[M.qi];
  tx(m,'Pytanie '+(M.qi+1)+'/'+M.nq,50,70,13,'#7fa0b5');wrap(m,q[0],MW/2,100,540,24,'#fff',19,'center');
  M.opts.forEach((o,j)=>{let st='#2a4256',f='#173048';if(M.fb>0){if(o.c){f='#1d5a35';st='#4fe08f'}else if(j===M.ans){f='#5a1d24';st='#ff4b45'}}
    rr2(m,50,150+j*62,540,52,10,f,st);tx(m,o.a,70,183+j*62,16,'#fff')});
  if(M.fb>0)wrap(m,q[2],MW/2,362,560,18,M.ans>=0&&M.opts[M.ans].c?'#9be8b4':'#ffb4ae',14,'center')}},
aed:{desc:'Przytrzymaj przycisk, by naładować defibrylator, i puść w zielonej strefie. Nie przeładuj! 3 wstrząsy. Pamiętaj: „odsuń się”!',
 init(M){M.T=24-5*M.d;M.n=3;M.k=0;M.ch=0;M.on=false;M.sc=0;M.z=.55+Math.random()*.3;M.w=.2-.09*M.d;M.wait=0;M.flash=0;M.ok=null;M.ecg=[]},
 update(M,dt){M.flash=Math.max(0,M.flash-dt*2.5);
  if(M.t>=M.T&&!M.on){finishMini(M,M.sc/M.n*.9);return}
  if(M.wait>0){M.wait-=dt;if(M.wait<=0){M.k++;if(M.k>=M.n)finishMini(M,M.sc/M.n);else{M.ch=0;M.z=.55+Math.random()*.3;M.ok=null}}}
  else if(M.on){M.ch+=dt*(.62+.28*M.d);if(M.ch>=1){M.ch=1;M.on=false;M.ok=false;mMiss(M,MW/2,130,'Przeładowanie!');M.wait=1.1}}
  M.ecg.push(M.ok?Math.sin(M.t*26)*.4:.04*Math.sin(M.t*50));if(M.ecg.length>150)M.ecg.shift()},
 down(M){if(M.wait>0||M.ch>=1)return;M.on=true;tone(200,.3,'sawtooth',.05)},
 up(M){if(!M.on)return;M.on=false;let e=Math.abs(M.ch-M.z);
  if(e<=M.w/2){M.sc+=1-.3*(e/(M.w/2));M.ok=true;M.flash=1;mHit(M,MW/2,130,'Wstrząs skuteczny!');mP(M,MW/2,200,'#fff2a8',22,160,.5);SFX.ok()}
  else{M.ok=false;mMiss(M,MW/2,130,M.ch<M.z?'Za słaby!':'Za mocny!')}
  M.wait=1.1},
 draw(M,m){bgGrad(m,'#101c26','#16293a');
  rr2(m,50,60,310,300,18,'#e8ece9','#9fb0a8');rr2(m,74,84,262,120,10,'#0a1a14','#2a4a3a');
  m.strokeStyle='#4fe08f';m.lineWidth=2;m.beginPath();M.ecg.forEach((v,k)=>{let x=80+k*1.7,y=146+v*36;if(k)m.lineTo(x,y);else m.moveTo(x,y)});m.stroke();
  rr2(m,120,230,170,80,12,M.on?'#d9534f':'#c0392b','#7a1f18');tx(m,M.on?'ŁADOWANIE…':'WSTRZĄS',205,278,17,'#fff','center');
  tx(m,'Wstrząs '+Math.min(M.n,M.k+1)+'/'+M.n,74,342,14,'#4a5a52');
  rr2(m,420,60,50,300,10,'rgba(0,0,0,.5)','#3a5a70');
  let zt=60+300*(1-clamp(M.z+M.w/2,0,1)),zh=300*M.w;m.fillStyle='rgba(79,224,143,.6)';m.fillRect(422,zt,46,zh);
  let fh=300*M.ch;m.fillStyle=M.ch>.92?'#ff4b45':'#6fd0ff';m.fillRect(424,60+300-fh,42,fh);
  rr2(m,510,120,90,170,16,'#2e4a5e','#4b6c82');m.fillStyle='#f0c8a0';m.beginPath();m.arc(555,96,24,0,7);m.fill();
  if(M.flash>0){m.fillStyle='rgba(255,255,255,'+(M.flash*.6)+')';m.fillRect(0,0,MW,MH)}}},
chase:{desc:'Znajdź podejrzanego w czerwonej kurtce i kliknij go 6 razy. Nie klikaj przechodniów!',
 init(M){M.T=12-2.5*M.d;M.need=6;M.tags=0;M.pen=0;M.stun=0;M.pp=[];let n=10+Math.round(M.d*7);for(let k=0;k<n;k++)M.pp.push(chPerson(M,false,k));M.su=chPerson(M,true,99)},
 update(M,dt){let all=M.pp.concat([M.su]);M.stun=Math.max(0,M.stun-dt);
  all.forEach(p=>{if(p.sus&&M.stun>0)return;p.ph+=dt*8;p.ch-=dt;if(p.ch<=0){p.ch=1+Math.random()*2;let a=Math.random()*6.283;p.vx=Math.cos(a)*p.sp;p.vy=Math.sin(a)*p.sp}
    p.x+=p.vx*dt;p.y+=p.vy*dt;if(p.x<24||p.x>MW-24)p.vx*=-1;if(p.y<70||p.y>MH-30)p.vy*=-1;p.x=clamp(p.x,24,MW-24);p.y=clamp(p.y,70,MH-30)});
  if(M.tags>=M.need)finishMini(M,clamp((M.tags-M.pen*.4)/M.need*(.9+.1*(1-M.t/M.T)),0,1));
  else if(M.t>=M.T)finishMini(M,clamp((M.tags-M.pen*.4)/M.need*.9,0,1))},
 down(M,x,y){let s=M.su;if(Math.hypot(s.x-x,s.y-y)<26){M.tags++;M.stun=.35;s.sp*=1.12;let a=Math.random()*6.283;s.vx=Math.cos(a)*s.sp;s.vy=Math.sin(a)*s.sp;mHit(M,s.x,s.y-30,'Złapany '+M.tags+'/'+M.need);mP(M,s.x,s.y,'#ffd34a',10,100,.5);SFX.ok();return}
  if(M.pp.some(p=>Math.hypot(p.x-x,p.y-y)<22)){M.pen++;dang(M,.06);mMiss(M,x,y-24,'To przechodzień!')}},
 draw(M,m){bgGrad(m,'#3a3f46','#2c3138');m.fillStyle='#565d66';m.fillRect(0,44,MW,12);m.fillRect(0,MH-18,MW,18);m.strokeStyle='rgba(235,228,160,.35)';m.lineWidth=2;m.setLineDash([22,18]);m.beginPath();m.moveTo(0,MH/2+10);m.lineTo(MW,MH/2+10);m.stroke();m.setLineDash([]);
  M.pp.concat([M.su]).sort((a,b)=>a.y-b.y).forEach(p=>person(m,p.x,p.y,p.col,1,p.ph));
  tx(m,'Złapany: '+M.tags+'/'+M.need,16,76,14,'#fff')}},
checkpoint:{desc:'Zatrzymaj (kliknij) pojazdy pasujące do opisu. Nie zatrzymuj innych – błędna kontrola kosztuje punkty.',
 init(M){M.tc=pick(CCOL);M.tt=pick(CTYP);M.N=16;M.spawn=0;M.nx=.4;M.vs=[];M.caught=0;M.wrong=0;M.targets=0;M.sp=130+M.d*80;M.int=.7-.15*M.d},
 update(M,dt){
  if(M.spawn<M.N&&M.t>=M.nx){M.nx=M.t+M.int;M.spawn++;let match=(M.targets<4&&(M.N-M.spawn<4-M.targets||Math.random()<.3))||Math.random()<.28,col,tt;
    if(match){col=M.tc;tt=M.tt}else{do{col=pick(CCOL);tt=pick(CTYP)}while(col===M.tc&&tt===M.tt)}
    if(match)M.targets++;M.vs.push({x:MW+80,y:[170,240,310][Math.floor(Math.random()*3)],len:tt[2]*1.7,w:44,col:col[1],tp:tt[0],match,st:null,hold:0,spd:M.sp*(tt[0]==='bus'||tt[0]==='truck'?.8:1)*(.9+Math.random()*.2)})}
  M.vs.forEach(v=>{if(v.hold>0){v.hold-=dt;return}v.x-=v.spd*dt});
  if(M.spawn>=M.N&&M.vs.every(v=>v.x<-120))finishMini(M,M.targets?clamp((M.caught-M.wrong*.5)/M.targets,0,1):1)},
 down(M,x,y){let v=M.vs.find(v=>v.st===null&&Math.abs(v.x-x)<v.len/2+8&&Math.abs(v.y-y)<v.w/2+10);if(!v)return;
  if(v.match){v.st='ok';v.hold=.8;M.caught++;mHit(M,v.x,v.y-36,'Zatrzymany!');mP(M,v.x,v.y,'#4fe08f',10,90,.5);SFX.ok()}
  else{v.st='bad';M.wrong++;dang(M,.05);mMiss(M,v.x,v.y-36,'Błędna kontrola!')}},
 draw(M,m){bgGrad(m,'#2d333a','#222831');m.fillStyle='#3a424b';m.fillRect(0,135,MW,205);[205,275].forEach(y=>{m.strokeStyle='rgba(235,228,160,.4)';m.lineWidth=2;m.setLineDash([24,18]);m.beginPath();m.moveTo(0,y);m.lineTo(MW,y);m.stroke();m.setLineDash([])});
  rr2(m,170,50,300,32,10,'rgba(10,20,30,.85)','#527080');tx(m,'Szukany: '+M.tc[0]+' '+M.tt[1],MW/2,73,16,'#ffd34a','center');
  M.vs.forEach(v=>{miniCar(m,v.x,v.y,v.len,v.w,v.col,v.tp,true);if(v.st==='ok'){m.strokeStyle='#4fe08f';m.lineWidth=3;m.strokeRect(v.x-v.len/2-3,v.y-v.w/2-3,v.len+6,v.w+6);tx(m,'✓',v.x,v.y+7,22,'#4fe08f','center')}else if(v.st==='bad'){m.strokeStyle='#ff4b45';m.lineWidth=3;m.strokeRect(v.x-v.len/2-3,v.y-v.w/2-3,v.len+6,v.w+6);tx(m,'✗',v.x,v.y+7,22,'#ff4b45','center')}});
  tx(m,'Zatrzymane: '+M.caught+'  Błędy: '+M.wrong,16,MH-12,13,'#cfe3ef')}},
ladder:{desc:'Drabina stoi stabilnie. Przeciągnij jej czubek do kota i trzymaj przy nim, aż da się złapać. Kot się porusza!',
 init(M){M.T=15-2*M.d;M.inT=0;M.need=4.5;M.hx=230;M.hy=260;M.cat={x:480,y:150};M.rad=40-10*M.d;M.grab=false},
 down(M,x,y){if(Math.hypot(M.hx-x,M.hy-y)<50)M.grab=true},up(M){M.grab=false},
 update(M,dt){M.cat.x=480+Math.sin(M.t*(1.1+M.d*.8))*40;M.cat.y=150+Math.cos(M.t*(.8+M.d*.6))*30;
  if(M.grab&&M.ptr.down){let bx=130,by=MH-50,dx=M.ptr.x-bx,dy=M.ptr.y-by,L=Math.hypot(dx,dy)||1,mx=Math.min(L,470);M.hx=bx+dx/L*mx;M.hy=by+dy/L*mx}
  M.on=Math.hypot(M.hx-M.cat.x,M.hy-M.cat.y)<M.rad;
  if(M.on){M.inT+=dt;if(Math.random()<.2)mP(M,M.cat.x,M.cat.y,'#4fe08f',2,50,.4)}
  if(M.inT>=M.need)finishMini(M,.88+.12*clamp(1-M.t/M.T,0,1));else if(M.t>=M.T)finishMini(M,clamp(M.inT/M.need,0,1)*.85)},
 draw(M,m){bgGrad(m,'#27314f','#6b4a5a');m.fillStyle='#2a2f26';m.fillRect(0,MH-40,MW,40);
  rr2(m,520,90,34,MH-120,6,'#4a3526','#2a1c12');m.fillStyle='#2f6b43';m.beginPath();m.arc(540,110,92,0,7);m.fill();m.fillStyle='#3d8456';m.beginPath();m.arc(500,140,64,0,7);m.fill();
  m.strokeStyle='#4a3526';m.lineWidth=12;m.beginPath();m.moveTo(540,210);m.lineTo(M.cat.x,M.cat.y+26);m.stroke();
  let c=M.cat;m.fillStyle='#e29a4a';m.beginPath();m.arc(c.x,c.y,17,0,7);m.fill();m.beginPath();m.moveTo(c.x-14,c.y-10);m.lineTo(c.x-10,c.y-28);m.lineTo(c.x-2,c.y-14);m.moveTo(c.x+2,c.y-14);m.lineTo(c.x+10,c.y-28);m.lineTo(c.x+14,c.y-10);m.fill();
  m.fillStyle='#222';m.beginPath();m.arc(c.x-6,c.y-2,2.4,0,7);m.arc(c.x+6,c.y-2,2.4,0,7);m.fill();
  m.strokeStyle=M.on?'#4fe08f':'rgba(255,224,138,.8)';m.lineWidth=3;m.setLineDash([6,5]);m.beginPath();m.arc(c.x,c.y,M.rad,0,7);m.stroke();m.setLineDash([]);
  rr2(m,16,MH-76,130,34,6,'#df4936','#f7d36b');
  let bx=130,by=MH-50,L=Math.hypot(M.hx-bx,M.hy-by)||1,nx=-(M.hy-by)/L*9,ny=(M.hx-bx)/L*9;
  m.strokeStyle='#cfd8dc';m.lineWidth=5;m.beginPath();m.moveTo(bx+nx,by+ny);m.lineTo(M.hx+nx,M.hy+ny);m.moveTo(bx-nx,by-ny);m.lineTo(M.hx-nx,M.hy-ny);m.stroke();
  m.lineWidth=3;for(let k=1;k<Math.floor(L/26);k++){let tt=k*26/L,px=bx+(M.hx-bx)*tt,py=by+(M.hy-by)*tt;m.beginPath();m.moveTo(px+nx,py+ny);m.lineTo(px-nx,py-ny);m.stroke()}
  m.fillStyle=M.grab?'#ffd45a':'#fff';m.beginPath();m.arc(M.hx,M.hy,11,0,7);m.fill();
  rr2(m,MW/2-120,MH-28,240,12,6,'rgba(0,0,0,.5)');m.fillStyle='#4fe08f';m.fillRect(MW/2-118,MH-26,236*clamp(M.inT/M.need,0,1),8);tx(m,'Ratowanie kota',MW/2,MH-34,11,'#fff','center')}}
};
function OLDSTEP(key,name,desc,pre){let G=OLD[key];return{kind:key,name,desc:desc||G.desc,init(M,S){if(pre)pre(M);G.init(M)},update(M,S,dt){G.update(M,dt)},down(M,S,x,y){if(G.down)G.down(M,x,y)},up(M){if(G.up)G.up(M)},draw(M,S,m){G.draw(M,m)},frac:G.frac?M=>G.frac(M):null}}

// ===== klocki: przeciąganie, kręcenie zaworem, dźwignia, wykrywacz, trasa, wybór, szarpnięcie, ucisk =====
function stepDone(M,perf){if(M.st!=='play')return;M.perfs.push(clamp(perf,0,1));M.st='stepend';M.et=0;SFX.ok()}
function finishMini(M,perf){stepDone(M,perf)}
function dItem(m,it){m.fillStyle='#ffd45a';m.beginPath();m.arc(it.x,it.y,14,0,7);m.fill()}
function hose(m,x1,y1,x2,y2){m.strokeStyle='#c9a83a';m.lineWidth=11;m.lineCap='round';m.beginPath();m.moveTo(x1,y1);m.quadraticCurveTo((x1+x2)/2,Math.max(y1,y2)+50,x2,y2);m.stroke();m.strokeStyle='rgba(0,0,0,.25)';m.lineWidth=3;m.stroke();m.lineCap='butt'}
function hydr(m,x,y){m.fillStyle='rgba(0,0,0,.35)';m.beginPath();m.ellipse(x+3,y+22,22,6,0,0,7);m.fill();rr2(m,x-14,y-18,28,40,6,'#d9322b','#7a1f18');m.fillStyle='#b8261f';m.beginPath();m.arc(x,y-20,14,Math.PI,0);m.fill();rr2(m,x-26,y-6,12,12,3,'#c9a83a');rr2(m,x+14,y-6,12,12,3,'#c9a83a')}
function DS(o){return{kind:'DS',cfg:o,name:o.name,desc:o.desc,
 init(M,S){S.T=o.T?o.T(M):14;S.items=o.items(M).map(it=>Object.assign({hx:it.x,hy:it.y,placed:false,lift:0,ang:0},it));S.tg=o.targets(M).map(t=>Object.assign({used:false},t));S.drag=null;S.acc=0;S.n=S.items.length;S.placed=0;if(o.start)o.start(M,S)},
 down(M,S,x,y){let it=S.items.filter(i=>!i.placed).reverse().find(i=>Math.hypot(i.x-x,i.y-y)<(i.r||30));if(it){S.drag={it,ox:it.x-x,oy:it.y-y};SFX.blip()}},
 up(M,S){let d=S.drag;if(!d)return;S.drag=null;let it=d.it;it.lift=0;it.x=M.ptr.x+d.ox;it.y=M.ptr.y+d.oy;
  let best=null,bd=1e9;S.tg.forEach(t=>{if(t.used||(o.accept&&!o.accept(it,t)))return;let dd=Math.hypot(t.x-it.x,t.y-it.y);if(dd<bd){bd=dd;best=t}});
  if(best&&bd<(best.r||40)){best.used=true;it.placed=true;it.x=best.x;it.y=best.y;it.ang=best.ang||0;S.placed++;S.acc+=1-bd/(best.r||40)*.3;mHit(M,it.x,it.y-34,o.ok||'Jest!');mP(M,it.x,it.y,'#4fe08f',8,80,.45);SFX.ok();if(o.onPlace)o.onPlace(M,S,it,best)}
  else if(o.ret){it.x=it.hx;it.y=it.hy;M.t+=1;mMiss(M,it.hx,it.hy-30,o.miss||'Nie tu! -1 s')}
  else mT(M,it.x,it.y-30,o.miss||'To nie tu','#ffe08a')},
 update(M,S,dt){let d=S.drag;if(d&&M.ptr.down){d.it.x=M.ptr.x+d.ox;d.it.y=M.ptr.y+d.oy;d.it.lift=1}else if(d&&!M.ptr.down)this.up(M,S);
  if(o.tick&&M.st==='play')o.tick(M,S,dt);
  if(M.st!=='play')return;
  if(S.placed>=S.n)stepDone(M,clamp(S.acc/S.n*(.85+.15*(1-M.t/S.T)),0,1));else if(M.t>=S.T)stepDone(M,clamp(S.acc/S.n*.8*(S.placed/S.n),0,1))},
 draw(M,S,m){o.bg(m,M,S);if(!o.noT)S.tg.forEach(t=>{if(t.used)return;m.strokeStyle='rgba(79,224,143,.9)';m.lineWidth=3;m.setLineDash([7,6]);m.beginPath();m.arc(t.x,t.y,t.r||40,0,7);m.stroke();m.setLineDash([]);if(t.l)tx(m,t.l,t.x,t.y+5,14,'rgba(79,224,143,.9)','center')});
  if(o.under)o.under(m,M,S);
  S.items.slice().sort((a,b)=>a.lift-b.lift).forEach(it=>(o.item||dItem)(m,it,M,S));if(o.over)o.over(m,M,S)}}}
function WH(o){return{kind:'WH',cfg:o,name:o.name,desc:o.desc,
 init(M,S){S.T=o.T?o.T(M):16;S.ang=0;S.turns=0;S.last=null;S.grab=false;S.bad=0;S.rate=0},
 down(M,S,x,y){if(Math.hypot(x-o.cx,y-o.cy)<(o.r||70)+30){S.grab=true;S.last=Math.atan2(y-o.cy,x-o.cx);SFX.blip()}},
 up(M,S){S.grab=false;S.last=null},
 update(M,S,dt){if(S.grab&&M.ptr.down&&S.last!==null){let a=Math.atan2(M.ptr.y-o.cy,M.ptr.x-o.cx),da=a-S.last;if(da>Math.PI)da-=2*Math.PI;if(da<-Math.PI)da+=2*Math.PI;S.last=a;
     let adv=da*(o.dir||1);S.ang+=da;S.rate+=((adv/dt/(2*Math.PI))-S.rate)*Math.min(1,dt*6);S.turns=Math.max(0,S.turns+adv/(2*Math.PI));
     if(S.rate>(o.maxRate||1.5)){S.bad+=dt;dang(M,dt*.06);if(Math.random()<.08)mMiss(M,o.cx,o.cy-(o.r||70)-24,o.warn||'Za szybko!')}}else S.rate*=.9;
   if(M.st!=='play')return;
   if(S.turns>=o.turns){S.turns=o.turns;stepDone(M,clamp(.92-S.bad*.25+.08*(1-M.t/S.T),0,1))}else if(M.t>=S.T)stepDone(M,clamp(S.turns/o.turns*.7-S.bad*.1,0,1))},
 draw(M,S,m){o.bg(m,M,S);let r=o.r||70;m.save();m.translate(o.cx,o.cy);m.rotate(S.ang);m.strokeStyle='#cfd8dc';m.lineWidth=10;m.beginPath();m.arc(0,0,r,0,7);m.stroke();m.lineWidth=7;
   for(let k=0;k<4;k++){m.beginPath();m.moveTo(0,0);m.lineTo(Math.cos(k*Math.PI/2)*r,Math.sin(k*Math.PI/2)*r);m.stroke()}m.fillStyle=o.col||'#d9534f';m.beginPath();m.arc(0,0,14,0,7);m.fill();m.restore();
   rr2(m,o.cx-110,o.cy+r+30,220,16,8,'rgba(0,0,0,.5)');m.fillStyle=S.rate>(o.maxRate||1.5)?'#ff4b45':'#4fb4ff';m.fillRect(o.cx-108,o.cy+r+32,216*clamp(S.turns/o.turns,0,1),12);
   tx(m,o.label||'',o.cx,o.cy-r-26,14,'#cfe3ef','center');tx(m,'Obroty: '+S.turns.toFixed(1)+'/'+o.turns+' • kręć zgodnie z ruchem wskazówek zegara, płynnie',o.cx,o.cy+r+66,12,'#9fb3c0','center')}}}
function LV(o){return{kind:'LV',cfg:o,name:o.name,desc:o.desc,
 pos(S){return[o.a[0]+(o.b[0]-o.a[0])*S.p,o.a[1]+(o.b[1]-o.a[1])*S.p]},
 init(M,S){S.T=o.T?o.T(M):16;S.p=0;S.grab=false;S.pen=0;S.stall=0;S.sp=0},
 down(M,S,x,y){let p=this.pos(S);if(Math.hypot(p[0]-x,p[1]-y)<46){S.grab=true;SFX.blip()}},up(M,S){S.grab=false},
 update(M,S,dt){let dx=o.b[0]-o.a[0],dy=o.b[1]-o.a[1],L2=dx*dx+dy*dy;
  if(S.grab&&M.ptr.down){let np=clamp(((M.ptr.x-o.a[0])*dx+(M.ptr.y-o.a[1])*dy)/L2,0,1),sp=(np-S.p)/dt;S.sp=sp;
    if(sp>o.max){S.pen+=dt;dang(M,dt*.08);if(Math.random()<.12){let q=this.pos(S);mMiss(M,q[0],q[1]-30,o.warn||'Za szybko!')}np=S.p+o.max*dt}
    if(o.min&&sp<o.min&&np<1){S.stall+=dt;if(S.stall>.8){np=Math.max(0,S.p-.3*dt);if(Math.random()<.1){let q=this.pos(S);mT(M,q[0],q[1]-30,o.stallTxt||'Zacina się – ciągnij równo!','#ffb84a')}}}else S.stall=0;
    S.p=np}
  else if(o.min&&S.p>0&&S.p<1)S.p=Math.max(0,S.p-.12*dt);
  if(M.st!=='play')return;
  if(S.p>=1)stepDone(M,clamp(.95-S.pen*.5+.05*(1-M.t/S.T),0,1));else if(M.t>=S.T)stepDone(M,clamp(S.p*.6-S.pen*.3,0,1))},
 draw(M,S,m){o.bg(m,M,S);let q=this.pos(S);m.strokeStyle='rgba(255,255,255,.25)';m.lineWidth=14;m.lineCap='round';m.beginPath();m.moveTo(o.a[0],o.a[1]);m.lineTo(o.b[0],o.b[1]);m.stroke();m.lineCap='butt';
   if(o.over)o.over(m,M,S);m.fillStyle=S.grab?'#ffd45a':'#e8ece9';m.beginPath();m.arc(q[0],q[1],20,0,7);m.fill();m.strokeStyle='#4a5866';m.lineWidth=3;m.stroke();
   rr2(m,MW/2-100,MH-30,200,12,6,'rgba(0,0,0,.5)');m.fillStyle=S.sp>o.max*.9?'#ff4b45':'#4fb4ff';m.fillRect(MW/2-98,MH-28,196*S.p,8);tx(m,o.hint||'Ciągnij płynnie',MW/2,MH-38,11,'#cfe3ef','center')}}}
function SC(o){return{kind:'SC',cfg:o,name:o.name,desc:o.desc,
 init(M,S){S.T=18-4*M.d;let z=o.zone;S.src={x:z[0]+Math.random()*(z[1]-z[0]),y:z[2]+Math.random()*(z[3]-z[2])};S.hold=0;S.ppm=0;S.tr=[];S.tt=0},
 update(M,S,dt){let dist=Math.hypot(M.ptr.x-S.src.x,M.ptr.y-S.src.y);S.ppm=1000*Math.pow(clamp(1-dist/300,0,1),1.6);S.tt+=dt;if(S.tt>.12){S.tt=0;S.tr.push([M.ptr.x,M.ptr.y,S.ppm]);if(S.tr.length>60)S.tr.shift()}
  if(M.ptr.down&&dist<32)S.hold+=dt;else S.hold=Math.max(0,S.hold-dt*2);
  if(M.st!=='play')return;
  if(S.hold>=1.2)stepDone(M,clamp(.95-M.t/S.T*.5,.4,1));else if(M.t>=S.T)stepDone(M,.15)},
 draw(M,S,m){o.bg(m,M,S);let k=clamp(M.t/S.T,0,1),gr=m.createRadialGradient(S.src.x,S.src.y,5,S.src.x,S.src.y,90+k*40);gr.addColorStop(0,'rgba(190,222,80,'+(.08+k*.1)+')');gr.addColorStop(1,'rgba(190,222,80,0)');m.fillStyle=gr;m.fillRect(S.src.x-140,S.src.y-140,280,280);
   S.tr.forEach(p=>{m.fillStyle='rgba(255,'+(255-p[2]/4|0)+',80,.35)';m.beginPath();m.arc(p[0],p[1],5,0,7);m.fill()});
   let x=M.ptr.x,y=M.ptr.y;rr2(m,x-16,y-22,32,44,6,'#e0b84a','#7a6320');rr2(m,x-11,y-16,22,14,3,'#0a1a14');m.fillStyle='#4fe08f';m.fillRect(x-9,y-14,20*clamp(S.ppm/1000,0,1),10);
   rr2(m,MW-60,90,28,200,8,'rgba(0,0,0,.55)','#3a5a70');m.fillStyle=S.ppm>600?'#ff4b45':S.ppm>250?'#ffb84a':'#4fe08f';let h=196*clamp(S.ppm/1000,0,1);m.fillRect(MW-58,92+196-h,24,h);tx(m,Math.round(S.ppm)+' ppm',MW-46,306,12,'#fff','center');
   if(S.hold>0){m.strokeStyle='#ffd45a';m.lineWidth=4;m.beginPath();m.arc(x,y,34,-Math.PI/2,-Math.PI/2+S.hold/1.2*6.283);m.stroke()}
   tx(m,'Przesuwaj wykrywacz – im wyższe stężenie, tym bliżej wycieku. Przytrzymaj nad źródłem.',MW/2,MH-12,12,'#cfe3ef','center')}}}
function TR(o){return{kind:'TR',cfg:o,name:o.name,desc:o.desc,
 init(M,S){S.path=o.path(M);S.hw=o.hw(M);S.T=o.T?o.T(M):20;S.tok={x:S.path[0][0],y:S.path[0][1],a:0};S.prog=0;S.grab=false;S.stress=0;S.cool=0;S.noise=0;S.obs=o.obs?o.obs(M,S):[]},
 down(M,S,x,y){if(Math.hypot(S.tok.x-x,S.tok.y-y)<54){S.grab=true;SFX.blip()}},up(M,S){S.grab=false},
 update(M,S,dt){S.cool=Math.max(0,S.cool-dt);
  S.obs.forEach(ob=>{if(ob.t==='man'){let sw=Math.sin(M.t*(1.3+M.d)+ob.ph)*(S.hw+22);ob.x=ob.cx-Math.sin(ob.ang)*sw;ob.y=ob.cy+Math.cos(ob.ang)*sw}});
  if(S.grab&&M.ptr.down){let k=Math.min(1,dt*10),nx=S.tok.x+(M.ptr.x-S.tok.x)*k,ny=S.tok.y+(M.ptr.y-S.tok.y)*k,sp=Math.hypot(nx-S.tok.x,ny-S.tok.y)/dt;if(sp>2)S.tok.a=Math.atan2(ny-S.tok.y,nx-S.tok.x);S.tok.x=nx;S.tok.y=ny;
    let pr=projPath(S.path,S.tok.x,S.tok.y);S.prog=Math.max(S.prog,pr.s);
    if(pr.d>S.hw){S.stress+=(o.sPen||45)*dt;if(Math.random()<.05)mT(M,S.tok.x,S.tok.y-30,o.out||'Zjeżdżasz z trasy!','#ffb84a')}
    if(o.vmax&&sp>o.vmax){S.noise+=60*dt}
    if(o.lights)o.lights(M,S).forEach(l=>{if(Math.hypot(l.x-S.tok.x,l.y-S.tok.y)<l.r)S.noise+=32*dt});
    S.obs.forEach(ob=>{if(S.cool<=0&&Math.hypot(ob.x-S.tok.x,ob.y-S.tok.y)<ob.r+20){S.stress+=14;S.cool=.6;mMiss(M,S.tok.x,S.tok.y-30,'Uderzenie!')}})}
  if(M.st!=='play')return;
  if(S.stress>=100||S.noise>=100){dang(M,.2);stepDone(M,S.prog*.25)}
  else if(S.prog>=.96){dang(M,S.stress/250);stepDone(M,clamp((1-S.stress/100)*(1-S.noise/160)*(.8+.2*(1-M.t/S.T)),0,1))}
  else if(M.t>=S.T)stepDone(M,clamp(S.prog*(1-S.stress/100)*.55,0,1))},
 draw(M,S,m){o.bg(m,M,S);let pts=S.path;if(!o.noPath){m.strokeStyle='rgba(0,0,0,.35)';m.lineWidth=S.hw*2+12;m.lineJoin='round';m.lineCap='round';m.beginPath();pts.forEach((p,k)=>{if(k)m.lineTo(p[0],p[1]);else m.moveTo(p[0],p[1])});m.stroke();
    m.strokeStyle=o.pathCol||'#4a5560';m.lineWidth=S.hw*2;m.stroke();m.strokeStyle='rgba(255,255,255,.28)';m.lineWidth=2;m.setLineDash([12,12]);m.stroke();m.setLineDash([]);m.lineCap='butt'}
   if(o.lights)o.lights(M,S).forEach(l=>{let gr=m.createRadialGradient(l.x,l.y,6,l.x,l.y,l.r);gr.addColorStop(0,'rgba(255,240,150,.4)');gr.addColorStop(1,'rgba(255,240,150,0)');m.fillStyle=gr;m.fillRect(l.x-l.r,l.y-l.r,l.r*2,l.r*2)});
   S.obs.forEach(ob=>{if(ob.t==='cone')coneS(m,ob.x,ob.y,.9);else person(m,ob.x,ob.y,'#8fc46f',1,M.t*6)});
   m.save();m.translate(S.tok.x,S.tok.y);m.rotate(o.rot===false?0:S.tok.a);(o.tok||function(mm,g2){mm.fillStyle=g2?'#ffd45a':'#e8ece9';mm.beginPath();mm.arc(0,0,14,0,7);mm.fill()})(m,S.grab);m.restore();
   if(o.over)o.over(m,M,S);
   rr2(m,20,MH-30,170,14,7,'rgba(0,0,0,.5)');m.fillStyle='#6fd0ff';m.fillRect(22,MH-28,166*clamp(S.prog,0,1),10);tx(m,'Postęp',105,MH-36,11,'#fff','center');
   rr2(m,MW-190,MH-30,170,14,7,'rgba(0,0,0,.5)');let bad=Math.max(S.stress,S.noise);m.fillStyle=bad>60?'#ff4b45':bad>30?'#ffb84a':'#4fe08f';m.fillRect(MW-188,MH-28,166*clamp(bad/100,0,1),10);tx(m,o.bar||'Ryzyko',MW-105,MH-36,11,'#fff','center')}}}
function CK(o){return{kind:'CK',cfg:o,name:o.name,desc:o.desc,
 init(M,S){S.T=12;S.opts=o.opts(M);S.q=o.q?o.q(M,S):'';S.fb=0;S.sel=-1;S.ok=false},
 down(M,S,x,y){if(S.fb>0)return;let j=S.opts.findIndex(p=>x>p.x-(p.w||p.r)/2&&x<p.x+(p.w||p.r)/2&&y>p.y-(p.h||p.r)/2&&y<p.y+(p.h||p.r)/2);if(j<0)return;
  S.sel=j;S.ok=!!S.opts[j].ok;S.fb=2.6;S.left=1-M.t/S.T;if(S.ok){mHit(M,MW/2,150,'Dobrze!');SFX.ok()}else{mMiss(M,MW/2,150,'Błąd!');dang(M,o.danger||.15)}},
 update(M,S,dt){if(S.fb>0){S.fb-=dt;if(S.fb<=0&&M.st==='play')stepDone(M,S.ok?.75+.25*clamp(S.left,0,1):0)}else if(M.t>=S.T&&M.st==='play'){dang(M,.1);stepDone(M,0)}},
 draw(M,S,m){o.bg(m,M,S);wrap(m,S.q,MW/2,74,560,24,'#fff',18,'center');
   S.opts.forEach((p,j)=>{let sel=S.fb>0;if(p.draw)p.draw(m,p,sel&&p.ok,sel&&j===S.sel&&!p.ok);else{let f='#173048',st='#2a4256';if(sel){if(p.ok){f='#1d5a35';st='#4fe08f'}else if(j===S.sel){f='#5a1d24';st='#ff4b45'}}rr2(m,p.x-p.w/2,p.y-p.h/2,p.w,p.h,10,f,st);wrap(m,p.label,p.x,p.y-4,p.w-24,20,'#fff',15,'center')}});
   if(S.fb>0)wrap(m,o.expl(M,S),MW/2,MH-44,580,18,S.ok?'#9be8b4':'#ffb4ae',14,'center')}}}
function PL(o){return{kind:'PL',cfg:o,name:o.name,desc:o.desc,
 init(M,S){S.T=18;S.tries=3;S.d=0;S.grab=false;S.t0=0;S.max=0;S.done=false;S.run=0},
 down(M,S,x,y){if(Math.hypot(x-o.hx,y-o.hy)<46&&S.tries>0&&!S.done){S.grab=true;S.t0=M.t;S.max=0;SFX.blip()}},
 up(M,S){if(!S.grab)return;S.grab=false;let dur=M.t-S.t0;
  if(S.max>=100&&dur<.75){S.done=true;S.run=0;mHit(M,o.hx+60,o.hy-60,'Silnik zaskoczył!');SFX.lvl();S.fin=M.t+1.4;S.perf=1-(3-S.tries)*.22}
  else{S.tries--;mMiss(M,o.hx,o.hy-50,S.max<100?'Za słabo – szarpnij mocniej!':'Za wolno – szarpnij szybciej!')}},
 update(M,S,dt){if(S.grab&&M.ptr.down){S.d=clamp(o.hx-M.ptr.x,0,150);S.max=Math.max(S.max,S.d)}else S.d=Math.max(0,S.d-700*dt);
  if(S.done)S.run+=dt;if(M.st!=='play')return;
  if(S.done&&M.t>=S.fin)stepDone(M,S.perf);else if(!S.done&&(S.tries<=0||M.t>=S.T))stepDone(M,.1)},
 draw(M,S,m){o.bg(m,M,S);rr2(m,330,160,160,110,12,'#d9534f','#7a1f18');rr2(m,350,180,120,50,8,'#2a2f36');tx(m,S.done?'PRACUJE':'POMPA',410,214,16,S.done?'#4fe08f':'#fff','center');
   if(S.done){m.fillStyle='rgba(120,200,255,.6)';for(let k=0;k<6;k++){m.beginPath();m.arc(490+((S.run*80+k*30)%120),230-Math.sin(S.run*10+k)*6,5,0,7);m.fill()}}
   let hx=o.hx-S.d;m.strokeStyle='#cfd8dc';m.lineWidth=5;m.beginPath();m.moveTo(330,215);m.lineTo(hx,o.hy);m.stroke();rr2(m,hx-16,o.hy-12,32,24,5,S.grab?'#ffd45a':'#e0b84a','#7a6320');
   tx(m,'Szarpnięcie: '+Math.round(S.d)+' / 100',MW/2,MH-36,13,'#cfe3ef','center');tx(m,'Próby: '+S.tries,MW/2,MH-16,13,S.tries<2?'#ff6b6b':'#cfe3ef','center')}}}
function PR(o){return{kind:'PR',cfg:o,name:o.name,desc:o.desc,
 init(M,S){S.T=o.T?o.T(M):16;S.p=0;S.blood=0;S.good=0;S.on=false},
 down(M,S,x,y){if(!o.pt||Math.hypot(x-o.pt[0],y-o.pt[1])<70){S.on=true;SFX.blip()}},up(M,S){S.on=false},
 update(M,S,dt){let b=o.band;if(S.on&&M.ptr.down)S.p=Math.min(100,S.p+(o.rise||55)*dt);else S.p=Math.max(0,S.p-(o.fall||32)*dt);
  if(S.p>=b[0]&&S.p<=b[1])S.good+=dt;else if(o.bleed){if(S.p<b[0])S.blood+=(1-S.p/b[0])*12*dt;else S.blood+=3*dt}
  if(o.bleed)S.blood+=1.2*dt;
  if(M.st!=='play')return;
  if(S.good>=o.need){dang(M,S.blood/300);stepDone(M,o.bleed?clamp(1-S.blood/90,0,1):clamp(.65+.35*(1-M.t/S.T),0,1))}
  else if(M.t>=S.T)stepDone(M,clamp(S.good/o.need*.5,0,1))},
 draw(M,S,m){o.bg(m,M,S);if(o.bleed){let r=18+S.blood*.7;let gr=m.createRadialGradient(o.pt[0],o.pt[1],4,o.pt[0],o.pt[1],r);gr.addColorStop(0,'rgba(190,20,30,.95)');gr.addColorStop(1,'rgba(190,20,30,0)');m.fillStyle=gr;m.fillRect(o.pt[0]-r,o.pt[1]-r,r*2,r*2)}
   rr2(m,560,90,30,230,10,'rgba(0,0,0,.55)','#3a5a70');m.fillStyle='rgba(79,224,143,.55)';let t1=90+230*(1-o.band[1]/100),h1=230*(o.band[1]-o.band[0])/100;m.fillRect(562,t1,26,h1);
   m.fillStyle=S.p>=o.band[0]&&S.p<=o.band[1]?'#4fe08f':'#ff9f4a';let ph=226*S.p/100;m.fillRect(564,90+228-ph,22,ph);tx(m,o.unit||'Ucisk',575,336,11,'#fff','center');
   rr2(m,50,MH-34,200,14,7,'rgba(0,0,0,.5)');m.fillStyle='#4fe08f';m.fillRect(52,MH-32,196*clamp(S.good/o.need,0,1),10);tx(m,'W zielonym polu: '+S.good.toFixed(1)+' / '+o.need+' s',150,MH-40,11,'#fff','center');
   if(S.on&&M.ptr.down&&o.hand){o.hand(m,M.ptr.x,M.ptr.y)}else if(o.hand&&o.pt)o.hand(m,o.pt[0],o.pt[1]-6,true)}}}

// ===== kroki procedur =====
function boxOpts(arr){let o=arr.map(a=>({label:a[0],ok:a[1]})).sort(()=>Math.random()-.5);o.forEach((p,k)=>{p.x=MW/2;p.y=170+k*76;p.w=540;p.h=60});return o}
function ladderDraw(m,x1,y1,x2,y2,col){let L=Math.hypot(x2-x1,y2-y1)||1,nx=-(y2-y1)/L*8,ny=(x2-x1)/L*8;m.strokeStyle=col||'#cfd8dc';m.lineWidth=5;m.beginPath();m.moveTo(x1+nx,y1+ny);m.lineTo(x2+nx,y2+ny);m.moveTo(x1-nx,y1-ny);m.lineTo(x2-nx,y2-ny);m.stroke();m.lineWidth=3;for(let k=1;k<Math.floor(L/24);k++){let t=k*24/L;m.beginPath();m.moveTo(x1+(x2-x1)*t+nx,y1+(y2-y1)*t+ny);m.lineTo(x1+(x2-x1)*t-nx,y1+(y2-y1)*t-ny);m.stroke()}}
function bodyLying(m,hx,hy,col){m.fillStyle='rgba(0,0,0,.3)';m.beginPath();m.ellipse(hx+130,hy+60,170,26,0,0,7);m.fill();rr2(m,hx+25,hy-10,250,80,26,col||'#4a90d9','#2a5a8a');m.fillStyle='#f0c8a0';m.beginPath();m.arc(hx,hy+30,28,0,7);m.fill();m.fillStyle='#4a3a30';m.beginPath();m.arc(hx-6,hy+26,26,2.6,5.4);m.fill()}
function stCordon(n){return DS({name:'Odgródź teren – gapie za taśmę',desc:'Przeciągnij gapiów poza strefę zagrożenia (czerwony okrąg) do bezpiecznych miejsc. Płonący samochód może wybuchnąć!',T:M=>12-2*M.d,
 items:()=>{let a=[];for(let k=0;k<n;k++){let an=k*6.283/n+.5;a.push({x:340+Math.cos(an)*110,y:250+Math.sin(an)*68,r:32,col:['#e0b84a','#8fc46f','#b88be0','#4cc3c3'][k%4],ph:k})}return a},
 targets:()=>[{x:80,y:150,r:62},{x:570,y:150,r:62},{x:80,y:340,r:62},{x:570,y:340,r:62}].slice(0,n),
 bg:(m,M,S)=>{road(m,170,330);miniCar(m,340,250,190,82,'#6b7682','sedan',false);flame(m,300,235,1.1,M.t,1);flame(m,370,245,.9,M.t,3);
   m.strokeStyle='rgba(255,75,69,.8)';m.lineWidth=3;m.setLineDash([9,7]);m.beginPath();m.ellipse(340,250,175,110,0,0,7);m.stroke();m.setLineDash([]);tx(m,'strefa zagrożenia',340,128,12,'#ff8a82','center')},
 item:(m,it,M)=>{person(m,it.x,it.y,it.col,1.3,M.t*5+it.ph);if(!it.placed){m.fillStyle='#222';m.fillRect(it.x+8,it.y-8,6,10)}}})}
function stHydrant(){return DS({name:'Podłącz wąż do hydrantu',desc:'Przeciągnij sprzęg węża do hydrantu po prawej. Wąż ciągnie się za sprzęgiem – ogień się rozwija!',T:M=>14-3*M.d,
 items:()=>[{x:210,y:305,r:38}],targets:()=>[{x:518,y:305,r:38}],
 bg:(m,M)=>{bgGrad(m,'#241a1a','#1b1f16');sFacade(m,150,24,360,176,.3+.1*Math.sin(M.t*6));m.fillStyle='#2f353c';m.fillRect(0,236,MW,150);m.fillStyle='#c9cfc4';m.fillRect(0,230,MW,6);miniCar(m,92,312,170,72,'#df4936','truck',false);hydr(m,545,305)},
 item:(m,it)=>{hose(m,170,312,it.x,it.y);m.fillStyle='#d9b84a';m.beginPath();m.arc(it.x,it.y,15,0,7);m.fill();m.strokeStyle='#7a6320';m.lineWidth=4;m.stroke();m.fillStyle='#fff';m.fillRect(it.x-3,it.y-9,6,18)}})}
function stHydWheel(){return WH({name:'Otwórz hydrant – powoli',desc:'Kręć zasuwą hydrantu płynnie. Zbyt gwałtowne otwarcie powoduje uderzenie hydrauliczne i może zerwać wąż!',T:M=>16-3*M.d,cx:320,cy:200,r:62,turns:2,maxRate:1.5,col:'#d9534f',label:'Zasuwa hydrantu',warn:'Uderzenie hydrauliczne!',
 bg:(m)=>sPanel(m,'Hydrant – otwieranie zasuwy')})}
function stGasScan(){return SC({name:'Zlokalizuj wyciek gazu',desc:'Przesuwaj wykrywacz gazu po terenie. Im wyższe stężenie, tym bliżej wycieku. Przytrzymaj kursor nad źródłem.',zone:[170,470,170,290],
 bg:(m,M)=>{sYard(m);sFacade(m,130,16,380,130,0);m.strokeStyle='#e0b84a';m.lineWidth=8;m.beginPath();m.moveTo(130,150);m.lineTo(510,150);m.stroke();m.fillStyle='#d9534f';m.fillRect(300,140,22,22)}})}
function stGasValve(){return WH({name:'Zakręć zawór główny gazu',desc:'Zakręć główny zawór gazu, kręcąc kołem zgodnie z ruchem wskazówek zegara. Nie szarp – iskra może zapalić gaz!',T:M=>16-3*M.d,cx:320,cy:200,r:62,turns:3,maxRate:1.4,col:'#e0b84a',label:'Zawór główny gazu',warn:'Zbyt gwałtownie – ryzyko iskry!',bg:(m)=>sPanel(m,'Instalacja gazowa – zawór główny')})}
function stEvac(){return DS({name:'Ewakuuj mieszkańców',desc:'Przeciągnij mieszkańców z budynku do punktów zbiórki, zanim gaz się rozprzestrzeni.',T:M=>13-3*M.d,
 items:(M)=>{let n=3+(M.d>.5?1:0),a=[];for(let k=0;k<n;k++)a.push({x:190+k*80,y:110,r:30,col:['#e0b84a','#8fc46f','#b88be0','#4cc3c3'][k],ph:k});return a},
 targets:(M)=>[{x:110,y:345,r:52},{x:260,y:345,r:52},{x:410,y:345,r:52},{x:550,y:345,r:52}].slice(0,3+(M.d>.5?1:0)),
 bg:(m,M)=>{sYard(m);sFacade(m,120,20,400,170,0);m.fillStyle='rgba(190,222,80,'+(.05+clamp(M.t/14,0,1)*.28)+')';m.fillRect(100,10,440,230);tx(m,'punkt zbiórki',320,305,12,'#9be8b4','center')},
 item:(m,it,M)=>person(m,it.x,it.y,it.col,1.4,M.t*4+it.ph)})}
function stPowCones(){return DS({name:'Odgródź strefę zagrożenia',desc:'Ustaw pachołki wokół zerwanego, będącego pod napięciem przewodu – w zaznaczonych miejscach.',T:M=>13-3*M.d,
 items:()=>[0,1,2].map(k=>({x:70+k*44,y:350,r:30})),targets:()=>[{x:190,y:235,r:40},{x:330,y:165,r:40},{x:470,y:235,r:40}],
 bg:(m,M)=>{sYard(m);m.strokeStyle='#14181d';m.lineWidth=5;m.beginPath();m.moveTo(120,300);m.bezierCurveTo(240,230,420,300,520,250);m.stroke();for(let k=0;k<5;k++){let a=M.t*7+k*1.3;m.strokeStyle=Math.sin(M.t*20+k)>0?'#fff2a8':'#e7c33a';m.lineWidth=2;m.beginPath();m.moveTo(330,262);m.lineTo(330+Math.cos(a)*16,262+Math.sin(a)*16);m.stroke()}
   tx(m,'⚡ przewód pod napięciem',330,334,13,'#ffe08a','center')},
 item:(m,it)=>coneS(m,it.x,it.y,1)})}
function stBreaker(){return LV({name:'Wyłącz zasilanie – wyłącznik główny',desc:'Pociągnij dźwignię w dół płynnie. Zbyt gwałtowny ruch powoduje łuk elektryczny!',T:M=>15-3*M.d,a:[320,135],b:[320,300],max:.8,warn:'Łuk elektryczny! Za szybko!',hint:'Ciągnij dźwignię płynnie w dół',
 bg:(m)=>{sPanel(m,'Rozdzielnica główna');rr2(m,270,110,100,210,10,'#1a1f26','#6a7a88');tx(m,'ON',320,104,14,'#4fe08f','center');tx(m,'OFF',320,342,14,'#ff6b6b','center')}})}
function stExt(){return CK({name:'Dobierz gaśnicę',desc:'Wybierz właściwą gaśnicę do pożaru urządzeń pod napięciem.',danger:.2,
 q:()=>'Zapaliła się rozdzielnica pod napięciem. Którą gaśnicę wybierasz?',
 opts:()=>{let a=[{n:'Wodna',c:'#4a90d9',ok:false},{n:'Pianowa',c:'#e0b84a',ok:false},{n:'CO2',c:'#444a52',ok:true}].sort(()=>Math.random()-.5);
   return a.map((o,k)=>({x:130+k*190,y:210,w:150,h:170,ok:o.ok,label:o.n,draw:(m,p,okShow,badShow)=>{rr2(m,p.x-34,p.y-70,68,140,14,'#d9322b',okShow?'#4fe08f':badShow?'#ffffff':'#7a1f18');rr2(m,p.x-22,p.y-20,44,46,6,o.c);m.fillStyle='#222';m.fillRect(p.x-6,p.y-86,12,18);tx(m,o.n,p.x,p.y+104,15,okShow?'#4fe08f':'#fff','center')}}))},
 expl:()=>'Przy urządzeniach pod napięciem używamy gaśnicy CO2 lub proszkowej – woda i piana przewodzą prąd.',
 bg:(m)=>sPanel(m,'')})}
function stSandbags(){return DS({name:'Zbuduj zaporę z worków z piaskiem',desc:'Przeciągnij worki z piaskiem w luki zapory, zanim woda się przeleje.',T:M=>16-4*M.d,
 items:()=>[0,1,2,3,4,5].map(k=>({x:80+k*80,y:360,r:32,ph:k})),targets:()=>[0,1,2,3,4,5].map(k=>({x:130+k*76,y:245,r:36})),
 bg:(m,M,S)=>{road(m,150,330);let lvl=clamp(M.t/(S.T||16),0,1);m.fillStyle='rgba(60,150,210,'+(.35+lvl*.25)+')';m.fillRect(0,150,MW,95+lvl*40-30);
   S.tg.forEach(t=>{if(!t.used){m.fillStyle='rgba(120,200,255,.6)';m.fillRect(t.x-14,t.y,28,60+Math.sin(M.t*8+t.x)*6)}})},
 item:(m,it)=>{rr2(m,it.x-28,it.y-16,56,32,14,'#c9a46a','#7a5a2a');m.strokeStyle='#8a6a3a';m.lineWidth=2;m.beginPath();m.moveTo(it.x-18,it.y);m.lineTo(it.x+18,it.y);m.stroke()}})}
function stPump(){return PL({name:'Uruchom motopompę',desc:'Szarpnij linką rozrusznika w lewo – mocno i szybko (siła ≥100, krótko). Masz 3 próby.',hx:260,hy:230,bg:(m)=>sPanel(m,'Odwadnianie – motopompa')})}
function stPry(){return LV({name:'Rozepchnij drzwi windy',desc:'Ciągnij dźwignię rozpieraka w prawo równym tempem – za szybko ślizga się, za wolno się zacina.',T:M=>16-3*M.d,a:[320,360],b:[500,360],max:.7,min:.12,warn:'Narzędzie się ześlizguje – za szybko!',stallTxt:'Zacina się – ciągnij równo!',hint:'Ciągnij równo w prawo',
 bg:(m,M,S)=>{bgGrad(m,'#1a1f26','#0f1318');rr2(m,150,80,340,240,8,'#12161b','#4a5866');person(m,320,250,'#e0b84a',2);let op=S.p*105;rr2(m,160-op,90,160,220,4,'#6a7a88','#a9b8c4');rr2(m,320+op,90,160,220,4,'#6a7a88','#a9b8c4');tx(m,'Winda – pasażer w środku',320,66,14,'#cfe3ef','center')}})}
function stEscort(){return TR({name:'Wyprowadź pasażera',desc:'Przeciągnij pasażera po desce nad szybem do korytarza. Nie zjeżdżaj z deski!',T:M=>20-4*M.d,
 path:()=>[[110,270],[290,270],[350,262],[540,262]],hw:M=>30-8*M.d,pathCol:'#a07a4a',out:'Ryzyko upadku do szybu!',bar:'Ryzyko upadku',rot:false,
 bg:(m)=>{bgGrad(m,'#1c2229','#12161b');m.fillStyle='#38424b';m.fillRect(0,200,290,170);m.fillRect(350,200,290,170);m.fillStyle='#050608';m.fillRect(290,200,60,170);tx(m,'kabina',140,190,13,'#9fb3c0','center');tx(m,'korytarz',490,190,13,'#9fb3c0','center');tx(m,'szyb',320,190,13,'#ff8a82','center')},
 tok:(m,g2)=>{m.fillStyle='#e0b84a';m.beginPath();m.arc(0,0,14,0,7);m.fill();m.fillStyle='#f0c8a0';m.beginPath();m.arc(0,-12,6.5,0,7);m.fill()}})}
function stLadderFoot(){return DS({name:'Ustaw drabinę pod kątem ~75°',desc:'Przeciągnij podstawę drabiny w zaznaczone miejsce – stabilny kąt to 70–78°. Za stromo lub za płasko grozi poślizgiem.',T:M=>12-2*M.d,
 items:()=>[{x:200,y:340,r:42}],targets:()=>[{x:385,y:340,r:36,l:'75°'}],
 bg:(m)=>{sYard(m);rr2(m,470,80,34,250,6,'#4a3526','#2a1c12');m.fillStyle='#2f6b43';m.beginPath();m.arc(490,90,86,0,7);m.fill();m.fillStyle='#3d8456';m.beginPath();m.arc(440,120,60,0,7);m.fill();m.strokeStyle='#4a3526';m.lineWidth=12;m.beginPath();m.moveTo(480,175);m.lineTo(430,160);m.stroke();
   m.fillStyle='#e29a4a';m.beginPath();m.arc(430,148,16,0,7);m.fill();m.beginPath();m.moveTo(418,140);m.lineTo(422,122);m.lineTo(430,134);m.moveTo(432,134);m.lineTo(440,122);m.lineTo(444,140);m.fill();rr2(m,16,330,130,36,6,'#df4936','#f7d36b')},
 item:(m,it)=>{let ang=Math.atan2(340-172,430-it.x),deg=Math.round(Math.atan2(it.y-172,430-it.x)*180/Math.PI),ok=deg>=70&&deg<=78;ladderDraw(m,it.x,it.y,430,172,ok||it.placed?'#cfd8dc':'#ffb84a');m.fillStyle='#ffd45a';m.beginPath();m.arc(it.x,it.y,10,0,7);m.fill();tx(m,'kąt: '+deg+'°'+(ok?' ✓':''),it.x,it.y+28,12,ok?'#4fe08f':'#ffb84a','center')}})}
function stBattery(){return CK({name:'Odłącz akumulator',desc:'Zanim zaczniesz rozcinać blachę, odetnij zasilanie – wybierz właściwy zacisk.',danger:.3,
 q:()=>'Zanim rozetniesz drzwi, odłączasz akumulator. Który zacisk odpinasz najpierw?',
 opts:()=>[{x:430,y:260,w:80,h:80,ok:false,draw:(m,p,okS,badS)=>{m.fillStyle='#d9322b';m.beginPath();m.arc(p.x,p.y,32,0,7);m.fill();m.strokeStyle=badS?'#fff':'#7a1f18';m.lineWidth=5;m.stroke();tx(m,'+',p.x,p.y+12,34,'#fff','center')}},{x:520,y:260,w:80,h:80,ok:true,draw:(m,p,okS)=>{m.fillStyle='#14181d';m.beginPath();m.arc(p.x,p.y,32,0,7);m.fill();m.strokeStyle=okS?'#4fe08f':'#6a7a88';m.lineWidth=5;m.stroke();tx(m,'−',p.x,p.y+12,34,'#fff','center')}}],
 expl:()=>'Najpierw odłączamy biegun ujemny (−): ogranicza to ryzyko zwarcia i iskry podczas cięcia.',
 bg:(m)=>{bgGrad(m,'#1a1d22','#101317');rr2(m,120,140,260,200,12,'#252a31','#4a5866');rr2(m,150,170,90,60,6,'#3a424b');rr2(m,260,170,90,60,6,'#3a424b');rr2(m,390,215,170,90,10,'#2d4a2a','#6a8a72');tx(m,'AKUMULATOR',475,200,12,'#9be8b4','center')}})}
function stDoorCut(){return TR({name:'Rozetnij drzwi rozpieraczem',desc:'Prowadź nożyce wzdłuż szwu drzwi. Zjazd z linii grozi poszkodowanemu w środku!',T:M=>22-4*M.d,
 path:()=>[[210,320],[210,170],[430,170],[430,320]],hw:M=>18-5*M.d,sPen:55,out:'Cięcie poza linią – ryzyko dla ofiary!',bar:'Ryzyko dla ofiary',rot:false,pathCol:'#6a7a88',
 bg:(m,M)=>{bgGrad(m,'#252b31','#1a1f24');rr2(m,150,120,340,230,18,'#8a96a2','#cfd8dc');rr2(m,200,160,240,160,8,'#7a8794','#a9b8c4');person(m,320,250,'#4a90d9',1.8);tx(m,'poszkodowany w aucie',320,112,12,'#ffb4ae','center')},
 tok:(m,g2)=>{rr2(m,-16,-8,32,16,3,g2?'#ffd45a':'#d9322b','#7a1f18');m.fillStyle='#cfd8dc';m.fillRect(14,-12,10,8);m.fillRect(14,4,10,8)}})}
function stPads(){return DS({name:'Naklej elektrody AED',desc:'Przeciągnij elektrody na klatkę piersiową zgodnie z oznaczeniem: A – prawa górna, B – lewa dolna.',T:M=>13-3*M.d,
 items:()=>[{id:'A',x:110,y:290,r:34},{id:'B',x:110,y:345,r:34}],targets:()=>[{id:'A',x:285,y:165,r:34,l:'A'},{id:'B',x:365,y:275,r:34,l:'B'}],accept:(it,t)=>it.id===t.id,
 bg:(m)=>{sRoom(m);rr2(m,240,100,160,250,40,'#f0c8a0','#c9a07a');m.fillStyle='#f0c8a0';m.beginPath();m.arc(320,76,30,0,7);m.fill();rr2(m,50,320,70,50,8,'#e8ece9','#9fb0a8');tx(m,'AED',85,352,13,'#c0392b','center')},
 item:(m,it)=>{m.strokeStyle='#2a2f36';m.lineWidth=3;m.beginPath();m.moveTo(85,345);m.quadraticCurveTo((85+it.x)/2,it.y+40,it.x,it.y);m.stroke();rr2(m,it.x-24,it.y-16,48,32,6,'#fff','#c0392b');tx(m,it.id,it.x,it.y+6,15,'#c0392b','center')}})}
function stSensors(){return DS({name:'Podłącz monitorowanie',desc:'Przeciągnij czujniki na ciało: pulsoksymetr na palec, mankiet ciśnieniomierza na ramię, elektrody EKG na klatkę.',T:M=>14-3*M.d,
 items:()=>[{id:'ox',l:'SpO2',x:90,y:300,r:34},{id:'bp',l:'RR',x:90,y:350,r:34},{id:'ecg',l:'EKG',x:160,y:325,r:34}],
 targets:()=>[{id:'ox',x:520,y:300,r:34,l:'palec'},{id:'bp',x:390,y:300,r:34,l:'ramię'},{id:'ecg',x:300,y:235,r:34,l:'klatka'}],accept:(it,t)=>it.id===t.id,
 bg:(m)=>{sRoom(m);bodyLying(m,160,200,'#4a90d9');m.strokeStyle='#f0c8a0';m.lineWidth=18;m.lineCap='round';m.beginPath();m.moveTo(330,278);m.lineTo(440,300);m.lineTo(520,300);m.stroke();m.lineCap='butt'},
 item:(m,it)=>{rr2(m,it.x-26,it.y-16,52,32,7,'#2a4256','#6fd0ff');tx(m,it.l,it.x,it.y+5,13,'#fff','center')}})}
function stBleed(){return PR({name:'Zatamuj krwotok',desc:'Przytrzymaj ucisk na ranie i utrzymuj nacisk w zielonym polu. Za mały ucisk – krwawienie, za duży – ból. Dociskaj i puszczaj na przemian.',T:M=>16-2*M.d,pt:[330,230],band:[52,82],need:6,bleed:true,unit:'Ucisk',
 bg:(m)=>{sRoom(m);m.strokeStyle='#f0c8a0';m.lineWidth=64;m.lineCap='round';m.beginPath();m.moveTo(150,235);m.lineTo(500,235);m.stroke();m.lineCap='butt';m.fillStyle='rgba(120,10,20,.8)';m.beginPath();m.ellipse(330,232,22,12,0,0,7);m.fill()},
 hand:(m,x,y,idle)=>{m.fillStyle=idle?'rgba(79,150,224,.5)':'#4a90d9';m.beginPath();m.arc(x,y,28,0,7);m.fill();m.strokeStyle='#cfe3ef';m.lineWidth=3;m.stroke()}})}
function stCollar(){return DS({name:'Załóż kołnierz ortopedyczny',desc:'Przeciągnij kołnierz na szyję poszkodowanego – stabilizacja kręgosłupa szyjnego.',T:M=>11-2*M.d,
 items:()=>[{x:470,y:330,r:40}],targets:()=>[{x:300,y:245,r:28,l:''}],
 bg:(m)=>{road(m,150,350);bodyLying(m,215,235,'#4a90d9')},
 item:(m,it)=>{m.strokeStyle=it.placed?'#e8ece9':'#ffd45a';m.lineWidth=12;m.beginPath();m.arc(it.x,it.y,18,.4,5.9);m.stroke()}})}
function stStretcher(){return TR({name:'Przenieś nosze do karetki',desc:'Przeciągnij nosze z poszkodowanym do karetki. Trzymaj się trasy i omijaj przeszkody – wstrząsy pogarszają stan pacjenta!',T:M=>22-5*M.d,
 path:()=>[[90,330],[210,330],[270,210],[400,175],[480,280],[560,320]].map(p=>[p[0]+(Math.random()-.5)*18,p[1]+(Math.random()-.5)*18]),hw:M=>40-11*M.d,bar:'Wstrząsy',
 obs:(M,S)=>{let a=[];[.28,.52,.76].forEach((s,k)=>{let p=pathAt(S.path,s),off=(k%2?1:-1)*S.hw*.55;a.push({x:p[0]-Math.sin(p[2])*off,y:p[1]+Math.cos(p[2])*off,r:15,t:'cone'})});let bp=pathAt(S.path,.4);a.push({cx:bp[0],cy:bp[1],ang:bp[2],x:bp[0],y:bp[1],r:14,t:'man',ph:Math.random()*6});return a},
 bg:(m)=>{bgGrad(m,'#242c33','#1b2229');m.fillStyle='#2a3138';m.fillRect(0,0,MW,MH);miniCar(m,585,350,110,52,'#f4f1e8','van',false);m.fillStyle='#d94d5f';m.fillRect(577,335,16,4);m.fillRect(583,329,4,16);m.fillStyle='#4a90d9';m.beginPath();m.arc(54,330,18,0,7);m.fill();m.fillStyle='#f0c8a0';m.beginPath();m.arc(54,320,9,0,7);m.fill()},
 tok:(m,g2)=>{m.fillStyle='rgba(0,0,0,.35)';m.fillRect(-26,-12,60,32);rr2(m,-30,-15,60,30,5,g2?'#ffd45a':'#e8ece9','#7a8a92');m.fillStyle='#4a90d9';m.fillRect(-24,-10,38,20);m.fillStyle='#f0c8a0';m.beginPath();m.arc(20,0,8,0,7);m.fill()}})}
function crashBg(m,M){road(m,150,330);miniCar(m,170,250,130,62,'#c96a5a','sedan',false,-.35);miniCar(m,215,215,120,56,'#6b7b88','sedan',false,.5);m.fillStyle=Math.floor(M.t*3)%2?'#ffb84a':'rgba(255,184,74,.2)';m.beginPath();m.arc(120,230,7,0,7);m.arc(120,276,7,0,7);m.fill()}
function stTriangle(){return DS({name:'Ustaw trójkąt ostrzegawczy',desc:'Przeciągnij trójkąt na jezdnię w odległości ok. 50 m za wrakiem (zaznaczone). Zbyt blisko – kierowcy nie zdążą zahamować.',T:M=>12-2*M.d,
 items:()=>[{x:90,y:350,r:36}],targets:()=>[{x:490,y:250,r:44,l:'≈50 m'}],
 bg:(m,M)=>{crashBg(m,M);m.strokeStyle='rgba(255,255,255,.45)';m.lineWidth=2;m.beginPath();m.moveTo(200,345);m.lineTo(620,345);m.stroke();for(let k=0;k<=7;k++){let x=200+k*58;m.beginPath();m.moveTo(x,338);m.lineTo(x,352);m.stroke();tx(m,k*10+' m',x,366,10,'#cfe3ef','center')}},
 item:(m,it)=>{triS(m,it.x,it.y,1.2);if(it.lift)tx(m,'≈ '+Math.max(0,Math.round((it.x-200)/5.8))+' m',it.x,it.y-34,13,'#ffd45a','center')}})}
function stTaper(){return DS({name:'Wyznacz zwężenie pachołkami',desc:'Ustaw pachołki ukośnie, aby kierowcy płynnie zjechali z zablokowanego pasa.',T:M=>12-2*M.d,
 items:()=>[0,1,2].map(k=>({x:70+k*44,y:350,r:30})),targets:()=>[{x:430,y:292,r:34},{x:490,y:248,r:34},{x:550,y:204,r:34}],bg:(m,M)=>crashBg(m,M),item:(m,it)=>coneS(m,it.x,it.y,1)})}
function stWrecks(n){return DS({name:'Usuń wraki z jezdni',desc:'Przeciągnij każdy wrak na pobocze w zielone pola, aby udrożnić drogę. Ambulans czeka!',T:M=>17-4*M.d,
 items:(M)=>{let a=[];for(let k=0;k<n;k++){let tp=CTYP[[0,1,4,0][k%4]],len=tp[2]*1.8;a.push({x:150+k*(MW-260)/Math.max(1,n-1),y:150+Math.random()*90,len,w:46,r:Math.max(44,len/2),tp:tp[0],col:pick(CCOL)[1],a0:(Math.random()-.5)*.6})}return a},
 targets:()=>{let bw=(MW-80)/n,a=[];for(let b=0;b<n;b++)a.push({x:40+b*bw+(bw-14)/2,y:352,r:Math.min(70,bw/2),l:'P'});return a},
 bg:(m,M)=>{road(m,110,310);miniCar(m,56,262,86,40,'#f4f1e8','van',false);m.fillStyle=Math.floor(M.t*4)%2?'#ff514c':'#4ba4ff';m.fillRect(40,242,32,5);tx(m,'Ambulans',56,298,11,'#fff','center')},
 item:(m,it)=>{m.save();m.translate(it.x,it.y);m.scale(1+it.lift*.06,1+it.lift*.06);miniCar(m,0,0,it.len,it.w,it.col,it.tp,false,it.placed?0:it.a0);m.strokeStyle='rgba(0,0,0,.45)';m.lineWidth=2;m.beginPath();m.moveTo(-it.len*.1,-12);m.lineTo(it.len*.05,6);m.stroke();m.restore()}})}
function stBlock(){return DS({name:'Zablokuj jezdnię radiowozem',desc:'Przeciągnij radiowóz w poprzek pasa, zanim kierowca jadący pod prąd dojedzie! Szybko!',T:M=>14-2*M.d,
 items:()=>[{x:120,y:340,r:60,len:104}],targets:()=>[{x:330,y:240,r:62,l:''}],
 start:(M,S)=>{S.car={x:640,y:240}},
 tick:(M,S,dt)=>{S.car.x-=(24+14*M.d)*dt;if(S.car.x<330+95&&S.placed<1){dang(M,.3);mMiss(M,330,200,'Kolizja czołowa!');stepDone(M,.12)}},
 bg:(m,M,S)=>{road(m,170,320);if(S.car){miniCar(m,S.car.x,S.car.y,96,46,'#d9534f','sedan',true);tx(m,'POD PRĄD!',S.car.x,S.car.y-40,14,'#ff6b6b','center')}},
 item:(m,it)=>{miniCar(m,it.x,it.y,it.len,48,'#e8edf0','sedan',false,it.placed?1.5708:0);m.fillStyle=Math.floor(M2()*5)%2?'#ff514c':'#4ba4ff';m.fillRect(it.x-8,it.y-26,16,6)}})}
function M2(){return mg?mg.t:0}
function stBlow(){return PR({name:'Badanie trzeźwości – alkomat',desc:'Poproś kierowcę o dmuchnięcie: przytrzymaj, by utrzymać stały strumień w zielonym polu przez 3 s.',T:M=>14,band:[40,70],need:3,rise:50,fall:45,unit:'Wydech',
 bg:(m)=>{sRoom(m);rr2(m,250,140,140,150,16,'#e8ece9','#9fb0a8');rr2(m,270,160,100,50,8,'#0a1a14');tx(m,'ALKOMAT',320,240,14,'#4a5a52','center');rr2(m,300,100,40,50,8,'#c9d3da')},
 hand:null})}
function stDecision(){return CK({name:'Zdecyduj o dalszym postępowaniu',desc:'Na podstawie wyniku badania wybierz właściwe postępowanie.',danger:.2,
 q:(M,S)=>{S.ro=pick(['0,9‰','1,3‰','0,7‰']);return 'Wynik alkomatu: '+S.ro+'. Co robisz?'},
 opts:()=>boxOpts([['Zatrzymujesz prawo jazdy, kierowca nie jedzie dalej – wzywasz drugi patrol',true],['Pouczasz i pozwalasz jechać wolniej',false],['Każesz poczekać 10 minut i jechać dalej',false]]),
 expl:()=>'Powyżej 0,5‰ to prowadzenie pod wpływem alkoholu – zatrzymanie prawa jazdy i brak możliwości dalszej jazdy.',bg:(m)=>sRoom(m)})}
function stSneak(){return TR({name:'Podejdź do domu po cichu',desc:'Przeciągnij funkcjonariusza do drzwi: nie biegnij (hałas) i omijaj światła z czujników ruchu.',T:M=>24-3*M.d,
 path:()=>[[60,340],[190,310],[330,325],[450,265],[520,240]],hw:M=>34-8*M.d,vmax:150-30,sPen:25,pathCol:'#1f2a3a',out:'Wchodzisz w krzaki – szelest!',bar:'Hałas / widoczność',rot:false,
 lights:()=>[{x:270,y:300,r:72},{x:420,y:285,r:66}],
 bg:(m)=>{bgGrad(m,'#0b1220','#111a2b');rr2(m,540,140,100,190,6,'#2a303a','#4a5262');rr2(m,555,225,30,60,3,'#14181d','#6a7a88');m.fillStyle='#14281a';m.beginPath();m.arc(120,250,40,0,7);m.arc(160,260,30,0,7);m.fill()},
 tok:(m,g2)=>{m.fillStyle='#2766a4';m.beginPath();m.arc(0,0,13,0,7);m.fill();m.fillStyle='#f0c8a0';m.beginPath();m.arc(0,-12,6,0,7);m.fill();m.fillStyle='#e8edf0';m.fillRect(-5,-3,10,3)}})}
function stCuffs(){return DS({name:'Załóż kajdanki',desc:'Przeciągnij kajdanki na nadgarstki zatrzymanego – po obu stronach.',T:M=>11-2*M.d,
 items:()=>[{x:130,y:340,r:34},{x:190,y:340,r:34}],targets:()=>[{x:285,y:238,r:30,l:''},{x:355,y:238,r:30,l:''}],
 bg:(m)=>{sRoom(m);person(m,320,215,'#c0392b',2.2,0);m.fillStyle='rgba(0,0,0,.3)';m.beginPath();m.ellipse(320,262,60,14,0,0,7);m.fill()},
 item:(m,it)=>{m.strokeStyle=it.placed?'#e8ece9':'#ffd45a';m.lineWidth=6;m.beginPath();m.arc(it.x,it.y,14,0,7);m.stroke();m.fillStyle='#9fb0a8';m.fillRect(it.x-4,it.y-24,8,10)}})}
function stSeparate(){return DS({name:'Rozdziel bijących się',desc:'Przeciągnij każdego z uczestników bójki w przeciwną stronę, aby ich rozdzielić.',T:M=>12-2*M.d,
 items:()=>[{x:300,y:235,r:34,col:'#4a90d9',ph:0},{x:345,y:235,r:34,col:'#e0443f',ph:2}],targets:()=>[{x:110,y:255,r:62},{x:530,y:255,r:62}],
 bg:(m)=>road(m,170,330),item:(m,it,M)=>{let sh=it.placed?0:Math.sin(M.t*14+it.ph)*3;person(m,it.x+sh,it.y,it.col,1.6,M.t*10+it.ph)}})}
function stApproach(){return CK({name:'Wybierz sposób interwencji',desc:'Jak podchodzisz do awantury?',danger:.2,q:()=>'Dwie osoby się biją. Jak interweniujesz?',
 opts:()=>boxOpts([['Głośno i spokojnie wydajesz polecenia, zachowujesz dystans i wzywasz wsparcie',true],['Wchodzisz między nich bez ostrzeżenia',false],['Czekasz, aż same przestaną',false]]),
 expl:()=>'Bezpieczna interwencja to dystans, stanowcze polecenia i wsparcie – nie ryzykujemy bez potrzeby.',bg:(m)=>sRoom(m)})}
const PROCS={
 fireBuilding:()=>({title:'Pożar budynku',steps:[stHydrant(),stHydWheel(),OLDSTEP('hose','Gaszenie u podstawy ognia')]}),
 fireCar:()=>({title:'Pożar samochodu',steps:[stCordon(4),OLDSTEP('hose','Gaszenie pożaru auta')]}),
 fireBin:()=>({title:'Pożar kosza',steps:[OLDSTEP('hose','Gaszenie tlącego się kosza')]}),
 gas:()=>({title:'Ulatnia się gaz',steps:[stGasScan(),stGasValve(),stEvac()]}),
 power:()=>({title:'Awaria prądu',steps:[stPowCones(),stBreaker(),stExt()]}),
 flood:()=>({title:'Zalana ulica',steps:[stSandbags(),stPump()]}),
 lift:()=>({title:'Pasażer w windzie',steps:[stPry(),stEscort()]}),
 cat:()=>({title:'Kot na drzewie',steps:[stLadderFoot(),OLDSTEP('ladder','Dosięgnij kota')]}),
 crashFire:()=>({title:'Wypadek – ratownictwo techniczne',steps:[stBattery(),stDoorCut()]}),
 cardiac:()=>({title:'Zatrzymanie krążenia',steps:[OLDSTEP('cpr','Resuscytacja – uciśnięcia'),stPads(),OLDSTEP('aed','Defibrylacja')]}),
 collapse:()=>({title:'Zasłabnięcie',steps:[stSensors(),OLDSTEP('triage','Decyzja medyczna','Oceń sytuację i wybierz właściwe postępowanie.',M=>{M.nq=2})]}),
 trauma:()=>({title:'Poszkodowany w wypadku',steps:[stBleed(),stCollar(),stStretcher()]}),
 crashPolice:()=>({title:'Wypadek – zabezpieczenie miejsca',steps:[stTriangle(),stTaper(),stWrecks(mg&&mg.i.kind==='pileup'?4:3)]}),
 wrongway:()=>({title:'Kierowca pod prąd',steps:[stBlock(),stTaper()]}),
 drunk:()=>({title:'Pijany kierowca',steps:[OLDSTEP('checkpoint','Zatrzymaj właściwy pojazd'),stBlow(),stDecision()]}),
 burglary:()=>({title:'Włamanie',steps:[stSneak(),stCuffs()]}),
 fight:()=>({title:'Bójka na ulicy',steps:[stApproach(),stSeparate(),stCuffs()]}),
 theft:()=>({title:'Pościg za sprawcą',steps:[OLDSTEP('chase','Pościg – zatrzymaj podejrzanego'),stCuffs()]})};
// ===== silnik =====
function beginStep(M){let S=M.steps[M.si];M.t=0;M.T=null;S.init(M,S);if(S.T!==undefined)M.T=S.T;M.ptr.down=false}
function startMini(v,i){let key=pick(poolFor(v,i)),d=diff();
  let sx=clamp(i.x-MW/2,0,Math.max(0,c.width-MW)),sy=clamp(i.y-MH/2,0,Math.max(0,c.height-MH)),snap=document.createElement('canvas');snap.width=MW;snap.height=MH;
  try{snap.getContext('2d').drawImage(c,sx,sy,MW,MH,0,0,MW,MH)}catch(e){}
  mg={v,i,key,d,t:0,T:null,st:'zoom',zt:0,it:0,bt:0,et:0,rt:0,perf:0,pts:0,bonus:0,combo:0,best:0,pt:[],ft:[],shake:0,ptr:{x:MW/2,y:MH/2,down:false},grade:'F',snap,cx:i.x-sx,cy:i.y-sy,danger:0,si:0,perfs:[],title:'',steps:[]};
  let P=PROCS[key]();mg.title=P.title;mg.steps=P.steps;beginStep(mg);
  $('mg').hidden=false;$('mg-t').textContent=mg.title;$('mg-d').textContent='Trudność '+Math.round(d*100)+'% • realistyczna procedura – ocena zależy od każdego kroku i bezpieczeństwa.';
  $('mg-act').style.display='none';SFX.siren()}
function finishProc(M){let avg=M.perfs.reduce((a,b)=>a+b,0)/Math.max(1,M.perfs.length),q=clamp(avg*(1-.5*M.danger),0,1);M.perf=q;M.grade=gradeOf(q);M.pts=M.grade==='F'?0:Math.round(q*120+M.bonus);M.st='result';M.rt=0;M.ptr.down=false;if(M.grade==='F')SFX.fail();else SFX.lvl()}
function endMini(skip){let M=mg;if(!M)return;mg=null;$('mg').hidden=true;
  let q=skip?.3:(M.perf||0),gr=gradeOf(q),pts=skip?0:(M.pts||0);
  score+=pts;M.v.q=q;M.v.grade=gr;beginWork(M.v,M.i,GFAC[gr]);
  say(skip?'Pominięto procedurę (ocena D) – akcja potrwa dłużej, bez punktów z mini gry.':'Procedura: ocena '+gr+' ('+Math.round(q*100)+'%)'+(pts?' • +'+pts+' pkt':' • brak punktów')+' – '+(gr==='F'?'ratunek zagrożony!':gr==='S'||gr==='A'?'akcja przebiega znakomicie.':'akcja w toku.'))}
function mgPos(e){let r=$('mgc').getBoundingClientRect();return{x:(e.clientX-r.left)*MW/r.width,y:(e.clientY-r.top)*MH/r.height}}
function mgDown(e){let M=mg;if(!M)return;let p=(e&&e.clientX!==undefined)?mgPos(e):M.ptr;M.ptr.x=p.x;M.ptr.y=p.y;
  if(M.st==='zoom'||M.st==='stepend')return;
  if(M.st==='intro'){M.it=Math.max(M.it,2.4);return}
  if(M.st==='banner'){M.bt=Math.max(M.bt,2.0);return}
  if(M.st==='result'){if(M.rt>1)endMini(false);return}
  M.ptr.down=true;let S=M.steps[M.si];if(S.down)S.down(M,S,p.x,p.y)}
function mgUp(){let M=mg;if(!M)return;let was=M.ptr.down;M.ptr.down=false;if(M.st==='play'&&was){let S=M.steps[M.si];if(S.up)S.up(M,S)}}
function mgMove(e){let M=mg;if(!M)return;let p=mgPos(e);M.ptr.x=p.x;M.ptr.y=p.y}
$('mgc').onpointerdown=e=>{e.preventDefault();try{$('mgc').setPointerCapture(e.pointerId)}catch(x){}mgDown(e)};
$('mgc').onpointermove=mgMove;$('mgc').onpointerup=mgUp;$('mgc').onpointercancel=mgUp;
$('mg-act').onpointerdown=e=>{e.preventDefault();mgDown({})};$('mg-act').onpointerup=mgUp;$('mg-act').onpointerleave=mgUp;
$('mg-skip').onclick=()=>endMini(true);
addEventListener('keydown',e=>{if(e.code==='Space'&&mg){e.preventDefault();if(!e.repeat)mgDown({})}});
addEventListener('keyup',e=>{if(e.code==='Space'&&mg)mgUp()});
function mgStep(dt){let M=mg,m=$('mgc').getContext('2d'),S=M.steps[Math.min(M.si,M.steps.length-1)];
  if(M.st==='zoom'){M.zt+=dt/.95;if(M.zt>=1){M.zt=1;M.st='intro'}}
  else if(M.st==='intro'){M.it+=dt;if(M.it>=2.6){M.st='banner';M.bt=0}}
  else if(M.st==='banner'){M.bt+=dt;if(M.bt>=2.2){M.st='play';M.t=0}}
  else if(M.st==='play'){M.t+=dt;S.update(M,S,dt);if(M.st==='play'&&M.t>70)stepDone(M,0)}
  else if(M.st==='stepend'){M.et+=dt;if(M.et>=1.1){M.si++;if(M.si>=M.steps.length)finishProc(M);else{beginStep(M);M.st='banner';M.bt=0}}}
  else{M.rt+=dt;if(M.rt>10){endMini(false);return}}
  M.pt.forEach(p=>{p.l+=dt;p.vy+=(p.g||0)*dt;p.x+=p.vx*dt;p.y+=p.vy*dt});M.pt=M.pt.filter(p=>p.l<p.m);
  M.ft.forEach(f=>{f.l+=dt;f.y-=34*dt});M.ft=M.ft.filter(f=>f.l<1);M.shake=Math.max(0,M.shake-dt);
  S=M.steps[Math.min(M.si,M.steps.length-1)];
  m.save();if(M.shake>0)m.translate((Math.random()-.5)*20*M.shake,(Math.random()-.5)*20*M.shake);
  S.draw(M,S,m);
  M.pt.forEach(p=>{m.globalAlpha=clamp(1-p.l/p.m,0,1);m.fillStyle=p.c;m.beginPath();m.arc(p.x,p.y,p.r,0,7);m.fill()});m.globalAlpha=1;
  M.ft.forEach(f=>{m.globalAlpha=clamp(1-f.l,0,1);tx(m,f.txt,f.x,f.y,17,f.col,'center')});m.globalAlpha=1;
  m.restore();
  if(M.st==='zoom'){let e=ease(M.zt),z=1+3.2*e;m.save();m.globalAlpha=clamp(1-(M.zt-.35)/.65,0,1);m.translate(MW/2,MH/2);m.scale(z,z);m.translate(-M.cx,-M.cy);m.drawImage(M.snap,0,0);m.restore();m.globalAlpha=1;
    tx(m,'Zbliżenie na miejsce zdarzenia…',MW/2,MH-16,13,'#fff','center')}
  let vg=m.createRadialGradient(MW/2,MH/2,MH*.45,MW/2,MH/2,MH*.95);vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.35)');m.fillStyle=vg;m.fillRect(0,0,MW,MH);
  m.fillStyle='rgba(0,0,0,.5)';m.fillRect(0,0,MW,32);tx(m,M.title,14,22,14,'#ffc45b');
  if(M.combo>1)tx(m,'COMBO x'+M.combo,MW-14,22,15,'#ffd34a','right');
  let fr=S.frac?S.frac(M,S):(M.T?1-M.t/M.T:null);
  if(M.st==='play'&&fr!==null&&fr!==undefined){fr=clamp(fr,0,1);m.fillStyle='rgba(0,0,0,.5)';m.fillRect(0,32,MW,6);m.fillStyle=fr<.25?'#ff4b45':'#4fb4ff';m.fillRect(0,32,MW*fr,6)}
  if(M.st==='banner'||M.st==='play'||M.st==='stepend'){let n=M.steps.length;rr2(m,8,42,236,10+n*17,8,'rgba(0,0,0,.5)');
    M.steps.forEach((s,k)=>{let done=k<M.perfs.length,cur=k===M.si;tx(m,(done?'✓ ':cur?'▶ ':'○ ')+s.name,16,58+k*17,11,done?'#4fe08f':cur?'#ffd34a':'#8fa9bd')})}
  if(M.danger>.02&&M.st!=='result')tx(m,'Ryzyko: '+Math.round(M.danger*100)+'%',MW-14,50,12,M.danger>.3?'#ff6b6b':'#ffb84a','right');
  if(M.st==='intro'){m.fillStyle='rgba(6,14,22,.8)';m.fillRect(0,32,MW,MH-32);tx(m,M.title,MW/2,96,26,'#ffc45b','center');tx(m,'Procedura – '+M.steps.length+' '+(M.steps.length>1?'kroki':'krok'),MW/2,126,15,'#9fb3c0','center');
    M.steps.forEach((s,k)=>tx(m,(k+1)+'. '+s.name,MW/2,162+k*24,16,'#cfe3ef','center'));
    let n=Math.ceil(2.6-M.it);tx(m,M.it>=2.3?'START!':String(Math.max(1,n)),MW/2,MH-60,M.it>=2.3?38:50,'#fff','center');tx(m,'Kliknij, aby pominąć',MW/2,MH-14,12,'#7fa0b5','center')}
  if(M.st==='banner'){let S2=M.steps[M.si];m.fillStyle='rgba(6,14,22,.55)';m.fillRect(0,32,MW,MH-32);rr2(m,60,110,MW-120,190,16,'rgba(10,22,34,.94)','#3a6a88');
    tx(m,'KROK '+(M.si+1)+'/'+M.steps.length,MW/2,146,14,'#7fa0b5','center');tx(m,S2.name,MW/2,184,24,'#ffc45b','center');wrap(m,S2.desc||'',MW/2,222,MW-180,22,'#cfe3ef',16,'center');tx(m,'Kliknij, aby zacząć',MW/2,MH-14,12,'#7fa0b5','center')}
  if(M.st==='stepend'){let pf=M.perfs[M.perfs.length-1],gr=gradeOf(pf);rr2(m,MW/2-150,150,300,70,14,'rgba(6,14,22,.88)',GCOL[gr]);tx(m,'Krok zaliczony: '+gr+' ('+Math.round(pf*100)+'%)',MW/2,194,20,GCOL[gr],'center')}
  if(M.st==='result'){m.fillStyle='rgba(6,14,22,.9)';m.fillRect(0,32,MW,MH-32);let sc=Math.min(1,M.rt*5),gc=GCOL[M.grade];
    m.save();m.translate(MW/2-170,170);m.scale(.6+.4*sc,.6+.4*sc);tx(m,M.grade,0,50,140,gc,'center');m.restore();
    tx(m,'Skuteczność: '+Math.round(M.perf*100)+'%',MW/2+90,96,20,'#fff','center');
    M.steps.forEach((s,k)=>{let g2=gradeOf(M.perfs[k]||0);tx(m,s.name,MW/2-10,130+k*24,13,'#cfe3ef','left');tx(m,g2,MW-50,130+k*24,15,GCOL[g2],'right')});
    tx(m,M.pts?'Punkty z mini gry: +'+M.pts:'Brak punktów z mini gry',MW/2,262,19,M.pts?'#ffd34a':'#ff6b6b','center');
    tx(m,VERD[M.grade]+(M.grade==='F'?' – ratunek zagrożony!':M.grade==='S'?' – wspaniale!':''),MW/2,290,16,gc,'center');
    tx(m,'Błędy bezpieczeństwa: −'+Math.round(M.danger*50)+'% oceny • combo x'+M.best+' • wypłata ×'+GMULT[M.grade],MW/2,316,13,'#9fb3c0','center');
    if(M.rt>1)tx(m,'Kliknij lub naciśnij spację, aby kontynuować',MW/2,MH-16,13,'#7fa0b5','center')}}

function tick(){
  if(over||!started||phone||mg)return;gt++;
  let i=incidents.find(i=>i.active);
  if(i){if(!i.working)i.time--;if(i.time<=0&&!i.working){i.active=false;lives--;vehicles.forEach(v=>{if(v.inc===i)goHome(v)});spawnIn=gap();
      say('Zgłoszenie przepadło! Tracisz zaufanie mieszkańców.');SFX.fail();if(lives<=0)over='fired'}}
  else if(--spawnIn<=0){if(Math.random()<.45&&camEvent());else startCall()}
  renderUI()}

function renderUI(){
  if(over)try{localStorage.removeItem(SAVE)}catch(e){}
  $('score').textContent=score;$('lvl').textContent=level;$('xpf').style.width=(solved%4)/4*100+'%';$('xpt').textContent='Awans '+(solved%4)+'/4 • trudność '+Math.round(diff()*100)+'%';$('rank').textContent=RANKS[Math.min(level-1,RANKS.length-1)];
  [...$('camsel').children].forEach(b=>{b.disabled=level<CAMLVL});
  $('unl').textContent=level<CAMLVL?'🔒 Kamery Motorola: awans na poziom '+CAMLVL+'.':level<DRONELVL?'🔒 Drony Motorola SkyEye: awans na poziom '+DRONELVL+' (pierwszy dron gratis).':'';$('lives').textContent='♥'.repeat(Math.max(0,lives));
  let i=incidents.find(i=>i.active);
  $('call').innerHTML=over?'<b>'+(over==='fired'?'Zostałeś zwolniony':'Koniec zmiany')+'</b><p>'+(over==='fired'?'Skargi i przegapione zgłoszenia zniszczyły zaufanie mieszkańców. ':'')+'Wynik: '+score+' pkt, rozwiązane zgłoszenia: '+solved+'.</p><button id="again">Zagraj ponownie</button>'
    :i?'<b>'+i.title+'</b><p>Potrzebne: '+i.needs.map(k=>(i.todo.includes(k)?'':'✓ ')+T[k].n).join(', ')+'. '+(i.working?ACT[i.kind]+': '+Math.round(i.prog/i.dur*100)+'%.':'Pozostały czas: '+i.time+' s.')+'</p>'
    :'<b>Brak zgłoszeń</b><p>Przerwa – kolejne zgłoszenie za ok. '+Math.max(0,spawnIn)+' s.</p>';
  $('fleet').innerHTML=vehicles.map(v=>{
    let can=i&&!over&&!phone&&(v.status==='Postój'||v.status==='Wraca'),rec=i&&v.status==='W drodze'&&v.inc===i,here=i&&v.status==='Na miejscu'&&v.inc===i&&v.kind!=='drone'&&i.todo.includes(v.kind);
    let btn=can?'<button class="send" data-send="'+v.id+'">Wyślij</button>':rec?'<button class="send" data-recall="'+v.id+'">Odwołaj</button>':here?'<button class="send" data-act="'+v.id+'">Rozpocznij akcję</button>':'';
    if(v.kind==='drone')btn+=v.manual?'<button class="send" data-manual="'+v.id+'">Powrót</button>':(v.status==='Postój'&&v.bat>=15?'<button class="send" data-manual="'+v.id+'">Steruj</button>':'');
    return '<div class="unit'+(v.id===selected?' on':'')+'"><button data-id="'+v.id+'"><i style="background:'+T[v.kind].color+'"></i>'+v.name+'<span>'+v.status+(v.kind==='drone'?' • '+Math.round(v.bat)+'%':'')+'</span></button>'+btn+'</div>'}).join('');
  $('shop').innerHTML=SHOP.map((a,k)=>'<button data-buy="'+k+'"'+(score<a[2]||(a[0]==='drone'&&level<DRONELVL)?' disabled':'')+'><i style="background:'+T[a[0]].color+'"></i>'+a[1]+'<span>'+a[2]+' pkt</span></button>').join('')}

$('call').onclick=e=>{if(e.target.id==='again')reset()};
$('fleet').onclick=e=>{let b=e.target.closest('button');if(!b)return;let d=b.dataset,v=vehicles.find(v=>v.id===+(d.id||d.send||d.recall||d.act||d.manual));if(!v)return;
  if(d.send){selected=v.id;dispatch(v,incidents.find(i=>i.active))}
  else if(d.manual)toggleManual(v);else if(d.recall)recall(v);
  else if(d.act){selected=v.id;act()}
  else{selected=v.id;renderUI()}};
$('shop').onclick=e=>{let b=e.target.closest('button');if(b)buy(+b.dataset.buy)};
function markCam(){[...$('camsel').children].forEach(x=>x.style.borderColor=x.dataset.ct===camType&&placing?'#ffc45b':'')}
$('camsel').onclick=e=>{let b=e.target.closest('button');if(!b)return;
  if(level<CAMLVL){say('Kamery Motorola odblokujesz na awansie (poziom '+CAMLVL+').');return}
  if(placing&&camType===b.dataset.ct){placing=false;markCam();say('Anulowano montaż kamery.');return}
  camType=b.dataset.ct;placing=true;markCam();say('Wybrano '+CAMTYPES[camType].name+' ('+CAMTYPES[camType].cost+' pkt) – kliknij na mapie miejsce montażu. Prawy przycisk lub Esc anuluje.')};
$('act').onclick=act;
function cancelPlace(){if(placing){placing=false;markCam();say('Anulowano montaż kamery.')}}
c.oncontextmenu=e=>{if(placing){e.preventDefault();cancelPlace()}};
addEventListener('keydown',e=>{if(e.key==='Escape')cancelPlace()});
c.onclick=e=>{
  let r=c.getBoundingClientRect(),x=(e.clientX-r.left)*c.width/r.width,y=(e.clientY-r.top)*c.height/r.height;
  if(placing){placeCam(x,y);return}
  let v=vehicles.find(v=>Math.hypot(v.x-x,v.y-y)<30);
  if(v){selected=v.id;renderUI();return}
  let i=incidents.find(i=>i.active&&Math.hypot(i.x-x,i.y-y)<45);
  if(i){dispatch(vehicles.find(v=>v.id===selected),i);return}let md=vehicles.find(v=>v.id===selected&&v.manual);if(md)md.path=[{x,y}]};

c.onmousemove=e=>{let r=c.getBoundingClientRect(),x=(e.clientX-r.left)*c.width/r.width,y=(e.clientY-r.top)*c.height/r.height;
  mx=x;my=y;c.style.cursor=placing?'copy':'crosshair'};
c.onmouseleave=()=>{mx=0};
// ---------- rysowanie ----------
function rr(x,y,w,h,r,fill,stroke){g.beginPath();g.roundRect(x,y,w,h,r);if(fill){g.fillStyle=fill;g.fill()}if(stroke){g.strokeStyle=stroke;g.lineWidth=1.5;g.stroke()}}
function lamp(x,y){let gr=g.createRadialGradient(x,y,1,x,y,18);gr.addColorStop(0,'rgba(255,225,150,.55)');gr.addColorStop(1,'rgba(255,225,150,0)');g.fillStyle=gr;g.fillRect(x-18,y-18,36,36);g.fillStyle='#2b3640';g.beginPath();g.arc(x,y,2.2,0,7);g.fill()}
function tree(x,y,r){g.fillStyle='rgba(0,0,0,.3)';g.beginPath();g.ellipse(x+r*.35,y+r*.55,r,r*.8,0,0,7);g.fill();
  let gr=g.createRadialGradient(x-r*.3,y-r*.3,1,x,y,r);gr.addColorStop(0,'#9ad07a');gr.addColorStop(1,'#2f6b43');g.fillStyle=gr;g.beginPath();g.arc(x,y,r,0,7);g.fill()}
function shade(x,y,w,h,r,a,b){let gr=g.createLinearGradient(x,y,x+w,y+h);gr.addColorStop(0,a);gr.addColorStop(1,b);g.fillStyle=gr;g.beginPath();g.roundRect(x,y,w,h,r);g.fill()}
function roof(x,y,w,h,col,pitched){
  rr(x+6,y+7,w,h,3,'rgba(0,0,0,.35)');
  rr(x,y,w,h,3,col,'rgba(255,255,255,.45)');
  if(pitched){
    shade(x,y,w/2,h,3,'rgba(255,255,255,.22)','rgba(255,255,255,.02)');shade(x+w/2,y,w/2,h,3,'rgba(0,0,0,.18)','rgba(0,0,0,.38)');
    g.strokeStyle='rgba(0,0,0,.14)';g.lineWidth=1;for(let k=6;k<h;k+=6){g.beginPath();g.moveTo(x+1,y+k);g.lineTo(x+w-1,y+k);g.stroke()}
    g.strokeStyle='rgba(255,255,255,.55)';g.lineWidth=2;g.beginPath();g.moveTo(x+w/2,y+2);g.lineTo(x+w/2,y+h-2);g.stroke();
  }else{
    shade(x,y,w,h,3,'rgba(255,255,255,.2)','rgba(0,0,0,.28)');
    rr(x+4,y+4,w-8,h-8,2,null,'rgba(0,0,0,.25)');
    rr(x+9,y+9,14,11,2,'#cfe3ea','#6f8590');g.fillStyle='rgba(255,255,255,.55)';g.fillRect(x+11,y+11,6,2);
    g.fillStyle='#8f9ca2';g.beginPath();g.arc(x+w-17,y+h-15,7,0,7);g.fill();g.strokeStyle='#4a585f';g.lineWidth=1.5;g.beginPath();g.moveTo(x+w-22,y+h-15);g.lineTo(x+w-12,y+h-15);g.moveTo(x+w-17,y+h-20);g.lineTo(x+w-17,y+h-10);g.stroke()}}
function pcar(x,y,col,vert){g.save();g.translate(x,y);if(vert)g.rotate(Math.PI/2);g.fillStyle='rgba(0,0,0,.3)';g.fillRect(-7,-2,16,9);rr(-8,-4,16,9,2,col,'rgba(255,255,255,.4)');g.fillStyle='#27414d';g.fillRect(-3,-3,6,7);g.restore()}
function house(x,y,w,h,col){rr(x+4,y+5,w,h,2,'rgba(0,0,0,.3)');rr(x,y,w,h,2,col,'rgba(255,255,255,.4)');shade(x,y,w,h/2,2,'rgba(255,255,255,.22)','rgba(255,255,255,.02)');shade(x,y+h/2,w,h/2,2,'rgba(0,0,0,.15)','rgba(0,0,0,.35)');g.strokeStyle='rgba(255,255,255,.55)';g.lineWidth=2;g.beginPath();g.moveTo(x+2,y+h/2);g.lineTo(x+w-2,y+h/2);g.stroke()}
const CARC=['#d9534f','#4a90d9','#e8e8e0','#e0b84a','#6b7b88','#4c9b70'];
function drawBlock(col,row){
  let x=26+240*col,y=18+180*row,ty=(col*31+row*17+col*row*7)%7,q=n=>CARC[(col+row*2+n)%6],C=['#b5654a','#5d7280','#a89d7f','#7b8f7b','#9b6f5a'],r=n=>C[(col*3+row+n)%5];
  rr(x,y,176,116,10,'#98a193','#6d776c');
  rr(x+6,y+6,164,104,6,ty===1?'#4f8a55':'#69746b');
  if(ty===0){
    roof(x+12,y+12,152,30,'#8d96a0',false);roof(x+12,y+74,152,30,'#a09a8c',false);
    for(let k=0;k<5;k++)pcar(x+28+k*30,y+58,q(k));tree(x+160,y+58,7)}
  else if(ty===1){
    g.fillStyle='#d9cfae';g.fillRect(x+82,y+6,12,104);g.fillRect(x+6,y+52,164,12);
    [[14,14],[106,14],[14,68],[106,68]].forEach((o,k)=>house(x+o[0],y+o[1],56,34,r(k)));
    tree(x+84,y+30,7);tree(x+92,y+88,7);g.strokeStyle='rgba(235,228,200,.6)';g.lineWidth=1.5;g.strokeRect(x+8,y+8,160,100)}
  else if(ty===2){
    roof(x+12,y+12,104,50,'#8f9aa0',false);g.fillStyle='#d9566c';g.fillRect(x+12,y+62,104,5);
    rr(x+12,y+72,152,32,3,'#3a464e');g.strokeStyle='rgba(240,236,205,.7)';g.lineWidth=1;
    for(let k=0;k<9;k++){g.beginPath();g.moveTo(x+20+k*17,y+74);g.lineTo(x+20+k*17,y+102);g.stroke()}
    [0,2,3,5,7].forEach(k=>pcar(x+28+k*17,y+88,q(k),true));roof(x+124,y+14,40,34,r(1),true)}
  else if(ty===3){
    roof(x+20,y+14,72,72,'#7e8d9a',false);rr(x+34,y+28,44,44,3,'#93a3b0','rgba(255,255,255,.4)');
    g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.arc(x+56,y+50,12,0,7);g.stroke();g.fillStyle='#fff';g.font='bold 14px system-ui';g.textAlign='center';g.fillText('H',x+56,y+55);
    roof(x+104,y+24,58,50,r(2),false);tree(x+14,y+98,6);tree(x+100,y+96,6);tree(x+160,y+100,6)}
  else if(ty===4){
    rr(x+6,y+6,164,104,8,'#4a8453');g.fillStyle='#3d8bb0';g.beginPath();g.ellipse(x+88,y+60,26,15,0,0,7);g.fill();g.strokeStyle='#bfe8f4';g.lineWidth=2;g.stroke();
    g.strokeStyle='#d3c89b';g.lineWidth=6;g.beginPath();g.moveTo(x+16,y+98);g.quadraticCurveTo(x+88,y+6,x+160,y+98);g.stroke();
    for(let k=0;k<8;k++)tree(x+24+(k%4)*43,y+26+Math.floor(k/4)*66,12+(k%3)*1.5)}
  else if(ty===5){
    rr(x+58,y+46,106,58,6,'#4f9a58');g.strokeStyle='#c76a4e';g.lineWidth=5;g.beginPath();g.roundRect(x+66,y+52,90,46,22);g.stroke();
    g.strokeStyle='#fff';g.lineWidth=1;g.beginPath();g.moveTo(x+111,y+54);g.lineTo(x+111,y+96);g.stroke();
    roof(x+12,y+12,152,28,'#b5654a',true);roof(x+12,y+46,36,58,'#a89d7f',false)}
  else{
    g.strokeStyle='rgba(255,255,255,.07)';g.lineWidth=1;for(let k=0;k<=164;k+=16){g.beginPath();g.moveTo(x+6+k,y+6);g.lineTo(x+6+k,y+110);g.stroke()}
    g.fillStyle='#3d8bb0';g.beginPath();g.ellipse(x+88,y+58,20,13,0,0,7);g.fill();g.strokeStyle='#d9e7ea';g.lineWidth=3;g.stroke();
    let A=['#d9534f','#e0b84a','#4a90d9','#4c9b70'];
    for(let k=0;k<4;k++)[14,88].forEach(oy=>{rr(x+16+k*40,y+oy,30,14,2,A[(k+(oy>50?2:0))%4],'rgba(255,255,255,.5)');g.strokeStyle='rgba(255,255,255,.55)';g.lineWidth=2;for(let j=5;j<30;j+=7){g.beginPath();g.moveTo(x+16+k*40+j,y+oy+1);g.lineTo(x+16+k*40+j,y+oy+13);g.stroke()}});
    tree(x+16,y+58,7);tree(x+160,y+58,7)}
  lamp(x+9,y+9);lamp(x+167,y+107)}
function drawBase(b){
  rr(b.x,b.y,176,116,10,'#98a193','#6d776c');rr(b.x+6,b.y+6,164,104,6,'#69746b');
  for(let k=0;k<4;k++){g.strokeStyle='rgba(240,236,205,.75)';g.lineWidth=1.5;g.strokeRect(b.x+12+k*38,b.y+80,30,28)}
  rr(b.x+18,b.y+19,152,58,4,'rgba(0,0,0,.35)');
  rr(b.x+12,b.y+12,152,58,4,'#2f4656','#d5d2c3');
  shade(b.x+12,b.y+12,152,58,4,'rgba(255,255,255,.15)','rgba(0,0,0,.3)');
  g.fillStyle=T[b.kind].color;g.fillRect(b.x+12,b.y+12,152,15);
  g.fillStyle='#fff';g.font='bold 11px system-ui';g.textAlign='center';g.fillText(b.name,b.x+88,b.y+24);
  if(b.kind==='fire')for(let k=0;k<3;k++){g.fillStyle='#d7dcd8';g.fillRect(b.x+22+k*46,b.y+52,36,17);g.strokeStyle='#8d979a';g.lineWidth=1;for(let j=0;j<4;j++){g.beginPath();g.moveTo(b.x+22+k*46,b.y+56+j*4);g.lineTo(b.x+58+k*46,b.y+56+j*4);g.stroke()}}
  else{g.fillStyle='#9fd0dc';g.fillRect(b.x+24,b.y+36,28,18);g.fillRect(b.x+124,b.y+36,28,18)}
  g.font='24px sans-serif';g.fillText({fire:'🚒',police:'🚓',medical:'🚑'}[b.kind],b.x+88,b.y+57);
  lamp(b.x+9,b.y+9);lamp(b.x+167,b.y+9)}
// ---------- ruch drogowy ----------
const TTYPES=[{n:'sedan',len:42,w:22,wt:5},{n:'hatch',len:36,w:20,wt:3},{n:'van',len:48,w:24,wt:2},{n:'taxi',len:42,w:22,wt:1},{n:'bus',len:78,w:26,wt:1},{n:'truck',len:66,w:26,wt:1}];
const TCOL=['#b7c8d6','#e7bd75','#829caf','#657d91','#c1c9ce','#c96a5a','#5e9a78','#d9d9d0'];
function pickType(){let r=Math.random()*13;for(const tp of TTYPES){if((r-=tp.wt)<0)return tp}return TTYPES[0]}
function mkCar(vert,dir,lane,pos){let tp=pickType(),slow=tp.n==='bus'||tp.n==='truck'?.8:1,car={vert,dir,lane,type:tp,len:tp.len,w:tp.w,v:(42+Math.random()*40)*slow,brk:false,
    color:tp.n==='taxi'?'#e8c43a':tp.n==='bus'?'#d9534f':TCOL[Math.floor(Math.random()*TCOL.length)]};car.cur=car.v;
  if(vert){car.x=lane;car.y=pos;car.ang=dir>0?Math.PI/2:-Math.PI/2}else{car.y=lane;car.x=pos;car.ang=dir>0?0:Math.PI}return car}
function makeTraffic(s){let a=[],dens=Math.min(1,.55+level*.08);
  roadsY().forEach(y=>[1,-1].forEach(dir=>{let n=Math.round(s.w/230*dens);for(let k=0;k<n;k++)a.push(mkCar(false,dir,y+24+dir*12,(k+Math.random()*.5)/n*s.w))}));
  for(let c2=0;c2<nC();c2++)[1,-1].forEach(dir=>{let n=Math.round(s.h/230*dens);for(let k=0;k<n;k++)a.push(mkCar(true,dir,vx(c2)+(dir>0?-12:12),(k+Math.random()*.5)/n*s.h))});
  return a}
function lightFor(vert,t){let p=t%20,ph=p<8?'HG':p<9.5?'HY':p<10?'R':p<18?'VG':p<19.5?'VY':'R';
  return vert?(ph==='VG'?'g':ph==='VY'?'y':'r'):(ph==='HG'?'g':ph==='HY'?'y':'r')}
function updateTraffic(dt){
  let s=size(),t=animTime,xs=[],ys=roadsY();for(let c2=0;c2<nC();c2++)xs.push(210+240*c2);
  let emg=vehicles.filter(v=>v.path.length&&v.kind!=='drone'),obst=incidents.filter(i=>i.active&&ROAD.includes(i.kind));
  traffic.forEach(car=>{
    let d=car.dir,pos=car.vert?car.y:car.x,gap=1e9;
    traffic.forEach(o=>{if(o===car||o.vert!==car.vert||o.dir!==d||o.lane!==car.lane)return;let ds=((car.vert?o.y:o.x)-pos)*d;if(ds>0){let g2=ds-(car.len+o.len)/2-8;if(g2<gap)gap=g2}});
    let sig=lightFor(car.vert,t);
    if(sig!=='g')(car.vert?ys:xs).forEach(b=>{let line=d>0?b-20-car.len/2:b+66+car.len/2,ds=(line-pos)*d;if(ds>=-2&&ds<120&&!(sig==='y'&&ds<30)&&ds<gap)gap=ds});
    obst.forEach(o=>{let along=(car.vert?o.y-pos:o.x-pos)*d,lat=Math.abs(car.vert?o.x-car.x:o.y-car.y);if(along>0&&lat<24){let g2=along-car.len/2-34;if(g2<gap)gap=g2}});
    let yl=emg.some(v=>Math.hypot(v.x-car.x,v.y-car.y)<110),tgt=Math.min(car.v*(yl?.4:1),Math.max(0,gap)*2.2);
    car.brk=tgt<car.cur-2;car.cur+=Math.max(-260*dt,Math.min(130*dt,tgt-car.cur));
    if(car.vert){car.y+=d*car.cur*dt;if(d>0&&car.y>s.h+60)car.y=-60;if(d<0&&car.y<-60)car.y=s.h+60}
    else{car.x+=d*car.cur*dt;if(d>0&&car.x>s.w+60)car.x=-60;if(d<0&&car.x<-60)car.x=s.w+60}})}
function drawTraffic(car){let L=car.len,W=car.w,tp=car.type.n;
  g.save();g.translate(car.x,car.y);
  g.fillStyle='rgba(0,0,0,.35)';g.beginPath();g.ellipse(3,9,L/2,W/2,0,0,7);g.fill();
  g.rotate(car.ang);
  g.fillStyle='#10171e';[-L*.32,L*.22].forEach(wx=>{g.fillRect(wx,-W/2-1,9,3);g.fillRect(wx,W/2-2,9,3)});
  rr(-L/2,-W/2,L,W,tp==='bus'||tp==='truck'?3:6,car.color,'rgba(255,255,255,.55)');
  shade(-L/2,-W/2,L,W,6,'rgba(255,255,255,.28)','rgba(0,0,0,.25)');
  if(tp==='bus'){g.fillStyle='#27414d';for(let k=-3;k<=2;k++)g.fillRect(k*11-4,-W/2+3,8,W-6);g.fillStyle='rgba(255,255,255,.7)';g.fillRect(-L/2+2,-1,L-4,2)}
  else if(tp==='truck'){rr(-L/2+3,-W/2+3,L*.62,W-6,2,'#e8e8e0','rgba(0,0,0,.25)');rr(L*.16,-W/2+3,L*.28,W-6,3,'#27414d')}
  else if(tp==='van'){rr(-L*.1,-W/2+3,L*.5,W-6,3,'#27414d')}
  else{rr(-L*.2,-W/2+3,L*.5,W-6,3,'#27414d');rr(-L*.14,-W/2+4,L*.14,W-8,2,'#9fd0dc');rr(L*.12,-W/2+4,L*.1,W-8,2,'#7fb3c2')}
  if(tp==='taxi'){g.fillStyle='#fff';g.fillRect(-4,-3,8,6);g.fillStyle='#222';g.fillRect(-2,-1,4,2)}
  g.fillStyle='#fff6c8';g.fillRect(L/2-3,-W/2+3,3,4);g.fillRect(L/2-3,W/2-7,3,4);
  g.fillStyle=car.brk?'#ff3b30':'#8f2b27';g.fillRect(-L/2,-W/2+3,2.5,4);g.fillRect(-L/2,W/2-7,2.5,4);
  if(car.brk){g.globalAlpha=.35;g.beginPath();g.arc(-L/2-3,0,8,0,7);g.fill();g.globalAlpha=1}
  g.restore()}
function drawLights(s){let xs=[],ys=roadsY();for(let x=210;x+48<=s.w;x+=240)xs.push(x);
  let h=lightFor(false,animTime),v=lightFor(true,animTime),col={g:'#3be16b',y:'#ffd34a',r:'#ff4b45'};
  ys.forEach(y=>xs.forEach(x=>[[x-8,y-8,h],[x+56,y+56,h],[x+56,y-8,v],[x-8,y+56,v]].forEach(o=>{
    g.fillStyle='#1c242b';g.fillRect(o[0]-4,o[1]-4,8,8);g.fillStyle=col[o[2]];g.beginPath();g.arc(o[0],o[1],3,0,7);g.fill();
    g.globalAlpha=.35;g.beginPath();g.arc(o[0],o[1],9,0,7);g.fill();g.globalAlpha=1})))}
function drawRoads(s){
  let ys=roadsY(),xs=[];for(let x=210;x+48<=s.w;x+=240)xs.push(x);
  ys.forEach(y=>{g.fillStyle='#a1ab9e';g.fillRect(0,y-5,s.w,58);let gr=g.createLinearGradient(0,y,0,y+48);gr.addColorStop(0,'#35434d');gr.addColorStop(.5,'#2a373f');gr.addColorStop(1,'#35434d');g.fillStyle=gr;g.fillRect(0,y,s.w,48)});
  xs.forEach(x=>{g.fillStyle='#a1ab9e';g.fillRect(x-5,0,58,s.h);let gr=g.createLinearGradient(x,0,x+48,0);gr.addColorStop(0,'#35434d');gr.addColorStop(.5,'#2a373f');gr.addColorStop(1,'#35434d');g.fillStyle=gr;g.fillRect(x,0,48,s.h)});
  g.strokeStyle='rgba(235,235,225,.5)';g.lineWidth=1.5;
  ys.forEach(y=>{[y+3,y+45].forEach(yy=>{g.beginPath();g.moveTo(0,yy);g.lineTo(s.w,yy);g.stroke()})});
  xs.forEach(x=>{[x+3,x+45].forEach(xx=>{g.beginPath();g.moveTo(xx,0);g.lineTo(xx,s.h);g.stroke()})});
  g.strokeStyle='#e9dca0';g.lineWidth=2;g.setLineDash([22,16]);
  ys.forEach(y=>{g.beginPath();g.moveTo(0,y+24);g.lineTo(s.w,y+24);g.stroke()});
  xs.forEach(x=>{g.beginPath();g.moveTo(x+24,0);g.lineTo(x+24,s.h);g.stroke()});
  g.setLineDash([]);
  ys.forEach(y=>xs.forEach(x=>{
    g.fillStyle='#2e3b44';g.fillRect(x,y,48,48);
    g.fillStyle='rgba(235,238,228,.85)';
    for(let k=0;k<6;k++){g.fillRect(x-16,y+4+k*7,10,4);g.fillRect(x+54,y+4+k*7,10,4);g.fillRect(x+4+k*7,y-16,4,10);g.fillRect(x+4+k*7,y+54,4,10)}}))}
function drawList(){let a=cams.map(k=>({x:k.x,y:k.y,cm:k}));if(placing&&mx>0)a.push({x:mx,y:my,cm:null,ghost:true});return a}
function drawCams(t){
  drawList().forEach(sl=>{let cm=sl.cm,Tp=cm&&CAMTYPES[cm.type];
    g.save();g.translate(sl.x,sl.y);
    g.fillStyle='rgba(0,0,0,.3)';g.beginPath();g.ellipse(2,4,8,3,0,0,7);g.fill();
    if(!cm){
      if(sl.ghost){let P=CAMTYPES[camType];g.fillStyle='rgba('+P.col+',.1)';g.beginPath();g.arc(0,0,P.r,0,7);g.fill();g.strokeStyle='rgba('+P.col+',.75)';g.lineWidth=2;g.setLineDash([8,6]);g.stroke();g.setLineDash([])}
      g.fillStyle='#7b8791';g.fillRect(-1.5,-18,3,20);g.strokeStyle='rgba(255,224,138,.9)';g.lineWidth=1.5;g.setLineDash([3,3]);
      g.beginPath();g.arc(0,-24,10,0,7);g.stroke();g.setLineDash([]);
      g.fillStyle='#ffe08a';g.font='bold 14px system-ui';g.textAlign='center';g.fillText('+',0,-19);
      if(sl.ghost){g.fillStyle='rgba(7,17,28,.92)';g.beginPath();g.roundRect(-80,-60,160,20,6);g.fill();
        g.fillStyle='#fff';g.font='bold 11px system-ui';g.fillText(CAMTYPES[camType].name+' • '+CAMTYPES[camType].cost+' pkt',0,-46)}
    }else{
      let R=Tp.r,a=t*.6+cm.n*2,gr=g.createRadialGradient(0,0,10,0,0,R);
      gr.addColorStop(0,'rgba('+Tp.col+',.16)');gr.addColorStop(1,'rgba('+Tp.col+',0)');
      g.fillStyle=gr;g.beginPath();g.arc(0,0,R,0,7);g.fill();
      g.fillStyle='rgba('+Tp.col+',.2)';g.beginPath();g.moveTo(0,-22);g.arc(0,-22,R,a-.3,a+.3);g.closePath();g.fill();
      g.strokeStyle='rgba('+Tp.col+',.35)';g.lineWidth=1.5;g.setLineDash([6,8]);g.beginPath();g.arc(0,0,R,0,7);g.stroke();g.setLineDash([]);
      let pg=g.createLinearGradient(-3,0,3,0);pg.addColorStop(0,'#8a98a3');pg.addColorStop(1,'#3d4852');
      g.fillStyle=pg;g.fillRect(-2.5,-20,5,22);
      g.save();g.translate(0,-22);g.rotate(a);
      rr(-10,-6,20,12,4,'#1b252e','#a9bcc9');
      g.fillStyle='rgba(255,255,255,.2)';g.fillRect(-8,-5,16,3);
      g.fillStyle='rgb('+Tp.col+')';g.beginPath();g.arc(10,0,3.2,0,7);g.fill();
      if(cm.type==='pro'){g.beginPath();g.arc(10,-4.5,2,0,7);g.arc(10,4.5,2,0,7);g.fill()}
      g.restore();
      if(Math.floor(t*2)%2){g.fillStyle='#ff4d4d';g.beginPath();g.arc(0,-31,2.2,0,7);g.fill()}
      g.fillStyle='rgba(7,17,28,.88)';g.beginPath();g.roundRect(-56,-58,112,17,6);g.fill();
      g.fillStyle='#fff';g.font='bold 10px system-ui';g.textAlign='center';
      g.fillText(Tp.name+' CAM-'+cm.n,0,-46)}
    g.restore()})}
function drawCar(x,y,body,ang,lightOn,stripe,kind){
  g.save();g.translate(x,y);ang=ang||0;
  if(Math.cos(ang)<-0.01){g.rotate(ang+Math.PI);g.scale(-1,1)}else g.rotate(ang);
  g.fillStyle='rgba(0,0,0,.35)';g.beginPath();g.ellipse(2,9,23,9,0,0,7);g.fill();
  g.fillStyle='#10171e';[-15,9].forEach(wx=>{g.fillRect(wx,-13,8,3);g.fillRect(wx,10,8,3)});
  rr(-21,-11,42,22,6,body,'rgba(255,255,255,.6)');
  shade(-21,-11,42,22,6,'rgba(255,255,255,.3)','rgba(0,0,0,.25)');
  if(stripe){g.fillStyle=stripe;g.fillRect(-20,-2,40,4)}
  rr(-8,-8,16,16,3,'#27414d');rr(-6,-7,5,14,2,'#9fd0dc');rr(3,-7,4,14,2,'#7fb3c2');
  if(kind==='fire'){g.fillStyle='#d7dadd';g.fillRect(-19,-2,26,5);g.strokeStyle='#8d979a';g.lineWidth=1;for(let k=-17;k<7;k+=4){g.beginPath();g.moveTo(k,-2);g.lineTo(k,3);g.stroke()}}
  else if(kind==='medical'){g.fillStyle='#d94d5f';g.fillRect(9,-5,3,10);g.fillRect(6,-2,9,4)}
  else if(kind==='police'){g.fillStyle='#2766a4';g.fillRect(-2,-8,3,6);g.fillStyle='#d94d5f';g.fillRect(-2,2,3,6)}
  g.fillStyle='#fff6c8';g.fillRect(19,-8,3,4);g.fillRect(19,4,3,4);g.fillStyle='#e0554d';g.fillRect(-22,-8,2,4);g.fillRect(-22,4,2,4);
  {let hg=g.createLinearGradient(22,0,70,0);hg.addColorStop(0,'rgba(255,246,200,.35)');hg.addColorStop(1,'rgba(255,246,200,0)');
   g.fillStyle=hg;g.beginPath();g.moveTo(22,-5);g.lineTo(70,-18);g.lineTo(70,18);g.lineTo(22,5);g.fill()}
  if(lightOn){g.globalAlpha=.35;g.fillStyle=lightOn;g.beginPath();g.arc(0,0,28,0,7);g.fill();g.globalAlpha=1;g.fillStyle=lightOn;g.fillRect(-3,-9,6,18)}
  g.restore()}
const ICOL={fire:'#e8532f',crash:'#d9902a',medical:'#e0566f',heart:'#d93f5f',rescue:'#d98a3d',power:'#c9962a',flood:'#3d9ad1',gas:'#7fa82f',burglary:'#3f8fe0',lift:'#8a6fd1',other:'#7f8d99'};
function icon(k,c){
  g.save();g.fillStyle='#fff';g.strokeStyle='#fff';g.lineWidth=2;g.lineCap='round';g.lineJoin='round';g.beginPath();
  if(k==='fire'){g.moveTo(0,-10);g.bezierCurveTo(9,-2,9,7,0,10);g.bezierCurveTo(-9,7,-9,-1,-3,-5);g.bezierCurveTo(-3,-2,-1,-2,0,-10);g.fill()}
  else if(k==='crash'){for(let n=0;n<12;n++){let r=n%2?5:11,a=n*Math.PI/6;g.lineTo(Math.cos(a)*r,Math.sin(a)*r)}g.closePath();g.fill()}
  else if(k==='medical'){g.fillRect(-3,-10,6,20);g.fillRect(-10,-3,20,6)}
  else if(k==='heart'){g.moveTo(0,9);g.bezierCurveTo(-13,-1,-7,-11,0,-4);g.bezierCurveTo(7,-11,13,-1,0,9);g.fill()}
  else if(k==='rescue'){g.arc(0,4,5.5,0,7);g.fill();[[-7.5,-3],[-2.7,-8],[2.7,-8],[7.5,-3]].forEach(o=>{g.beginPath();g.arc(o[0],o[1],2.8,0,7);g.fill()})}
  else if(k==='power'){g.moveTo(3,-11);g.lineTo(-6,2);g.lineTo(0,2);g.lineTo(-3,11);g.lineTo(7,-3);g.lineTo(1,-3);g.closePath();g.fill()}
  else if(k==='flood'){g.moveTo(0,-11);g.bezierCurveTo(10,1,9,10,0,10);g.bezierCurveTo(-9,10,-10,1,0,-11);g.fill()}
  else if(k==='gas'){g.arc(-5,1,5,0,7);g.arc(1,-3,6,0,7);g.arc(6,2,5,0,7);g.fill();g.fillRect(-8,2,16,6)}
  else if(k==='burglary'){g.moveTo(0,-11);g.lineTo(9,-6);g.lineTo(8,3);g.quadraticCurveTo(5,8,0,11);g.quadraticCurveTo(-5,8,-8,3);g.lineTo(-9,-6);g.closePath();g.fill()}
  else if(k==='lift'){g.rect(-7,-10,14,20);g.stroke();g.beginPath();g.moveTo(0,-6);g.lineTo(-3,-2);g.lineTo(3,-2);g.fill();g.beginPath();g.moveTo(0,6);g.lineTo(-3,2);g.lineTo(3,2);g.fill()}
  else{g.fillRect(-2,-10,4,12);g.beginPath();g.arc(0,7,2.5,0,7);g.fill()}
  g.restore()}
function drawIncident(i,t,mode){
  g.save();g.translate(i.x,i.y);if(i.camOnly&&mode!=='feed'){drawCamBadge(i,t);g.restore();return}let k=VIS[i.kind]||i.kind,ok=i.kind;
  {let gl=g.createRadialGradient(0,0,4,0,0,70),gc=ICOL[k]||'#888888';gl.addColorStop(0,gc+'55');gl.addColorStop(1,gc+'00');g.fillStyle=gl;g.fillRect(-70,-70,140,140)}
  if(k==='fire'){
    let f=i.dur?Math.max(.08,1-i.prog/i.dur):1;rr(-26,-20,52,40,3,'#6b4a3d','#e4bd87');g.fillStyle='#2b2220';g.fillRect(-18,-12,16,12);g.fillRect(4,0,16,12);
    for(let n=0;n<4;n++){let p=(.75+.25*Math.sin(t*8+n*1.8))*f;g.save();g.translate(-13+n*9,-15);g.scale(p,1+p*.35);
      g.fillStyle=n%2?'#ff7b32':'#ffc04e';g.beginPath();g.moveTo(-5,7);g.quadraticCurveTo(-10,-5,-2,-15);g.quadraticCurveTo(0,-7,3,-19);g.quadraticCurveTo(11,-5,5,8);g.fill();g.restore()}
    for(let n=0;n<4;n++){let rise=(t*18+n*17)%46;g.globalAlpha=.3*f*(1-rise/60);g.fillStyle='#9ba8a9';g.beginPath();g.arc(-13+n*9+Math.sin(t*2+n)*5,-27-rise,5+rise*.12,0,7);g.fill()}
    g.globalAlpha=1}
  else if(k==='crash'){g.save();g.rotate(-.18);drawCar(-14,-2,'#dca34e');drawCar(14,6,'#9fb9c6',Math.PI);g.restore();
    for(let n=0;n<5;n++){let a=t*4+n*1.25;g.strokeStyle='#ffc45b';g.lineWidth=2;g.beginPath();g.moveTo(Math.cos(a)*24,Math.sin(a)*24);g.lineTo(Math.cos(a)*33,Math.sin(a)*33);g.stroke()}}
  else if(k==='flood'){g.fillStyle='rgba(61,154,209,.8)';g.beginPath();g.ellipse(0,4,36,17,0,0,7);g.fill();g.strokeStyle='rgba(200,240,255,.8)';g.lineWidth=2;
    for(let n=0;n<2;n++){let r=((t*.7+n*.5)%1);g.globalAlpha=1-r;g.beginPath();g.ellipse(0,4,8+r*26,4+r*12,0,0,7);g.stroke()}g.globalAlpha=1}
  else if(k==='power'){g.fillStyle='#6b5a46';g.fillRect(-2,-14,4,30);g.fillRect(-13,-12,26,3);
    for(let n=0;n<5;n++){let a=t*7+n*1.3;g.strokeStyle=Math.sin(t*20+n)>0?'#fff2a8':'#e7c33a';g.lineWidth=2;g.beginPath();g.moveTo(10,-10);g.lineTo(10+Math.cos(a)*11,-10+Math.sin(a)*11);g.stroke()}}
  else if(k==='gas'){for(let n=0;n<5;n++){let a=n*1.3+t*.6,r=14+3*Math.sin(t*2+n);g.fillStyle='rgba(190,222,80,.32)';g.beginPath();g.arc(Math.cos(a)*14,Math.sin(a)*9,r,0,7);g.fill()}}
  else if(k==='medical'||k==='heart'){g.fillStyle='rgba(255,255,255,.22)';g.beginPath();g.arc(0,0,24,0,7);g.fill();
    rr(-2,-6,24,12,5,'#4c8bd0');g.fillStyle='#f0c8a0';g.beginPath();g.arc(-7,0,6,0,7);g.fill();g.fillStyle='#4a3a30';g.beginPath();g.arc(-9,-1,5,3.2,6.2);g.fill()}
  else if(k==='rescue'){tree(0,4,18);g.fillStyle='#e29a4a';g.beginPath();g.arc(5,-4,5.5,0,7);g.fill();g.beginPath();g.moveTo(1,-8);g.lineTo(2,-14);g.lineTo(5,-9);g.moveTo(6,-9);g.lineTo(9,-14);g.lineTo(10,-7);g.fill();
    g.strokeStyle='#e29a4a';g.lineWidth=3;g.lineCap='round';g.beginPath();g.moveTo(9,0);g.quadraticCurveTo(18,2,15,-6);g.stroke()}
  else if(k==='burglary'){g.globalAlpha=.35;g.fillStyle=Math.floor(t*4)%2?'#ff514c':'#4ba4ff';g.beginPath();g.arc(0,0,28,0,7);g.fill();g.globalAlpha=1;
    rr(-10,-14,20,28,2,'#5a3f2e','#d6b38a');g.fillStyle='#e0c060';g.beginPath();g.arc(5,1,2,0,7);g.fill()}
  else if(k==='lift'){rr(-15,-18,30,36,3,'#6d6498','#d9d0f0');g.fillStyle='#2b2548';g.fillRect(-9,-12,8,24);g.fillRect(1,-12,8,24)}
  else{g.strokeStyle='#ffe08a';g.lineWidth=2;g.setLineDash([4,4]);g.beginPath();g.arc(0,0,18,0,7);g.stroke();g.setLineDash([])}
  if(ok==='truck'){rr(-40,-14,50,26,3,'#cfd4d8','#fff');rr(10,-10,18,20,3,'#d0504a');g.fillStyle='#222';[-30,-10,18].forEach(wx=>{g.beginPath();g.arc(wx,13,4,0,7);g.fill()})}
  if(ok==='fight'){[-9,9].forEach((fx,n)=>{let ox=fx+Math.sin(t*9+n*3)*3;g.fillStyle=n?'#4a90d9':'#e0566f';g.beginPath();g.arc(ox,2,7,0,7);g.fill();g.fillStyle='#f0c8a0';g.beginPath();g.arc(ox,-8,4,0,7);g.fill()})}
  if(ok==='wrongway'){g.fillStyle='#ffc45b';g.beginPath();g.moveTo(-26,-26);g.lineTo(-14,-26);g.lineTo(-14,-30);g.lineTo(-6,-22);g.lineTo(-14,-14);g.lineTo(-14,-18);g.lineTo(-26,-18);g.fill()}
  let p=1+Math.sin(t*3)*.08;g.strokeStyle='rgba(255,241,183,.7)';g.lineWidth=2;g.setLineDash([5,5]);g.beginPath();g.arc(0,0,38*p,0,7);g.stroke();g.setLineDash([]);
  let by=-64+Math.sin(t*3)*3,col=ICOL[k]||'#7f8d99';
  g.fillStyle=col;g.beginPath();g.moveTo(-8,by+15);g.lineTo(8,by+15);g.lineTo(0,by+28);g.fill();
  g.beginPath();g.arc(0,by,20,0,7);g.fill();g.strokeStyle=T[i.need].color;g.lineWidth=4;g.stroke();g.strokeStyle='rgba(255,255,255,.85)';g.lineWidth=1.5;g.beginPath();g.arc(0,by,16,0,7);g.stroke();
  g.save();g.translate(0,by);icon(k,col);g.restore();needDots(i,t);
  if(i.cam){g.fillStyle='rgba(7,17,28,.92)';g.beginPath();g.roundRect(24,by-22,54,16,6);g.fill();g.fillStyle='#ff5a52';g.beginPath();g.arc(33,by-14,3,0,7);g.fill();g.fillStyle='#fff';g.font='bold 10px system-ui';g.textAlign='left';g.fillText('CAM-'+i.cam.n,40,by-10)}
  g.fillStyle='rgba(7,17,28,.9)';g.beginPath();g.roundRect(-72,44,144,20,6);g.fill();
  g.fillStyle='#fff';g.font='bold 11px system-ui';g.textAlign='center';g.fillText(i.title+' • '+i.time+' s',0,58);
  if(i.working){rr(-50,68,100,8,4,'rgba(7,17,28,.9)','#527080');rr(-50,68,Math.max(6,100*i.prog/i.dur),8,4,i.kind==='fire'?'#4fb4ff':'#6fe08f')}
  g.restore()}
function draw(){
  const s=size(),t=animTime;
  let bgG=g.createLinearGradient(0,0,s.w,s.h);bgG.addColorStop(0,'#26444a');bgG.addColorStop(1,'#12292f');g.fillStyle=bgG;g.fillRect(0,0,s.w,s.h);
  for(let col=0;26+240*col+176<=s.w;col++)for(let row=0;18+180*row+116<=s.h;row++)if(!isBase(col,row))drawBlock(col,row);
  drawRoads(s);drawLights(s);bases.forEach(drawBase);
  peds.forEach(p=>{g.fillStyle='rgba(0,0,0,.3)';g.beginPath();g.ellipse(p.x+1,p.y+2,4,2,0,0,7);g.fill();g.fillStyle=p.col;g.beginPath();g.arc(p.x,p.y,3.2,0,7);g.fill();g.fillStyle='#f0c8a0';g.beginPath();g.arc(p.x,p.y-.5,1.8,0,7);g.fill()});
  traffic.forEach(drawTraffic);
  drawCams(t);
  incidents.filter(i=>i.active).forEach(i=>drawIncident(i,t));
  vehicles.forEach(v=>{if(v.status==='Pracuje'&&v.work){g.strokeStyle=v.kind==='fire'?'rgba(127,211,255,.85)':'rgba(255,224,138,.85)';g.lineWidth=3;g.setLineDash([8,10]);g.lineDashOffset=-t*60;g.beginPath();g.moveTo(v.x,v.y);g.lineTo(v.work.x,v.work.y);g.stroke();g.setLineDash([]);g.lineDashOffset=0}});
  vehicles.forEach(v=>{
    let body={fire:'#df4936',police:'#e8edf0',medical:'#f4f1e8'}[v.kind],stripe={fire:'#f7d36b',police:'#2766a4',medical:'#d94d5f'}[v.kind];
    let lit=(v.status==='W drodze'||v.status==='Pracuje')?(Math.floor(t*7)%2?'#ff514c':'#4ba4ff'):null;
    if(v.kind==='drone')drawDrone(v,t);else drawCar(v.x,v.y,body,v.ang,lit,stripe,v.kind);
    if(v.id===selected){g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.arc(v.x,v.y,30,0,7);g.stroke();
      g.fillStyle='rgba(7,17,28,.88)';g.beginPath();g.roundRect(v.x-60,v.y-48,120,17,6);g.fill();g.fillStyle='#fff';g.font='bold 11px system-ui';g.textAlign='center';g.fillText(v.name,v.x,v.y-36)}});
  for(let k=0;k<3;k++){let cx=(t*14+k*900)%(s.w+700)-350,cy=(k*430+160)%s.h;g.fillStyle='rgba(0,0,0,.09)';g.beginPath();g.ellipse(cx,cy,280,120,.2,0,7);g.fill();g.beginPath();g.ellipse(cx+150,cy+60,160,80,0,0,7);g.fill()}
  let nt=Math.max(0,Math.sin(t*.05)-.1)*.45;
  if(nt>.02){g.fillStyle='rgba(6,14,38,'+nt+')';g.fillRect(0,0,s.w,s.h);g.globalCompositeOperation='lighter';
    for(let col=0;26+240*col+176<=s.w;col++)for(let row=0;18+180*row+116<=s.h;row++)[[9,9],[167,107]].forEach(o=>{let lx=26+240*col+o[0],ly=18+180*row+o[1],gr=g.createRadialGradient(lx,ly,2,lx,ly,60);gr.addColorStop(0,'rgba(255,210,120,'+nt*.9+')');gr.addColorStop(1,'rgba(255,210,120,0)');g.fillStyle=gr;g.fillRect(lx-60,ly-60,120,120)});
    traffic.forEach(car=>{let fx=car.x+Math.cos(car.ang)*(car.len/2+26),fy=car.y+Math.sin(car.ang)*(car.len/2+26),gr=g.createRadialGradient(fx,fy,2,fx,fy,46);gr.addColorStop(0,'rgba(255,245,200,'+nt*.7+')');gr.addColorStop(1,'rgba(255,245,200,0)');g.fillStyle=gr;g.fillRect(fx-46,fy-46,92,92)});
    g.globalCompositeOperation='source-over'}
  let vg=g.createRadialGradient(s.w/2,s.h/2,Math.min(s.w,s.h)*.35,s.w/2,s.h/2,Math.max(s.w,s.h)*.75);vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.28)');g.fillStyle=vg;g.fillRect(0,0,s.w,s.h);
  rr(14,12,200,32,8,'rgba(5,14,22,.85)','#527080');
  g.fillStyle='#eaf5ff';g.font='bold 13px system-ui';g.textAlign='left';g.fillText('Neo-Kraków • sektor '+level,26,33)}

const cc=$('cam'),cg=cc.getContext('2d');
function camFeed(){
  let i=incidents.find(i=>i.active),W=320,H=180,t=animTime,dv=droneOf(),cx=null,cy=0,lab='',sw=200,sh=112;
  if(dv){cx=dv.x;cy=dv.y;sw=240;sh=135;lab='MOTOROLA '+dv.name.replace('Motorola ','')+' \u2022 BAT '+Math.round(dv.bat)+'%'}
  else if(i){let cm=camFor(i),dd=vehicles.find(v=>v.kind==='drone'&&v.inc===i&&v.status==='Na miejscu');
    if(cm){cx=i.x;cy=i.y;lab='REC  '+CAMTYPES[cm.type].name+' CAM-'+cm.n}else if(dd){cx=i.x;cy=i.y;lab='REC  '+dd.name}}
  if(cx!==null){
    let sx=Math.min(Math.max(cx-sw/2,0),Math.max(0,c.width-sw)),sy=Math.min(Math.max(cy-sh/2-(dv?0:8),0),Math.max(0,c.height-sh));
    cg.drawImage(c,sx,sy,sw,sh,0,0,W,H);
    incidents.forEach(j=>{if(j.active&&j.camOnly&&j.x>sx-40&&j.x<sx+sw+40&&j.y>sy-60&&j.y<sy+sh+60){g=cg;cg.save();cg.scale(W/sw,H/sh);cg.translate(-sx,-sy);drawIncident(j,t,'feed');cg.restore();g=gMain}});
    cg.fillStyle='rgba(0,40,20,.2)';cg.fillRect(0,0,W,H);
    cg.fillStyle='rgba(0,0,0,.14)';for(let y=0;y<H;y+=3)cg.fillRect(0,y,W,1);
    if(Math.floor(t*2)%2){cg.fillStyle='#ff4d4d';cg.beginPath();cg.arc(16,16,5,0,7);cg.fill()}
    cg.fillStyle='#fff';cg.font='bold 12px system-ui';cg.textAlign='left';cg.fillText(dv?lab:lab,28,20);
    cg.fillText(String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t%60)).padStart(2,'0'),W-50,H-10);
    if(dv){let rx=(dv.x-sx)*W/sw,ry=(dv.y-sy)*H/sh;cg.strokeStyle='rgba(111,208,255,.9)';cg.lineWidth=1.5;cg.strokeRect(rx-14,ry-14,28,28);cg.beginPath();cg.moveTo(rx-22,ry);cg.lineTo(rx-8,ry);cg.moveTo(rx+8,ry);cg.lineTo(rx+22,ry);cg.moveTo(rx,ry-22);cg.lineTo(rx,ry-8);cg.moveTo(rx,ry+8);cg.lineTo(rx,ry+22);cg.stroke();
      cg.fillStyle='rgba(0,0,0,.5)';cg.fillRect(10,H-20,64,10);cg.fillStyle=dv.bat<25?'#ff4d4d':'#4fe08f';cg.fillRect(11,H-19,62*dv.bat/100,8);
      cg.fillStyle='#0b4fd6';cg.fillRect(W-84,6,76,16);cg.fillStyle='#fff';cg.font='bold 11px system-ui';cg.fillText('MOTOROLA',W-80,18)}
  }else{
    cg.fillStyle='#10161b';cg.fillRect(0,0,W,H);
    for(let k=0;k<280;k++){let v=Math.random()*120|0;cg.fillStyle='rgb('+v+','+v+','+v+')';cg.fillRect(Math.random()*W,Math.random()*H,3,2)}
    cg.fillStyle='rgba(0,0,0,.6)';cg.fillRect(0,H/2-16,W,32);cg.fillStyle='#fff';cg.font='bold 13px system-ui';cg.textAlign='center';
    cg.fillText(!i?'Brak zdarze\u0144 w polu widzenia':cams.length?'Zdarzenie poza zasi\u0119giem kamer':'Brak sygna\u0142u \u2013 kup kamer\u0119 Motorola',W/2,H/2+5)}}
function animate(now){
  if(!animate.last)animate.last=now;
  let dt=Math.min(.05,(now-animate.last)/1000);animate.last=now;animTime+=dt;
  updateTraffic(dt);
  peds.forEach(p=>{p.x+=p.dir*p.v*dt;if(p.dir>0&&p.x>c.width+10)p.x=-10;if(p.dir<0&&p.x<-10)p.x=c.width+10});
  let md=droneOf();
  if(md&&!mg){let dx=(KEYS.KeyD||KEYS.ArrowRight?1:0)-(KEYS.KeyA||KEYS.ArrowLeft?1:0),dy=(KEYS.KeyS||KEYS.ArrowDown?1:0)-(KEYS.KeyW||KEYS.ArrowUp?1:0);
    if(dx||dy){let L=Math.hypot(dx,dy);md.path=[];md.x=Math.min(c.width-15,Math.max(15,md.x+dx/L*240*dt));md.y=Math.min(c.height-15,Math.max(15,md.y+dy/L*240*dt));md.ang=Math.atan2(dy,dx)}
    let oi=incidents.find(o=>o.active&&!o.droneSeen&&Math.hypot(o.x-md.x,o.y-md.y)<90);
    if(oi){oi.droneSeen=true;oi.time+=25;say('Dron '+md.name+' nad zgłoszeniem: '+oi.title+' (+25 s).');SFX.alert()}}
  vehicles.forEach(v=>{if(v.kind!=='drone')return;
    if(v.manual||v.status==='W drodze'||v.status==='Na miejscu')v.bat=Math.max(0,v.bat-dt*(v.manual?1.1:.8));
    else if(v.status==='Postój'&&Math.hypot(v.x-v.home[0],v.y-v.home[1])<8)v.bat=Math.min(100,v.bat+dt*5);
    if(v.bat<=0&&(v.manual||v.inc)){v.manual=false;goHome(v);say(v.name+': rozładowana bateria – automatyczny powrót do bazy!')}});
  vehicles.forEach(v=>{if(!v.path.length)return;
    let q=v.path[0],dx=q.x-v.x,dy=q.y-v.y,d=Math.hypot(dx,dy),step=v.speed*60*dt;
    if(d>.5)v.ang=Math.atan2(dy,dx);
    if(d<=step){v.x=q.x;v.y=q.y;v.path.shift();
      if(!v.path.length){if(v.status==='W drodze'&&v.kind==='drone'&&v.inc){v.status='Na miejscu';v.inc.drone=v;v.inc.droneSeen=true;v.inc.time+=25;say('Dron '+v.name+' nad miejscem zdarzenia: +25 s i podgląd z kamery.')}else if(v.status==='W drodze'){v.status='Na miejscu';say(v.name+' jest na miejscu. Wybierz „Wykonaj akcję”.')}else if(v.manual)v.status='Sterowany';else v.status='Postój';renderUI()}}
    else{v.x+=dx/d*step;v.y+=dy/d*step}});
  incidents.forEach(i=>{if(!i.active||!i.doing||!i.doing.length)return;
    i.doing.slice().forEach(v=>{v.prog+=dt;if(v.prog>=v.dur)unitDone(v,i)});
    if(i.active){let n=i.needs.length,sm=n-i.todo.length;i.doing.forEach(v=>{sm+=Math.min(1,v.prog/v.dur)});i.dur=1;i.prog=sm/n}});
  if(mg)mgStep(dt);engines();draw();camFeed();requestAnimationFrame(animate)}

// ---------- efekty cząsteczkowe (Phaser) ----------
const FX={ok:false,on:true,game:null,sc:null,map:new Map(),w:0,h:0,fr:0,rainOn:false,rain:null,
  init(){
    if(typeof Phaser==='undefined'){console.warn('Phaser niedostępny – efekty wyłączone');$('fxb').disabled=true;$('fxb').textContent='Efekty: brak';return}
    try{FX.game=new Phaser.Game({type:Phaser.AUTO,parent:'fx',transparent:true,width:c.width,height:c.height,scale:{mode:Phaser.Scale.NONE},
      input:{mouse:false,touch:false,keyboard:false,gamepad:false},audio:{noAudio:true},banner:false,
      scene:{create(){FX.create(this)},update(){FX.sync(this)}}})}catch(e){console.warn('FX init',e)}},
  create(sc){try{FX.sc=sc;
    let tex=(k,w,h,fn)=>{let cv=document.createElement('canvas');cv.width=w;cv.height=h;fn(cv.getContext('2d'),w,h);sc.textures.addCanvas(k,cv)},
      glow=(k,sz,rgb)=>tex(k,sz,sz,(x,w)=>{let gr=x.createRadialGradient(w/2,w/2,0,w/2,w/2,w/2);gr.addColorStop(0,'rgba('+rgb+',1)');gr.addColorStop(1,'rgba('+rgb+',0)');x.fillStyle=gr;x.fillRect(0,0,w,w)});
    glow('fx_fire',32,'255,150,40');glow('fx_spark',16,'255,235,140');glow('fx_smoke',48,'150,160,165');glow('fx_dust',24,'190,180,160');glow('fx_gas',32,'190,222,80');
    tex('fx_drop',6,10,x=>{x.fillStyle='#bfe8ff';x.beginPath();x.ellipse(3,5,2.5,4.5,0,0,7);x.fill()});
    tex('fx_rain',3,16,x=>{x.fillStyle='rgba(190,220,255,.8)';x.fillRect(1,0,1,16)});
    ['#ff6b6b','#ffd166','#6fd0ff','#7bed9f'].forEach((col,n)=>tex('fx_c'+n,8,5,x=>{x.fillStyle=col;x.fillRect(0,0,8,5)}));
    FX.conf=[0,1,2,3].map(n=>sc.add.particles(0,0,'fx_c'+n,{speed:{min:90,max:240},angle:{min:-140,max:-40},gravityY:320,rotate:{min:0,max:360},lifespan:1300,scale:{start:1,end:.4},alpha:{start:1,end:0},emitting:false}));
    FX.puff=sc.add.particles(0,0,'fx_smoke',{speed:{min:20,max:70},angle:{min:0,max:360},lifespan:1200,scale:{start:.4,end:1.4},alpha:{start:.5,end:0},emitting:false});
    FX.dust=sc.add.particles(0,0,'fx_dust',{lifespan:600,scale:{start:.35,end:1},alpha:{start:.28,end:0},emitting:false});
    FX.ok=true;FX.makeRain()}catch(e){console.warn('FX create',e);FX.ok=false}},
  makeRain(){let sc=FX.sc;if(!sc)return;if(FX.rain){FX.rain.destroy();FX.rain=null}
    FX.w=c.width;FX.h=c.height;
    FX.rain=sc.add.particles(0,0,'fx_rain',{emitZone:{type:'random',source:new Phaser.Geom.Rectangle(-40,-30,FX.w+80,20)},speedY:{min:520,max:700},speedX:-70,
      lifespan:Math.ceil(FX.h/520*1000)+300,frequency:Math.max(5,Math.round(12000/FX.w)),quantity:2,alpha:{start:.55,end:.2},emitting:FX.rainOn})},
  attach(sc,i){let k=VIS[i.kind]||i.kind,a=[];
    if(k==='fire'){
      a.push(sc.add.particles(i.x,i.y-6,'fx_fire',{speedY:{min:-70,max:-30},speedX:{min:-12,max:12},scale:{start:.8,end:0},alpha:{start:.9,end:0},lifespan:{min:500,max:900},frequency:40,blendMode:'ADD'}));
      a.push(sc.add.particles(i.x,i.y-24,'fx_smoke',{speedY:{min:-40,max:-20},speedX:{min:-10,max:20},scale:{start:.5,end:1.6},alpha:{start:.35,end:0},lifespan:{min:1400,max:2200},frequency:120}))}
    else if(k==='power')a.push(sc.add.particles(i.x+10,i.y-10,'fx_spark',{speed:{min:30,max:120},angle:{min:0,max:360},scale:{start:.6,end:0},lifespan:{min:250,max:500},frequency:90,gravityY:200,blendMode:'ADD'}));
    else if(k==='flood')a.push(sc.add.particles(i.x,i.y+4,'fx_drop',{angle:{min:-120,max:-60},speed:{min:60,max:140},gravityY:280,scale:{start:.9,end:.3},alpha:{start:.9,end:0},lifespan:800,frequency:60}));
    else if(k==='crash')a.push(sc.add.particles(i.x,i.y,'fx_spark',{speed:{min:20,max:90},angle:{min:0,max:360},scale:{start:.5,end:0},lifespan:{min:200,max:450},frequency:220,gravityY:160,blendMode:'ADD'}));
    else if(k==='gas')a.push(sc.add.particles(i.x,i.y,'fx_gas',{speed:{min:6,max:22},angle:{min:0,max:360},scale:{start:.5,end:1.4},alpha:{start:.4,end:0},lifespan:{min:1500,max:2400},frequency:140}));
    return a},
  sync(sc){if(!FX.ok||!FX.on)return;
    try{FX.fr++;
      if(FX.w!==c.width||FX.h!==c.height){FX.game.scale.resize(c.width,c.height);FX.makeRain()}
      let wantRain=Math.sin(animTime*.02)>.55;if(wantRain!==FX.rainOn){FX.rainOn=wantRain;if(wantRain)FX.rain.start();else FX.rain.stop()}
      let live=new Set(incidents.filter(i=>i.active&&!i.camOnly));
      live.forEach(i=>{let a=FX.map.get(i);if(!a){a=FX.attach(sc,i);FX.map.set(i,a)}let f=i.dur?Math.max(.15,1-i.prog/i.dur):1;a.forEach(e=>{e.alpha=f})});
      FX.map.forEach((a,i)=>{if(!live.has(i)){a.forEach(e=>{e.stop();sc.time.delayedCall(2500,()=>e.destroy())});FX.map.delete(i)}});
      if(FX.fr%5===0)vehicles.forEach(v=>{if(v.path.length&&v.kind!=='drone')FX.dust.emitParticleAt(v.x-Math.cos(v.ang||0)*18,v.y-Math.sin(v.ang||0)*18,1)})
    }catch(e){console.warn('FX sync',e);FX.ok=false}},
  burst(x,y,type){if(!FX.ok||!FX.on)return;try{if(type==='smoke')FX.puff.explode(14,x,y);else FX.conf.forEach(e=>e.explode(8,x,y))}catch(e){FX.ok=false}},
  party(){for(let n=0;n<6;n++)setTimeout(()=>FX.burst(60+Math.random()*(c.width-120),60+Math.random()*(c.height-120),'conf'),n*180)}};
$('fxb').onclick=e=>{FX.on=!FX.on;$('fx').style.display=FX.on?'':'none';e.target.textContent='Efekty: '+(FX.on?'wł.':'wył.')};
// ---------- zapis gry (localStorage) ----------
const SAVE='lsc-rescue-v1';
function saveGame(manual){try{
  localStorage.setItem(SAVE,JSON.stringify({gt,level,score,lives,solved,camType,
    cams:cams.map(k=>({x:k.x,y:k.y,n:k.n,type:k.type})),
    fleet:vehicles.map(v=>[v.kind,v.name,v.speed])}));
  if(manual)say('Gra zapisana.')}catch(e){if(manual)say('Zapis niedostępny w tej przeglądarce.')}}
function loadGame(){try{let d=JSON.parse(localStorage.getItem(SAVE));if(!d)return false;
  gt=d.gt||0;level=d.level;score=d.score;lives=d.lives;solved=d.solved;camType=d.camType||'lite';
  over=false;incidents=[];selected=null;target=null;spawnIn=3;nextId=1;vehicles=[];
  d.fleet.forEach(f=>vehicles.push(newVehicle(f[0],f[1],f[2])));
  setup();
  cams=d.cams.filter(k=>k.x!==undefined&&k.x<c.width&&k.y<c.height).map(k=>({x:k.x,y:k.y,n:k.n,type:k.type}));placing=false;
  markCam();say('Wczytano zapis.');renderUI();return true}catch(e){return false}}
$('sv').onclick=()=>saveGame(true);
$('ld').onclick=()=>{if(phone){say('Najpierw zakończ rozmowę.');return}loadGame()||say('Brak zapisu.')};
$('cont').onclick=()=>{loadGame();$('go').onclick()};
try{if(localStorage.getItem(SAVE))$('cont').hidden=false}catch(e){}

$('go').onclick=()=>{audio();started=true;spawnIn=2;$('start').hidden=true;say('Zmiana rozpoczęta. Czekaj na telefon.')};
$('snd').onclick=e=>{soundOn=!soundOn;e.target.textContent='Dźwięk: '+(soundOn?'wł.':'wył.')};
$('vox').onclick=e=>{voiceOn=!voiceOn;if(!voiceOn&&'speechSynthesis' in window)speechSynthesis.cancel();e.target.textContent='Głosy: '+(voiceOn?'wł.':'wył.')};
reset();markCam();FX.init();setInterval(tick,1000);requestAnimationFrame(animate);
