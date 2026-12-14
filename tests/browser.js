const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve(".browsers");
const pw=require("playwright");
const [url,digest,...engines]=process.argv.slice(2);
const source=fs.readFileSync(path.join(process.env.RELEASE,"index.html"));
const layout=JSON.parse(fs.readFileSync("build/layout.json"));
const wait={timeout:12000};

async function deliver(page,snap){
  await page.reload();
  await page.waitForFunction(()=>window.gb&&gb.cycles>500000,null,wait);
  await page.keyboard.press("Enter");
  await page.waitForFunction(()=>gb.mem[0xc008]===2,null,wait);
  // Fast-forward the real release CPU between paints; no WRAM writes.
  for(let leg=0;leg<3;leg++){
    const result=await page.evaluate(i=>{
      const m=gb.mem;
      function step(mask){gb.keys=mask;gb.frame();track(m)}
      for(const [x,y] of levels[i].route.slice(1)){
        const mask=x>m[0xc001]?1:x<m[0xc001]?2:y>m[0xc003]?8:4;
        let steps=0;
        do{
          step(mask);
          if(++steps>45)throw Error("Missed street "+x+","+y);
        }while(!(m[0xc005]&(1<<i))&&(m[0xc001]!==x||m[0xc003]!==y));
      }
      for(let j=0;j<110;j++)step(0);
      return [m[0xc005],m[0xc009],m[0xc008]];
    },leg);
    assert.deepEqual(result,[(2<<leg)-1,3*(leg+1),leg===2?4:2]);
    await page.waitForFunction(n=>document.querySelectorAll("#formats button:disabled").length===n,2-leg,wait);
    if(leg===1)await snap("bgc");
  }
  assert.equal(await page.innerText("#win"),"You delivered the file you're playing.");
  assert.ok(await page.isVisible("#win"));
  assert.ok(await page.locator("#trace").evaluate(e=>e.points.numberOfItems>=159));
  await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished)));
  await snap("win");
  console.log("Three-leg browser drive PASS: progressive unlocks, 9 parols, win reveal");
}

async function check(browser,engine,phone){
  const name=engine+(phone?"-phone":"-desktop");
  const context=await browser.newContext({
    viewport:phone?{width:390,height:844}:{width:1366,height:900},
    hasTouch:true, isMobile:phone&&engine!=="firefox",deviceScaleFactor:phone?3:1
  });
  try{
    const page=await context.newPage();
    const errors=[];
    page.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,180))});
    page.on("pageerror",e=>errors.push(e.message));
    page.on("request",r=>{if(r.url()!==url&&!/^(data|blob):/.test(r.url()))errors.push(r.url())});
    page.setDefaultTimeout(12000);
    const snap=label=>page.screenshot({path:`build/${name}-${label}.png`,fullPage:true,scale:"css"});
    await page.goto(url,{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.gb&&document.querySelector("#sha")?.textContent.length===64,null,wait);
    assert.equal(await page.textContent("#sha"),digest);
    const text=await page.innerText("body");
    assert.ok(text.length<2000&&!/[\x00-\x08\ufffd]|caRt|IHDR|PK\x03/.test(text),text.slice(0,100));
    const screen=()=>page.locator("canvas").evaluate(c=>c.toDataURL());
    const title=await screen();
    assert.equal(await page.evaluate(()=>new Set(gb.pixels).size),4);
    await snap("title");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.equal(await page.locator("#formats button:disabled").count(),3);
    if(phone)await page.tap('[data-key="128"]');
    else await page.keyboard.press("Enter");
    await page.waitForFunction(()=>gb.mem[0xc008]===2&&gb.mem[0xc010]>3,null,wait);
    assert.notEqual(await screen(),title);
    await page.keyboard.down("ArrowRight");
    await page.waitForFunction(()=>gb.mem[0xc001]>12,null,wait);
    await page.keyboard.up("ArrowRight");
    const trace=()=>page.locator("#trace").evaluate(e=>e.points.numberOfItems);
    const before=await trace();
    assert.ok(before>1);
    const pos=await page.evaluate(()=>gb.mem[0xc001]);
    const right=page.locator('[data-key="1"]');
    const rect=await right.boundingBox();
    const touch={clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2,pointerId:23,pointerType:"touch",bubbles:true};
    if(engine==="chromium"){
      const session=await context.newCDPSession(page);
      const send=(type,touchPoints)=>session.send("Input.dispatchTouchEvent",{type,touchPoints});
      await send("touchStart",[{x:touch.clientX,y:touch.clientY}]);
      await page.waitForFunction(x=>gb.mem[0xc001]>x,pos,wait);
      await send("touchEnd",[]);
    }else{
      await right.dispatchEvent("pointerdown",touch);
      await page.waitForFunction(x=>gb.mem[0xc001]>x,pos,wait);
      await right.dispatchEvent("pointerup",touch);
    }
    assert.ok(await trace()>before);
    await snap("ride");
    assert.deepEqual(JSON.parse(await page.getAttribute("#layout","data-offsets")),layout);
    const legend=page.locator("#legend button");
    assert.equal(await legend.count(),9);
    for(const i of [0,1,2,3,4,5,6,7,8]){
      if(phone)await legend.nth(i).tap();
      else await legend.nth(i).hover();
      assert.equal(await legend.nth(i).getAttribute("aria-pressed"),"true");
      const bounds=[...Object.values(layout).slice(0,9),layout.end];
      const range=await page.locator("output").textContent();
      const nums=range.match(/0x[0-9A-F]+/g).map(Number);
      assert.deepEqual(nums,[bounds[i],bounds[i+1]-1]);
    }
    for(const id of ["about","privacy"]){
      await page.click("#"+id);
      assert.equal(await page.locator("dialog:visible h2").innerText(),id==="about"?"About":"Privacy");
      if(id==="about"){
        await page.locator("#label").evaluate(img=>img.decode());
        assert.equal(await page.locator("#label").evaluate(img=>img.naturalWidth),160);
      }
      await page.click("dialog button");
    }
    assert.ok(await page.evaluate(()=>gb.ctx===null));
    const audio=await page.evaluate(()=>!!(window.AudioContext||window.webkitAudioContext));
    if(audio){
      await page.click("#sound");
      await page.waitForFunction(()=>gb.ctx?.state==="running"&&gb.when>0,null,wait);
      await page.click("#sound");
      await page.waitForFunction(()=>gb.ctx.state==="suspended",null,wait);
    }else{
      assert.ok(await page.isDisabled("#sound"));
      assert.equal(await page.textContent("#sound"),"No audio");
    }
    await page.check("#skip");
    for(const ext of ["html","png","zip","gb"]){
      const [file]=await Promise.all([page.waitForEvent("download"),page.click("#"+ext)]);
      assert.equal(file.suggestedFilename(),"last-mile."+ext);
      assert.ok(fs.readFileSync(await file.path()).equals(source));
      await file.delete();
    }
    if(engine==="chromium")await deliver(page,snap);
    if(phone){
      await page.setViewportSize({width:360,height:780});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    assert.deepEqual(errors,[]);
    console.log(name,"PASS: canvas, input, route, overlays, PNG, offsets, SHA, four downloads;",
      audio?"audio start/stop":"no Web Audio API, disabled fallback");
  }finally{await context.close()}
}

(async()=>{
  for(const engine of engines){
    const browser=await pw[engine].launch(engine==="chromium"?{args:["--disable-gpu"]}:{});
    try{for(const phone of [false,true])await check(browser,engine,phone)}
    finally{await browser.close()}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
