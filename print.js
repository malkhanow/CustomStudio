(() => {
  'use strict'
  const {products,services,sides,kind,ids,has,printed,color,sizes,sizeText,rub,clamp,
    centerLayer,snapCoord,create,changeProduct,zone,photo,receipt,position}=window.studioPrint
  const {fonts,localFonts,fontName,renderer,pointer}=window.studioRender
  const fileData=f=>new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result)
    reader.onerror=reject
    reader.readAsDataURL(f)
  })
  // Undo snapshots share immutable artwork strings, including multi-megabyte originals.
  function copyDesign(d){
    const zones=Object.fromEntries(Object.entries(d.zones).map(([id,z])=>[id,{...z}]))
    return {...d,zones,services:{...d.services},quantities:{...d.quantities}}
  }
  const copyDraft=draft=>({...draft,items:draft.items.map(copyDesign)})
  function restore(state){
    if(state.studioDraft?.items) return copyDraft(state.studioDraft)
    const d=structuredClone(state.studioDraft||create(state.cProduct||'Футболка стандарт'))
    if(!state.studioDraft){
      d.black=state.garmentColor?.toLowerCase()==='#1a1a1a'
      d.services={...state.designerServices}
      d.comment=state.cComment||''
      for(const [id,p,t] of [['front',state.design,state.textFront],['back',state.designBack,state.textBack]]){
        if(p?.src) Object.assign(d.zones[id],{src:p.src,name:'original.'+(p.src.split(';')[0].split('/')[1]||'png'),w:clamp(p.w/300,.1,1)})
        if(t?.content) Object.assign(d.zones[id],{text:t.content,color:t.color||'#151923'})
      }
    }
    const size=d.size||state.cSize
    d.quantities={[sizes(d).includes(size)?size:kind(d)==='shopper'?'':'M']:1}
    delete d.size
    return {active:0,items:[d]}
  }
  function node(tag,cls,text){
    const el=document.createElement(tag)
    if(cls)el.className=cls
    if(text!=null)el.textContent=text
    return el
  }
  function button(text,action,label){
    const b=node('button','',text)
    b.type='button';b.onclick=action
    if(label)b.setAttribute('aria-label',label)
    return b
  }
  const pressed=(el,on)=>el.setAttribute('aria-pressed',String(on))
  function download(name,url){
    const a=document.createElement('a')
    a.href=url;a.download=name;a.click()
  }

  window.mountPrint=(root,app)=>{
    const {state}=app, paint=renderer(),history=[]
    const editId=state.studioEdit?.id, editing=!!state.cart[editId]?.design
    let draft=editing?copyDraft(state.studioEdit.draft):restore(state)
    let d=draft.items[draft.active], side=draft.side||'front'
    // Browsing views should not rewrite a draft containing megabytes of artwork.
    const viewKey='studio-face-'+(editing?editId:'draft')
    try{side=sessionStorage.getItem(viewKey)||side}catch{}
    if(!ids(d).includes(side))side='front'
    function clearView(){
      try{sessionStorage.removeItem(viewKey)}catch{}
    }
    let loading=false,dead=false,epoch=0,gesture=null,focusOp=null,hits=[]
    const current=()=>d.zones[side]
    root.innerHTML=`
      <div class="printTitle">
        <h1>Конструктор</h1>
        <button id="undo" aria-label="Отменить действие" title="Отменить действие (Ctrl + Z)">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h10a6 6 0 0 1 0 12h-2M9 5l-5 5 5 5"/></svg><span>Отменить</span>
        </button>
        <button id="cancelEdit" hidden>Вернуться в корзину</button>
        <div class="batchActions">
          <button id="copyItem" title="Сделать копию изделия с этим макетом" aria-label="Сделать копию">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M5 16a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2"/></svg><span>Сделать копию</span>
          </button>
          <button id="newItem">＋ Добавить изделие</button>
        </div>
      </div>
      <div id="variants" role="group" aria-label="Изделия заказа" hidden></div>
      <div class="printLayout">
        <section class="canvasPanel" aria-label="Предпросмотр">
          <div id="faces" role="group" aria-label="Сторона изделия"></div>
          <div class="previewWindow"><div class="previewTrack">
            <canvas width="1000" height="1000" tabindex="0" aria-label="Перетащи принт мышью или пальцем"></canvas>
          </div></div>
          <div id="alignTools" hidden>
            <div class="alignTop">
              <div id="layers" role="group" aria-label="Что выровнять">
                <button type="button" data-layer="art">Принт</button>
                <button type="button" data-layer="text">Надпись</button>
              </div>
              <button id="magnet" type="button" aria-pressed="true" title="Притягивать к середине при перемещении">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 3h5v10a3 3 0 0 0 6 0V3h5v10a8 8 0 0 1-16 0zM4 8h5m6 0h5"/></svg>Магнит
              </button>
            </div>
            <div class="alignAxes" role="group" aria-label="Выровнять в области печати">
              <button type="button" data-axis="x" title="По центру ширины, высоту сохранить">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M2 12h6l-3-3m3 3-3 3m17-3h-6l3-3m-3 3 3 3"/></svg>По ширине</button>
              <button type="button" data-axis="both" title="В центр области печати">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/><circle cx="12" cy="12" r="1.5"/></svg>По центру</button>
              <button type="button" data-axis="y" title="По центру высоты, положение слева направо сохранить">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12h20M12 2v6l-3-3m3 3 3-3m-3 17v-6l-3 3m3-3 3 3"/></svg>По высоте</button>
            </div>
          </div>
          <div id="canvasNote" role="status"></div>
        </section>
        <div class="controls">
          <div class="garmentRow">
            <label for="garment">Изделие<select id="garment"></select></label>
            <div class="swatches" role="group" aria-label="Цвет изделия">
              <span>Цвет</span>
              <div><button id="white" aria-label="Белый" title="Белый"></button><button id="black" aria-label="Чёрный" title="Чёрный"></button></div>
            </div>
          </div>
          <details id="sizeGuide">
            <summary>Как выбрать размер</summary>
            <div class="guideTable"></div>
            <button type="button" class="textLink" id="askSize">Уточнить замеры в чате ↗</button>
          </details>
          <div id="sizing">
            <div class="sizeHead"><span id="sizeLabel">Размер</span><span>Количество</span></div>
            <div id="counts"></div>
            <label class="addSize">＋ Добавить размер<select id="addSize" aria-label="Добавить размер"></select></label>
          </div>
          <div class="artTools">
            <div class="toolHeader"><strong id="activeSide"></strong><button class="textLink danger" id="removePrint">Удалить принт</button></div>
            <label class="upload" id="dropzone" title="PNG, JPG, WebP или SVG до 20 МБ">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/></svg>
              <span id="uploadName">Загрузить принт</span>
              <small>или перетащи файл сюда</small>
              <input type="file" id="art" accept="image/png,image/jpeg,image/webp,image/svg+xml">
            </label>
            <label id="zoomWrap" class="rangeRow">Масштаб<input id="zoom" type="range" min="6" max="100"><output id="amount"></output></label>
            <div class="letter"><input type="text" id="letters" placeholder="Добавить надпись" maxlength="64" aria-label="Надпись"><input type="color" id="ink" aria-label="Цвет надписи"></div>
            <div id="letterTools"><select id="font" aria-label="Шрифт"></select><label class="rangeRow">Размер<input id="fontSize" type="range" min="4" max="42" aria-label="Кегль"></label></div>
          </div>
          <details id="designer"><summary>Пожелания и услуги дизайнера</summary>
            <textarea id="instructions" maxlength="1800" rows="2" placeholder="Что важно учесть при печати?"></textarea>
            <div id="options"></div><small>Услуги считаем один раз для этого макета.</small>
          </details>
          <button id="download"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v13m-5-5 5 5 5-5M3 16v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/></svg> Скачать макет</button>
          <small id="downloadNote" hidden></small>
        </div>
        <section class="receipt" id="receipt" aria-label="Расчёт стоимости">
          <div class="receiptTitle"><h2>Состав заказа</h2><span id="pieces"></span></div>
          <div id="breakdown"></div>
          <div class="grandTotal"><span>Итого</span><strong id="total" aria-live="polite"></strong></div>
          <p>Уточним стоимость перед оплатой.</p>
          <div class="checkoutActions"><button id="addCart">В корзину</button><button class="solid" id="buy">Заказать</button></div>
        </section>
      </div>
      <div id="editorAlert" role="alert" hidden></div>
      <div class="mobileTotal"><button id="seeReceipt">Состав заказа ↗<strong></strong></button><button id="quickCart" class="solid">В корзину</button></div>`
    const $=sel=>root.querySelector(sel),faces=$('#faces'),track=$('.previewTrack'),viewport=$('.previewWindow')
    let canvas=$('canvas'),swipe=null
    for(const [key,[label,amount]] of Object.entries(services)){
      const row=node('label'), box=node('input')
      box.type='checkbox';box.value=key
      box.onchange=()=>change(()=>{d.services[key]=box.checked})
      row.append(box,node('span','',label),'от '+rub(amount))
      $('#options').append(row)
    }
    for(const name of Object.keys(products))$('#garment').add(new Option(name,name))
    const faceOrder=Object.keys(sides),faceBounds={}
    function movePill(duration=340){
      faces.style.setProperty('--duration',duration+'ms')
      faces.classList.add('moving')
    }
    function chooseFace(id,preview){
      side=id
      movePill(preview?slideDuration(1-Math.abs(preview.shift)):340)
      tools(false,preview)
      try{sessionStorage.setItem(viewKey,side)}catch{}
    }
    for(const [id,name] of Object.entries(sides)){
      const b=button(name,()=>{
        if(loading||gesture||swipe)return
        if(side===id){
          if(!shown){notice();draw()}
          return
        }
        chooseFace(id)
      },name)
      b.dataset.face=id
      faces.append(b)
    }
    // Measure on layout changes only. During a drag, both edges follow the finger.
    function positionPill(id=side,fraction=0){
      const a=faceBounds[side],b=faceBounds[id]
      if(!a||!b)return
      faces.style.setProperty('--face-x',(a.x+(b.x-a.x)*fraction)+'px')
      faces.style.setProperty('--face-width',(a.width+(b.width-a.width)*fraction)+'px')
    }
    function alignFace(){
      const {left}=faces.getBoundingClientRect()
      const buttons=[...faces.children]
      const bounds=buttons.map(b=>b.getBoundingClientRect())
      buttons.forEach((b,i)=>{
        const x=bounds[i].left-left
        faceBounds[b.dataset.face]={x,width:bounds[i].width}
        b.style.setProperty('--button-x',x+'px')
      })
      positionPill()
    }
    const faceObserver=new ResizeObserver(()=>{
      if(swipe)cancelSwipe()
      faces.classList.remove('moving')
      alignFace()
    })
    for(const b of faces.children)faceObserver.observe(b)
    function fillFonts(){
      $('#font').replaceChildren(...Object.keys(fonts).map(name=>{
        const option=new Option(name,name)
        option.style.fontFamily='"'+name+'"'
        return option
      }))
    }
    fillFonts()
    localFonts().then(()=>{if(!dead){fillFonts();refresh()}})
    function notice(msg=''){
      $('#canvasNote').textContent=msg || (has(current())?'Перетащи принт или надпись внутри рамки':'')
    }
    function error(msg=''){
      $('#editorAlert').hidden=!msg
      $('#editorAlert').textContent=msg
    }
    function sync(){
      draft.side=side
      clearView()
      const copy=copyDraft(draft)
      app.setState(editing?{studioEdit:{id:editId,draft:copy}}:{studioDraft:copy})
    }
    function remember(){
      if(history.length>=20)history.shift()
      history.push({...copyDraft(draft),side})
      $('#undo').disabled=false
    }
    function change(fn){
      if(loading)return
      remember();fn();refresh();sync()
    }
    function select(index){
      draft.active=index
      d=draft.items[index]
      if(!ids(d).includes(side))side='front'
    }
    function undo(){
      if(loading||!history.length)return
      draft=history.pop();side=draft.side;select(draft.active)
      focusOp=null;refresh();revealVariant();sync()
    }
    function showStep(index){
      if(loading)return
      select(index);refresh();sync()
      if($('.printTitle').getBoundingClientRect().top<72) $('.printTitle').scrollIntoView({block:'start'})
      revealVariant()
    }
    function revealVariant(){
      const strip=$('#variants')
      if(strip.hidden)return
      const item=strip.children[draft.active]
      if(item.offsetLeft<strip.scrollLeft)strip.scrollLeft=item.offsetLeft
      else if(item.offsetLeft+item.offsetWidth>strip.scrollLeft+strip.clientWidth)
        strip.scrollLeft=item.offsetLeft+item.offsetWidth-strip.clientWidth
    }
    function removeItem(index){
      if(draft.items.length===1)return
      change(()=>{
        draft.items.splice(index,1)
        const next=index<draft.active?draft.active-1:draft.active
        select(Math.min(next,draft.items.length-1))
      })
      revealVariant()
    }
    function variants(){
      const strip=$('#variants'), single=draft.items.length===1
      strip.hidden=single
      $('#downloadNote').hidden=single
      $('#downloadNote').textContent='Изделие №'+(draft.active+1)+' · все стороны в одном PNG'
      if(single){strip.replaceChildren();return}
      strip.replaceChildren(...draft.items.map((it,index)=>{
        const card=node('div','variantCard')
        const b=button('',()=>showStep(index))
        const thumb=node('img'),src=photo(it,'front')
        thumb.alt='';thumb.src=window.studioThumbs?.[src]||src
        const label=node('span','', (index+1)+'. '+it.product)
        label.append(node('small','',color(it)+' · '+sizeText(it)))
        b.className='variantSelect'
        b.append(thumb,label)
        pressed(b,index===draft.active)
        const remove=button('×',()=>removeItem(index),'Удалить изделие №'+(index+1)+' — '+it.product)
        remove.className='removeItem';remove.title='Удалить это изделие'
        card.append(b,remove)
        return card
      }))
    }
    function add(copy){
      change(()=>{
        draft.items.push(copy?copyDesign(d):create())
        select(draft.items.length-1)
        if(!copy)side='front'
      })
      revealVariant()
      $('#garment').focus({preventScroll:true})
    }
    $('#newItem').onclick=()=>add(false)
    $('#copyItem').onclick=()=>add(true)
    $('#garment').onchange=e=>change(()=>{
      changeProduct(d,e.target.value)
      if(!ids(d).includes(side))side='front'
      resetInk()
    })
    function resetInk(){
      for(const z of Object.values(d.zones)){
        if(!z.customInk&&['#151923','#ffffff'].includes(z.color))z.color=d.black?'#ffffff':'#151923'
      }
    }
    for(const key of ['white','black'])$('#'+key).onclick=()=>{
      if(loading||gesture||swipe||d.black===(key==='black'))return
      remember()
      d.black=key==='black'
      resetInk()
      updateColor();variants();tools();sync()
    }
    function updateColor(){
      for(const key of ['white','black'])pressed($('#'+key),(key==='black')===d.black)
    }
    $('#addSize').onchange=e=>{
      const size=e.target.value
      if(size&&!d.quantities[size])change(()=>{d.quantities[size]=1})
    }
    $('#askSize').onclick=()=>window.dispatchEvent(new CustomEvent('studio-size-help',{detail:d.product}))
    function guide(){
      const container=$('.guideTable'), config=window.studioSizeCharts?.[kind(d)]
      $('#sizeGuide').hidden=kind(d)==='shopper'
      if(container.dataset.product===d.product)return
      container.dataset.product=d.product
      container.replaceChildren(node('strong','',d.product))
      if(config?.image){
        const image=node('img');image.alt='Размеры модели «'+d.product+'»'
        image.src=config.image
        container.append(image)
      }else if(config?.columns?.length&&config.rows?.length){
        const table=node('table')
        for(const [i,row] of [config.columns,...config.rows].entries()){
          const tr=table.insertRow()
          for(const cell of row)tr.append(node(i?'td':'th','',String(cell)))
        }
        container.append(table)
      }else{
        container.append(node('p','','Доступные размеры — '+sizes(d).join(', ')+'.'))
        container.append(node('p','','Разложите похожую вещь ровно. Измерьте ширину между подмышками и длину от плеча до низа. Пришлите эти два замера в сантиметрах, и мы поможем выбрать размер.'))
      }
      if(config?.note)container.append(node('p','',config.note))
    }
    function sizing(){
      guide()
      const counts=d.quantities, list=sizes(d), chosen=Object.keys(counts)
      const available=list.filter(s=>!counts[s])
      const multi=chosen.length>1
      $('#sizing').classList.toggle('manySizes',multi)
      $('#sizeLabel').textContent=list.length===1?'':'Размер'
      $('.addSize').hidden=!available.length
      const placeholder=new Option('Добавить размер','',true,true)
      placeholder.disabled=true
      $('#addSize').replaceChildren(placeholder,...available.map(s=>new Option(s,s)))
      $('#counts').replaceChildren(...chosen.map((s,i)=>{
        const label=s||'Шоппер'
        const row=node('div','sizeCount'), stepper=node('div','stepper')
        if(s){
          const select=node('select')
          select.setAttribute('aria-label','Размер '+(i+1))
          for(const size of list){
            if(size===s||!counts[size])select.add(new Option(size,size,false,size===s))
          }
          select.disabled=available.length===0
          select.onchange=()=>{
            const next=select.value
            if(s===next||!available.includes(next))return
            change(()=>{
              // Keep the row in place, including its quantity.
              d.quantities=Object.fromEntries(chosen.map(k=>[k===s?next:k,counts[k]]))
            })
          }
          row.append(select)
        }else row.append(node('span','universal','Без размера'))
        const input=node('input')
        input.type='number';input.inputMode='numeric';input.min='1';input.max='9999'
        input.setAttribute('aria-label','Количество '+label)
        input.onfocus=()=>input.select()
        input.onkeydown=e=>{if(e.key==='Enter')input.blur()}
        function limits(){
          dec.disabled=counts[s]===1
          inc.disabled=counts[s]===9999
        }
        function adjust(delta){
          const next=counts[s]+delta
          if(next<1||next>9999||loading)return
          remember()
          counts[s]=next;input.value=next
          limits();variants();breakdown();sync()
        }
        const dec=button('−',()=>adjust(-1),'Уменьшить '+label)
        const inc=button('+',()=>adjust(1),'Увеличить '+label)
        input.value=counts[s]
        limits()
        input.oninput=()=>{
          const n=Number(input.value)
          if(!Number.isInteger(n)||n<1||n>9999||n===counts[s])return
          if(focusOp!=='qty'){remember();focusOp='qty'}
          counts[s]=n
          limits();variants();breakdown()
        }
        input.onblur=()=>{
          input.value=counts[s]
          if(focusOp==='qty'){focusOp=null;sync()}
        }
        stepper.append(dec,input,inc)
        row.append(stepper)
        if(multi){
          const remove=button('×',()=>change(()=>{delete counts[s]}),'Удалить размер '+s)
          remove.className='removeSize'
          remove.title='Убрать размер '+s
          row.append(remove)
        }
        return row
      }))
    }
    let activeTicket=-1
    function breakdown(){
      let total=0,pieces=0,estimate=false
      const multi=draft.items.length>1
      $('#breakdown').replaceChildren(...draft.items.map((it,index)=>{
        const bill=receipt(it), block=node('div','ticket')
        const selected=index===draft.active
        const title=multi?button((index+1)+'. '+it.product,()=>showStep(index)):node('strong','',it.product)
        title.className='ticketName'
        const head=node('div','charge ticketHead')
        const meta=node('div','ticketMeta',color(it)+' · '+sizeText(it))
        const cost=(bill.serviceFee?'от ':'')+rub(bill.total)
        const [base,...extras]=bill.charges
        if(multi&&selected)block.classList.add('selected')
        head.append(title,node('b','',multi?cost:rub(base.amount*bill.qty)))
        block.append(head,meta)
        if(selected){
          const itemizeBase=multi&&extras.length>0
          if(!itemizeBase&&bill.qty>1)meta.append(' · по '+rub(base.amount))
          for(const row of itemizeBase?bill.charges:extras){
            const line=node('div','charge')
            const label=node('span','',row.id?'Печать · '+row.label:row.once?row.label:'Изделие')
            if(!row.once&&bill.qty>1)label.append(node('small','',rub(row.amount)+' × '+bill.qty))
            line.append(label,node('b','',(row.once?'от ':'')+rub(row.amount*(row.once?1:bill.qty))))
            block.append(line)
          }
        }
        total+=bill.total;pieces+=bill.qty;estimate||=!!bill.serviceFee
        return block
      }))
      $('#pieces').textContent=pieces+' шт.'
      $('#total').textContent=$('#seeReceipt strong').textContent=(estimate?'от ':'')+rub(total)
      const list=$('#breakdown')
      if(activeTicket!==draft.active&&list.scrollHeight>list.clientHeight){
        list.scrollTop=list.children[draft.active].offsetTop
      }
      activeTicket=draft.active
    }
    const reduced=matchMedia('(prefers-reduced-motion: reduce)')
    let shown=null,slide=null,from=0
    const slideDuration=distance=>340*Math.min(1,Math.sqrt(Math.abs(distance)))
    // Keep the new view at slot zero. Rebase an interrupted slide at its
    // current screen position, so a second tap can also reverse the motion.
    function moveTrack(direction,shift){
      const progress=slide?.effect.getComputedTiming().progress??1
      from=direction+(shift??from*(1-progress))
      slide?.cancel()
      track.style.transform=''
      for(const layer of [...track.children]){
        if(layer===canvas)continue
        const slot=Number(layer.dataset.slot||0)-direction
        // Include intermediate views even if they are still off-screen.
        if(slot*from>=0||Math.abs(slot)>Math.ceil(Math.abs(from)))layer.remove()
        else{
          layer.dataset.slot=slot
          layer.style.left=slot*100+'%'
        }
      }
      slide=track.animate([
        {transform:'translate3d('+from*100+'%,0,0)'},
        {transform:'translate3d(0,0,0)'}
      ],{duration:slideDuration(from),easing:'cubic-bezier(.32,.12,.23,1)'})
      slide.onfinish=event=>{
        if(slide!==event.target)return
        slide=null
        for(const layer of [...track.children])if(layer.dataset.slot)layer.remove()
      }
    }
    function present(next,shift){
      const old=canvas
      canvas=next
      old.tabIndex=-1
      old.setAttribute('aria-hidden','true')
      track.append(next)
      if(reduced.matches||!track.animate){
        slide?.cancel()
        slide=null
        track.replaceChildren(next)
      }else if(shown.side!==side){
        moveTrack(Math.sign(faceOrder.indexOf(side)-faceOrder.indexOf(shown.side)),shift)
      }else{
        next.animate([{opacity:0},{opacity:1}],{duration:200,easing:'ease-in-out'}).onfinish=()=>old.remove()
      }
    }
    let layerChoice='art',magnet=true,guideTimer
    function updateLayers(){
      const z=current()
      $('#alignTools').hidden=!has(z)
      if(!z.src)layerChoice='text'
      else if(!z.text.trim())layerChoice='art'
      for(const b of root.querySelectorAll('[data-layer]')){
        b.hidden=b.dataset.layer==='art'?!z.src:!z.text.trim()
        pressed(b,layerChoice===b.dataset.layer)
      }
    }
    $('#alignTools').onclick=e=>{
      const b=e.target.closest('button')
      if(!b||loading||gesture)return
      if(b.id==='magnet'){
        magnet=!magnet;pressed(b,magnet)
        notice(magnet?'Магнит включён. Подведи к середине рамки.':'Магнит выключен. Перемещай свободно.')
        return
      }
      if(b.dataset.layer){layerChoice=b.dataset.layer;updateLayers();return}
      const axis=b.dataset.axis
      if(!axis)return
      const z=current(),next={...z}
      if(centerLayer(next,layerChoice,axis)){
        remember()
        Object.assign(z,next)
        sync()
      }
      draw(null,{x:axis!=='y',y:axis!=='x'})
      notice((layerChoice==='art'?'Принт':'Надпись')+' по центру '+(axis==='x'?'ширины':axis==='y'?'высоты':'области печати'))
      guideTimer=setTimeout(()=>{if(!dead&&!gesture){draw();notice()}},1100)
    }
    function draw(preview,guides){
      clearTimeout(guideTimer)
      if(swipe)cancelSwipe()
      const seq=++epoch
      if(preview){
        const {layer,boxes,shift}=preview
        layer.removeAttribute('aria-hidden')
        layer.tabIndex=0
        layer.style.left=''
        delete layer.dataset.slot
        present(layer,shift)
        shown={side,black:d.black,product:d.product}
        hits=boxes
        return
      }
      const visible=()=>!dead&&seq===epoch
      const changing=shown&&(shown.side!==side||shown.black!==d.black||shown.product!==d.product)
      const next=changing?canvas.cloneNode(false):canvas
      if(changing)hits=[]
      paint.render(d,side,next.getContext('2d'),visible,guides).then(boxes=>{
        if(!visible())return
        if(changing)present(next)
        shown={side,black:d.black,product:d.product}
        hits=boxes
      }).catch(()=>{
        if(!visible())return
        shown=null
        canvas.getContext('2d').clearRect(0,0,1000,1000)
        notice('Не удалось загрузить изображение. Проверь файл и соединение.')
      })
    }
    function tools(reprice=true,preview){
      const z=current()
      const available=ids(d)
      const realign=faces.querySelector('[aria-pressed=true]')?.dataset.face!==side
      const resized=faces.querySelectorAll('button:not([hidden])').length!==available.length
      for(const b of faces.children){
        const id=b.dataset.face
        b.hidden=!available.includes(id)
        pressed(b,side===id)
        b.classList.toggle('marked',has(d.zones[id]))
      }
      if(resized||!faceBounds[side])alignFace()
      else if(realign)positionPill()
      $('#activeSide').textContent={front:'Принт спереди',back:'Принт на спине',left:'Принт на левом рукаве',right:'Принт на правом рукаве'}[side]
      updateLayers()
      $('#removePrint').hidden=!z.src
      $('#uploadName').textContent=z.src?'Заменить · '+z.name:'Загрузить принт'
      $('#zoomWrap').hidden=!z.src;$('#zoom').value=Math.round(z.w*100)
      $('#amount').textContent=$('#zoom').value+'%'
      $('#letters').value=z.text;$('#letterTools').hidden=!z.text;$('#ink').value=z.color
      $('#ink').hidden=!z.text
      $('#font').value=fontName(z.font);$('#font').style.fontFamily='"'+fontName(z.font)+'"'
      $('#fontSize').value=Math.round(z.size*100)
      error();notice();draw(preview)
      if(reprice)breakdown()
    }
    function refresh(){
      if(dead)return
      $('#garment').value=d.product
      $('.swatches').hidden=kind(d)==='vest'
      updateColor()
      $('#instructions').value=d.comment
      for(const el of root.querySelectorAll('#options input'))el.checked=d.services[el.value]||false
      $('#undo').disabled=!history.length||loading
      variants();sizing();tools()
      paint.warm(d,side)
    }
    $('#removePrint').onclick=()=>change(()=>{
      const z=current()
      delete z.src;delete z.name;delete z.ratio
      if(!z.textMoved)z.ty=.35
    })
    for(const [key,field] of Object.entries({zoom:'w',ink:'color',letters:'text',fontSize:'size',instructions:'comment',font:'font'})){
      const el=$('#'+key)
      el.oninput=()=>{
        if(loading)return
        if(focusOp!==key){remember();focusOp=key}
        if(key==='letters'&&!current().text&&!current().textMoved)current().ty=current().src ? .82 : .35
        if(key==='instructions')d.comment=el.value
        else current()[field]=el.type==='range'?Number(el.value)/100:el.value
        if(key==='ink')current().customInk=true
        if(['letters','fontSize','ink','font'].includes(key))layerChoice='text'
        if(key==='zoom')layerChoice='art'
        tools()
      }
      el.onchange=el.onblur=()=>{if(focusOp){focusOp=null;sync()}}
    }
    $('#undo').onclick=undo
    const onKey=e=>{
      if(e.target.id!=='studio-chat'&&(e.ctrlKey||e.metaKey)&&e.code==='KeyZ'&&!e.target.matches('input,textarea')){e.preventDefault();undo()}
    }
    window.addEventListener('keydown',onKey)
    function lock(on){
      if(on&&swipe)cancelSwipe()
      loading=on
      root.setAttribute('aria-busy',String(on))
      for(const el of root.querySelectorAll('.controls,.receipt,.printTitle,#variants,.mobileTotal,#alignTools'))el.inert=on
    }
    async function upload(f){
      if(!f||loading)return
      if(!/^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type)||f.size>20*1024**2)return error('Выбери PNG, JPG, WebP или SVG до 20 МБ.')
      lock(true);error();notice('Загружаем…')
      try{
        const src=await fileData(f),img=await paint.image(src)
        if(dead)return
        remember()
        if(!current().textMoved)current().ty=.82
        layerChoice='art'
        Object.assign(current(),{src,name:f.name.slice(-195),x:.5,y:.41,w:.58,ratio:img.naturalWidth/img.naturalHeight})
        sync();lock(false);refresh()
      }catch{error('Не удалось открыть файл. Попробуй другое изображение.');notice()}
      finally{lock(false)}
    }
    $('#art').onchange=e=>{upload(e.target.files[0]);e.target.value=''}
    root.ondragover=e=>{
      if(!e.dataTransfer.types.includes('Files'))return
      e.preventDefault()
      e.dataTransfer.dropEffect='copy'
      root.classList.add('dragOver')
    }
    root.ondragleave=e=>{if(!root.contains(e.relatedTarget))root.classList.remove('dragOver')}
    root.ondrop=e=>{
      e.preventDefault();root.classList.remove('dragOver')
      if(e.dataTransfer.files.length>1)return error('Перенеси один файл для выбранной стороны.')
      upload(e.dataTransfer.files[0])
    }
    // The neighbouring view is drawn once. Until release, the selected side,
    // controls, hit boxes and saved draft still belong to the current view.
    function cancelSwipe(){
      swipe.preview?.layer.remove()
      swipe=null
      track.style.transform=''
      positionPill()
    }
    function followFinger(s){
      const {preview,dx,width}=s
      if(preview?.boxes){
        preview.shift=clamp(dx/width,-1,1)
        positionPill(preview.id,Math.abs(preview.shift))
      }
      // Gently resist at either end and while the adjacent photo is loading.
      s.shift=preview?.shift??clamp(dx*.14,-24,24)/width
      track.style.transform='translate3d('+s.shift*100+'%,0,0)'
    }
    function dragSide(e){
      const s=swipe,dx=e.clientX-s.x,dy=e.clientY-s.y
      if(!s.horizontal){
        if(Math.max(Math.abs(dx),Math.abs(dy))<8)return
        if(Math.abs(dx)<Math.abs(dy)*1.2){swipe=null;return}
        s.horizontal=true
      }
      const direction=-Math.sign(dx)
      s.dx=dx
      s.target=direction?s.views[s.views.indexOf(side)+direction]:null
      if(reduced.matches||!track.animate||slide||shown?.side!==side)return
      faces.classList.remove('moving')
      if(s.preview?.id!==s.target){
        s.preview?.layer.remove()
        s.preview=null
        positionPill()
        if(s.target){
          const layer=canvas.cloneNode(false)
          layer.tabIndex=-1
          layer.setAttribute('aria-hidden','true')
          layer.dataset.slot=direction
          layer.style.left=direction*100+'%'
          const preview=s.preview={id:s.target,layer}
          const valid=()=>!dead&&swipe===s&&s.preview===preview
          paint.render(d,s.target,layer.getContext('2d'),valid).then(boxes=>{
            if(!valid())return
            preview.boxes=boxes
            track.append(layer)
            followFinger(s)
          }).catch(()=>{ /* A committed swipe retries through the normal draw path. */ })
        }
      }
      followFinger(s)
    }
    function finishSwipe(e){
      const s=swipe
      swipe=null
      const distance=Math.abs(s.dx)
      const flick=distance>=30&&e.timeStamp-s.start<230
      const commit=e.type==='pointerup'&&s.target&&(distance>=Math.min(72,s.width*.2)||flick)
      track.style.transform=''
      if(commit){
        if(!s.preview?.boxes)s.preview?.layer.remove()
        chooseFace(s.target,s.preview?.boxes?s.preview:null)
      }else if(s.shift){
        movePill(slideDuration(s.shift))
        positionPill()
        moveTrack(0,s.shift)
      }else{
        s.preview?.layer.remove()
        positionPill()
      }
    }
    const touches=new Map()
    const gap=()=>{const [a,b]=[...touches.values()];return Math.hypot(a[0]-b[0],a[1]-b[1])}
    const hitAt=([px,py])=>hits.find(({b:[x,y,w,h]})=>px>=x-18&&px<=x+w+18&&py>=y-18&&py<=y+h+18)
    // Keep native vertical scrolling on the garment. Only artwork drags and
    // two-finger print resizing need to take over the browser's touch gesture.
    viewport.addEventListener('touchstart',e=>{
      if(!loading&&e.cancelable&&(gesture||e.touches.length>1&&current().src))e.preventDefault()
    },{passive:false})
    // Stop a horizontal fling from consuming the next tap on a side button.
    viewport.addEventListener('touchmove',e=>{
      if(swipe?.horizontal&&e.cancelable)e.preventDefault()
    },{passive:false})
    viewport.onpointerdown=e=>{
      const touch=e.pointerType==='touch'
      if(loading||(!touch&&e.target!==canvas))return
      if(swipe)cancelSwipe()
      touches.set(e.pointerId,[e.clientX,e.clientY])
      viewport.setPointerCapture(e.pointerId)
      if(touches.size>1){
        if(touches.size!==2||!current().src||!hits.length)return
        if(!gesture?.moved)remember()
        gesture={w:current().w,dist:Math.max(1,gap())}
        return
      }
      const p=hits.length&&e.target===canvas&&pointer(d,side,canvas,e)
      const hit=p&&hitAt(p)
      if(!hit){
        if(touch&&e.isPrimary)swipe={x:e.clientX,y:e.clientY,start:e.timeStamp,width:viewport.clientWidth,views:ids(d),dx:0}
        return
      }
      layerChoice=hit.kind;updateLayers()
      const [x,y,w,h]=hit.b
      gesture={layer:hit.kind,dx:p[0]-x-w/2,dy:p[1]-y-h/2,w,h}
    }
    viewport.onpointermove=e=>{
      if(!touches.has(e.pointerId)||loading)return
      touches.set(e.pointerId,[e.clientX,e.clientY])
      if(swipe){dragSide(e);return}
      if(!gesture)return
      const z=current(),g=gesture
      if(g.dist&&touches.size===2){
        z.w=clamp(g.w*gap()/g.dist,.06,1)
        tools()
      }else if(g.layer){
        const p=pointer(d,side,canvas,e),[,,w,h]=zone(d,side)
        const scale=canvas.getBoundingClientRect().width/1000
        const radius=magnet&&!e.altKey?(e.pointerType==='touch'?7:5):0
        const x=snapCoord(p[0]-g.dx,g.w,w,scale,radius)
        const y=snapCoord(p[1]-g.dy,g.h,h,scale,radius)
        const kx=g.layer==='art'?'x':'tx',ky=g.layer==='art'?'y':'ty'
        if(x===z[kx]&&y===z[ky])return
        if(!g.moved){remember();g.moved=true}
        if(g.layer==='text')z.textMoved=true
        z[kx]=x;z[ky]=y
        draw(null,radius?{x:x===.5,y:y===.5}:null)
      }
    }
    viewport.onpointerup=viewport.onpointercancel=viewport.onlostpointercapture=e=>{
      if(!touches.delete(e.pointerId))return
      if(swipe)finishSwipe(e)
      if(gesture){
        const moved=gesture.moved||gesture.dist
        gesture=null
        if(moved){sync();draw();notice()}
      }
    }
    async function exportArt(action){
      if(loading)return
      const save=action==='save'
      if(!save){
        const invalid=draft.items.findIndex(it=>!printed(it).length&&!receipt(it).serviceFee)
        if(invalid!==-1){
          showStep(invalid)
          return error('Изделие №'+(invalid+1)+'. Добавь принт, надпись или выбери услуги дизайнера.')
        }
        const hidden=draft.items.findIndex(it=>!ids(it).includes('left')&&(has(it.zones.left)||has(it.zones.right)))
        if(hidden!==-1&&!confirm('У изделия №'+(hidden+1)+' нет рукавов. Продолжить без принтов на рукавах?'))return
      }
      lock(true);error();notice('Готовим макет…')
      try{
        if(save){
          const src=await paint.sheet(d,side)
          if(!dead)download('Custom Studio — '+d.product+' — '+color(d)+' — '+(draft.active+1)+'.png',src)
          return
        }
        const items=[]
        for(const [i,it] of draft.items.entries()){
          notice('Готовим макет '+(i+1)+' из '+draft.items.length+'…')
          const preview=await paint.sheet(it)
          if(dead)return
          items.push(position(copyDesign(it),preview))
        }
        const direct=action==='buy'&&!editing&&!Object.keys(app.state.cart).length
        const update={formSubmitted:false,submitError:'',orderMockupDataUrl:null,orderSnapshot:null}
        if(direct){
          update.orderSource='constructor'
          update.orderSnapshot={items}
          update.studioDraft={...copyDraft(draft),side}
        }else{
          const cart={...app.state.cart}
          items.forEach((item,i)=>{cart[editing&&i===0?editId:'mockup-'+crypto.randomUUID()]=item})
          update.cart=cart
          update.orderSource='cart'
          if(editing)update.studioEdit=null
          else update.studioDraft={items:[create()],active:0}
        }
        window.checkout.checkSize(direct?items:Object.values(update.cart))
        clearView()
        app.setState(update,()=>app.setPage(action==='cart'?'cart':'order'))
      }catch(e){
        error(e.name==='RangeError'?e.message:'Не удалось собрать макет. Проверь изображения и попробуй снова.')
      }finally{lock(false);notice()}
    }
    if(editing){
      $('#cancelEdit').hidden=false
      $('#cancelEdit').onclick=()=>{clearView();app.setState({studioEdit:null},()=>app.setPage('cart'))}
      $('#addCart').textContent=$('#quickCart').textContent='Сохранить'
      $('#buy').hidden=true
      $('.batchActions').hidden=true
    }else if(Object.keys(state.cart).length){
      $('#buy').textContent='Оформить всё'
      $('.receipt p').textContent='Сумма за изделия в конструкторе. При оформлении добавим также товары из корзины.'
    }
    $('#download').onclick=()=>exportArt('save')
    $('#addCart').onclick=$('#quickCart').onclick=()=>exportArt('cart')
    $('#buy').onclick=()=>exportArt('buy')
    $('#seeReceipt').onclick=()=>$('#receipt').scrollIntoView({block:'start'})
    const observer=new IntersectionObserver(([entry])=>{$('.mobileTotal').hidden=entry.isIntersecting})
    observer.observe($('.checkoutActions'))
    refresh()
    return ()=>{
      dead=true;clearTimeout(guideTimer);observer.disconnect();faceObserver.disconnect();paint.dispose()
      slide?.cancel()
      window.removeEventListener('keydown',onKey)
      root.ondrop=root.ondragover=root.ondragleave=null
    }
  }
})()
