// Locate physical file boundaries, including ZIP headers and padding.
function fileMap(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=p=>view.getUint16(p,true), u32=p=>view.getUint32(p,true);
  const eocd=bytes.length-22, directory=u32(eocd+16);
  let app=bytes.length,source=bytes.length,free=0;
  for(let p=directory;p<eocd;){
    const local=u32(p+42);
    if(u16(p+10)===0)app=local;
    else source=Math.min(source,local);
    free=Math.max(free,local+30+u16(local+26)+u16(local+28)+u32(p+20));
    p+=46+u16(p+28)+u16(p+30)+u16(p+32);
  }
  const cart=8+12+view.getUint32(8),loader=cart+8;
  const tail=loader+view.getUint32(cart),idat=tail+4;
  const iend=idat+12+view.getUint32(idat),fixup=iend+12;
  const header=bytes.indexOf(0,loader),code=u16(header+2);
  const maps=bytes.length/(2<<bytes[header+0x48]);
  const offsets={png:0,loader,header,code,maps,app,source,free,tail,idat,iend,fixup,directory,eocd,end:bytes.length};
  const layout=$("#layout");
  layout.dataset.offsets=JSON.stringify(offsets);
  layout.innerHTML=`<div id="readout"><h2>File map</h2><output></output></div>
    <div id="bar" aria-hidden="true"></div><div id="legend"></div>`;
  const names=["PNG","Loader","GB header","Game","Maps","Web app","Source","Unused","Tail"];
  const colors=["#d9ebcd","#a5bf96","#809172","#728961","#acc29c","#c3f58c","#749d68","#383d37","#e7eee1"];
  const bounds=[0,loader,header,code,maps,app,source,free,tail,bytes.length];
  const hex=n=>"0x"+n.toString(16).toUpperCase().padStart(5,"0");
  const bar=$("#bar"),legend=$("#legend"),out=$("#readout output");
  names.forEach((name,i)=>{
    const start=bounds[i],end=bounds[i+1],len=end-start;
    const slice=bar.appendChild(document.createElement("i"));
    slice.style.flexGrow=len;
    slice.style.background=colors[i];
    const key=legend.appendChild(document.createElement("button"));
    key.style.setProperty("--swatch",colors[i]);
    key.textContent=name;
    const range=`${hex(start)} - ${hex(end-1)} / ${len.toLocaleString("en-US")} B`;
    key.setAttribute("aria-label",name+": "+range);
    function select(){
      for(const child of legend.children)child.setAttribute("aria-pressed",child===key);
      for(const child of bar.children)child.classList.toggle("selected",child===slice);
      out.value=range;
    }
    key.onfocus=key.onclick=key.onpointerenter=slice.onpointerenter=slice.onclick=select;
  });
  legend.children[5].click();
}
