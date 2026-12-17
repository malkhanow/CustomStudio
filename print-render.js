// The preview and the downloadable sheet use identical 1000 × 1000 coordinates.
(() => {
  'use strict'
  const {sides,arm,zone,photo,has,printed,clamp,color}=window.studioPrint
  const fonts={
    Manrope:800,Unbounded:800,'Russo One':400,Oswald:700,Comfortaa:700,'Playfair Display':700,
    'Marck Script':400,Lobster:400,Caveat:700,'Ruslan Display':400,'Press Start 2P':400,
    'JetBrains Mono':700,Merriweather:700,'PT Sans':700,Montserrat:700,Roboto:700
  }
  const systemFonts={Georgia:'Playfair Display',Impact:'Oswald',Arial:'Roboto'}
  const fontName=name=>Object.hasOwn(fonts,name)?name:(systemFonts[name]||'Manrope')
  const face=(name,size)=>fonts[fontName(name)]+' '+size+'px "'+fontName(name)+'"'
  const loaded=new Map()
  function loadFont(name){
    if(!loaded.has(name)){
      const promise=document.fonts.load(face(name,32),'АяЁё Aa').catch(err=>{loaded.delete(name);throw err})
      loaded.set(name,promise)
    }
    return loaded.get(name)
  }
  // Keep the original desktop choices on devices which actually have these fonts.
  async function localFonts(){
    await Promise.all(Object.keys(systemFonts).map(async name=>{
      try{
        const f=await new FontFace(name,'local("'+name+'")').load()
        document.fonts.add(f)
        fonts[name]=name==='Impact'?400:700
      }catch{ /* The local Cyrillic web fonts also cover drafts from other devices. */ }
    }))
  }
  function canvas(w=1000,h=1000){
    const c=document.createElement('canvas')
    c.width=w;c.height=h
    return c
  }
  async function bitmap(src,priority='auto'){
    const img=new Image()
    img.decoding='async'
    img.fetchPriority=priority
    img.src=window.studioThumbs?.[src]||src
    await img.decode()
    if(!img.naturalWidth||!img.naturalHeight) throw Error('image')
    return img
  }
  // Convert a pointer to the same local coordinates used for drawing the angled sleeve.
  function pointer(d,id,el,event){
    const r=el.getBoundingClientRect(),[x,y,w,h,,angle]=zone(d,id)
    const dx=(event.clientX-r.left)*1000/r.width-x-w/2
    const dy=(event.clientY-r.top)*1000/r.height-y-h/2
    return [w/2+dx*Math.cos(angle)+dy*Math.sin(angle),h/2+dy*Math.cos(angle)-dx*Math.sin(angle)]
  }
  function renderer(){
    // Uploaded originals and garment photos have independent budgets. Preloading a
    // colour must not evict customer artwork or create duplicate in-flight requests.
    const garments=new Map(),artwork=new Map()
    function image(src,priority='auto'){
      const garment=src.startsWith('uploads/')
      const cache=garment?garments:artwork
      if(cache.has(src)){
        const loaded=cache.get(src)
        cache.delete(src)
        cache.set(src,loaded)
        return loaded
      }
      if(cache.size>=(garment?12:6))cache.delete(cache.keys().next().value)
      const url=src.endsWith('-sleeve.webp')?src+'?alpha=1':src
      const pending=bitmap(url,priority).catch(err=>{
        if(cache.get(src)===pending)cache.delete(src)
        throw err
      })
      cache.set(src,pending)
      return pending
    }
    let warmProduct=null, timer
    function warm(d,side){
      if(warmProduct===d.product)return
      warmProduct=d.product
      clearTimeout(timer)
      // Debounce browsing the product selector. Both sleeves use the same file.
      const current={product:d.product,black:d.black}
      timer=setTimeout(()=>{
        const opposite={...current,black:!current.black}
        const urls=new Set([photo(opposite,side)])
        for(const view of window.studioPrint.ids(current)){
          urls.add(photo(current,view))
          urls.add(photo(opposite,view))
        }
        urls.delete(photo(current,side))
        for(const src of urls)image(src,'low').catch(()=>{})
      },65)
    }
    function dispose(){
      clearTimeout(timer)
      garments.clear()
      artwork.clear()
    }
    async function render(d,id,ctx,visible,guides){
      const z=d.zones[id], [x,y,w,h,,angle]=zone(d,id)
      const [garment,art]=await Promise.all([
        image(photo(d,id),'high'),z.src?image(z.src):null,
        z.text.trim()?loadFont(z.font):null, loadFont('Manrope')
      ])
      if(visible&&!visible())return []
      ctx.clearRect(0,0,1000,1000)
      ctx.save()
      if(id==='right'){ctx.translate(1000,0);ctx.scale(-1,1)}
      const scale=1000/(arm(id)?garment.height:Math.max(garment.width,garment.height))
      const gw=garment.width*scale,gh=garment.height*scale
      ctx.drawImage(garment,(1000-gw)/2,(1000-gh)/2,gw,gh)
      ctx.restore()
      const boxes=[]
      ctx.save()
      ctx.translate(x+w/2,y+h/2)
      ctx.rotate(angle)
      ctx.translate(-w/2,-h/2)
      ctx.save()
      ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip()
      if(art){
        const ratio=art.naturalHeight/art.naturalWidth
        const fw=z.w*Math.min(w,h/ratio),fh=fw*ratio
        const b=[clamp(z.x*w-fw/2,0,w-fw),clamp(z.y*h-fh/2,0,h-fh),fw,fh]
        ctx.drawImage(art,...b)
        boxes.push({kind:'art',b})
      }
      if(z.text.trim()){
        const size=Math.min(z.size*w,h*.75)
        ctx.font=face(z.font,size);ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=z.color
        const m=ctx.measureText(z.text)
        const tw=Math.min(w*.96,Math.max(m.width,m.actualBoundingBoxLeft+m.actualBoundingBoxRight))
        const th=Math.min(h,Math.max(size*1.14,m.actualBoundingBoxAscent+m.actualBoundingBoxDescent))
        const cx=clamp(w*z.tx,tw/2,w-tw/2),cy=clamp(h*z.ty,th/2,h-th/2)
        ctx.fillText(z.text,cx,cy+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2,w*.96)
        boxes.push({kind:'text',b:[cx-tw/2,cy-th/2,tw,th]})
      }
      ctx.restore()
      if(visible){
        ctx.strokeStyle=d.black?'#ffffffb0':'#174ea6a8'
        ctx.lineWidth=2;ctx.setLineDash([11,8]);ctx.strokeRect(0,0,w,h)
        // Editor-only guides stay out of the downloadable and submitted artwork.
        if(guides){
          ctx.save()
          ctx.setLineDash([])
          ctx.beginPath()
          if(guides.x){ctx.moveTo(w/2,-12);ctx.lineTo(w/2,h+12)}
          if(guides.y){ctx.moveTo(-12,h/2);ctx.lineTo(w+12,h/2)}
          ctx.lineWidth=7;ctx.strokeStyle='#ffffffce';ctx.stroke()
          ctx.lineWidth=3.5;ctx.strokeStyle='#006dec';ctx.stroke()
          ctx.restore()
        }
        if(!has(z)){
          ctx.font=face('Manrope',24);ctx.textAlign='center';ctx.fillStyle=d.black?'#eeeeee':'#455368'
          ctx.fillText('Место для принта',w/2,h/2,w-18)
        }
      }
      ctx.restore()
      return boxes.reverse()
    }
    async function sheet(d,fallback='front'){
      const parts=printed(d)
      if(!parts.length)parts.push(fallback)
      const columns=Math.min(2,parts.length), rows=Math.ceil(parts.length/2)
      const width=columns*1024+24,height=rows*1084+124
      const output=canvas(width,height),ctx=output.getContext('2d')
      const panel=canvas(),pc=panel.getContext('2d')
      await loadFont('Manrope')
      ctx.fillStyle='white';ctx.fillRect(0,0,width,height)
      ctx.fillStyle='#174ea6';ctx.font=face('Manrope',30)
      ctx.fillText('CUSTOM STUDIO',32,65)
      ctx.fillStyle='#131c2a';ctx.textAlign='right'
      ctx.fillText(d.product+' · '+color(d),width-32,65,width-360)
      ctx.textAlign='center'
      const split=parts.length===3
      for(const [i,id] of parts.entries()){
        await render(d,id,pc)
        const row=split?Number(arm(id)):Math.floor(i/2)
        const single=split&&parts.filter(p=>arm(p)===arm(id)).length===1
        const col=single ? 0.5 : split ? Number(id==='right'||id==='back'):i%2
        const x=24+col*1024,y=100+row*1084
        ctx.fillStyle='#f0f3f8';ctx.fillRect(x,y,1000,1000)
        ctx.drawImage(panel,x,y)
        ctx.fillStyle='#18273e';ctx.font=face('Manrope',32)
        ctx.fillText(sides[id],x+500,y+1047)
      }
      return output.toDataURL('image/png')
    }
    return {image,render,sheet,warm,dispose}
  }
  window.studioRender={fonts,localFonts,fontName,renderer,pointer}
})()
