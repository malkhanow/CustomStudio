// Geometry is stored in a fixed 1000 × 1000 plane. Preview and exports share the same renderer.
(() => {
'use strict'
const sides={front:'Перед',back:'Спина',left:'Левый рукав',right:'Правый рукав'}
const serviceList={quality:['Улучшить качество',300],prep:['Подготовить к печати',300],draw:['Отрисовать изображение',400],custom:['Помощь дизайнера',500]}
const clothes={
 'Футболка стандарт':[650,'tee','belaya-futbolka.webp','futbolka-b-spina.webp','chernaya-futbolka.png','futbolka-ch-spina.png'],
 'Футболка оверсайз':[1200,'wide','oversayz'],
 'Женская футболка':[700,'tee','zhenskaya-futbolka'],
 'Поло':[850,'polo','polo'],
 'Свитшот':[1800,'long','svitshot'],
 'Толстовка (худи)':[2300,'hood','hudi'],
 'Худи оверсайз':[2800,'hood','beloe-hudi-muzhskoe-oversayz-pered.jpg','beloe-hudi-muzhskoe-oversayz-spina.jpg','chernoe-hudi-muzhskoe-oversayz-pered.jpg','chernoe-hudi-muzhskoe-oversayz-spina.jpg'],
 'Лонгслив':[900,'long','longsliv'],
 'Шоппер':[500,'bag','shopper'],
 'Жилетка сигнальная':[450,'vest','zhiletka.png','zhiletka-spina.png']
}
const rub=n=>n.toLocaleString('ru-RU')+' ₽'
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h))
const arm=id=>id==='left'||id==='right'
const long=kind=>kind==='long'||kind==='hood'
function zone(kind,id){
 // [left, top, width, height, approximate physical width in cm]
 if(arm(id))return long(kind)?[389,223,222,481,12]:[315,297,370,301,12]
 if(kind==='bag')return [322,475,356,315,27]
 if(kind==='vest')return id==='front'?[300,236,132,132,11]:[302,230,396,185,32]
 if(kind==='hood')return id==='front'?[307,264,386,286,35]:[303,336,394,426,35]
 if(kind==='polo'&&id==='front')return [306,370,388,402,36]
 return id==='front'?[283,226,434,535,42]:[284,168,432,600,42]
}
function sleeve(ctx,kind,id,black){
 // A flat sleeve pattern, shown from the outside. Mirror the fabric, never the artwork.
 const full=long(kind), rib=kind==='polo'||kind==='hood'||kind==='long'
 ctx.save()
 if(id==='right'){ctx.translate(1000,0);ctx.scale(-1,1)}
 const shape=new Path2D(full?
 'M265 220 Q290 62 475 65 Q675 65 734 256 L637 886 Q510 916 359 886 Z':
 'M138 342 Q182 120 446 106 Q737 92 866 367 L796 780 Q520 852 182 780 Z')
 const ramp=ctx.createLinearGradient(130,0,870,48)
 ;[.76,.94,.85,.96,1,.91,.98,.79,.96,.71].forEach((v,i)=>{
   const c=Math.round(black?24+(v-.75)*90:v*253)
   ramp.addColorStop(i/9,'rgb('+c+','+c+','+(c+2)+')')
 })
 ctx.fillStyle=ramp;ctx.shadowColor='#18213942';ctx.shadowBlur=22;ctx.shadowOffsetY=16;ctx.fill(shape)
 ctx.shadowColor='transparent';ctx.strokeStyle='#0002';ctx.lineWidth=2;ctx.stroke(shape)
 ctx.clip(shape)
 const edge=full?'M345 822 Q503 847 670 822':'M151 725 Q516 794 826 725'
 ctx.strokeStyle=black?'#ffffff30':'#0002';ctx.lineWidth=rib?6:2
 ctx.stroke(new Path2D(edge));ctx.translate(0,10);ctx.setLineDash([6,4]);ctx.lineWidth=2;ctx.stroke(new Path2D(edge))
 ctx.setLineDash([]);ctx.translate(0,-10);ctx.stroke(new Path2D(full?'M300 160 L388 889':'M168 282 L215 800'))
 ctx.restore()
}
const bitmap=async src=>{const img=new Image();img.src=window.studioThumbs[src]||src;await img.decode();return img}
const fileData=f=>new Promise((resolve,reject)=>{const reader=new FileReader()
 reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(f)})
const has=z=>!!(z.src||z.text?.trim())
const empty=()=>({w:.52,x:.5,y:.36,tx:.5,ty:.82,size:.105,text:'',color:'#151923',font:'Manrope'})
const fresh=()=>({front:empty(),back:empty(),left:empty(),right:empty()})
function download(name,url){
 const a=document.createElement('a');a.href=url;a.download=name;a.click()
}
window.mountPrint=(root,app)=>{
 const state=app.state, cache=new Map(),history=[]
 const base={product:state.cProduct||'Футболка стандарт',size:state.cSize||'M',black:state.garmentColor?.toLowerCase()==='#1a1a1a',zones:fresh(),services:state.designerServices||{},comment:state.cComment||''}
 let d=structuredClone(state.studioDraft||base),side='front',loading=false,dead=false,epoch=0,gesture=null,focusOp=null
 if(!state.studioDraft){
   for(const [id,p,t] of [['front',state.design,state.textFront],['back',state.designBack,state.textBack]]){
     if(p?.src)Object.assign(d.zones[id],{src:p.src,name:'original.'+(p.src.split(';')[0].split('/')[1]||'png'),w:clamp(p.w/300,.1,1)})
     if(t?.content)Object.assign(d.zones[id],{text:t.content,color:t.color||'#151923'})
   }
 }
 const product=()=>clothes[d.product],kind=()=>product()[1]
 const ids=()=>Object.keys(sides).filter(id=>!arm(id)||!['vest','bag'].includes(kind()))
 const current=()=>d.zones[side]
 const priced=()=>ids().filter(id=>has(d.zones[id]))
 function price(id){
  const z=d.zones[id], [, ,w,h,cm]=zone(kind(),id)
  const span=Math.max(1,Math.round(Math.max(z.src?z.w*Math.min(1,h*(z.ratio||1)/w):0,z.text.trim()?Math.min(1,z.size*z.text.length*.61):0)*cm))
  return [span,span<=12.5?400:span<=18?500:span<=25?600:span<=36?700:1000]
 }
 const services=()=>Object.keys(serviceList).filter(k=>d.services[k])
 const cost=()=>product()[0]+priced().reduce((s,id)=>s+price(id)[1],0)+services().reduce((s,k)=>s+serviceList[k][1],0)
 root.innerHTML=`
 <div class="printTitle"><h1>Конструктор</h1><div><button id="undo" type="button" title="Ctrl + Z">↶ Отменить</button><button type="button" id="download" aria-label="Скачать макет">↓ Скачать</button></div></div>
 <div class="printLayout">
 <div class="canvasPanel">
 <div id="faces" role="group" aria-label="Сторона изделия"></div>
 <canvas width="1000" height="1000" tabindex="0" aria-label="Предпросмотр. Перетащите принт мышью или пальцем"></canvas>
 <div id="canvasNote" role="status"></div>
 </div>
 <div class="controls">
 <div class="productRow"><label>Изделие<select id="garment"></select></label><label id="sizeField">Размер<select id="sizing"></select></label></div>
 <div class="swatches"><button id="white"><i></i>Белый</button><button id="black"><i></i>Чёрный</button><small id="density"></small></div>
 <div class="artTools">
 <div class="toolHeader"><strong id="activeSide"></strong><small id="zoneCost"></small><button class="textLink" id="removePrint">Удалить принт</button></div>
 <label class="upload" id="dropzone"><span id="uploadName">＋ Загрузить принт</span><small>PNG, JPG, WebP или SVG · до 20 МБ</small><input type="file" id="art" accept="image/png,image/jpeg,image/webp,image/svg+xml"></label>
 <label id="zoomWrap" class="rangeRow">Масштаб<input id="zoom" type="range" min="6" max="100"><output id="amount"></output></label>
 <div class="letter"><input type="text" id="letters" placeholder="Добавить надпись" maxlength="64" aria-label="Надпись"><input type="color" id="ink" aria-label="Цвет надписи"></div>
 <div id="letterTools"><select id="font" aria-label="Шрифт"><option>Manrope</option><option>Unbounded</option><option>Georgia</option><option>Impact</option><option>Arial</option></select><input id="fontSize" type="range" min="4" max="34" aria-label="Кегль"></div>
 </div>
 <details><summary>Пожелания и услуги дизайнера</summary><textarea id="instructions" maxlength="1800" rows="2" placeholder="Что важно учесть при печати?"></textarea><div id="options"></div></details>
 </div></div>
 <div class="printBar"><div><small>Стоимость <span id="priceNote"></span></small><strong id="total" aria-live="polite"></strong></div><div id="breakdown"></div><button id="addCart">В корзину</button><button class="solid" id="buy">Заказать <span>→</span></button></div>`
 const $=sel=>root.querySelector(sel),canvas=$('canvas'),ctx=canvas.getContext('2d')
 for(const [k,[label,amount]] of Object.entries(serviceList)){
  const row=document.createElement('label')
  row.innerHTML='<input type="checkbox" value="'+k+'"><span>'+label+'</span>от '+rub(amount)
  row.firstChild.onchange=e=>change(()=>{d.services[k]=e.target.checked})
  $('#options').append(row)
 }
 for(const name of Object.keys(clothes))$('#garment').add(new Option(name,name))
 for(const [id,name] of Object.entries(sides)){
  const b=document.createElement('button');b.textContent=name;b.dataset.face=id
  b.onclick=()=>{if(!loading){side=id;refresh()}}
  $('#faces').append(b)
 }
 function garmentURL(id){
  const p=product(),suffix=id==='back'&&kind()!=='bag'?'-spina':''
  const f=p.length>=4?p[2+(id==='back'?1:0)+(d.black&&p[4]?2:0)]:p[2]+(d.black?'-ch':'-b')+suffix+'.png'
  return 'uploads/'+f
 }
 async function image(src){
   if(!cache.has(src)){
    if(cache.size>12)cache.delete(cache.keys().next().value)
    cache.set(src,bitmap(src).catch(e=>{cache.delete(src);throw e}))
   }
   return cache.get(src)
 }
 function bounds(z,id,w,h){
  const [x,y,bw,bh]=zone(kind(),id),ratio=h/w
  const fw=z.w*Math.min(bw,bh/ratio),fh=fw*ratio
  return [x+clamp(z.x*bw-fw/2,0,bw-fw),y+clamp(z.y*bh-fh/2,0,bh-fh),fw,fh]
 }
 let hits=[]
 async function render(id,c,screen){
  const seq=screen?++epoch:null,z=d.zones[id],k=kind(),[x,y,w,h]=zone(k,id)
  const [garment,art]=await Promise.all([arm(id)?null:image(garmentURL(id)),z.src?image(z.src):null])
  if(screen&&(seq!==epoch||dead))return
  const boxes=[]
  c.clearRect(0,0,1000,1000)
  if(garment){
    const scale=1000/Math.max(garment.width,garment.height)
    c.drawImage(garment,(1000-garment.width*scale)/2,(1000-garment.height*scale)/2,garment.width*scale,garment.height*scale)
  }else sleeve(c,k,id,d.black)
  c.save();c.beginPath();c.rect(x,y,w,h);c.clip()
  if(art){const b=bounds(z,id,art.width,art.height);c.drawImage(art,...b);boxes.push({kind:'art',b})}
  if(z.text.trim()){
   const size=Math.min(z.size*w,h*.82)
   c.font='800 '+size+'px "'+z.font+'"';c.textAlign='center';c.textBaseline='middle';c.fillStyle=z.color
   const tw=Math.min(w*.97,c.measureText(z.text).width)
   const cx=x+clamp(w*z.tx,tw/2,w-tw/2),cy=y+clamp(h*z.ty,size*.6,h-size*.6)
   c.fillText(z.text,cx,cy,w*.97);boxes.push({kind:'text',b:[cx-tw/2,cy-size*.55,tw,size*1.1]})
  }
  c.restore()
  if(screen){
    hits=boxes.reverse()
    c.save();c.strokeStyle=d.black?'#fff9':'#1857ad93';c.lineWidth=2;c.setLineDash([11,8]);c.strokeRect(x,y,w,h)
    if(!has(z)){c.font='bold 23px Manrope';c.textAlign='center';c.fillStyle=d.black?'#eeeeee':'#536174';c.fillText('Место для принта',x+w/2,y+h/2,w-18)}
    c.restore()
  }else{
    c.globalCompositeOperation='destination-over';c.fillStyle='#f1f3f6';c.fillRect(0,0,1000,1000);c.globalCompositeOperation='source-over'
    c.fillStyle='#18273e';c.font='bold 21px Manrope';c.fillText(sides[id],24,33)
  }
 }
 function notice(msg=''){ $('#canvasNote').textContent=msg|| (arm(side)?'Схема рукава · вид снаружи':has(current())?'Перетащи рисунок или текст внутри рамки':'Перетащи файл сюда или выбери его на устройстве') }
 function sync(){app.setState({studioDraft:structuredClone(d)})}
 function remember(){
  if(history.length>=20)history.shift()
  history.push({d:structuredClone(d),side});$('#undo').disabled=false
 }
 function change(fn){if(loading)return;remember();fn();refresh();sync()}
 function refresh(){
  if(dead)return
  const z=current()
  canvas.style.touchAction=has(z)?'none':'pan-y'
  $('#garment').value=d.product
  $('#sizeField').hidden=kind()==='bag'
  const sizes=d.product==='Женская футболка'?['XS','S','M','L','XL','2XL']:['S','M','L','XL','2XL','3XL']
  if(!sizes.includes(d.size))d.size='M'
  $('#sizing').replaceChildren(...sizes.map(s=>new Option(s,s)));$('#sizing').value=d.size
  $('.swatches').hidden=kind()==='vest'
  $('#density').textContent=(d.product==='Футболка стандарт'?'180 г/м² · ':'')+rub(product()[0])
  for(const key of ['white','black'])$('#'+key).setAttribute('aria-pressed',String((key==='black')===d.black))
  for(const b of $('#faces').children){const id=b.dataset.face;b.hidden=!ids().includes(id);b.setAttribute('aria-pressed',String(side===id));b.classList.toggle('marked',has(d.zones[id]))}
  $('#activeSide').textContent=sides[side];$('#removePrint').hidden=!z.src
  $('#uploadName').textContent=z.src?'Заменить · '+z.name:'＋ Загрузить принт'
  $('#zoomWrap').hidden=!z.src;$('#zoom').value=Math.round(z.w*100);$('#amount').textContent=$('#zoom').value+'%'
  $('#letters').value=z.text;$('#letterTools').hidden=!z.text;$('#ink').value=z.color;$('#font').value=z.font;$('#fontSize').value=Math.round(z.size*100)
  $('#instructions').value=d.comment
  for(const el of root.querySelectorAll('#options input'))el.checked=d.services[el.value]||false
  $('#undo').disabled=!history.length||loading
  $('#priceNote').textContent=services().length?'от':''
  $('#total').textContent=rub(cost())
  $('#breakdown').textContent=['Изделие '+rub(product()[0]),...priced().map(id=>sides[id]+' '+rub(price(id)[1])),...services().map(k=>serviceList[k][0]+' от '+rub(serviceList[k][1]))].join(' · ')
  $('#zoneCost').textContent=has(z)?rub(price(side)[1]):''
  notice();render(side,ctx,true).catch(()=>notice('Не удалось загрузить изображение. Проверь файл и соединение.'))
 }
 $('#garment').onchange=e=>change(()=>{
   d.product=e.target.value
   if(!ids().includes(side))side='front'
   if(kind()==='vest')d.black=false
 })
 $('#sizing').onchange=e=>change(()=>{d.size=e.target.value})
 for(const k of ['white','black'])$('#'+k).onclick=()=>change(()=>{
   d.black=k==='black'
   for(const z of Object.values(d.zones))if(!z.text)z.color=d.black?'#ffffff':'#151923'
 })
 $('#removePrint').onclick=()=>change(()=>{delete current().src;delete current().name})
 for(const [key,field] of Object.entries({zoom:'w',ink:'color',letters:'text',fontSize:'size',instructions:'comment',font:'font'})){
   const el=$('#'+key)
   el.oninput=()=>{
    if(loading)return
    if(focusOp!==key){remember();focusOp=key}
    if(key==='instructions')d.comment=el.value
    else current()[field]=el.type==='range'?Number(el.value)/100:el.value
    refresh()
   }
   el.onchange=el.onblur=()=>{if(focusOp){focusOp=null;sync()}}
 }
 function undo(){
  if(loading||!history.length)return
  const previous=history.pop();d=previous.d;side=previous.side;focusOp=null;refresh();sync()
 }
 $('#undo').onclick=undo
 const onKey=e=>{
   if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'&&!e.target.matches('input,textarea')){e.preventDefault();undo()}
 }
 window.addEventListener('keydown',onKey)
 function lock(on){
  loading=on;root.setAttribute('aria-busy',String(on))
  $('.controls').inert=on;$('.printBar').inert=on;$('.printTitle').inert=on
 }
 async function upload(f){
   if(!f||loading)return
   if(!/^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type)||f.size>20*1024**2)return notice('Выбери PNG, JPG, WebP или SVG до 20 МБ.')
   lock(true);notice('Загружаем…')
   try{
    const src=await fileData(f),img=await image(src)
    if(dead)return
    if(!img.width||!img.height)throw Error()
    remember()
    const [,,w,h]=zone(kind(),side)
    Object.assign(current(),{src,name:f.name.slice(-195),x:.5,y:.41,w:.58,ratio:img.width/img.height})
    sync();lock(false);refresh()
   }catch{notice('Не удалось открыть файл. Попробуй другое изображение.')}
   finally{lock(false)}
 }
 $('#art').onchange=e=>{upload(e.target.files[0]);e.target.value=''}
 root.ondragover=e=>e.preventDefault()
 root.ondrop=e=>{e.preventDefault();upload(e.dataTransfer.files[0])}
 const point=e=>{const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*1000/r.width,(e.clientY-r.top)*1000/r.height]}
 const touches=new Map()
 const gap=()=>{const [a,b]=[...touches.values()];return Math.hypot(a[0]-b[0],a[1]-b[1])}
 canvas.onpointerdown=e=>{
  if(loading||!has(current()))return
  const p=point(e);touches.set(e.pointerId,p);canvas.setPointerCapture(e.pointerId)
  if(touches.size===2&&current().src){if(!gesture)remember();gesture={w:current().w,dist:Math.max(1,gap())};return}
  const hit=hits.find(({b:[x,y,w,h]})=>p[0]>=x-18&&p[0]<=x+w+18&&p[1]>=y-18&&p[1]<=y+h+18)
  if(!hit)return
  remember()
  const [x,y,w,h]=hit.b
  gesture={layer:hit.kind,dx:p[0]-x-w/2,dy:p[1]-y-h/2,w,h}
 }
 canvas.onpointermove=e=>{
   if(!touches.has(e.pointerId)||!gesture)return
   const p=point(e);touches.set(e.pointerId,p)
   const z=current(),g=gesture,[x,y,w,h]=zone(kind(),side)
   if(g.dist&&touches.size===2)z.w=clamp(g.w*gap()/g.dist,.06,1)
   else if(g.layer){
    z[g.layer==='art'?'x':'tx']=clamp((p[0]-x-g.dx)/w,g.w/2/w,1-g.w/2/w)
    z[g.layer==='art'?'y':'ty']=clamp((p[1]-y-g.dy)/h,g.h/2/h,1-g.h/2/h)
   }
   refresh()
 }
 canvas.onpointerup=canvas.onpointercancel=e=>{touches.delete(e.pointerId);if(gesture){gesture=null;sync()}}
 async function exportArt(action){
  if(loading)return
  const selected=priced()
  if(!selected.length&&action!=='save'&&!services().length){
    notice('Добавь принт, надпись или выбери услуги дизайнера.');$('#letters').focus();return
   }
   if(!selected.length)selected.push('front')
  if(!ids().includes('left')&&(has(d.zones.left)||has(d.zones.right))&&action!=='save'&&!confirm('У изделия нет рукавов. Макеты рукавов останутся в конструкторе. Продолжить без них?'))return
   lock(true);notice('Готовим макет…')
  try{
   const files=[],images=[]
   await document.fonts.ready
   for(const id of action==='save'?[side]:selected){
    const c=document.createElement('canvas');c.width=c.height=1000
    await render(id,c.getContext('2d'),false)
    if(dead)return
    const src=c.toDataURL('image/png')
    if(action==='save'){download('preview-'+id+'.png',src);notice();return}
    files.push({name:'preview-'+id+'.png',src});images.push(src)
    const z=d.zones[id]
    if(z.src)files.push({name:'source-'+id+'-'+z.name,src:z.src})
   }
   if(files.reduce((a,f)=>a+f.src.length,0)>32*1024*1024-8192)throw Error('Макеты с файлами превышают 32 МиБ. Уменьши изображения.')
   const summary=selected.map(id=>sides[id]+(d.zones[id].text?' «'+d.zones[id].text+'»':'')).join(', ')
   const item={type:'mockup',name:'Макет: '+d.product,product:d.product,price:rub(cost()),photo:images[0],qty:1,
    garmentColorName:kind()==='vest'?'Сигнальная':d.black?'Чёрный':'Белый',size:kind()==='bag'?'':d.size,method:'DTF',
    printSide:summary,comment:[d.comment,...services().map(k=>serviceList[k][0]+' от '+rub(serviceList[k][1]))].filter(Boolean).join(' · '),images,files}
   if(action==='cart'){
    app.setState(s=>({cart:{...s.cart,['mockup-'+crypto.randomUUID()]:item},formSubmitted:false}),()=>app.setPage('cart'))
   }else{
    app.setState({submitError:'',orderSource:'constructor',formSubmitted:false,
     orderMockupDataUrl:item.photo,orderSnapshot:{...item,colorName:item.garmentColorName,totalPrice:item.price}},()=>app.setPage('order'))
   }
  }catch(e){notice(e.message.startsWith('Макеты')?e.message:'Не удалось собрать макет. Проверь изображения и попробуй снова.')}
  finally{lock(false)}
 }
 $('#download').onclick=()=>exportArt('save')
 $('#addCart').onclick=()=>exportArt('cart')
 $('#buy').onclick=()=>exportArt('buy')
 refresh()
 document.fonts.ready.then(()=>{if(!dead)refresh()})
 return ()=>{dead=true;window.removeEventListener('keydown',onKey)}
}
})()
