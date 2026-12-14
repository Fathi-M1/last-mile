const dialog=$("dialog"), sound=$("#sound");
for(const name of ["about","privacy"]){
  const button=$("#"+name);
  button.onclick=e=>{
    if(e.detail)button.blur();
    $("#topic").textContent=button.textContent;
    $("#story").hidden=name!=="about";
    $("#policy").hidden=name!=="privacy";
    dialog.showModal();
  };
}
$("dialog button").onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};

function controls(gb){
  const pad=$("#pad"), buttons=document.querySelectorAll("[data-key]");
  const keys={ArrowRight:1,ArrowLeft:2,ArrowUp:4,ArrowDown:8,KeyZ:16,KeyX:32,ShiftRight:64,Enter:128};
  const held=new Map();
  let taps=0, down=0;
  function set(id,bit){
    if(bit)held.set(id,bit);else held.delete(id);
    down=0;
    for(const b of held.values())down|=b;
    for(const b of buttons)b.classList.toggle("on",!!(b.dataset.key&down));
    taps|=down;
  }
  function release(){held.clear();set();taps=gb.keys=0}
  addEventListener("blur",release);
  document.addEventListener("visibilitychange",release);
  dialog.addEventListener("close",release);
  onkeydown=e=>{
    if(dialog.open||e.altKey||e.ctrlKey||e.metaKey||!keys[e.code])return;
    if(e.code==="Enter"&&e.target.matches("button,input"))return;
    e.preventDefault();
    if(!e.repeat)set(e.code,keys[e.code]);
  };
  onkeyup=e=>{if(held.has(e.code))set(e.code,0)};
  // A thumb may roll across directions or between them without lifting.
  function steer(e){
    const r=pad.getBoundingClientRect();
    const x=(e.clientX-r.left)/r.width-.5, y=(e.clientY-r.top)/r.height-.5;
    const dead=Math.max(.1,Math.max(Math.abs(x),Math.abs(y))*.46);
    set(e.pointerId,(Math.abs(x)>dead?x>0?1:2:0)|(Math.abs(y)>dead?y>0?8:4:0));
  }
  for(const b of $("#controls").children){
    b.onpointerdown=e=>{
      e.preventDefault();
      if(e.isTrusted)b.setPointerCapture(e.pointerId);
      if(b===pad)steer(e);else set(e.pointerId,+b.dataset.key);
    };
    b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>set(e.pointerId,0);
  }
  pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))steer(e)};
  $("#controls").oncontextmenu=e=>e.preventDefault();
  for(const b of buttons)b.onclick=e=>{if(!e.detail)taps|=+b.dataset.key};
  if(!(window.AudioContext||window.webkitAudioContext)){
    sound.disabled=true;
    sound.textContent="No audio";
    sound.title="Web Audio unavailable in this browser";
  }
  sound.onclick=async e=>{
    if(e.detail)sound.blur();
    try{
      if(gb.ctx?.state==="running")await gb.ctx.suspend();
      else await gb.audio();
      sound.setAttribute("aria-pressed",gb.ctx?.state==="running");
    }catch{sound.textContent="No audio"}
  };
  // Latch taps shorter than a frame, including quick keyboard presses.
  return ()=>{gb.keys=down|taps;taps=0};
}

function downloads(bytes){
  const sha=$("#sha"), skip=$("#skip");
  $("#size").textContent=bytes.length/1024+" KiB";
  if(crypto.subtle)crypto.subtle.digest("SHA-256",bytes).then(hash=>{
    sha.textContent=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
  });
  else sha.textContent="Requires HTTPS or localhost";
  const url=URL.createObjectURL(new Blob([bytes],{type:"application/octet-stream"}));
  const list=["html","png","zip","gb"].map(ext=>{
    const b=document.createElement("button");
    b.id=ext;
    b.onclick=()=>{
      const a=document.createElement("a");
      a.href=url;
      a.download="last-mile."+ext;
      a.click();
    };
    return $("#formats").appendChild(b);
  });
  let last=-1;
  return flags=>{
    const mask=skip.checked?7:flags&7;
    if(last===mask)return;
    last=mask;
    list.forEach((b,i)=>{
      b.disabled=!!i&&!(mask&(1<<(i-1)));
      b.title=b.disabled?"Clear "+levels[i-1].name+" to unlock":"Download last-mile."+b.id;
      const icon=b.disabled?"M4 7V3h2V1h4v2h2v4h2v8H2V7Zm2 0h4V3H6Zm1 2v4h2V9Z":
        "M7 1h2v6h3v2h-2v2H6V9H4V7h3ZM2 11h2v2h8v-2h2v4H2Z";
      b.innerHTML=`<svg viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" d="${icon}"/></svg>`+b.id.toUpperCase();
    });
  };
}

async function boot(){
  const bytes=new Uint8Array(await (await fetch("")).arrayBuffer());
  const gb=window.gb=new DMG(bytes);
  const input=controls(gb), unlock=downloads(bytes);
  $("#label").src=URL.createObjectURL(new Blob([bytes],{type:"image/png"}));
  fileMap(bytes);
  const ctx=$("canvas").getContext("2d",{alpha:false});
  const image=ctx.createImageData(160,144), pixels=new Uint32Array(image.data.buffer);
  const palette=[0xff88e0cb,0xff66b49b,0xff41714e,0xff22311a];
  const period=70224/4194.304;
  let last=0, time=period*8;
  let previous=-1;
  function tick(now){
    requestAnimationFrame(tick);
    if(!dialog.open&&!document.hidden)time+=Math.min(80,now-last);
    last=now;
    if(time<period)return;
    while(time>=period){
      input();
      gb.frame();
      track(gb.mem);
      time-=period;
    }
    unlock(gb.mem[0xc005]);
    const state=gb.mem[0xc008];
    if(previous!==state){
      previous=state;
      if(state===4&&!matchMedia("(prefers-reduced-motion: reduce)").matches)
        $("#win").animate([{opacity:0,transform:"translateY(.8rem)"},{opacity:1,transform:"none"}],
          {duration:750,easing:"ease-out"});
    }
    for(let i=0;i<pixels.length;i++)pixels[i]=palette[gb.pixels[i]];
    ctx.putImageData(image,0,0);
  }
  tick(performance.now());
}
boot().catch(()=>{$("header p").textContent="Open this file from a web server or in a Game Boy emulator."});
