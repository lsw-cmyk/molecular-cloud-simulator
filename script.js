window.addEventListener("error", (e) => {
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;background:#3b1020;color:#ffe9ef;border:1px solid #ff7897;border-radius:12px;padding:12px;font:13px/1.5 sans-serif";
  box.textContent = "실행 오류: " + (e.message || "알 수 없는 오류");
  document.body.appendChild(box);
});

const G=6.67430e-11, kB=1.380649e-23, mH=1.6735575e-27, mu=2.33;
const Msun=1.98847e30, pc=3.085677581e16, mu0=4*Math.PI*1e-7, year=365.25*24*3600;

const ids = ["mass","radius","temp","turb","mag"];
const $ = id => document.getElementById(id);
const fmt = (x,d=2)=>Number(x).toLocaleString("ko-KR",{maximumFractionDigits:d});

let state={}, particles=[], animT=0;
let timelineT=0, timelinePlaying=true, timelineLoop=true, lastFrame=performance.now();

function readInputs(){
  return {
    M:+$("mass").value,
    R:+$("radius").value,
    T:+$("temp").value,
    turb:+$("turb").value,
    B:+$("mag").value
  };
}

function physics(inp){
  const Mkg=inp.M*Msun, Rm=inp.R*pc;
  const rho=Mkg/((4/3)*Math.PI*Rm**3);
  const n=rho/(mu*mH)/1e6; // cm^-3
  const cs=Math.sqrt(kB*inp.T/(mu*mH));
  const sigma=inp.turb*1000;
  const Btesla=inp.B*1e-10;
  const vA=Btesla/Math.sqrt(mu0*rho);
  const ceff=Math.sqrt(cs*cs + sigma*sigma + vA*vA);
  const MjThermal=(Math.PI**2.5/6)*(cs**3)/(G**1.5*Math.sqrt(rho))/Msun;
  const Mj=(Math.PI**2.5/6)*(ceff**3)/(G**1.5*Math.sqrt(rho))/Msun;
  const alpha=5*ceff*ceff*Rm/(G*Mkg);
  const alphaThermal=5*cs*cs*Rm/(G*Mkg);
  const tff=Math.sqrt(3*Math.PI/(32*G*rho))/year/1e6;
  const ratio=inp.M/Mj;
  const thermalRatio=inp.M/MjThermal;

  let outcome, title, reason, mode;
  let fragmentCount=1;
  const mach = sigma / Math.max(cs, 1);

  // 매우 강한 난류: 구름이 중력적으로 결합되지 못하고 분산
  if(inp.turb >= 2.2 && alpha >= 1.5){
    outcome="강한 난류 분산";
    title="구름이 여러 방향으로 찢어지며 빠르게 분산됩니다.";
    reason=`난류 속도 ${inp.turb.toFixed(2)} km/s가 커서 전단 운동과 외향 운동이 중심 수축보다 우세합니다.`;
    mode="disperseStrong";

  // 강한 자기장: 수축 억제
  }else if(inp.B >= 75 && alpha >= 1.2){
    outcome="자기적 지지";
    title="강한 자기장이 구름의 수축을 억제해 형태를 유지합니다.";
    reason="자기압과 자기장 방향의 장력이 중력 수축을 방해합니다.";
    mode="magnetic";

  // 중간 난류 + 열적으로 불안정한 큰 구름: 여러 고밀도 핵으로 분열
  // 난류를 진스 질량에 전부 '지지력'으로 넣으면 분열 조건이 사라지므로,
  // 분열 판정에는 열적 진스 질량과 전체 비리얼 계수를 함께 사용한다.
  }else if(thermalRatio >= 4 && alpha < 2.8 && inp.turb >= 0.45 && inp.turb < 2.2){
    outcome="다중 원시별 형성";
    title="분자구름이 여러 고밀도 핵으로 분열되어 여러 개의 원시별이 형성됩니다.";
    const expected=Math.max(2,Math.min(8,Math.round(Math.sqrt(thermalRatio))));
    reason=`구름 질량이 열적 진스 질량의 약 ${thermalRatio.toFixed(1)}배이고, 중간 세기의 난류가 밀도 요동을 만들었습니다. 예상 고밀도 핵 수는 약 ${expected}개입니다.`;
    mode="fragment";
    fragmentCount=expected;

  // 난류가 약하고 매우 강하게 결합된 경우: 단일 중심 붕괴
  }else if(thermalRatio >= 2 && alpha < 1.3 && inp.turb < 0.45){
    outcome="단일 원시별 형성";
    title="분자구름이 하나의 중심으로 빠르게 수축합니다.";
    reason="열적 진스 질량을 충분히 넘지만 난류가 약해 여러 핵으로 갈라지지 않고 하나의 중심으로 붕괴합니다.";
    mode="collapse";

  // 경계적 불안정: 느린 수축
  }else if(thermalRatio > 1 && alpha < 2.8){
    outcome="느린 수축";
    title="분자구름이 서서히 수축하며 고밀도 중심핵을 형성합니다.";
    reason="열적으로는 붕괴 가능한 질량이지만 난류와 자기장이 일부 지지하여 급격한 붕괴는 일어나지 않습니다.";
    mode="slow";

  }else{
    outcome="안정 유지";
    title="현재 조건에서는 분자구름이 별로 붕괴하지 않고 대체로 유지됩니다.";
    reason="열압력·난류·자기적 지지의 합이 중력보다 강하거나, 구름 질량이 열적 진스 질량보다 작습니다.";
    mode="stable";
  }

  return {...inp,rho,n,cs,sigma,vA,ceff,Mj,MjThermal,alpha,alphaThermal,tff,ratio,thermalRatio,fragmentCount,outcome,title,reason,mode};
}

function update(){
  state=physics(readInputs());
  $("massVal").textContent=`${fmt(state.M,0)} M☉`;
  $("radiusVal").textContent=`${fmt(state.R,1)} pc`;
  $("tempVal").textContent=`${fmt(state.T,0)} K`;
  $("turbVal").textContent=`${fmt(state.turb,2)} km/s`;
  $("magVal").textContent=`${fmt(state.B,0)} μG`;

  $("stateLabel").textContent=state.outcome;
  $("resultTitle").textContent=state.title;
  $("reason").textContent=state.reason;
  $("densityMetric").textContent=`${state.n.toExponential(2)} cm⁻³`;
  $("jeansMetric").textContent=`${fmt(state.MjThermal,1)} / ${fmt(state.Mj,1)} M☉`;
  $("virialMetric").textContent=fmt(state.alpha,2);
  $("ffMetric").textContent=`${fmt(state.tff,2)} Myr`;

  drawAllCharts();
  updateAnalysis();
}

function setupCanvas(c){
  const dpr=window.devicePixelRatio||1, rect=c.getBoundingClientRect();
  c.width=rect.width*dpr; c.height=rect.height*dpr;
  const ctx=c.getContext("2d"); ctx.setTransform(dpr,0,0,dpr,0,0);
  return {ctx,w:rect.width,h:rect.height};
}
function axes(ctx,w,h,xlab,ylab){
  ctx.strokeStyle="#344568"; ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(52,18);ctx.lineTo(52,h-38);ctx.lineTo(w-16,h-38);ctx.stroke();
  ctx.fillStyle="#9eb0d1";ctx.font="12px sans-serif";
  ctx.fillText(xlab,w/2-20,h-10);
  ctx.save();ctx.translate(13,h/2+25);ctx.rotate(-Math.PI/2);ctx.fillText(ylab,0,0);ctx.restore();
}
function lineChart(canvas,xs,series,opts={}){
  const {ctx,w,h}=setupCanvas(canvas); ctx.clearRect(0,0,w,h); axes(ctx,w,h,opts.xlab||"",opts.ylab||"");
  let all=series.flatMap(s=>s.ys);
  let ymin=opts.ymin ?? Math.min(...all), ymax=opts.ymax ?? Math.max(...all);
  if(ymax===ymin)ymax=ymin+1;
  const xmin=Math.min(...xs), xmax=Math.max(...xs);
  const X=x=>52+(x-xmin)/(xmax-xmin)*(w-70), Y=y=>18+(ymax-y)/(ymax-ymin)*(h-56);
  ctx.strokeStyle="#253655";ctx.fillStyle="#9eb0d1";ctx.font="11px sans-serif";
  for(let i=0;i<5;i++){
    let yy=18+i*(h-56)/4;ctx.beginPath();ctx.moveTo(52,yy);ctx.lineTo(w-16,yy);ctx.stroke();
    let v=ymax-i*(ymax-ymin)/4;ctx.fillText(opts.yfmt?opts.yfmt(v):fmt(v,1),4,yy+4);
  }
  series.forEach((s,idx)=>{
    ctx.strokeStyle=s.color||["#72d2ff","#ffd36d","#76e6aa"][idx%3];ctx.lineWidth=2.5;ctx.beginPath();
    s.ys.forEach((y,i)=>{const xx=X(xs[i]),yy=Y(y);i?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy)});ctx.stroke();
  });
}
function drawTimeChart(){
  let xs=[], ys=[]; const base=Math.max(state.n,1);
  for(let i=0;i<=80;i++){
    const t=i/80*3;
    let y;
    if(state.mode==="collapse") y=base*Math.pow(1-Math.min(.92,t/3*.91),-2);
    else if(state.mode==="slow") y=base*(1+2.5*(t/3)**2);
    else if(state.mode==="fragment") y=base*(1+0.55*Math.sin(t*5)+1.8*(t/3));
    else if(state.mode==="disperseStrong") y=base*Math.exp(-.85*t);
    else if(state.mode==="magnetic") y=base*(1+0.025*Math.sin(t*3));
    else y=base*(1+.07*Math.sin(t*4));
    xs.push(t);ys.push(Math.log10(Math.max(y,1)));
  }
  lineChart($("timeChart"),xs,[{ys}],{xlab:"시간 (상대값)",ylab:"log 중심 밀도",yfmt:v=>fmt(v,1)});
}
function jeansAt(T,rho,turb=state.turb,B=state.B){
  return physics({M:state.M,R:state.R,T,turb,B}).Mj * Math.sqrt(state.rho/rho);
}
function drawTempChart(){
  let xs=[], mj=[], cloud=[];
  for(let T=5;T<=80;T+=1){xs.push(T); mj.push(Math.log10(physics({...readInputs(),T}).Mj)); cloud.push(Math.log10(state.M));}
  lineChart($("tempChart"),xs,[{ys:mj},{ys:cloud,color:"#ffd36d"}],{xlab:"온도 (K)",ylab:"log 질량 (M☉)",yfmt:v=>fmt(v,1)});
}
function drawDensityChart(){
  let xs=[], mj=[], cloud=[];
  for(let p=2;p<=7;p+=.08){
    const n=10**p, rho=n*1e6*mu*mH;
    const baseMj=(Math.PI**2.5/6)*(state.ceff**3)/(G**1.5*Math.sqrt(rho))/Msun;
    xs.push(p);mj.push(Math.log10(baseMj));cloud.push(Math.log10(state.M));
  }
  lineChart($("densityChart"),xs,[{ys:mj},{ys:cloud,color:"#ffd36d"}],{xlab:"log 밀도 (cm⁻³)",ylab:"log 질량 (M☉)",yfmt:v=>fmt(v,1)});
}
function drawHeat(){
  const c=$("heatChart"),{ctx,w,h}=setupCanvas(c);ctx.clearRect(0,0,w,h);
  const L=55,Tp=18,R=w-16,B=h-40,cols=35,rows=28;
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
    const temp=5+i/(cols-1)*75;
    const logn=2+j/(rows-1)*5;
    const n=10**logn, rho=n*1e6*mu*mH;
    const cs=Math.sqrt(kB*temp/(mu*mH)), sigma=state.turb*1000, Bt=state.B*1e-10;
    const va=Bt/Math.sqrt(mu0*rho), ce=Math.sqrt(cs*cs+sigma*sigma+va*va);
    const mj=(Math.PI**2.5/6)*ce**3/(G**1.5*Math.sqrt(rho))/Msun;
    const score=1/(1+Math.exp(-2*Math.log10(state.M/mj)));
    const hue=220-150*score, light=18+38*score;
    ctx.fillStyle=`hsl(${hue},75%,${light}%)`;
    const x=L+i*(R-L)/cols,y=Tp+(rows-1-j)*(B-Tp)/rows;
    ctx.fillRect(x,y,(R-L)/cols+1,(B-Tp)/rows+1);
  }
  axes(ctx,w,h,"온도 (5→80 K)","log 밀도");
  ctx.fillStyle="#9eb0d1";ctx.font="11px sans-serif";ctx.fillText("낮음",L,14);ctx.fillText("붕괴 가능성 높음",w-115,14);
}
function drawAllCharts(){drawTimeChart();drawTempChart();drawDensityChart();drawHeat();}

function updateAnalysis(){
  const a=[];
  a.push(`현재 구름 질량은 열적 진스 질량의 약 ${fmt(state.thermalRatio,2)}배이다. ${state.thermalRatio>1?"열적 조건에서는 붕괴 가능한 질량이다.":"열적 조건에서는 붕괴 임계 질량보다 작다."}`);
  a.push(`비리얼 계수 α=${fmt(state.alpha,2)}이다. 일반적으로 α가 2보다 작을수록 구름이 중력적으로 결합되어 있을 가능성이 커진다.`);
  a.push(`온도–진스 질량 그래프는 온도가 증가할수록 진스 질량이 비선형적으로 증가하여 고온 구름의 붕괴가 어려워짐을 보여준다.`);
  a.push(`밀도–진스 질량 그래프는 밀도가 증가할수록 진스 질량이 감소하여 고밀도 영역에서 별 생성이 쉬워짐을 보여준다.`);
  a.push(state.mode==="collapse"||state.mode==="slow"
    ?`시간–중심 밀도 그래프가 상승하므로 중심부 물질이 집중되고 원시별 핵이 형성되는 방향으로 해석할 수 있다.`
    :state.mode==="disperseStrong"
    ?`시간–중심 밀도 그래프가 빠르게 감소하므로 강한 난류가 구름을 외부로 분산시키는 상태이다.`
    :state.mode==="fragment"
    ?`중심 밀도는 요동하면서 증가한다. 구름 전체가 한 점으로 붕괴하지 않고 약 ${state.fragmentCount}개의 고밀도 핵으로 분열되어 여러 원시별이 만들어지는 상태를 나타낸다.`
    :state.mode==="magnetic"
    ?`중심 밀도는 거의 일정하지만 입자 분포가 자기장 방향으로 길게 정렬된다.`
    :`시간–중심 밀도 그래프가 거의 일정하므로 현재 조건에서는 뚜렷한 중력 붕괴가 나타나지 않는다.`);
  $("analysisList").innerHTML=a.map(x=>`<li>${x}</li>`).join("");
}

function initParticles(){
  const c=$("spaceCanvas"), rect=c.getBoundingClientRect(); particles=[];
  for(let i=0;i<320;i++){
    const ang=Math.random()*Math.PI*2, rad=Math.sqrt(Math.random())*Math.min(rect.width,rect.height)*.36;
    particles.push({a:ang,r:rad,base:rad,spd:.3+Math.random(),size:.6+Math.random()*1.7,tw:Math.random()*6});
  }
}
function getTimelinePhase(){
  const duration=+$("playDuration").value;
  const speed=+$("playSpeed").value;
  const p=Math.max(0,Math.min(1,timelineT/(duration/speed)));
  return p;
}

function stageInfo(p){
  if(p<.18) return {i:1,title:"초기 분자구름",desc:"기체와 먼지가 넓게 퍼져 있으며 중력과 열압력·난류·자기장이 경쟁합니다."};
  if(p<.38) return {i:2,title:"밀도 요동 성장",desc:"미세한 밀도 차이가 커지며 일부 영역에 물질이 더 많이 모이기 시작합니다."};
  if(p<.62){
    if(state.mode==="fragment") return {i:3,title:"여러 고밀도 핵 형성",desc:"난류가 만든 밀도 불균일이 성장하여 여러 개의 독립적인 수축 중심이 나타납니다."};
    if(state.mode==="disperseStrong") return {i:3,title:"난류에 의한 팽창",desc:"난류 운동이 중력을 이겨 구름의 평균 반지름이 증가합니다."};
    if(state.mode==="magnetic") return {i:3,title:"자기장 방향 정렬",desc:"입자들이 자기장 방향으로 늘어서며 수축 속도가 크게 감소합니다."};
    if(state.mode==="stable") return {i:3,title:"평형 유지",desc:"평균 반지름과 중심 밀도가 거의 변하지 않은 채 작은 진동만 나타납니다."};
    return {i:3,title:"중력 수축 시작",desc:"중력이 내부 지지력보다 우세해지며 중심부 밀도가 빠르게 증가합니다."};
  }
  if(p<.84){
    if(state.mode==="fragment") return {i:4,title:"핵별 독립 수축",desc:"각 고밀도 핵이 주변 물질을 끌어모으며 여러 원시별 후보로 성장합니다."};
    if(state.mode==="disperseStrong") return {i:4,title:"구름 분산",desc:"입자들이 서로 다른 방향으로 멀어지며 중심 밀도가 감소합니다."};
    if(state.mode==="magnetic") return {i:4,title:"붕괴 억제",desc:"자기압과 자기장 장력이 중력 수축을 막아 구름이 유지됩니다."};
    if(state.mode==="stable") return {i:4,title:"안정 상태 지속",desc:"뚜렷한 수축이나 분산 없이 분자구름 상태가 유지됩니다."};
    return {i:4,title:"중심핵 성장",desc:"중심 밀도가 급증하고 구름 반지름이 크게 감소합니다."};
  }
  if(state.mode==="fragment") return {i:5,title:"여러 원시별 형성",desc:`약 ${state.fragmentCount||3}개의 원시별이 서로 다른 중심에서 형성됩니다.`};
  if(state.mode==="collapse") return {i:5,title:"단일 원시별 형성",desc:"하나의 고밀도 중심핵이 원시별 단계에 도달합니다."};
  if(state.mode==="slow") return {i:5,title:"고밀도 중심핵 형성",desc:"원시별 직전의 조밀한 중심핵이 만들어지지만 완전한 붕괴는 더 시간이 필요합니다."};
  if(state.mode==="disperseStrong") return {i:5,title:"분자구름 해체",desc:"구름이 중력적으로 결합되지 못하고 주변 성간 공간으로 흩어집니다."};
  if(state.mode==="magnetic") return {i:5,title:"자기적으로 지지된 구름",desc:"별이 형성되지 않고 길게 늘어진 분자구름 구조가 유지됩니다."};
  return {i:5,title:"안정 분자구름 유지",desc:"현재 조건에서는 별이 형성되지 않고 분자구름 상태가 지속됩니다."};
}

function stageRadiusDensity(p){
  let r=1,d=1;
  if(state.mode==="collapse"){
    r=1-.72*Math.pow(p,1.7);
    d=Math.min(80,1/Math.pow(Math.max(r,.18),3));
  }else if(state.mode==="slow"){
    r=1-.38*Math.pow(p,1.4);
    d=1/Math.pow(r,2.4);
  }else if(state.mode==="fragment"){
    r=1-.30*Math.pow(p,1.2);
    d=1+7*Math.pow(p,2);
  }else if(state.mode==="disperseStrong"){
    r=1+.75*Math.pow(p,1.2);
    d=1/Math.pow(r,2.2);
  }else if(state.mode==="magnetic"){
    r=1-.08*p+.03*Math.sin(p*Math.PI*4);
    d=1+.18*p;
  }else{
    r=1+.025*Math.sin(p*Math.PI*6);
    d=1+.05*Math.sin(p*Math.PI*6);
  }
  return {r,d};
}

function updateTimelineUI(){
  const p=getTimelinePhase();
  const info=stageInfo(p);
  const rd=stageRadiusDensity(p);
  $("timelineProgress").style.width=`${p*100}%`;
  $("timelinePercent").textContent=`${Math.round(p*100)}%`;
  $("stageIndex").textContent=`${info.i}단계`;
  $("stageTitle").textContent=info.title;
  $("stageDescription").textContent=info.desc;
  $("radiusStage").textContent=rd.r.toFixed(2);
  $("densityStage").textContent=rd.d.toFixed(2);
  $("finalStage").textContent=state.outcome;
}

function animate(now){
  const dt=Math.min(.05,(now-lastFrame)/1000||.016);
  lastFrame=now;

  if(timelinePlaying){
    timelineT += dt;
    const duration=+$("playDuration").value;
    const speed=+$("playSpeed").value;
    if(timelineT>=duration/speed){
      if(timelineLoop) timelineT=0;
      else {timelineT=duration/speed; timelinePlaying=false; $("playPause").textContent="재생";}
    }
  }

  const p=getTimelinePhase();
  const c=$("spaceCanvas"),{ctx,w,h}=setupCanvas(c);
  ctx.clearRect(0,0,w,h);
  const cx=w/2,cy=h/2;
  const grad=ctx.createRadialGradient(cx,cy,0,cx,cy,Math.min(w,h)*.42);
  grad.addColorStop(0,state.mode==="collapse"?"rgba(130,190,255,.20)":"rgba(80,120,220,.12)");
  grad.addColorStop(1,"rgba(0,0,0,0)");
  ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);

  particles.forEach(part=>{
    part.a += .002*part.spd;
    let r=part.base;

    if(state.mode==="collapse") r=part.base*(1-.80*Math.pow(p,1.6));
    else if(state.mode==="slow") r=part.base*(1-.42*Math.pow(p,1.4));
    else if(state.mode==="disperseStrong") r=part.base*(1+.95*Math.pow(p,1.2));
    else if(state.mode==="fragment") r=part.base*(1-.28*Math.pow(p,1.2));
    else if(state.mode==="magnetic") r=part.base*(1-.08*p);
    else r=part.base*(1+.02*Math.sin(p*Math.PI*6+part.tw));

    const jitter=state.turb*3.0*(1+.3*p);
    let x,y;

    if(state.mode==="fragment" && p>.28){
      const count=Math.max(2,Math.min(8,state.fragmentCount||3));
      const group=Math.floor((part.tw/(Math.PI*2))*count)%count;
      const angle=(group/count)*Math.PI*2;
      const orbit=Math.min(w,h)*(.12+.012*count)*(1-.35*p);
      const gx=cx+Math.cos(angle)*orbit;
      const gy=cy+Math.sin(angle)*orbit*.72;
      const localR=r*(.65-.32*p);
      x=gx+Math.cos(part.a*1.7+p*5)*localR+Math.sin(p*30+part.tw)*jitter;
      y=gy+Math.sin(part.a*1.5+p*4)*localR*.62+Math.cos(p*25+part.tw)*jitter;
    }else if(state.mode==="disperseStrong"){
      x=cx+Math.cos(part.a)*r*(1+state.turb*.35)+Math.sin(part.tw*2)*p*state.turb*36;
      y=cy+Math.sin(part.a)*r*.62+Math.cos(part.tw*1.7)*p*state.turb*30;
    }else if(state.mode==="magnetic"){
      x=cx+Math.cos(part.a)*r*(.52-.12*p)+Math.sin(p*20+part.tw)*jitter*.25;
      y=cy+Math.sin(part.a)*r*(.82+.35*p)+Math.cos(p*16+part.tw)*jitter*.12;
    }else{
      x=cx+Math.cos(part.a)*r+Math.sin(p*24+part.tw)*jitter;
      y=cy+Math.sin(part.a)*r*.72+Math.cos(p*18+part.tw)*jitter;
    }

    ctx.fillStyle=`rgba(160,205,255,${.35+Math.min(.55,2/(r/40+1))})`;
    ctx.beginPath();ctx.arc(x,y,part.size,0,Math.PI*2);ctx.fill();
  });

  if(state.mode==="collapse" && p>.78){
    const rr=8+26*(p-.78)/.22;
    const g=ctx.createRadialGradient(cx,cy,0,cx,cy,rr);
    g.addColorStop(0,"#fffbe8");g.addColorStop(.3,"#ffd57e");g.addColorStop(1,"rgba(255,160,60,0)");
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(cx,cy,rr,0,Math.PI*2);ctx.fill();
  }

  if(state.mode==="fragment" && p>.72){
    const count=Math.max(2,Math.min(8,state.fragmentCount||3));
    for(let gidx=0;gidx<count;gidx++){
      const angle=(gidx/count)*Math.PI*2;
      const orbit=Math.min(w,h)*(.12+.012*count)*(1-.35*p);
      const gx=cx+Math.cos(angle)*orbit;
      const gy=cy+Math.sin(angle)*orbit*.72;
      const rr=5+11*(p-.72)/.28;
      const glow=ctx.createRadialGradient(gx,gy,0,gx,gy,rr);
      glow.addColorStop(0,"#fffde8");glow.addColorStop(.35,"#ffd57e");glow.addColorStop(1,"rgba(255,160,60,0)");
      ctx.fillStyle=glow;ctx.beginPath();ctx.arc(gx,gy,rr,0,Math.PI*2);ctx.fill();
    }
  }

  const info=stageInfo(p);
  ctx.fillStyle="#dceaff";ctx.font="600 14px sans-serif";
  ctx.fillText(`${info.i}단계 · ${info.title}`,18,28);
  updateTimelineUI();
  requestAnimationFrame(animate);
}




document.querySelectorAll("input").forEach(el=>el.addEventListener("input",update));
$("restart").addEventListener("click",()=>{animT=0;timelineT=0;initParticles();update();});
$("playSpeed").addEventListener("input",()=>{$("speedVal").textContent=`${(+$("playSpeed").value).toFixed(1)}×`;});
$("playDuration").addEventListener("input",()=>{$("durationVal").textContent=`${$("playDuration").value}초`; timelineT=0;});
$("playPause").addEventListener("click",()=>{
  timelinePlaying=!timelinePlaying;
  $("playPause").textContent=timelinePlaying?"일시정지":"재생";
});
$("restartTimeline").addEventListener("click",()=>{timelineT=0;timelinePlaying=true;$("playPause").textContent="일시정지";});
$("toggleLoop").addEventListener("click",()=>{
  timelineLoop=!timelineLoop;
  $("toggleLoop").textContent=`반복: ${timelineLoop?"켜짐":"꺼짐"}`;
});
document.querySelectorAll("[data-preset]").forEach(b=>b.addEventListener("click",()=>{
  const p=b.dataset.preset;
  const v={
    collapse:[800,1.5,12,.25,8],
    fragment:[1200,1.5,12,.75,8],
    stable:[120,5.5,55,.5,15],
    turbulent:[450,2.5,15,2.9,12],
    magnetic:[500,2.2,12,.35,105],
    warmMassive:[1800,1.6,38,.30,8]
  }[p];
  if(!v) return;
  ["mass","radius","temp","turb","mag"].forEach((id,i)=>$(id).value=v[i]);
  animT=0;timelineT=0;timelinePlaying=true;$("playPause").textContent="일시정지";initParticles();update();
}));
window.addEventListener("resize",()=>{initParticles();drawAllCharts();});
initParticles();update();updateTimelineUI();animate(performance.now());