// A position shares its artwork, garment and colour across all its sizes.
(() => {
  'use strict'
  const sides = {front:'Перед', back:'Спина', left:'Левый рукав', right:'Правый рукав'}
  const services = {
    quality:['Улучшить качество',300], prep:['Подготовить к печати',300],
    draw:['Отрисовать изображение',400], custom:['Помощь дизайнера',500]
  }
  const products = {
    'Футболка стандарт': {price:650, kind:'tee', photos:['belaya-futbolka.webp','futbolka-b-spina.webp','chernaya-futbolka.png','futbolka-ch-spina.png']},
    'Футболка оверсайз': {price:1200, kind:'oversayz'},
    'Женская футболка': {price:700, kind:'women', file:'zhenskaya-futbolka'},
    'Поло': {price:850, kind:'polo'},
    'Свитшот': {price:1800, kind:'svitshot'},
    'Толстовка (худи)': {price:2300, kind:'hudi'},
    'Худи оверсайз': {price:2800, kind:'hoodie-wide'},
    'Лонгслив': {price:900, kind:'longsliv'},
    'Шоппер': {price:500, kind:'shopper'},
    'Жилетка сигнальная': {price:450, kind:'vest', photos:['zhiletka.png','zhiletka-spina.png']}
  }
  const kind = d => products[d.product].kind
  const arm = id => id==='left' || id==='right'
  const ids = d => ['shopper','vest'].includes(kind(d)) ? ['front','back'] : Object.keys(sides)
  const has = z => !!(z.src || z.text.trim())
  const printed = d => ids(d).filter(id=>has(d.zones[id]))
  const color = d => kind(d)==='vest' ? 'Сигнальная' : d.black ? 'Чёрный' : 'Белый'
  const sizes = d => kind(d)==='shopper' ? [''] : kind(d)==='women'
    ? ['XS','S','M','L','XL','2XL'] : ['S','M','L','XL','2XL','3XL']
  const quantity = d => Object.values(d.quantities).reduce((a,b)=>a+b,0)
  const sizeText = d => Object.entries(d.quantities).map(([s,n])=>s ? s+' × '+n : n+' шт.').join(', ')
  const rub = n => n.toLocaleString('ru-RU')+' ₽'
  const clamp = (n,min,max) => Math.min(max,Math.max(min,n))
  // Local print coordinates are relative to the printable area, including tilted sleeves.
  function centerLayer(z,layer,axis) {
    const art=layer==='art'
    if(art?!z.src:!z.text.trim())return false
    const x=art?'x':'tx',y=art?'y':'ty'
    const moveX=axis!=='y'&&z[x]!==.5,moveY=axis!=='x'&&z[y]!==.5
    if(moveX)z[x]=.5
    if(moveY)z[y]=.5
    if(!art&&axis!=='x')z.textMoved=true
    return moveX||moveY
  }
  function snapCoord(value,span,extent,pixelsPerUnit,radius){
    const c=clamp(value,span/2,extent-span/2)
    return Math.abs(c-extent/2)*pixelsPerUnit<=radius ? .5 : c/extent
  }
  function create(product='Футболка стандарт') {
    const zones = {}
    for(const id of Object.keys(sides)) zones[id]={w:.52,x:.5,y:.36,tx:.5,ty:.35,size:.105,text:'',color:'#151923',font:'Manrope'}
    return {product,black:false,quantities:{[kind({product})==='shopper'?'':'M']:1},zones,services:{},comment:''}
  }
  function changeProduct(d,product) {
    d.product=product
    if(kind(d)==='vest') d.black=false
    const available=sizes(d), counts={}
    for(const [size,n] of Object.entries(d.quantities)) {
      const key=available.includes(size) ? size : available.includes('M') ? 'M' : ''
      counts[key]=(counts[key]||0)+n
    }
    d.quantities=counts
  }
  function photo(d,id) {
    const {kind:k,photos,file}=products[d.product], shade=d.black?'black':'white'
    if(arm(id) || k==='hoodie-wide') return 'uploads/print/'+k+'-'+shade+'-'+(arm(id)?'sleeve':id)+'.webp'
    if(photos) return 'uploads/'+photos[(id==='back'?1:0)+(d.black&&photos[2]?2:0)]
    return 'uploads/'+(file||k)+(d.black?'-ch':'-b')+(id==='back'&&k!=='shopper'?'-spina':'')+'.png'
  }
  // Coordinates on the 1000 px canvas. The last number is the nominal width used for pricing.
  const body = {
    tee:          [[250,175,500,745,42],[250,112,500,806,42]],
    oversayz:     [[204,185,592,735,42],[204,181,592,739,42]],
    women:        [[278,175,444,745,42],[278,115,444,800,42]],
    polo:         [[250,215,500,700,36],[250,157,500,755,36]],
    svitshot:     [[235,180,530,687,42],[235,144,530,723,42]],
    hudi:         [[302,212,396,646,35],[298,277,404,584,35]],
    'hoodie-wide':[[285,202,430,657,35],[284,277,432,581,35]],
    longsliv:     [[282,128,436,787,42],[282,100,436,812,42]],
    shopper:      [[275,435,450,447,27],[275,435,450,447,27]],
    vest:         [[284,175,428,380,32],[284,145,428,410,32]]
  }
  // Sleeves are photographed in profile. Coordinates refer to the unmirrored left sleeve,
  // with the origin at the upper left and the rotation around the centre of the print.
  const sleeves = {
    tee:          [[208,128,506,600,4]],
    oversayz:     [[335,285,399,460,-2]],
    women:        [[401,203,416,404,-2],[252,175,455,510,1]],
    polo:         [[315,205,444,508,1]],
    svitshot:     [[411,86,180,745,9],[401,83,184,741,8]],
    hudi:         [[420,168,173,653,8],[423,164,168,652,8]],
    'hoodie-wide':[[389,291,205,552,10],[384,291,207,552,10]],
    longsliv:     [[440,126,185,703,8],[437,120,182,710,8]]
  }
  function zone(d,id) {
    const k=kind(d)
    if(!arm(id)) return [...body[k][id==='back'?1:0],0]
    const [x,y,w,h,angle]=sleeves[k][Number(d.black)] || sleeves[k][0]
    return [id==='right'?1000-x-w:x,y,w,h,12,(id==='right'?-angle:angle)*Math.PI/180]
  }
  const rates=[[12.5,'А6',400],[18,'А5',500],[25,'А4',600],[36,'А3',700],[Infinity,'А2',1000]]
  function printCharge(d,id) {
    const z=d.zones[id], [,,w,h,cm]=zone(d,id)
    const imageWidth=z.src?z.w*Math.min(1,h*(z.ratio||1)/w):0
    const textWidth=z.text.trim()?Math.min(1,z.size*z.text.length*.61):0
    const span=Math.max(1,Math.round(Math.max(imageWidth,textWidth)*cm))
    const [,format,amount]=rates.find(([max])=>span<=max)
    return {label:sides[id]+' · '+format,amount,id,format}
  }
  function receipt(d) {
    const qty=quantity(d)
    const charges=[{label:d.product,amount:products[d.product].price},...printed(d).map(id=>printCharge(d,id))]
    const extras=Object.entries(services).filter(([key])=>d.services[key]).map(([, [label,amount]])=>({label,amount,once:true}))
    const sum=rows=>rows.reduce((n,row)=>n+row.amount,0)
    const unit=sum(charges), serviceFee=sum(extras)
    return {qty,unit,serviceFee,charges:charges.concat(extras),total:unit*qty+serviceFee}
  }
  function position(d,photo) {
    const {qty,unit,serviceFee,charges}=receipt(d)
    const printSide=printed(d).map(id=>{
      const z=d.zones[id]
      return printCharge(d,id).label+(z.text.trim()?' «'+z.text+'» ('+z.font+', '+z.color+')':'')
    }).join(', ')
    return {type:'mockup',name:'Макет: '+d.product,product:d.product,price:rub(unit),qty,photo,
      size:sizeText(d),garmentColorName:color(d),method:'DTF',printSide,comment:d.comment,
      charges,serviceFee,design:d}
  }
  window.studioPrint={products,services,sides,kind,arm,ids,has,printed,color,sizes,quantity,sizeText,
    rub,clamp,centerLayer,snapCoord,create,changeProduct,photo,zone,printCharge,receipt,position}
})()
