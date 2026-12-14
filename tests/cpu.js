"use strict";
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");
const DMG=require("../web/emu.js");

const rom=fs.readFileSync(path.join(__dirname,"roms","cpu_instrs.gb"));
const gb=new DMG(rom);
const start=performance.now();
let frames=0, printed=0;
while(frames<12000) {
  gb.frame();
  frames++;
  if(gb.serial.length!==printed) {
    process.stdout.write(gb.serial.slice(printed));
    printed=gb.serial.length;
    if(/Passed all tests|Failed [^\n]+\n/i.test(gb.serial)) break;
  }
}
const seconds=(performance.now()-start)/1000;
console.log(`\n${frames} frames, ${gb.cycles} dots, ${seconds.toFixed(3)} s, ${(frames/seconds).toFixed(1)} fps`);
assert.match(gb.serial,/Passed all tests/,`cpu_instrs failed or timed out at PC=$${gb.pc.toString(16)}`);
for(let i=1;i<=11;i++) assert.ok(gb.serial.includes(`${String(i).padStart(2,"0")}:ok`));

// Independent checks for hardware not exercised by the instruction ROM.
const cart=new Uint8Array(65536);
cart[0x147]=3; cart[0x149]=3;
cart[0x100]=0x76; // HALT, IE=0
cart[0x8000]=42;
const hw=new DMG(cart);
hw.poke(0x2000,2);
assert.equal(hw.peek(0x4000),42);
hw.poke(0,10); hw.poke(0x6000,1); hw.poke(0xa000,123); hw.poke(0x4000,1);
assert.equal(hw.peek(0xa000),0);
hw.poke(0x4000,0);
assert.equal(hw.peek(0xa000),123);
hw.poke(0xff00,32); hw.keys=0x81;
assert.equal(hw.peek(0xff00)&15,14);
hw.poke(0xff00,16);
assert.equal(hw.peek(0xff00)&15,7);
assert.ok(hw.peek(0xff0f)&16);

hw.mem[0x8000]=hw.mem[0x8011]=hw.mem[0x8020]=hw.mem[0x8021]=255;
hw.mem[0x9c00]=1;
hw.mem.set([16,8,2,128,16,10,2,0],0xfe00);
hw.mem.set([228,228,228,0,23],0xff47);
hw.poke(0xff40,0xf3);
hw.frame();
assert.equal(hw.cycles,65664);
assert.equal(hw.mem[0xff44],144);
assert.equal(hw.mem[0xff41]&3,1);
assert.deepEqual([0,2,8,15,16].map(x=>hw.pixels[x]),[1,1,3,1,2]);
hw.frame();
assert.equal(hw.cycles,65664+70224);
hw.poke(0xff04,0); hw.poke(0xff05,255); hw.poke(0xff06,42); hw.poke(0xff07,5);
for(let i=0;i<4;i++) hw.tick();
assert.equal(hw.mem[0xff05],0);
hw.tick();
assert.equal(hw.mem[0xff05],42);
assert.ok(hw.mem[0xff0f]&4);

// Capture the same samples that would be sent to WebAudio without speakers.
assert.equal(hw.ctx,null);
hw.ctx={state:"suspended"};
hw.left=new Float32Array(2048); hw.right=new Float32Array(2048);
hw.poke(0xff25,0xbb);
for(const b of [0xff10,0xff15,0xff1f]) {
  hw.poke(b+2,0xf0); hw.poke(b+3,0); hw.poke(b+4,0x80);
}
hw.frame();
assert.equal(hw.peek(0xff26)&15,11);
assert.ok(hw.left.some(x=>x>0) && hw.right.some(x=>x<0));
const source=fs.readFileSync(require.resolve("../web/emu.js"));
assert.ok(source.every(x=>x<128));
console.log(`MBC1, joypad, LCD, timer, audio samples passed. emu.js: ${source.length} ASCII bytes`);
