const fs=require("node:fs"),crypto=require("node:crypto");
const DMG=require("../web/emu");
const gb=new DMG(fs.readFileSync(process.argv[2]));
const cases=JSON.parse(process.argv[3]);
const hashes={};
for(let i=0;i<300;i++)gb.frame();
gb.keys=128;
for(let i=0;i<6;i++)gb.frame();
gb.keys=0;
for(let i=0;i<120&&gb.mem[0xc008]!==2;i++)gb.frame();
// Match PyBoy which returns at LY=0, just after VBlank processing.
for(let i=0;i<40000&&(gb.mem[0xc010]!==2||gb.mem[0xff44]!==0);i++)gb.step();
if(gb.mem[0xc010]!==2||gb.mem[0xc008]!==2)throw Error('intro timeout');
const start=performance.now();
for(let f=1;f<=1200;f++){
  if(f in cases)gb.keys=cases[f];
  gb.frame();
  while(gb.mem[0xff44]!==0)gb.step();
  if([60,300,1200].includes(f)){
    hashes[f]=[crypto.createHash("sha256").update(gb.pixels).digest("hex"),
      Array.from(gb.mem.slice(0xc000,0xc030)),Buffer.from(gb.pixels).toString("base64")];
  }
}
console.error("DMG: "+Math.round(1200000/(performance.now()-start))+" fps uncapped");
console.log(JSON.stringify(hashes));
