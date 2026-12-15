function startCall(){
  if(phone||incidents.some(i=>i.active))return;
  let inc=build();phone={inc,D:pick(DIAL[inc.kind]),R:pick(REPSETS).slice().sort(()=>Math.random()-.5)};
  let ph=$('phone');ph.hidden=false;ph.className='ring';
  $('ph-who').textContent='Połączenie przychodzące';$('ph-sub').textContent='Numer alarmowy 112';$('ph-log').innerHTML='';
  $('ph-btns').innerHTML='<button data-ph="ans" class="act">Odbierz</button><button data-ph="rej">Odrzuć</button>';
  SFX.ring();phone.rt=setInterval(SFX.ring,2000);phone.to=setTimeout(()=>typeof missed==='function'&&missed(false),8000-Math.round((typeof diff==='function'?diff():0)*3500));
  say('Dzwoni telefon alarmowy!')}
function stopRing(){clearInterval(phone.rt);clearTimeout(phone.to)}
function bubble(cls,text,cb,pitch){
  let d=document.createElement('div'),n=0;d.className='b '+cls;$('ph-log').appendChild(d);
  if(cls==='c')speak(text,pitch);
  let ph=phone,iv=setInterval(()=>{
    if(phone!==ph){clearInterval(iv);return}
    d.textContent=text.slice(0,++n);if(n%3===0)SFX.blip();$('ph-log').scrollTop=1e5;
    if(n>=text.length){clearInterval(iv);if(cb)cb()}},14)}
function answer(){
  stopRing();SFX.pick();let D=phone.D;
  $('phone').className='';$('ph-ico').textContent='☎️';$('ph-who').textContent=D.who;$('ph-sub').textContent='Rozmowa w toku';$('ph-btns').innerHTML='';
  bubble('c',pick(PRE)+D.open,()=>{$('ph-btns').innerHTML=phone.R.map((r,k)=>'<button data-ph="r" data-k="'+k+'">'+r[0]+'</button>').join('')},D.p)}

