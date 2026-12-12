{
// ---------- setup ----------
const W=450,H=800,TOP=100,LX=W/2,LY=118,BUCKY=742,OR=5,PR=9,CELL=32,G=1100,MAXO=520;
const BW=W/5,DIV=[BW,2*BW,3*BW,4*BW],BM=[5,2,1,2,5];
const PC=['#5ee6d6','#c6ff4a','#ff5d4a','#ffd23f'],PV=[10,15,20,120];
const OC=['#e9fffb','#c6ff4a','#ffd23f'];
const $=id=>document.getElementById(id);
const cv=$('c'),ctx=cv.getContext('2d'),box=$('box');
let k=1;
function resize(){
  const vw=innerWidth,vh=innerHeight,pad=vw>600?24:0;
  let h=vh-pad,w=h*W/H;
  if(w>vw-pad){w=vw-pad;h=w*H/W}
  box.style.width=w+'px';box.style.height=h+'px';
  const dpr=Math.min(2,devicePixelRatio||1);
  cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);k=cv.width/W;
}
addEventListener('resize',resize);resize();

const store={get(n,d){try{const v=localStorage.getItem(n);return v==null?d:JSON.parse(v)}catch(e){return d}},set(n,v){try{localStorage.setItem(n,JSON.stringify(v))}catch(e){}}};
const cfg=Object.assign({sound:true,calm:matchMedia('(prefers-reduced-motion: reduce)').matches},store.get('overload.cfg',{}));
let best=store.get('overload.best',{score:0,round:0,combo:0});

// ---------- audio ----------
// Every sound is rendered once into an AudioBuffer and cached, then played with a single
// AudioBufferSourceNode wired straight to the master gain. Building oscillator + gain nodes per
// pop (hundreds a second late in a run) made phone browsers crash and reload the tab.
// `budget` is a token bucket: at most ~40 pop/tick/bucket sounds a second, bursts of 4.
let AC=null,master=null,budget=0,lastBoom=0;
const BUF=new Map();
function ainit(){
  if(AC){if(AC.state==='suspended')AC.resume();return}
  try{AC=new(window.AudioContext||window.webkitAudioContext)()}catch(e){return}
  const comp=AC.createDynamicsCompressor();comp.threshold.value=-20;comp.ratio.value=8;
  master=AC.createGain();master.gain.value=cfg.sound?.5:0;master.connect(comp);comp.connect(AC.destination);
}
const mute=()=>!AC||!cfg.sound||S.mode==='title'||S.mode==='over'||AC.state!=='running';
const WAVE={sine:p=>Math.sin(6.283185*p),triangle:p=>1-4*Math.abs(p%1-.5),square:p=>p%1<.5?1:-1,sawtooth:p=>2*(p%1)-1};
function buf(key,dur,fill){
  let b=BUF.get(key);if(b)return b;
  const sr=AC.sampleRate,n=Math.ceil(sr*dur);b=AC.createBuffer(1,n,sr);fill(b.getChannelData(0),sr,n);BUF.set(key,b);return b;
}
// adds a tone into d: attack 6ms, then an exponential fall to silence over dur, optional pitch glide to f2
function addTone(d,sr,f,dur,type,vol,f2){
  const w=WAVE[type],n=Math.min(d.length,Math.ceil(sr*dur)),k=Math.log(1e-4/vol);let ph=0;
  for(let i=0;i<n;i++){const t=i/sr;ph+=(f2?f*(f2/f)**(t/dur):f)/sr;d[i]+=w(ph)*vol*Math.exp(k*t/dur)*Math.min(1,t/.006)}
}
function play(b,delay=0){const s=AC.createBufferSource();s.buffer=b;s.connect(master);s.start(AC.currentTime+delay)}
function tone(f,delay,dur,type,vol,f2){play(buf(`t|${type}|${f.toFixed(1)}|${dur}|${vol}|${f2||0}`,dur+.01,(d,sr)=>addTone(d,sr,f,dur,type,vol,f2)),delay)}
const PENTA=[0,2,4,7,9];
function sPop(c){
  if(mute()||budget<1)return;budget--;
  const s=c<20?c:15+c%5;
  play(buf('pop'+s,.11,(d,sr)=>{const f=220*2**((PENTA[s%5]+12*Math.floor(s/5))/12);addTone(d,sr,f,.1,'triangle',.16);addTone(d,sr,f*2,.05,'sine',.05)}));
}
function sTick(){if(mute()||budget<1)return;budget--;tone(1500,0,.03,'square',.025)}
function sBucket(m){if(mute()||budget<1)return;budget--;tone(m>=5?990:m>=2?660:440,0,.07,'sine',.07)}
function sLaunch(){if(mute())return;tone(560,0,.09,'square',.045,170)}
function sBoom(big){
  if(mute())return;const t=AC.currentTime;if(t-lastBoom<.06)return;lastBoom=t;
  play(buf('boom'+big,.45,(d,sr,n)=>{
    // noise through a one-pole low-pass whose cutoff falls from 2600/1700 Hz to 70 Hz, plus a falling sine thump
    const f0=big?2600:1700,v=big?.5:.3;let y=0;
    for(let i=0;i<n;i++){const t=i/sr,fc=f0*(70/f0)**Math.min(1,t/.38),a=1-Math.exp(-6.283185*fc/sr);y+=a*(Math.random()*2-1-y);d[i]=y*v*Math.exp(Math.log(.002)*t/.42)*1.6}
    addTone(d,sr,120,.28,'sine',big?.5:.32,36);
  }));
}
function sChord(notes,gap,type='triangle',vol=.13){if(mute())return;notes.forEach((s,i)=>tone(220*2**(s/12),i*gap,.4,type,vol))}
let lastBuzz=0;
function buzz(p){if(cfg.calm||!scoring()||(navigator.userActivation&&!navigator.userActivation.hasBeenActive))return;const n=performance.now();if(n-lastBuzz<110)return;lastBuzz=n;try{navigator.vibrate&&navigator.vibrate(p)}catch(e){}}

// ---------- state ----------
const BASE={shot:1,reload:.8,dmg:1,splitN:2,splitRate:.1,bombR:58,bombRate:.06,goldRate:.025,goldMult:1,greed:1,comboTime:1.1,comboK:1,spring:0,chain:0,nova:0,time:0,bucket:1};
let U={...BASE,shot:3,splitN:3},lv={};
const S={mode:'title',prev:'play',round:1,score:0,disp:0,rs:0,target:0,time:0,tmax:30,cool:0,combo:0,comboT:0,cbump:0,bm:1,hit:false,freeze:0,shake:0,flash:0,pulse:0,drain:0,clearT:0,recoil:0,aim:{x:LX,y:450},down:false,key:false,peak:0,hue:170};
let pegs=[],alive=0,cells=[],orbs=[],pend=[],parts=[],rings=[],texts=[];
const bfl=[0,0,0,0,0];
const GC=Math.ceil(W/CELL),GR=Math.ceil(H/CELL);

const SUF=['','K','M','B','T','Qa','Qi','Sx','Sp','Oc','No','Dc'];
function fmt(n){
  if(n<1000)return String(Math.floor(n));
  const i=Math.floor(Math.log10(n)/3);
  if(i<SUF.length){const v=n/10**(i*3);return(v<10?v.toFixed(2):v<100?v.toFixed(1):Math.floor(v))+SUF[i]}
  return n.toExponential(2).replace('+','');
}
const target=r=>Math.round(12000*2.3**(r-1));
const rscale=()=>1.4**(S.round-1);
const cmult=()=>1+Math.sqrt(S.combo)*.25*U.comboK;
const mult=()=>cmult()*U.greed*S.bm*rscale();
const scoring=()=>S.mode==='play'||S.mode==='drain';

// Analytics: pushes go to the dataLayer that GTM reads (analytics.js). Every push names all
// keys, so a value from an earlier event never leaks into a later one.
const TK=['round','score','target','board_clears','peak_combo','upgrade_id','upgrade_level','new_best','duration_sec','combo','setting','setting_value'];
function track(event,p={}){try{const o={event};for(const n of TK)o[n]=p[n];(window.dataLayer=window.dataLayer||[]).push(o)}catch(e){}}

// ---------- board ----------
function layout(){
  const pts=[],L=Math.random()*4|0;
  if(L===0){for(let r=0;r<14;r++){const y=182+r*35;for(let x=25+(r%2?20:0);x<=425;x+=40)pts.push([x,y])}}
  else if(L===1){
    const cx=225,cy=420;pts.push([cx,cy]);
    for(let R=38;R<=235;R+=34){const n=Math.round(2*Math.PI*R/38),a0=Math.random()*6;
      for(let i=0;i<n;i++){const a=a0+i/n*Math.PI*2,x=cx+Math.cos(a)*R,y=cy+Math.sin(a)*R;if(x>16&&x<434&&y>176&&y<668)pts.push([x,y])}}
  }else if(L===2){
    const ph=Math.random()*6;
    for(let r=0;r<14;r++){const y=182+r*35;for(let x=25+(r%2?20:0);x<=425;x+=40){const s=Math.sin(x/48+r*.7+ph);if(s>-.5)pts.push([x,y+s*7])}}
  }else{
    let t=0;while(pts.length<135&&t<5000){t++;const x=18+Math.random()*414,y=180+Math.random()*486;if(pts.every(p=>(p[0]-x)**2+(p[1]-y)**2>31*31))pts.push([x,y])}
  }
  return pts;
}
function newBoard(){
  const r=S.round,arm=S.mode==='title'?0:Math.min(.45,(r-1)*.05),ahp=2+Math.floor(r/4);
  pegs=layout().map(([x,y])=>{
    const q=Math.random();let type=0;
    if(q<U.bombRate)type=2;else if(q<U.bombRate+U.splitRate)type=1;else if(q<U.bombRate+U.splitRate+U.goldRate)type=3;
    const hp=type===0&&Math.random()<arm?ahp:1;
    return{x,y,type,hp,mhp:hp,alive:true,q:0,fl:0,sp:-Math.hypot(x-LX,y-LY)/1100};
  });
  alive=pegs.length;S.sweep=false;
  cells=Array.from({length:GC*GR},()=>[]);
  for(const p of pegs)cells[(p.y/CELL|0)*GC+(p.x/CELL|0)].push(p);
}
function near(x,y,r,fn){
  const x0=Math.max(0,(x-r)/CELL|0),x1=Math.min(GC-1,(x+r)/CELL|0),y0=Math.max(0,(y-r)/CELL|0),y1=Math.min(GR-1,(y+r)/CELL|0);
  for(let cy=y0;cy<=y1;cy++)for(let cx=x0;cx<=x1;cx++){const c=cells[cy*GC+cx];for(let i=0;i<c.length;i++)if(c[i].alive)fn(c[i])}
}

// ---------- effects ----------
function burst(x,y,c,n,sp=180,life=.5,z=3){
  if(cfg.calm)n=Math.ceil(n/2);
  for(let i=0;i<n&&parts.length<1600;i++){const a=Math.random()*6.283,s=sp*(.25+Math.random());parts.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,l:life*(.5+Math.random()*.5),m:life,c,z})}
}
function text(t,x,y,s,c,life=1,vy=-14){if(S.mode==='title')return;texts.push({t,x,y,s,c,l:life,m:life,vy,big:true})}
function pop(v,x,y){
  if(texts.length>70)return;
  const s=11+Math.min(17,Math.log10(v+1)*1.7);
  texts.push({t:'+'+fmt(v),x,y:y-8,s,c:v>=S.target*.02?'#ffd23f':'#e9fffb',l:.6,m:.6,vy:-50});
}
function shake(a){S.shake=Math.min(1,S.shake+a)}

// ---------- gameplay ----------
function addOrb(x,y,vx,vy,c){
  if(orbs.length>=MAXO){if(scoring())score(3*mult(),x,y,false);return}
  orbs.push({x,y,vx,vy,age:0,sp:U.spring,c,dead:false});
}
function score(v,x,y,show=true){
  if(!scoring())return;
  S.rs+=v;S.score+=v;
  if(show)pop(v,x,y);
  if(!S.hit&&S.rs>=S.target){S.hit=true;text('TARGET HIT',W/2,260,36,'#ffd23f',1.4);sChord([12,19,24],.07,'square',.06);buzz(30)}
}
const MILES=[[25,'NICE'],[50,'SICK'],[100,'UNREAL'],[200,'OVERLOAD'],[400,'MELTDOWN'],[800,'GOD MODE']];
function addCombo(){
  S.combo++;S.comboT=U.comboTime;S.cbump=1;S.pulse=Math.min(1,S.pulse+.12);
  if(scoring()){if(S.combo>S.peak)S.peak=S.combo;if(S.combo>S.rpeak)S.rpeak=S.combo}
  if(scoring())for(const[n,t]of MILES)if(S.combo===n||(n===800&&S.combo>800&&S.combo%500===0)){
    text(n===800&&S.combo>800?S.combo+'!!':t,W/2,520,50,`hsl(${S.hue} 95% 65%)`,1.2,-20);
    if(S.combo<=800&&S.combo>S.mile){S.mile=S.combo;track('combo_milestone',{combo:S.combo,round:S.round})}
    S.freeze=Math.max(S.freeze,.06);shake(.35);sChord([0,7,12,19],.04,'square',.06);buzz(25);burst(W/2,520,'#ffd23f',40,420,.8,4);
  }
  if(U.nova&&S.combo%25===0)nova();
}
function popPeg(p){
  if(!p.alive)return;
  p.alive=false;alive--;addCombo();
  const v=PV[p.type]*(p.type===3?U.goldMult:1)*p.mhp*mult();
  score(v,p.x,p.y);sPop(S.combo);
  burst(p.x,p.y,PC[p.type],p.type===3?22:9,p.type===3?260:170,.5,3);
  if(p.type===1)for(let i=0;i<U.splitN;i++){const a=-Math.PI/2+(Math.random()-.5)*2.6,s=240+Math.random()*220;addOrb(p.x,p.y,Math.cos(a)*s,Math.sin(a)*s,1)}
  else if(p.type===2)explode(p.x,p.y,U.bombR);
  else if(p.type===3){shake(.12);rings.push({x:p.x,y:p.y,r:4,R:40,l:.3,m:.3,c:'#ffd23f'})}
  if(U.chain&&Math.random()<U.chain)addOrb(p.x,p.y,(Math.random()-.5)*320,-180-Math.random()*220,2);
  if(alive===0&&S.clearT<=0)boardClear();
  else if(!S.sweep&&S.clearT<=0&&alive<=pegs.length*.2)sweep();
}
function sweep(){
  S.sweep=true;text('SWEEP!',W/2,300,40,'#c6ff4a',1,-20);shake(.25);
  const live=pegs.filter(p=>p.alive&&!p.q).sort(()=>Math.random()-.5);
  live.forEach((p,i)=>{p.q=1;pend.push({p,t:.15+i*.035})});
}
function hitPeg(p,o){
  p.fl=1;p.hp-=U.dmg;
  if(p.hp<=0)popPeg(p);else{sTick();burst(p.x,p.y,'#e9fffb',3,120,.25,2)}
}
function explode(x,y,R){
  shake(.2);S.pulse=1;sBoom(R>80);buzz(16);
  rings.push({x,y,r:6,R,l:.35,m:.35,c:'#ff5d4a'});burst(x,y,'#ff9a3c',16,R*5,.45,4);
  near(x,y,R,p=>{const d=Math.hypot(p.x-x,p.y-y);if(d<=R&&!p.q){p.q=1;pend.push({p,t:d/650})}});
  for(const o of orbs){const dx=o.x-x,dy=o.y-y,d=Math.hypot(dx,dy);if(d<R&&d>0){const f=260*(1-d/R);o.vx+=dx/d*f;o.vy+=dy/d*f}}
}
function nova(){
  const live=pegs.filter(p=>p.alive&&!p.q);
  rings.push({x:W/2,y:420,r:10,R:320,l:.5,m:.5,c:'#c6ff4a'});
  for(let i=0;i<6*U.nova&&live.length;i++){const p=live.splice(Math.random()*live.length|0,1)[0];p.q=1;pend.push({p,t:.06+i*.03})}
}
function boardClear(){
  S.bm+=.25;const bonus=600*mult();score(bonus,W/2,400,false);
  text('BOARD CLEAR',W/2,390,46,'#ffd23f',1.3,-10);
  text('board ×'+S.bm.toFixed(2)+'   +'+fmt(bonus),W/2,432,20,'#e9fffb',1.3,-10);
  S.freeze=.14;S.flash=cfg.calm?.12:.55;shake(.6);sChord([0,4,7,12,16,19,24],.05,'triangle',.13);buzz([40,30,60]);
  for(let i=0;i<6;i++)burst(Math.random()*W,200+Math.random()*450,PC[i%4],28,420,1,4);
  S.clearT=.5;pend.length=0;S.clears++;
}
function fire(tx,ty){
  let a=Math.atan2(ty-LY,tx-LX);
  if(a<-Math.PI/2)a=Math.PI-.08;else if(a<.08)a=.08;else if(a>Math.PI-.08)a=Math.PI-.08;
  const n=U.shot;
  for(let i=0;i<n;i++){const b=a+(i-(n-1)/2)*.09;addOrb(LX+Math.cos(b)*20,LY+Math.sin(b)*20,Math.cos(b)*690,Math.sin(b)*690,0)}
  S.cool=U.reload;S.recoil=1;sLaunch();burst(LX+Math.cos(a)*24,LY+Math.sin(a)*24,'#e9fffb',6,200,.25,2);
}
function land(o){
  const b=Math.min(4,Math.max(0,o.x/BW|0)),m=BM[b]*U.bucket;
  score(5*m*mult(),o.x,H-34,BM[b]===5);bfl[b]=1;sBucket(BM[b]);
  burst(o.x,H-6,BM[b]===5?'#ffd23f':'#5ee6d6',BM[b]===5?10:4,220,.4,3);
  if(o.sp>0){o.sp--;o.y=H-OR;o.vy=-(880+Math.random()*260);o.vx*=.6}else o.dead=true;
}
function step(o,h){
  o.vy+=G*h;o.x+=o.vx*h;o.y+=o.vy*h;
  if(o.x<OR){o.x=OR;o.vx=Math.abs(o.vx)*.9}else if(o.x>W-OR){o.x=W-OR;o.vx=-Math.abs(o.vx)*.9}
  if(o.y<TOP+OR){o.y=TOP+OR;o.vy=Math.abs(o.vy)*.8}
  if(o.y>BUCKY-12){
    for(const dx of DIV){
      const ex=o.x-dx;
      if(o.y<BUCKY){const ey=o.y-BUCKY,d2=ex*ex+ey*ey,rr=OR+4;
        if(d2<rr*rr){const d=Math.sqrt(d2)||1,nx=ex/d,ny=ey/d;o.x=dx+nx*rr;o.y=BUCKY+ny*rr;const vn=o.vx*nx+o.vy*ny;if(vn<0){o.vx-=1.6*vn*nx;o.vy-=1.6*vn*ny}}}
      else if(Math.abs(ex)<OR+2){const s=ex<0?-1:1;o.x=dx+s*(OR+2);o.vx=s*Math.abs(o.vx)*.5}
    }
  }
  near(o.x,o.y,PR+OR,p=>{
    if(p.sp<.3||o.dead)return;
    const dx=o.x-p.x,dy=o.y-p.y,d2=dx*dx+dy*dy,rr=PR+OR;
    if(d2<rr*rr){const d=Math.sqrt(d2)||1,nx=dx/d,ny=dy/d;o.x=p.x+nx*rr;o.y=p.y+ny*rr;
      const vn=o.vx*nx+o.vy*ny;if(vn<0){o.vx-=1.72*vn*nx;o.vy-=1.72*vn*ny;o.vx+=(Math.random()-.5)*40;hitPeg(p,o)}}
  });
  const s2=o.vx*o.vx+o.vy*o.vy;if(s2>1440000){const f=1200/Math.sqrt(s2);o.vx*=f;o.vy*=f}
  if(o.y>H+OR)land(o);
  if(o.age>14)o.dead=true;
}

// ---------- update ----------
function update(dt){
  budget=Math.min(4,budget+dt*40);
  S.flash=Math.max(0,S.flash-dt*2.5);
  if(S.freeze>0){S.freeze-=dt;return}
  S.shake=Math.max(0,S.shake-dt*1.7);S.pulse=Math.max(0,S.pulse-dt*2);S.cbump=Math.max(0,S.cbump-dt*6);S.recoil=Math.max(0,S.recoil-dt*6);
  for(let i=0;i<5;i++)bfl[i]=Math.max(0,bfl[i]-dt*4);
  S.disp+=(S.score-S.disp)*Math.min(1,dt*9);if(Math.abs(S.score-S.disp)<1)S.disp=S.score;
  S.hue=(170+S.combo*2)%360;

  if(S.mode==='play'){S.time-=dt;if(S.time<=0){S.time=0;S.mode='drain';S.drain=0;S.down=false;text('TIME!',W/2,330,56,'#ff5d4a',1.1);sChord([12,7,0],.08,'square',.06)}}
  else if(S.mode==='drain'){S.drain+=dt;if((orbs.length===0&&pend.length===0)||S.drain>7)endRound()}

  S.cool-=dt;
  if(S.cool<=0){
    if(S.mode==='play'&&(S.down||S.key))fire(S.aim.x,S.aim.y);
    else if(S.mode==='title')fire(40+Math.random()*370,500);
  }
  if(S.combo>0){S.comboT-=dt;if(S.comboT<=0){if(S.combo>=20)text(S.combo+' combo',W/2,560,22,'#86bbb4',1);S.combo=0}}
  for(let i=pend.length-1;i>=0;i--){if(i>=pend.length)continue;const e=pend[i];e.t-=dt;if(e.t<=0){pend.splice(i,1);e.p.q=0;if(e.p.alive)popPeg(e.p)}}
  if(S.clearT>0){S.clearT-=dt;if(S.clearT<=0)newBoard()}
  for(const p of pegs){if(p.fl>0)p.fl=Math.max(0,p.fl-dt*5);if(p.sp<1)p.sp=Math.min(1,p.sp+dt*3)}

  const h=dt/3;
  for(let i=0;i<orbs.length;i++){const o=orbs[i];o.age+=dt;for(let s=0;s<3&&!o.dead;s++)step(o,h)}
  orbs=orbs.filter(o=>!o.dead);

  let j=0;for(const p of parts){p.l-=dt;if(p.l>0){p.vy+=500*dt;p.vx*=.98;p.x+=p.vx*dt;p.y+=p.vy*dt;parts[j++]=p}}parts.length=j;
  j=0;for(const r of rings){r.l-=dt;if(r.l>0)rings[j++]=r}rings.length=j;
  j=0;for(const t of texts){t.l-=dt;if(t.l>0){t.y+=t.vy*dt;texts[j++]=t}}texts.length=j;
}

// ---------- render ----------
const spr={};
function glow(c,r){
  const key=c+r;if(spr[key])return spr[key];
  const s=Math.ceil(r*4),g=document.createElement('canvas');g.width=g.height=s;const x=g.getContext('2d');
  const gr=x.createRadialGradient(s/2,s/2,0,s/2,s/2,s/2);gr.addColorStop(0,c);gr.addColorStop(.25,c+'aa');gr.addColorStop(1,c+'00');
  x.fillStyle=gr;x.fillRect(0,0,s,s);return spr[key]=g;
}
const ease=t=>{t=Math.max(0,Math.min(1,t));const c=1.70158;return 1+(c+1)*(t-1)**3+c*(t-1)**2};
function render(){
  ctx.setTransform(k,0,0,k,0,0);
  ctx.fillStyle='#04232a';ctx.fillRect(0,0,W,H);
  ctx.save();
  if(S.shake>0){const a=(cfg.calm?2.5:15)*S.shake*S.shake;ctx.translate((Math.random()-.5)*a*2,(Math.random()-.5)*a*2)}
  // grid
  ctx.strokeStyle=`rgba(94,230,214,${.05+S.pulse*.09})`;ctx.lineWidth=1;ctx.beginPath();
  for(let x=0;x<=W;x+=30){ctx.moveTo(x,TOP);ctx.lineTo(x,BUCKY)}for(let y=TOP;y<=BUCKY;y+=30){ctx.moveTo(0,y);ctx.lineTo(W,y)}ctx.stroke();
  // combo watermark
  if(S.combo>1&&S.mode!=='title'){
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle=`hsla(${S.hue},95%,62%,${Math.min(.3,.12+S.combo/1500)})`;
    ctx.font=`900 ${Math.round(130+S.cbump*26)}px Rubik,sans-serif`;ctx.fillText(S.combo,W/2,425);
    ctx.font='900 30px Rubik,sans-serif';ctx.fillText('×'+cmult().toFixed(1),W/2,510);
  }
  // buckets
  ctx.textAlign='center';ctx.textBaseline='middle';
  for(let b=0;b<5;b++){
    const hot=BM[b]===5;
    ctx.fillStyle=hot?`rgba(255,210,63,${.1+bfl[b]*.35})`:`rgba(94,230,214,${.06+bfl[b]*.3})`;ctx.fillRect(b*BW+3,BUCKY,BW-6,H-BUCKY);
    ctx.fillStyle=hot?'#ffd23f':'#5ee6d6';ctx.font=`900 ${Math.round(17+bfl[b]*6)}px Rubik,sans-serif`;ctx.fillText('×'+fmt(BM[b]*U.bucket),b*BW+BW/2,BUCKY+28);
  }
  ctx.fillStyle='#0f5a63';for(const dx of DIV){ctx.fillRect(dx-2,BUCKY,4,H-BUCKY);ctx.beginPath();ctx.arc(dx,BUCKY,4,0,7);ctx.fill()}
  // pegs
  ctx.globalCompositeOperation='lighter';
  for(const p of pegs)if(p.alive&&p.sp>0){const g=glow(PC[p.type],PR*1.6);ctx.globalAlpha=.35+p.fl*.5;ctx.drawImage(g,p.x-PR*3.2,p.y-PR*3.2,PR*6.4,PR*6.4)}
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  for(const p of pegs){
    if(!p.alive||p.sp<=0)continue;
    const s=ease(p.sp)*(1+p.fl*.25),r=PR*s*(p.mhp>1?.7+.3*p.hp/p.mhp:1);
    ctx.fillStyle=PC[p.type];ctx.beginPath();ctx.arc(p.x,p.y,r,0,7);ctx.fill();
    if(p.type===2){ctx.fillStyle='#4a0d06';ctx.beginPath();ctx.arc(p.x,p.y,r*.42,0,7);ctx.fill()}
    else if(p.type===1){ctx.fillStyle='#1e3a00';ctx.beginPath();ctx.arc(p.x-r*.35,p.y,r*.22,0,7);ctx.arc(p.x+r*.35,p.y,r*.22,0,7);ctx.fill()}
    else if(p.type===3){ctx.fillStyle='#fff6c8';ctx.beginPath();ctx.moveTo(p.x,p.y-r*.55);ctx.lineTo(p.x+r*.4,p.y);ctx.lineTo(p.x,p.y+r*.55);ctx.lineTo(p.x-r*.4,p.y);ctx.fill()}
    if(p.mhp>1){ctx.strokeStyle='#e9fffb';ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x,p.y,r+3,0,7*p.hp/p.mhp);ctx.stroke()}
    if(p.fl>0){ctx.fillStyle=`rgba(255,255,255,${p.fl*.8})`;ctx.beginPath();ctx.arc(p.x,p.y,r,0,7);ctx.fill()}
  }
  // orbs
  ctx.lineCap='round';ctx.lineWidth=4;
  for(let c=0;c<3;c++){
    ctx.strokeStyle=OC[c]+'55';ctx.beginPath();
    for(const o of orbs)if(o.c===c){ctx.moveTo(o.x-o.vx*.03,o.y-o.vy*.03);ctx.lineTo(o.x,o.y)}
    ctx.stroke();
  }
  ctx.globalCompositeOperation='lighter';
  for(const o of orbs){const g=glow(OC[o.c],7);ctx.drawImage(g,o.x-14,o.y-14,28,28)}
  for(const p of parts){ctx.globalAlpha=Math.min(1,p.l/p.m*1.5);ctx.fillStyle=p.c;ctx.fillRect(p.x-p.z/2,p.y-p.z/2,p.z,p.z)}
  for(const r of rings){const t=1-r.l/r.m;ctx.globalAlpha=1-t;ctx.strokeStyle=r.c;ctx.lineWidth=5*(1-t)+1;ctx.beginPath();ctx.arc(r.x,r.y,r.r+(r.R-r.r)*Math.sqrt(t),0,7);ctx.stroke()}
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  ctx.fillStyle='#fff';ctx.beginPath();for(const o of orbs){ctx.moveTo(o.x+3.5,o.y);ctx.arc(o.x,o.y,3.5,0,7)}ctx.fill();
  // launcher
  const a=Math.max(.08,Math.min(Math.PI-.08,Math.atan2(S.aim.y-LY,S.aim.x-LX)||Math.PI/2));
  const ready=1-Math.max(0,S.cool)/U.reload;
  if(S.mode==='play'){ctx.setLineDash([4,8]);ctx.strokeStyle='rgba(233,255,251,.25)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(LX+Math.cos(a)*30,LY+Math.sin(a)*30);ctx.lineTo(LX+Math.cos(a)*110,LY+Math.sin(a)*110);ctx.stroke();ctx.setLineDash([])}
  ctx.save();ctx.translate(LX,LY);ctx.rotate(a);ctx.fillStyle='#ffd23f';ctx.fillRect(4-S.recoil*6,-6,24,12);ctx.restore();
  ctx.fillStyle='#073840';ctx.strokeStyle='#5ee6d6';ctx.lineWidth=3;ctx.beginPath();ctx.arc(LX,LY,16,0,7);ctx.fill();ctx.stroke();
  ctx.strokeStyle=ready>=1?'#ffd23f':'#86bbb4';ctx.lineWidth=3;ctx.beginPath();ctx.arc(LX,LY,22,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(1,ready));ctx.stroke();
  // texts
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
  for(const t of texts){
    const p=1-t.l/t.m,sc=1+.5*Math.max(0,1-p*7);
    let fs=Math.round(t.s*sc);ctx.globalAlpha=Math.min(1,t.l/.25);ctx.font=`900 ${fs}px Rubik,sans-serif`;
    if(t.big){const mw=ctx.measureText(t.t).width;if(mw>W-30){fs=Math.floor(fs*(W-30)/mw);ctx.font=`900 ${fs}px Rubik,sans-serif`}}
    if(t.big){ctx.strokeStyle='#031a20';ctx.lineWidth=6;ctx.strokeText(t.t,t.x,t.y)}
    ctx.fillStyle=t.c;ctx.fillText(t.t,t.x,t.y);
  }
  ctx.globalAlpha=1;
  ctx.restore();
  hud();
  if(S.flash>0){ctx.fillStyle=`rgba(255,248,225,${S.flash})`;ctx.fillRect(0,0,W,H)}
}
function hud(){
  if(S.mode==='title')return;
  const tf=S.tmax?S.time/S.tmax:0;
  ctx.fillStyle='#073840';ctx.fillRect(0,0,W,6);ctx.fillStyle=S.time<6&&S.mode==='play'?'#ff5d4a':'#5ee6d6';ctx.fillRect(0,0,W*tf,6);
  ctx.textBaseline='middle';
  ctx.textAlign='left';ctx.fillStyle='#86bbb4';ctx.font='700 15px Rubik,sans-serif';ctx.fillText('ROUND '+S.round,60,32);
  ctx.textAlign='right';ctx.fillStyle='#e9fffb';ctx.font='900 26px Rubik,sans-serif';ctx.fillText(fmt(S.disp),W-16,32);
  const x=16,y=56,w=W-32,h=18,f=Math.min(1,S.rs/S.target||0);
  ctx.fillStyle='#073840';ctx.beginPath();ctx.roundRect(x,y,w,h,9);ctx.fill();
  if(f>0){ctx.fillStyle=S.hit?'#ffd23f':'#5ee6d6';ctx.beginPath();ctx.roundRect(x,y,Math.max(h,w*f),h,9);ctx.fill()}
  ctx.textAlign='center';ctx.font='700 12px Rubik,sans-serif';ctx.fillStyle=f>.5?'#04232a':'#e9fffb';
  ctx.fillText(fmt(S.rs)+' / '+fmt(S.target)+(S.hit?'  ✓':''),W/2,y+h/2+1);
  ctx.font='700 13px Rubik,sans-serif';
  ctx.textAlign='left';ctx.fillStyle='#86bbb4';ctx.fillText(Math.ceil(S.time)+'s',16,88);
  if(S.bm>1){ctx.textAlign='right';ctx.fillStyle='#ffd23f';ctx.fillText('board ×'+S.bm.toFixed(2),W-16,88)}
}

// ---------- flow ----------
const UP=[
  {id:'shot',n:'Spread shot',d:'+1 orb every launch',g:'+1',c:'#e9fffb',max:8,f:()=>U.shot++},
  {id:'reload',n:'Hair trigger',d:'Launcher reloads 25% faster',g:'»',c:'#e9fffb',max:6,f:()=>U.reload*=.75},
  {id:'split',n:'Mitosis',d:'Splitters spawn +1 extra orb',g:'+1',c:'#c6ff4a',max:9,f:()=>U.splitN++},
  {id:'splitrate',n:'Overgrowth',d:'More splitters on every board',g:'++',c:'#c6ff4a',max:5,f:()=>U.splitRate+=.06},
  {id:'bomb',n:'Big bang',d:'Explosions 30% bigger',g:'R+',c:'#ff5d4a',max:5,f:()=>U.bombR*=1.3},
  {id:'bombrate',n:'Volatile',d:'More bombs on every board',g:'++',c:'#ff5d4a',max:5,f:()=>U.bombRate+=.04},
  {id:'dmg',n:'Heavy orbs',d:'Orbs deal +1 damage to armoured pegs',g:'+1',c:'#5ee6d6',max:5,f:()=>U.dmg++},
  {id:'greed',n:'Greed',d:'All points ×1.5',g:'×1.5',c:'#ffd23f',max:99,f:()=>U.greed*=1.5},
  {id:'gold',n:'Gold rush',d:'More gold pegs, gold worth ×2',g:'×2',c:'#ffd23f',max:6,f:()=>{U.goldRate+=.03;U.goldMult*=2}},
  {id:'combo',n:'Long fuse',d:'Combo lasts 0.4s longer',g:'+.4',c:'#5ee6d6',max:5,f:()=>U.comboTime+=.4},
  {id:'hype',n:'Hype',d:'Combo multiplier builds 50% faster',g:'×',c:'#5ee6d6',max:6,f:()=>U.comboK*=1.5},
  {id:'spring',n:'Springboard',d:'Orbs bounce out of the buckets once more',g:'↑',c:'#e9fffb',max:3,f:()=>U.spring++},
  {id:'chain',n:'Chain reaction',d:'Popped pegs have a 6% chance to spawn an orb',g:'6%',c:'#ffd23f',max:5,f:()=>U.chain+=.06},
  {id:'nova',n:'Nova',d:'Every 25 combo, a shockwave pops 6 random pegs',g:'25',c:'#c6ff4a',max:5,f:()=>U.nova++},
  {id:'time',n:'Overtime',d:'+5 seconds every round',g:'+5s',c:'#5ee6d6',max:4,f:()=>U.time+=5},
  {id:'bucket',n:'Jackpot',d:'Bucket multipliers ×2',g:'×2',c:'#ffd23f',max:8,f:()=>U.bucket*=2},
];
let offer=[];
function show(id){for(const o of['title','up','over','paused'])$(o).hidden=o!==id;$('pause').hidden=!(S.mode==='play'||S.mode==='drain')}
function clearField(){orbs=[];pend=[];parts=[];rings=[];texts=[]}
function newGame(){
  ainit();U={...BASE};lv={};S.round=1;S.score=0;S.disp=0;S.peak=0;S.mile=0;S.t0=Date.now();startRound();
  track('game_start');
}
function startRound(){
  clearField();S.rs=0;S.clears=0;S.rpeak=0;S.hit=false;S.bm=1;S.combo=0;S.tmax=30+U.time;S.time=S.tmax;S.cool=.25;S.clearT=0;S.target=target(S.round);
  S.mode='play';newBoard();show(null);
  text('ROUND '+S.round,W/2,300,46,'#e9fffb',1.4,-8);text('target '+fmt(S.target),W/2,346,22,'#ffd23f',1.4,-8);
}
function endRound(){
  S.down=false;S.key=false;
  if(S.rs>=S.target){
    S.mode='upgrade';
    track('round_complete',{round:S.round,score:Math.round(S.rs),target:S.target,board_clears:S.clears,peak_combo:S.rpeak});
    const pool=UP.filter(u=>(lv[u.id]||0)<u.max).sort(()=>Math.random()-.5);offer=pool.slice(0,3);
    $('upTitle').textContent='Round '+S.round+' cleared';
    $('upSub').textContent=fmt(S.rs)+' scored, target was '+fmt(S.target)+'. Pick one.';
    $('cards').innerHTML=offer.map((u,i)=>`<button class="card" data-i="${i}"><i style="background:${u.c}">${u.g}</i><div><b>${u.n}</b><span>${u.d}</span>${lv[u.id]?`<em>Level ${lv[u.id]} → ${lv[u.id]+1}</em>`:''}</div></button>`).join('');
    sChord([0,4,7,12],.06,'triangle',.12);show('up');
    setTimeout(()=>{const b=$('cards').querySelector('button');b&&b.focus({preventScroll:true})},50);
  }else gameOver();
}
function pick(i){
  const u=offer[i];if(!u||S.mode!=='upgrade')return;
  u.f();lv[u.id]=(lv[u.id]||0)+1;track('upgrade_pick',{round:S.round,upgrade_id:u.id,upgrade_level:lv[u.id]});sChord([7,12,19],.05,'sine',.12);S.round++;startRound();
}
function gameOver(){
  S.mode='over';
  const nb=S.score>best.score;
  track('game_over',{round:S.round,score:Math.round(S.score),target:S.target,board_clears:S.clears,peak_combo:S.peak,new_best:nb&&S.score>0,duration_sec:Math.round((Date.now()-S.t0)/1000)});
  best={score:Math.max(best.score,S.score),round:Math.max(best.round,S.round),combo:Math.max(best.combo||0,S.peak)};store.set('overload.best',best);
  $('overSub').textContent=nb&&S.score>0?'New best score!':'Fell short of the round '+S.round+' target by '+fmt(S.target-S.rs)+'.';
  $('overSub').className=nb&&S.score>0?'new':'';
  $('overScore').textContent=fmt(S.score);$('stRound').textContent=S.round;$('stCombo').textContent=S.peak;$('stBest').textContent=fmt(best.score);
  if(AC&&cfg.sound&&AC.state==='running')[12,7,3,0].forEach((s,i)=>tone(220*2**(s/12),i*.12,.4,'sawtooth',.06));
  show('over');setTimeout(()=>$('again').focus({preventScroll:true}),50);
}
function toTitle(){S.mode='title';U={...BASE,shot:3,splitN:3};clearField();S.combo=0;newBoard();showBest();show('title')}
function showBest(){$('bestline').textContent=best.score?`Best: ${fmt(best.score)} · round ${best.round} · ${best.combo||0} combo`:'Hold anywhere on the board to keep firing.'}
function pause(){if(S.mode!=='play'&&S.mode!=='drain')return;S.prev=S.mode;S.mode='paused';S.down=false;S.key=false;show('paused')}
function resume(){if(S.mode!=='paused')return;S.mode=S.prev;show(null);last=performance.now()}
function syncToggles(){
  for(const id of['tSound','pSound']){$(id).textContent='Sound: '+(cfg.sound?'on':'off');$(id).setAttribute('aria-pressed',cfg.sound)}
  for(const id of['tCalm','pCalm']){$(id).textContent='Calm mode: '+(cfg.calm?'on':'off');$(id).setAttribute('aria-pressed',cfg.calm)}
  if(master)master.gain.value=cfg.sound?.5:0;store.set('overload.cfg',cfg);
}

// ---------- input ----------
function aim(e){const r=cv.getBoundingClientRect();S.aim.x=(e.clientX-r.left)/r.width*W;S.aim.y=(e.clientY-r.top)/r.height*H}
cv.addEventListener('pointerdown',e=>{ainit();aim(e);S.down=true;try{cv.setPointerCapture(e.pointerId)}catch(x){}});
cv.addEventListener('pointermove',aim);
addEventListener('pointerup',()=>S.down=false);addEventListener('pointercancel',()=>S.down=false);
addEventListener('keydown',e=>{
  if(e.repeat&&e.code!=='Space')return;
  if(S.mode==='upgrade'&&/^[123]$/.test(e.key)){pick(+e.key-1);return}
  if(e.code==='KeyP'||e.code==='Escape'){S.mode==='paused'?resume():pause();return}
  if(e.code==='Space'){
    if(S.mode==='play'){S.key=true;e.preventDefault()}
    else if((S.mode==='title'||S.mode==='over')&&!e.repeat&&document.activeElement.tagName!=='BUTTON'){newGame();e.preventDefault()}
  }
});
addEventListener('keyup',e=>{if(e.code==='Space')S.key=false});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
$('play').onclick=newGame;$('again').onclick=newGame;$('toTitle').onclick=toTitle;
$('pause').onclick=pause;$('resume').onclick=resume;$('quit').onclick=()=>{track('game_quit',{round:S.round,score:Math.round(S.score),peak_combo:S.peak,duration_sec:Math.round((Date.now()-S.t0)/1000)});toTitle()};
$('cards').onclick=e=>{const b=e.target.closest('button');if(b)pick(+b.dataset.i)};
for(const id of['tSound','pSound'])$(id).onclick=()=>{cfg.sound=!cfg.sound;ainit();syncToggles();track('setting_change',{setting:'sound',setting_value:cfg.sound?'on':'off'})};
for(const id of['tCalm','pCalm'])$(id).onclick=()=>{cfg.calm=!cfg.calm;syncToggles();track('setting_change',{setting:'calm_mode',setting_value:cfg.calm?'on':'off'})};

// glow on the housing follows the combo
let gt=0;
function housing(dt){gt+=dt;if(gt<.12)return;gt=0;const c=S.combo;box.style.setProperty('--glow',c>2&&S.mode!=='title'?`hsl(${S.hue} 95% 60% / ${Math.min(.85,.25+c/300)})`:'#5ee6d655')}

let last=performance.now();
function frame(t){
  const dt=Math.min(.033,(t-last)/1000);last=t;
  if(S.mode!=='paused')update(dt);
  render();housing(dt);
  requestAnimationFrame(frame);
}
syncToggles();showBest();newBoard();
requestAnimationFrame(frame);

// debug hook for balancing from the console: __ov.sim(seconds) runs the game fast with random aim
window.__ov={S,get U(){return U},get orbs(){return orbs.length},newGame,pick,
  sim(sec){S.down=true;for(let t=0;t<sec;t+=1/60){S.aim.x=40+Math.random()*370;S.aim.y=500;update(1/60);if(S.mode!=='play'&&S.mode!=='drain')break}return{mode:S.mode,round:S.round,rs:Math.round(S.rs),target:S.target,peak:S.peak}}};
}
