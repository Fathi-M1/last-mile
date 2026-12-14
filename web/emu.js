// DMG, post-boot registers, PC=$0100. Time is measured in dots (4194304 Hz).
// Start on LY=0, dot 0. frame() stops after the instruction crossing into
// VBlank (LY=144): 65664 dots initially, then 70224 per uninterrupted frame.
// Allow for one LCD restart. With LCD off, yield after one frame's time.
// No boot animation; sync comparisons by the first shared game screen.
class DMG {
  constructor(rom) {
    this.rom=rom;
    this.mbc=rom[0x147]>=1 && rom[0x147]<=3;
    this.ram=new Uint8Array([0,2048,8192,32768][rom[0x149]]||0);
    this.low=1; this.high=this.mode=0;
    this.ramOn=false;
    this.mem=new Uint8Array(65536);
    this.banks();
    this.r=Uint8Array.of(0,19,0,216,1,77,0,1); // B C D E H L (HL) A
    this.f=176; this.sp=65534; this.pc=256;
    this.ime=this.halt=this.bug=this.stop=false;
    this.delay=this.cycles=this.dma=this.transfer=0;
    this.serial="";
    this.div=0xabcc;
    this.timerBit=this.reload=this.pressed=0;
    this.mem.set([207,0,126,255,171,0,0,248,255,255,255,255,255,255,255,225],0xff00);
    this.mem.set([145,128,0,0,0,0,255,252,255,255,0,0],0xff40);
    this.mem.fill(255,0xff4c,0xff80);
    this.pixels=new Uint8Array(160*144);
    this.bg=new Uint8Array(160);
    this.objects=new Uint16Array(160);
    this.sprites=new Uint8Array(10);
    this.dot=this.line=this.winLine=this.blanks=0;
    this.winReady=this.statLine=false;
    this.next=80;
    this.stat(2);
    this.voices=[0,1,3].map(i=>({base:0xff10+5*i,on:false,len:0,phase:0,t:0}));
    this.mem.set([0,128,243,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,119,243,128],0xff10);
    this.seq=this.samples=this.n=0;
    this.ctx=null;
  }

  banks() {
    const a=(this.mode?this.high<<19:0)%this.rom.length;
    const b=((this.high<<19)+(this.low<<14))%this.rom.length;
    if(a!==this.bank0) this.mem.set(this.rom.subarray(a,a+16384));
    if(b!==this.bank1) this.mem.set(this.rom.subarray(b,b+16384),16384);
    this.bank0=a; this.bank1=b;
    this.ramBase=this.mode?this.high<<13:0;
  }

  get keys() { return this.pressed; }
  set keys(v) {
    if(v&~this.pressed) this.stop=false;
    this.pressed=v;
    this.pad(this.mem[0xff00]);
  }
  pad(v) {
    let x=v|207;
    if(!(v&16)) x&=~(this.keys&15);
    if(!(v&32)) x&=~(this.keys>>4&15);
    if(this.mem[0xff00]&~x&15) this.mem[0xff0f]|=16;
    this.mem[0xff00]=x;
  }

  peek(a) {
    const m=this.mem;
    if(a<0x8000) return m[a];
    if(a<0xa000) return (m[0xff41]&3)===3?255:m[a];
    if(a<0xc000) return this.ramOn?this.ram[(this.ramBase+a-0xa000)%this.ram.length]:255;
    if(a<0xe000) return m[a];
    if(a<0xfe00) return m[a-8192];
    if(a<0xff00) return a>=0xfea0 || (m[0xff41]&2) || this.dma?255:m[a];
    if(a>=0xff10 && a<=0xff2f) {
      if(a===0xff26) {
        const v=this.voices;
        return 112|m[a]|v[0].on|(v[1].on<<1)|(v[2].on<<3);
      }
      return m[a]|[128,63,0,255,191,255,63,0,255,191,127,255,159,255,191,
        255,255,0,0,191,0,0,112,255,255,255,255,255,255,255,255,255][a-0xff10];
    }
    return m[a];
  }

  poke(a,v) {
    const m=this.mem;
    if(a<0x8000) {
      if(!this.mbc) return;
      if(a<8192) { this.ramOn=!!this.ram.length && (v&15)===10; return; }
      if(a<16384) this.low=(v&31)||1;
      else if(a<24576) this.high=v&3;
      else this.mode=v&1;
      this.banks(); return;
    }
    if(a<0xa000 && (m[0xff41]&3)===3) return;
    if(a>=0xa000 && a<0xc000) {
      if(this.ramOn) this.ram[(this.ramBase+a-0xa000)%this.ram.length]=v;
      return;
    }
    if(a>=0xe000 && a<0xfe00) a-=8192;
    if(a>=0xfe00 && a<0xff00 && (a>=0xfea0 || (m[0xff41]&2) || this.dma)) return;
    if(a>=0xff00 && a<0xff80) {
      if(a>=0xff10 && a<0xff30) return this.soundWrite(a,v);
      switch(a) {
        case 0xff00: return this.pad(v);
        case 0xff02:
          this.transfer=(v&129)===129?1024:0;
          v|=126; break;
        case 0xff04:
          if(this.div&this.timerBit) this.timer();
          if(this.div&8192) this.sequence();
          v=this.div=0; break;
        case 0xff05:
          if(this.reload===2) return;
          this.reload=0; break;
        case 0xff06:
          if(this.reload===2) m[0xff05]=v;
          break;
        case 0xff07: {
          const bit=v&4?[512,8,32,128][v&3]:0;
          if((this.div&this.timerBit) && !(this.div&bit)) this.timer();
          this.timerBit=bit; v|=248; break;
        }
        case 0xff0f: v|=224; break;
        case 0xff40:
          if((m[a]^v)&128) {
            m[a]=v;
            this.dot=this.line=this.winLine=m[0xff44]=0;
            this.winReady=false;
            this.next=80;
            this.stat(v&128?2:0);
            if(!(v&128)) this.pixels.fill(0);
          }
          break;
        case 0xff41: v=128|(v&120)|(m[a]&7);
        // fall through
        case 0xff45: m[a]=v; return this.stat(m[0xff41]&3);
        case 0xff44: return;
        case 0xff46: this.dma=161; break;
        default: if((a>=0xff08 && a<0xff0f) || a>=0xff4c || a===0xff03) return;
      }
    }
    m[a]=v;
  }

  timer() {
    if(++this.mem[0xff05]===256) this.reload=1;
  }
  // One machine cycle. Memory transfers finish at its trailing edge.
  tick() {
    const m=this.mem, d=this.div;
    this.cycles+=4;
    this.div=(d+4)&65535;
    m[0xff04]=this.div>>8;
    if(this.reload) {
      if(this.reload===1) { m[0xff05]=m[0xff06]; m[0xff0f]|=4; this.reload=2; }
      else this.reload=0;
    }
    if(d&~this.div&this.timerBit) this.timer();
    if(this.transfer && !--this.transfer) {
      this.serial+=String.fromCharCode(m[0xff01]);
      m[0xff01]=255; m[0xff02]&=127; m[0xff0f]|=8;
    }
    if(this.dma && --this.dma) {
      const i=160-this.dma;
      m[0xfe00+i]=this.peek((m[0xff46]<<8)+i);
    }
    if((m[0xff40]&128) && (this.dot+=4)>=this.next) this.lcd();
    if(d&~this.div&8192) this.sequence();
    if(this.ctx) this.mix();
  }
  frame() {
    const start=this.blanks, limit=this.cycles+70224;
    do { this.step(); } while(this.blanks===start && this.cycles<limit);
    if(this.blanks===start && this.mem[0xff40]&128) {
      while(this.blanks===start && this.cycles<limit+70224) this.step();
    }
    if(this.ctx && this.n) this.flush();
    return this.pixels;
  }

  read(a) {
    this.tick();
    return this.dma && this.dma<161 && a<0xff80?255:this.peek(a);
  }
  write(a,v) {
    this.tick();
    if(!this.dma || a>=0xff80 || a===0xff46) this.poke(a,v&255);
  }
  byte() {
    const p=this.pc;
    this.pc=(p+1)&65535;
    return this.read(p);
  }
  word() { return this.byte()|(this.byte()<<8); }
  push(v) {
    this.tick();
    this.write(this.sp=(this.sp-1)&65535,v>>8);
    this.write(this.sp=(this.sp-1)&65535,v);
  }
  pop() {
    const v=this.read(this.sp)|(this.read((this.sp+1)&65535)<<8);
    this.sp=(this.sp+2)&65535;
    return v;
  }
  pair(i) { return i===3?this.sp:(this.r[i*2]<<8)|this.r[2*i+1]; }
  setPair(i,v) {
    if(i===3) this.sp=v&65535;
    else { this.r[2*i]=v>>8; this.r[2*i+1]=v; }
  }
  get(i) { return i===6?this.read(this.pair(2)):this.r[i]; }
  set(i,v) {
    if(i===6) this.write(this.pair(2),v);
    else this.r[i]=v;
  }
  cond(i) { return ((this.f>>(i&2?4:7))&1)===(i&1); }

  // F = Z N H C - - - -
  alu(i,b) {
    const a=this.r[7], carry=(this.f>>4)&i&1;
    let v;
    if(i<2) {
      v=a+b+carry;
      this.f=(v>255?16:0)|(((a^b^v)&16)<<1);
    } else if(i<4 || i===7) {
      v=a-b-(i===7?0:carry);
      this.f=64|(v<0?16:0)|(((a^b^v)&16)<<1);
    } else {
      v=i===4?a&b:i===5?a^b:a|b;
      this.f=i===4?32:0;
    }
    if(!(v&255)) this.f|=128;
    if(i!==7) this.r[7]=v;
  }
  rotate(i,b) {
    const c=(this.f>>4)&1;
    let v;
    switch(i) {
      case 0: v=b*2+(b>>7); break;
      case 1: v=(b>>1)|(b<<7); break;
      case 2: v=b*2+c; break;
      case 3: v=(b>>1)|(c<<7); break;
      case 4: v=b*2; break;
      case 5: v=(b>>1)|(b&128); break;
      case 6: v=(b>>4)|(b<<4); break;
      case 7: v=b>>1;
    }
    v&=255;
    this.f=(v?0:128)|(i===6?0:((i&1?b:b>>7)&1)<<4);
    return v;
  }
  cb(op) {
    const i=op&7, b=this.get(i), y=(op>>3)&7, mask=1<<y;
    if(op<64) this.set(i,this.rotate(y,b));
    else if(op<128) this.f=(this.f&16)|32|(b&mask?0:128);
    else this.set(i,op<192?b&~mask:b|mask);
  }

  step() {
    const irq=this.mem[65535]&this.mem[0xff0f]&31;
    if(irq && !this.stop) {
      this.halt=false;
      if(this.ime) {
        this.ime=this.bug=false;
        this.delay=0;
        this.mem[0xff0f]&=~(irq&-irq);
        this.tick(); this.tick(); this.push(this.pc);
        this.pc=64+8*(31-Math.clz32(irq&-irq));
        return;
      }
    }
    if(this.halt || this.stop) return this.tick();
    if(this.delay && !--this.delay) this.ime=true;
    const op=this.byte(), y=op>>3&7, z=op&7, p=y>>1, q=y&1;
    if(this.bug) { this.bug=false; this.pc=(this.pc-1)&65535; }
    const r=this.r, a=r[7], f=this.f;
    let v,b;
    if(op<64) {
      switch(z) {
        case 0:
          if(!y) return;
          if(y===1) {
            v=this.word(); this.write(v,this.sp); this.write((v+1)&65535,this.sp>>8);
          } else if(y===2) {
            this.stop=true; this.pc=(this.pc+1)&65535;
          } else {
            b=this.byte()<<24>>24;
            if(y===3 || this.cond(y)) { this.tick(); this.pc=(this.pc+b)&65535; }
          }
          return;
        case 1:
          if(!q) return this.setPair(p,this.word());
          this.tick(); v=this.pair(2); b=this.pair(p);
          this.f=(f&128)|((v&4095)+(b&4095)>4095?32:0)|(v+b>65535?16:0);
          return this.setPair(2,v+b);
        case 2:
          v=this.pair(p<2?p:2);
          if(q) r[7]=this.read(v); else this.write(v,a);
          if(p>=2) this.setPair(2,v+(p===2?1:-1));
          return;
        case 3: this.tick(); return this.setPair(p,this.pair(p)+(q?-1:1));
        case 4: case 5:
          b=this.get(y); v=(b+(z===4?1:-1))&255;
          this.f=(f&16)|(z===5?64:0)|(((v^b)&16)<<1)|(v?0:128);
          return this.set(y,v);
        case 6: return this.set(y,this.byte());
        case 7:
          if(y<4) { r[7]=this.rotate(y,a); this.f&=16; }
          else if(y===4) {
            const sub=f&64, c=(f&16)||(!sub && a>153);
            b=(c?96:0)+((f&32)||(!sub && (a&15)>9)?6:0);
            r[7]=a+(sub?-b:b);
            this.f=sub|(c?16:0)|(r[7]?0:128);
          } else if(y===5) { r[7]=~a; this.f|=96; }
          else this.f=(f&128)|(y===6?16:~f&16);
          return;
      }
    }
    if(op<128) {
      if(op!==118) return this.set(y,this.get(z));
      if(!this.ime && irq) this.bug=true;
      else this.halt=true;
      return;
    }
    if(op<192) return this.alu(y,this.get(z));
    switch(z) {
      case 0:
        if(y<4) {
          this.tick();
          if(this.cond(y)) { this.pc=this.pop(); this.tick(); }
        } else if(y===4) this.write(0xff00+this.byte(),a);
        else if(y===6) r[7]=this.read(0xff00+this.byte());
        else {
          b=this.byte(); this.tick();
          v=this.sp+(b<<24>>24);
          this.f=((this.sp&255)+b>255?16:0)|((this.sp&15)+(b&15)>15?32:0);
          if(y===5) this.tick();
          this.setPair(y===5?3:2,v);
        }
        return;
      case 1:
        if(!q) {
          v=this.pop();
          if(p===3) { r[7]=v>>8; this.f=v&240; }
          else this.setPair(p,v);
        } else if(p<2) {
          this.pc=this.pop(); this.tick();
          if(p) this.ime=true;
        } else if(p===2) this.pc=this.pair(2);
        else { this.tick(); this.sp=this.pair(2); }
        return;
      case 2:
        if(y<4) {
          v=this.word();
          if(this.cond(y)) { this.pc=v; this.tick(); }
        } else {
          v=q?this.word():0xff00+r[1];
          if(y<6) this.write(v,a); else r[7]=this.read(v);
        }
        return;
      case 3:
        if(!y) { this.pc=this.word(); this.tick(); return; }
        if(y===1) return this.cb(this.byte());
        if(y===6) { this.ime=false; this.delay=0; return; }
        if(y===7) { this.delay=1; return; }
        break;
      case 4:
        if(y>=4) break;
        v=this.word();
        if(this.cond(y)) { this.push(this.pc); this.pc=v; }
        return;
      case 5:
        if(!q) return this.push(p===3?(a<<8)|f:this.pair(p));
        if(p) break;
        v=this.word(); this.push(this.pc); this.pc=v; return;
      case 6: return this.alu(y,this.byte());
      case 7: this.push(this.pc); this.pc=y*8; return;
    }
    throw Error("Illegal SM83 opcode $"+op.toString(16)+" at $"+((this.pc-1)&65535).toString(16));
  }

  // STAT interrupt sources share one edge detector.
  stat(mode) {
    const m=this.mem, eq=m[0xff44]===m[0xff45];
    const s=m[0xff41]=(m[0xff41]&248)|(eq?4:0)|mode;
    const signal=!!((m[0xff40]&128) && ((eq && s&64) || (mode<3 && s&(8<<mode))));
    if(signal && !this.statLine) m[0xff0f]|=2;
    this.statLine=signal;
  }
  lcd() {
    const m=this.mem, ctl=m[0xff40];
    if(this.dot===456) {
      this.dot=0;
      if(++this.line===154) {
        this.line=this.winLine=0;
        this.winReady=false;
      }
      m[0xff44]=this.line;
      if(this.line===144) { m[0xff0f]|=1; this.blanks++; }
      this.next=this.line<144?80:this.line===153?4:456;
      this.stat(this.line<144?2:1);
    } else if(this.line===153) {
      m[0xff44]=0; this.stat(1); this.next=456;
    } else if(this.dot===80) {
      this.stat(3);
      if(this.line===m[0xff4a]) this.winReady=true;
      const height=ctl&4?16:8, scroll=m[0xff43]&7;
      this.next=252+scroll;
      if(this.winReady && (ctl&33)===33 && m[0xff4b]<=166) this.next+=6;
      this.count=0;
      if(ctl&2) for(let i=0;i<160 && this.count<10;i+=4) {
        const y=this.line+16-m[0xfe00+i], x=m[0xfe01+i];
        if(y<0 || y>=height) continue;
        this.sprites[this.count++]=i;
        if(x<168) this.next+=6+Math.max(0,5-((x+scroll)&7));
      }
    } else {
      this.draw();
      this.stat(0); this.next=456;
    }
  }
  draw() {
    const m=this.mem, ctl=m[0xff40], row=this.line*160;
    const bg=this.bg, obj=this.objects, pal=m[0xff47];
    const wx=this.winReady && (ctl&32)?m[0xff4b]-7:160;
    if(!(ctl&1)) {
      bg.fill(0); this.pixels.fill(0,row,row+160);
    } else {
      let x=0;
      while(x<160) {
        const win=x>=wx;
        const u=win?x-wx:(x+m[0xff43])&255;
        const v=win?this.winLine:(this.line+m[0xff42])&255;
        const map=ctl&(win?64:8)?0x9c00:0x9800;
        const tile=m[map+((v>>3)<<5)+(u>>3)];
        const pos=0x8000+((ctl&16 || tile>=128)?tile:tile+256)*16+(v&7)*2;
        const lo=m[pos], hi=m[pos+1];
        for(let j=7-(u&7);j>=0 && x<160 && (win || x<wx);j--,x++) {
          const c=bg[x]=((lo>>j)&1)|(((hi>>j)&1)<<1);
          this.pixels[row+x]=(pal>>(c*2))&3;
        }
      }
      if(wx<160) this.winLine++;
    }
    if(!this.count || !(ctl&2)) return;
    // Only the first ten Y matches compete. Leftmost wins; OAM order
    // breaks ties. Even a sprite behind BG can mask other sprites.
    obj.fill(65535);
    for(let n=0;n<this.count;n++) {
      const i=0xfe00+this.sprites[n], x=m[i+1], flags=m[i+3];
      const h=ctl&4?16:8, y=this.line+16-m[i];
      const pos=0x8000+16*(m[i+2]&(h===16?254:255))+2*(flags&64?h-1-y:y);
      const lo=m[pos], hi=m[pos+1], obp=m[flags&16?0xff49:0xff48];
      for(let j=0;j<8;j++) {
        const k=x-8+j, b=flags&32?j:7-j;
        if(k<0 || k>=160 || obj[k]<=x) continue;
        const c=((lo>>b)&1)|(((hi>>b)&1)<<1);
        if(!c) continue;
        obj[k]=x;
        this.pixels[row+k]=(flags&128 && bg[k]?pal>>(bg[k]*2):obp>>(c*2))&3;
      }
    }
  }

  // Pulse 1/2 and noise. Length, envelope and sweep run even when muted.
  soundWrite(a,v) {
    const m=this.mem;
    if(a===0xff26) {
      if(!(v&128)) {
        m.fill(0,0xff10,a);
        for(const ch of this.voices) ch.on=false;
        this.seq=0;
      }
      m[a]=v&128; return;
    }
    if(!m[0xff26]) return;
    m[a]=v;
    for(const ch of this.voices) {
      const b=ch.base;
      if(a===b+1) ch.len=64-(v&63);
      if(a===b+2 && !(v&248)) ch.on=false;
      if(a!==b+4 || !(v&128)) continue;
      const env=m[b+2];
      ch.on=!!(env&248);
      if(!ch.len) ch.len=64;
      ch.vol=env>>4;
      ch.env=env&7;
      ch.phase=0;
      ch.lfsr=32767;
      ch.t=this.period(b);
      if(b===0xff10) {
        ch.shadow=m[b+3]+((v&7)<<8);
        ch.sweep=(m[b]>>4&7)||8;
        ch.sweeping=!!(m[b]&119);
        if(m[b]&7) this.sweep(ch,false);
      }
    }
  }
  period(b) {
    const v=this.mem[b+3];
    if(b===0xff1f) return ((v&7)*16||8)<<(v>>4);
    return (2048-v-((this.mem[b+4]&7)<<8))*4;
  }
  sweep(ch,apply) {
    const m=this.mem, reg=m[0xff10], delta=ch.shadow>>(reg&7);
    const freq=ch.shadow+(reg&8?-delta:delta);
    if(freq>2047) ch.on=false;
    else if(apply && reg&7) {
      ch.shadow=freq;
      m[0xff13]=freq; m[0xff14]=(m[0xff14]&248)|(freq>>8);
      this.sweep(ch,false);
    }
  }
  sequence() {
    const m=this.mem, s=this.seq;
    if(!m[0xff26]) return;
    this.seq=(s+1)&7;
    for(const ch of this.voices) {
      const b=ch.base;
      if(!(s&1) && (m[b+4]&64) && ch.len && !--ch.len) ch.on=false;
      if(!ch.on) continue;
      if(s===7 && ch.env && !--ch.env) {
        ch.env=m[b+2]&7;
        ch.vol=Math.max(0,Math.min(15,ch.vol+(m[b+2]&8?1:-1)));
      }
      if(b===0xff10 && (s===2 || s===6) && !--ch.sweep) {
        ch.sweep=(m[b]>>4&7)||8;
        if(ch.sweeping && ch.sweep!==8) this.sweep(ch,true);
      }
    }
  }
  audio() {
    if(!this.ctx) {
      const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
      if(!Audio) return;
      this.ctx=new Audio();
      this.left=new Float32Array(2048);
      this.right=new Float32Array(2048);
      this.when=0;
    }
    return this.ctx.resume();
  }
  mix() {
    const m=this.mem;
    this.samples+=44100*4;
    const sample=this.samples>=4194304;
    let l=0,r=0;
    for(let i=0;i<3;i++) {
      const ch=this.voices[i], b=ch.base;
      if(!ch.on) continue;
      if((ch.t-=4)<=0) {
        ch.t+=this.period(b);
        if(i===2) {
          const bit=(ch.lfsr^(ch.lfsr>>1))&1;
          ch.lfsr=(ch.lfsr>>1)|(bit<<14);
          if(m[b+3]&8) ch.lfsr=(ch.lfsr&~64)|(bit<<6);
        } else ch.phase=(ch.phase+1)&7;
      }
      if(!sample) continue;
      const high=i===2?~ch.lfsr&1:([1,129,135,126][m[b+1]>>6]>>ch.phase)&1;
      const value=high?ch.vol:-ch.vol, mask=i===2?8:1<<i;
      if(m[0xff25]&mask) r+=value;
      if(m[0xff25]&(mask<<4)) l+=value;
    }
    if(sample) {
      this.samples-=4194304;
      this.left[this.n]=l*(1+(m[0xff24]>>4&7))/720;
      this.right[this.n++]=r*(1+(m[0xff24]&7))/720;
    }
  }
  flush() {
    const ctx=this.ctx;
    if(ctx.state==="running" && this.when<ctx.currentTime+0.12) {
      const buffer=ctx.createBuffer(2,this.n,44100), src=ctx.createBufferSource();
      buffer.getChannelData(0).set(this.left.subarray(0,this.n));
      buffer.getChannelData(1).set(this.right.subarray(0,this.n));
      src.buffer=buffer; src.connect(ctx.destination);
      if(this.when<ctx.currentTime+0.005) this.when=ctx.currentTime+0.05;
      src.start(this.when);
      this.when+=buffer.duration;
    }
    this.n=0;
  }
}

if(typeof module!=="undefined") module.exports=DMG;
