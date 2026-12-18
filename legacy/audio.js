let AC=null,soundOn=true,voiceOn=true;
function audio(){if(!AC){try{AC=new(window.AudioContext||window.webkitAudioContext)()}catch(e){}}if(AC&&AC.state==='suspended')AC.resume();return AC}
function tone(f,d,type,vol,when,slide){if(!soundOn)return;let a=audio();if(!a)return;
  let o=a.createOscillator(),gn=a.createGain(),t=a.currentTime+(when||0);o.type=type||'sine';o.frequency.setValueAtTime(f,t);
  if(slide)o.frequency.linearRampToValueAtTime(slide,t+d);
  gn.gain.setValueAtTime(0.0001,t);gn.gain.linearRampToValueAtTime(vol||.1,t+.01);gn.gain.exponentialRampToValueAtTime(.0001,t+d);
  o.connect(gn);gn.connect(a.destination);o.start(t);o.stop(t+d+.03)}
const SFX={
  ring(){[0,.5].forEach(w=>{tone(900,.4,'square',.05,w);tone(1200,.4,'square',.04,w)})},
  pick(){tone(300,.05,'square',.08);tone(520,.08,'square',.08,.06)},
  blip(){tone(650+Math.random()*250,.03,'square',.025)},
  hang(){tone(480,.12,'sine',.1);tone(380,.14,'sine',.1,.14);tone(300,.22,'sine',.1,.3)},
  alert(){tone(660,.12,'triangle',.12);tone(880,.2,'triangle',.12,.13)},
  siren(){tone(960,.25,'sawtooth',.045);tone(720,.25,'sawtooth',.045,.26)},
  ok(){tone(523,.12,'triangle',.12);tone(659,.12,'triangle',.12,.12);tone(784,.28,'triangle',.12,.24)},
  fail(){tone(220,.6,'sawtooth',.09,0,80)},
  radio(){tone(1500,.04,'square',.05);tone(1100,.05,'square',.05,.06)},
  lvl(){[392,523,659,784].forEach((f,k)=>tone(f,.18,'triangle',.12,k*.1))}};
function speak(text,pitch){if(!voiceOn||!('speechSynthesis' in window))return;speechSynthesis.cancel();
  let u=new SpeechSynthesisUtterance(text);u.lang='pl-PL';u.rate=1.05;u.pitch=pitch||1;speechSynthesis.speak(u)}
function engines(){
  let a=AC;if(!a||!started)return;let t=a.currentTime;
  vehicles.forEach(v=>{
    if(!v.eng){let o=a.createOscillator(),f=a.createBiquadFilter(),gn=a.createGain();o.type='sawtooth';f.type='lowpass';f.frequency.value=240;gn.gain.value=0;o.connect(f);f.connect(gn);gn.connect(a.destination);o.start();
      let so=a.createOscillator(),sg=a.createGain();so.type='triangle';sg.gain.value=0;so.connect(sg);sg.connect(a.destination);so.start();v.eng={o,gn,so,sg}}
    let mv=v.path.length>0,E=v.eng,on=soundOn&&!phone;
    E.gn.gain.setTargetAtTime(on?(mv?.045:v.status==='Pracuje'?.02:0):0,t,.12);
    E.o.frequency.setTargetAtTime(mv?52+v.speed*10+Math.sin(animTime*8)*2:40,t,.15);
    E.sg.gain.setTargetAtTime(on&&v.status==='W drodze'&&mv&&v.kind!=='drone'?.018:0,t,.08);
    E.so.frequency.setTargetAtTime(v.kind==='police'?(Math.floor(animTime*4)%2?900:700):(Math.floor(animTime*2)%2?960:720),t,.03)})}

