/* Randomised check of Arrange: node tests/arrange.stress.js [seed]. Builds small to large diagrams (boxes, nested boxes,
   gateways, loops, loose text, selections), arranges each down and right, and reports overlaps, shapes that left a box,
   arrows through shapes or along each other, and crashes. Exits with 1 if it finds any. */
const fs=require('fs'),vm=require('vm');
const ctx={document:{createElement:()=>({getContext:()=>({measureText:t=>({width:t.length*8})})})}};vm.createContext(ctx);
const d=require('path').join(__dirname,'..');
for(const f of ['devices.js','shapes.js','bind.js','arrange.js'])vm.runInContext(fs.readFileSync(d+'/'+f,'utf8')+(f==='arrange.js'?';this.Arrange=Arrange;':f==='bind.js'?';this.reflow=reflow;':''),ctx);
let seed=+process.argv[2]||11;const rnd=()=>(seed=(seed*1664525+1013904223)%4294967296)/4294967296;
const ri=(a,b)=>a+Math.floor(rnd()*(b-a+1)),pick=a=>a[Math.floor(rnd()*a.length)];
const TYPES=['rounded','rounded','rounded','ellipse','diamond','router','switch','server','computer','cloud','firewall','l3switch','controller','ap'];
let uid=0;const id=p=>p+(++uid).toString(36).padStart(3,'0');
const ov=(p,q)=>p.x<q.x+q.w&&q.x<p.x+p.w&&p.y<q.y+q.h&&q.y<p.y+p.h;
const inside=(b,c,s=2)=>b.x>=c.x-s&&b.y>=c.y-s&&b.x+b.w<=c.x+c.w+s&&b.y+b.h<=c.y+c.h+s;
const touch=(a,b)=>ov(a,b);
function gen(kind){
  const els=[],nodes=[];const place=(w,h,area,avoid=nodes)=>{for(let t=0;t<200;t++){const x=ri(area.x,area.x+area.w-w),y=ri(area.y,area.y+area.h-h);const r={x:x-12,y:y-12,w:w+24,h:h+24};if(!avoid.some(o=>ov(r,o)))return{x,y}}return null};
  const mk=(area,type,sz,avoid)=>{const t=type||pick(TYPES),dev=!['rounded','ellipse','diamond'].includes(t);const w=dev?ri(70,90):ri(sz[0],sz[1]),h=dev?ri(60,75):ri(Math.round(sz[0]/2.2),Math.round(sz[1]/2.2));const pos=place(w,h,area,avoid);if(!pos)return null;const n={id:id('n'),type:t,x:pos.x,y:pos.y,w,h,angle:0,stroke:'#000000',fill:'none',sw:2,size:20,text:rnd()<.6?'T'+uid:''};els.push(n);nodes.push(n);return n};
  const link=(a,b)=>{if(!a||!b||a===b)return;els.push({id:id('e'),type:rnd()<.8?'arrow':'line',points:[[0,0],[10,10]],bind:[{id:a.id,u:.5,v:.5},{id:b.id,u:.5,v:.5}],stroke:'#000000',sw:2,curve:false,text:rnd()<.2?'lbl':undefined})};
  const spec={small:{n:[3,6],boxes:[0,1],W:900},medium:{n:[10,22],boxes:[1,2],W:1800},large:{n:[40,70],boxes:[2,4],W:3200},boxy:{n:[8,16],boxes:[2,4],W:1800}}[kind];
  const world={x:0,y:0,w:spec.W,h:spec.W*.7};const boxes=[],groups=[];
  // boxes
  const nb=ri(...spec.boxes);
  for(let b=0;b<nb;b++){const bw=ri(300,560),bh=ri(240,420);const pos=place(bw,bh,world,[...nodes]);if(!pos)continue;
    const box={id:id('b'),type:'rounded',x:pos.x,y:pos.y,w:bw,h:bh,angle:0,stroke:'#000000',fill:'none',sw:2,size:20};els.push(box);nodes.push(box);boxes.push(box);
    const g={box,members:[],gw:null,nested:null};groups.push(g);
    const inner={x:box.x+20,y:box.y+50,w:bw-40,h:bh-70};
    // nested?
    let region=inner;
    if(rnd()<.3&&bw>400){const iw=Math.round(bw*.5),ih=Math.round(bh*.55);const ib={id:id('b'),type:'rounded',x:box.x+24,y:box.y+54,w:iw,h:ih,angle:0,stroke:'#000000',fill:'none',sw:2,size:20};els.push(ib);nodes.push(ib);g.nested=ib;g.nm=[];
      for(let k=0;k<ri(1,3);k++){const m=mk({x:ib.x+14,y:ib.y+34,w:ib.w-28,h:ib.h-48},pick(['rounded','server','computer']),[60,100],g.nm.concat([]));if(m){g.nm.push(m);}}
      if(g.nm.length>1)for(let k=1;k<g.nm.length;k++)link(g.nm[k-1],g.nm[k]);
      region={x:box.x+ib.w+40,y:box.y+50,w:bw-ib.w-60,h:bh-70};}
    const cnt=ri(2,5);for(let k=0;k<cnt;k++){const m=mk(region,null,[70,130],g.members);if(m&&m.type!=='firewall'){g.members.push(m)}else if(m){els.splice(els.indexOf(m),1);nodes.splice(nodes.indexOf(m),1)}}
    // title text
    els.push({id:id('t'),type:'text',x:box.x+16,y:box.y+10,text:'Zone',size:22,stroke:'#000000',angle:0});
    // gateway
    if(rnd()<.6){const fw={id:id('f'),type:'firewall',x:box.x+bw-40,y:box.y+Math.round(bh/2)-35,w:80,h:70,angle:0,stroke:'#000000',fill:'none',sw:2,size:20,text:''};els.push(fw);nodes.push(fw);g.gw=fw}
    // member links
    const all=[...g.members,...(g.nm||[])];for(let k=1;k<g.members.length;k++)if(rnd()<.8)link(g.members[rnd()<.5?k-1:ri(0,k-1)],g.members[k]);
    if(g.nested&&g.members.length&&g.nm.length)link(pick(g.nm),pick(g.members));
    if(g.gw&&g.members.length)link(pick(g.members),g.gw);
  }
  const outside=[];const total=ri(...spec.n);for(let k=0;k<total;k++){const m=mk(world,null,[70,150],nodes);if(m)outside.push(m)}
  // links outside
  for(let k=0;k<outside.length*1.2;k++){link(pick(outside),pick(outside))}
  for(const g of groups){if(g.gw){for(let k=0;k<ri(1,2);k++){const o=pick(outside);if(o)rnd()<.5?link(g.gw,o):link(o,g.gw)}}
    if(rnd()<.3){const o=pick(outside);if(o&&g.members.length)link(pick(g.members),o)}
    if(rnd()<.25&&g.box){const o=pick(outside);if(o){els.push({id:id('e'),type:'arrow',points:[[0,0],[1,1]],bind:[{id:g.box.id,u:.5,v:.5},{id:o.id,u:.5,v:.5}],stroke:'#000000',sw:2,curve:false})}}}
  // lone shapes & loose text
  if(rnd()<.5){const o=mk(world,null,[70,120],nodes);}
  els.push({id:id('t'),type:'text',x:ri(0,world.w),y:ri(0,world.h),text:'note',size:20,stroke:'#000000',angle:0});
  return els;
}
const SOLID=e=>['rounded','ellipse','diamond','router','switch','l3switch','firewall','ap','controller','server','computer','cloud'].includes(e.type);
function segSeg(p,q,r,s){ // overlapping collinear-ish length
  const d1=[q[0]-p[0],q[1]-p[1]],L=Math.hypot(...d1);if(L<30)return 0;const u=[d1[0]/L,d1[1]/L],nrm=[-u[1],u[0]];
  const dist=pt=>Math.abs((pt[0]-p[0])*nrm[0]+(pt[1]-p[1])*nrm[1]);
  if(dist(r)>4||dist(s)>4)return 0;const t=pt=>(pt[0]-p[0])*u[0]+(pt[1]-p[1])*u[1];const a=Math.max(0,Math.min(t(r),t(s))),b=Math.min(L,Math.max(t(r),t(s)));return Math.max(0,b-a)}
function crossesRect(p,q,r){let t0=0,t1=1;for(const[f,t,lo,hi]of[[p[0],q[0],r.x,r.x+r.w],[p[1],q[1],r.y,r.y+r.h]]){const dd=t-f;if(Math.abs(dd)<1e-9){if(f<=lo||f>=hi)return false;continue}let a=(lo-f)/dd,b=(hi-f)/dd;if(a>b)[a,b]=[b,a];t0=Math.max(t0,a);t1=Math.min(t1,b);if(t0>=t1-1e-9)return false}return true}
function audit(name,scene,dir,scope){
  const issues=[];let out;const t0=Date.now();
  try{out=ctx.Arrange.run(scene,scope,dir)}catch(e){return[{k:'THROW',m:name+' '+dir+': '+e.message.split('\n')[0]+' @'+(e.stack.split('\n')[1]||'').trim()}]}
  if(!out)return[];const ms=Date.now()-t0;if(ms>2000)issues.push({k:'SLOW',m:`${name} ${dir}: ${ms}ms`});
  if(out.length!==scene.length)issues.push({k:'COUNT',m:name+' '+dir});
  const by=Object.fromEntries(out.map(e=>[e.id,e])),orig=Object.fromEntries(scene.map(e=>[e.id,e]));
  for(const e of out){for(const k of['x','y','w','h'])if(e[k]!==undefined&&!Number.isFinite(e[k]))issues.push({k:'NaN',m:name+' '+dir+' '+e.id});if(e.points&&e.points.some(p=>!p.every(Number.isFinite)))issues.push({k:'NaN',m:name+' '+dir+' pts '+e.id})}
  const sol=scene.filter(SOLID),pairs=[];
  const inScope=id=>!scope||scope.has(id);
  for(let i=0;i<sol.length;i++)for(let j=0;j<sol.length;j++){if(i===j)continue;const a=sol[i],b=sol[j];if(inside(a,b)&&a.w*a.h<.8*b.w*b.h)pairs.push([a.id,b.id])}
  const contain=new Set(pairs.map(p=>p.join('>')));
  for(const[a,b]of pairs){if(!inScope(a)&&!inScope(b))continue;if(!inside(by[a],by[b]))issues.push({k:'ESCAPED',m:`${name} ${dir}: ${a}(${by[a].type}) left ${b}`})}
  const ns=out.filter(SOLID);
  for(let i=0;i<ns.length;i++)for(let j=i+1;j<ns.length;j++){const a=ns[i],b=ns[j];if(!ov(a,b))continue;
    if(contain.has(a.id+'>'+b.id)||contain.has(b.id+'>'+a.id))continue;
    // gateways may straddle their box
    if(a.type==='firewall'||b.type==='firewall'){const o=a.type==='firewall'?b:a;if(pairs.some(q=>q[1]===o.id))continue}
    if(scope&&(!scope.has(a.id)||!scope.has(b.id)))continue;
    issues.push({k:'OVERLAP',m:`${name} ${dir}: ${a.id}(${a.type}) / ${b.id}(${b.type})`})}
  // loose text kept in its box
  for(const e of scene.filter(e=>e.type==='text')){for(const b of sol){if(inside({x:e.x,y:e.y,w:40,h:22},b,0)&&b.w*b.h>60000&&inScope(b.id)){const o=by[e.id],bb=by[b.id];if(!inside({x:o.x,y:o.y,w:40,h:22},bb,6))issues.push({k:'TEXT',m:`${name} ${dir}: text ${e.id} left ${b.id}`});break}}}
  // arrows
  const arrows=out.filter(e=>(e.type==='arrow'||e.type==='line')&&e.bind&&e.bind[0]&&e.bind[1]&&(!scope||(scope.has(e.bind[0].id)&&scope.has(e.bind[1].id))));
  for(const e of arrows){if(!e.points||e.points.length<2||!e.points.every(p=>p.every(Number.isFinite)))issues.push({k:'ARROW',m:`${name} ${dir}: bad points ${e.id}`});
    if(JSON.stringify(orig[e.id].points)===JSON.stringify(e.points))continue;
    const ends=e.bind.map(q=>q.id);
    for(const n of ns){if(ends.includes(n.id))continue;if(ends.some(i=>by[i]&&(inside(n,by[i],2)||inside(by[i],n,2))))continue;
      for(let i=0;i+1<e.points.length;i++)if(crossesRect(e.points[i],e.points[i+1],{x:n.x+5,y:n.y+5,w:n.w-10,h:n.h-10})){issues.push({k:'THROUGH',m:`${name} ${dir}: ${e.id} through ${n.id}(${n.type})`});break}}}
  // overlapping arrows
  for(let i=0;i<arrows.length;i++)for(let j=i+1;j<arrows.length;j++){let tot=0;const A=arrows[i].points,B=arrows[j].points;
    for(let a=0;a+1<A.length;a++)for(let b=0;b+1<B.length;b++)tot+=segSeg(A[a],A[a+1],B[b],B[b+1]);
    if(tot>40)issues.push({k:'ARROWOVERLAP',m:`${name} ${dir}: ${arrows[i].id}/${arrows[j].id} share ${Math.round(tot)}px`})}
  return issues;
}
const sizes=[['small',16],['medium',16],['large',9],['boxy',9]];let runs=0,diagrams=0;const all=[];const byKind={};
for(const[kind,n]of sizes)for(let k=0;k<n;k++){const sc=gen(kind);diagrams++;
  for(const dir of['down','right']){runs++;for(const i of audit(kind+k,sc,dir))all.push(i)}
  if(k%4===0){const ids=sc.filter(SOLID).map(e=>e.id);const scope=new Set(ids.filter(()=>rnd()<.5));if(scope.size>2){runs++;for(const i of audit(kind+k+'sel',sc,'down',scope))all.push(i)}}}
for(const i of all)byKind[i.k]=(byKind[i.k]||0)+1;
const bad=all.length;console.log(diagrams+' diagrams, '+runs+' runs, '+all.length+' issues',JSON.stringify(byKind));
const shown={};for(const i of all){shown[i.k]=(shown[i.k]||0)+1;if(shown[i.k]<=6)console.log(i.k.padEnd(12),i.m)}
process.exit(bad?1:0);
