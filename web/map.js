const $=s=>document.querySelector(s);
const track=(()=>{
  const map=$("#map"), legs=$("#legs"), trips=levels.map(l=>[l.start]);
  let active=-1, last="";
  // The middle grid spans the crossing. Convert all metatile centres to its
  // coordinate system, then fit the bounds of all three grids in the inset.
  const ref=levels[1];
  const grids=levels.map(l=>({
    x:(l.west-ref.west)/ref.dx, y:(ref.north-l.north)/ref.dy,
    w:l.dx/ref.dx,h:l.dy/ref.dy
  }));
  const left=Math.min(...grids.map(g=>g.x)), top=Math.min(...grids.map(g=>g.y));
  const width=Math.max(...grids.map(g=>g.x+64*g.w))-left;
  const height=Math.max(...grids.map(g=>g.y+64*g.h))-top;
  const zoom=61/Math.max(width,height);
  function project(i,[x,y]){
    const g=grids[i];
    return [32+zoom*(g.x+g.w*x-left-width/2),32+zoom*(g.y+g.h*y-top-height/2)];
  }
  function streets(l,i,all){
    const p=l.paths;
    const transform=all?`translate(${project(i,[0,0])}) scale(${zoom*grids[i].w} ${zoom*grids[i].h})`:"";
    return `<g transform="${transform}">
      <path fill="#293023" d="${p[4]}"/><path fill="#111411" d="${p[5]}"/>
      <path fill="#222723" d="${p[3]}"/>
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path stroke="#363e35" stroke-width=".19" d="${p[0]}"/>
      <path stroke="#566052" stroke-width=".29" d="${p[1]}"/>
      <path stroke="#778371" stroke-width=".53" d="${p[2]}"/></g>
      <path fill="#a7bf93" d="${p[6]}"/></g>`;
  }
  function draw(i,all){
    const l=levels[i], goal=all?project(i,l.end):l.end;
    legs.innerHTML=levels.map((v,n)=>all||n===i?`<b>${v.name}</b>`:v.name).join("<i></i>");
    const labels=all?levels.map((v,n)=>[...project(n,[32,12]),v.name]):l.labels;
    map.innerHTML=`
      <pattern id="grid" width="8" height="8" patternUnits="userSpaceOnUse">
        <path stroke="#bce79d" opacity=".14" stroke-width=".14" fill="none" d="M8 0H0V8"/>
      </pattern>
      <g id="world">
      ${all?levels.map((v,n)=>streets(v,n,true)).join(""):streets(l,i,false)}
      <rect width="64" height="64" fill="url(#grid)"/>
      ${labels.map(([x,y,name])=>{
        const pad=name.length*.57+1;
        return `<text x="${Math.min(64-pad,Math.max(pad,x))}" y="${Math.min(63,y+3.5)}">${name}</text>`;
      }).join("")}
      ${all?"":`<polyline points="${l.route.join(" ")}" fill="none" stroke="#dcf4c4" stroke-width=".43" stroke-linecap="round" stroke-dasharray=".15 1.1"/>`}
      <polyline id="trace" stroke="var(--lime)" stroke-width=".68" fill="none" stroke-linejoin="round"/>
      <g transform="translate(${goal})" fill="var(--lime)" stroke="#131712" stroke-width=".4" paint-order="stroke">
        <path d="M-.26 0v-4.6h2v.4h1.6v2H1.5v-.4H.26V0Z"/>
      </g>
      <g id="dot" fill="var(--lime)">
        <circle r="2.5" opacity=".17"/><circle r="1.15" stroke="#10150d" stroke-width=".42"/>
      </g></g>
      <g transform="translate(59,5)">
        <circle r="3.2" fill="#101510"/>
        <path fill="#dee6d7" d="M0-2 1.5 1.6 0 .7-1.5 1.6Z"/>
      </g>`;
    if(all&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
      const [x,y]=project(i,[0,0]), k=1/(zoom*grids[i].w);
      $("#world").animate([{transform:`scale(${k}) translate(${-x}px,${-y}px)`},{transform:"none"}],
        {duration:900,easing:"ease-out"});
    }
    $("#win").hidden=!all;
    if(all&&matchMedia("(max-width:49rem)").matches)
      $("#files").scrollIntoView({block:"nearest"});
  }
  return m=>{
    const i=(m[0xc000]||1)-1, l=levels[i];
    if(!l)return;
    const state=m[0xc008], all=!!(m[0xc005]&4), mode=all?levels.length:i;
    const pos=state===2?[m[0xc001]+256*m[0xc002],m[0xc003]+256*m[0xc004]]:
      state===3?trips[i].at(-1):l.start;
    const point=m[0xc005]&(1<<i)?l.end:pos;
    const key=mode+":"+point+":"+state;
    if(last===key)return;
    last=key;
    if(i>0&&mode!==active&&String(trips[i-1].at(-1))!==String(levels[i-1].end))
      trips[i-1].push(levels[i-1].end);
    if(!state||state===1)trips[i]=[l.start];
    if(String(trips[i].at(-1))!==String(point))trips[i].push(point);
    if(mode!==active){draw(i,all);active=mode}
    const path=all?trips.flatMap((t,n)=>t.map(p=>project(n,p))):trips[i];
    $("#trace").setAttribute("points",path.join(" "));
    $("#dot").setAttribute("transform",`translate(${path.at(-1)})`);
    $("#coords").textContent=(l.north-point[1]*l.dy).toFixed(5)+" N  "+
      (l.west+point[0]*l.dx).toFixed(5)+" E";
  };
})();
