(() => {
  'use strict'
  const host = document.createElement('div')
  host.id = 'studio-chat'
  host.className = 'ym-hide-content'
  document.body.append(host)
  const root = host.attachShadow({mode:'open'})
  root.innerHTML = `
    <style>
      :host{position:fixed;right:22px;bottom:22px;z-index:96;font:15px/1.45 Manrope,Arial,sans-serif;color:#131d2e}
      *{box-sizing:border-box} [hidden]{display:none!important}
      button,textarea,input{font:inherit;color:inherit}
      button{cursor:pointer;border:none;background:transparent;padding:0;font-weight:750}
      button:disabled{opacity:.6;cursor:wait}
      button:focus-visible,textarea:focus,input:focus{outline:3px solid #769bff;outline-offset:2px}
      :host{--size:68px;--right:max(24px,env(safe-area-inset-right));--bottom:calc(24px + env(safe-area-inset-bottom));right:var(--right);bottom:var(--bottom)}
      #open,#dismiss{display:grid;place-items:center;position:relative;width:var(--size);height:var(--size);border-radius:50%;background:#164fba;color:white;box-shadow:0 6px 21px #082e7740,0 0 0 6px #236ad518;transition:transform .2s,background .2s}
      #open{isolation:isolate;background:linear-gradient(125deg,#0864ed,#5440d7 45%,#862ce0 65%,#235aff);background-size:230% 160%;box-shadow:0 6px 26px #4938e542,0 0 0 5px #504ae416}
      #open:before,#open b{content:'';position:absolute;inset:-1px;border-radius:50%;background:conic-gradient(#4bd7ff,#295dff,#bc56ff,#5240ff,#4bd7ff);opacity:0;pointer-events:none;z-index:-1}
      #open:before{mask:radial-gradient(closest-side,transparent 83%,black 86%);-webkit-mask:radial-gradient(closest-side,transparent 83%,black 86%)}
      #open b{filter:blur(6px)}
      #open:after{content:'Написать нам';position:absolute;right:calc(100% + 13px);padding:9px 14px;white-space:nowrap;background:#131d2e;border-radius:14px;color:#fff;font-size:13px;opacity:0;transform:translateX(6px);transition:.2s;pointer-events:none}
      #open[data-new]:after{content:'Новый ответ';opacity:1;transform:none}
      #open[data-new] i{position:absolute;right:0;top:0;width:17px;height:17px;background:#ffdb46;border:2px solid white;border-radius:50%}
      #open[aria-expanded=true]{visibility:hidden}
      @media(hover:hover){
        #open:hover,#dismiss:hover{transform:translateY(-2px);background:#123d95}
        #open:hover:after,#open:focus-visible:after{opacity:1;transform:none}
        #channels :is(a,button):hover .name{color:#144db7;background:#f0f7ff}
        #channels :is(a,button):hover .symbol{transform:scale(1.09)}
      }
      @keyframes halo{0%{opacity:.8;transform:scale(.97) rotate(0)}85%,100%{opacity:0;transform:scale(1.48) rotate(150deg)}}
      @keyframes glow{0%,100%{opacity:.18;transform:scale(1)}50%{opacity:.48;transform:scale(1.18)}}
      @keyframes shift{to{background-position:100% 80%}}
      @keyframes rise{from{opacity:0;transform:translateY(14px) scale(.93)}to{opacity:1;transform:none}}
      @keyframes shrink{from{opacity:1;transform:none}to{opacity:0;transform:translateY(14px) scale(.93)}}
      @keyframes dim{from{opacity:1}to{opacity:0}}
      @keyframes fade{from{opacity:0}to{opacity:1}}
      dialog{transform-origin:bottom right}
      dialog[open]{animation:rise .23s cubic-bezier(.16,.8,.25,1) both}
      dialog[open]::backdrop{animation:fade .2s ease both}
      dialog[open][data-closing]{pointer-events:none;animation:shrink .17s ease both}
      dialog[open][data-closing]::backdrop{animation:dim .17s ease both}
      @media(prefers-reduced-motion:reduce){dialog[open],dialog[open]::backdrop{animation:none}}
      @keyframes reveal{from{opacity:0;transform:translateY(12px)}}
      @media(prefers-reduced-motion:no-preference){
        #open{animation:shift 3.2s ease-in-out infinite alternate}
        #open:before{animation:halo 1.95s ease-out infinite}
        #open b{animation:glow 1.95s ease-in-out infinite}
        #channels[open]>*{animation:reveal .2s ease-out backwards}
        #channels[open]>:nth-child(2){animation-delay:30ms}
        #channels[open]>:nth-child(3){animation-delay:55ms}
        #channels[open]>:nth-child(4){animation-delay:80ms}
        #channels[open]>:nth-child(5){animation-delay:105ms}
      }
      #channels{position:fixed;inset:auto var(--right) var(--bottom) auto;padding:10px;margin:0 -10px -10px 0;background:transparent;box-shadow:none;width:max-content;max-width:95vw;max-height:calc(100dvh - var(--bottom));scrollbar-width:thin;overscroll-behavior:contain}
      #channels[open]{display:flex;flex-direction:column;align-items:end;gap:11px}
      #channels::backdrop{background:#0b152961;backdrop-filter:blur(3px)}
      #channels :is(a,button:not(#dismiss)){min-height:48px;display:flex;align-items:center;justify-content:end;gap:12px;padding-right:calc((var(--size) - 48px)/2);text-decoration:none;font-weight:750;border-radius:28px;color:#152239;flex-shrink:0}
      #channels a:focus-visible{outline:3px solid white;outline-offset:3px}
      .name{font-size:14px;background:white;box-shadow:0 5px 16px #0f24451c;border-radius:13px;padding:8px 14px}
      .symbol{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;color:#fff;background:var(--tone);font:bold 17px Arial;box-shadow:0 3px 14px #0b152932;transition:transform .18s ease}
      #channels #dismiss{color:#162138;background:white;box-shadow:0 5px 20px #0f244530;margin-top:3px;flex-shrink:0}
      #write .name{background:#ffdf57}
      #open[data-new]~#channels #write .name:after{content:' • Новый ответ'}
      @media(max-height:540px){#channels[open]{gap:5px}:host{--bottom:12px!important}}
      dialog{color:inherit;border:0;border-radius:22px;margin:auto 22px 22px auto;padding:0;width:min(385px,95vw);max-width:100%;max-height:calc(100dvh - 44px);box-shadow:0 15px 70px #11224544}
      dialog::backdrop{background:#121f391c}
      form{display:flex;flex-direction:column;max-height:calc(100dvh - 44px)}
      header{background:linear-gradient(110deg,#124dc1,#6039d8);color:white;display:flex;align-items:center;justify-content:space-between;padding:15px 18px;font-size:16px}
      header small{font-weight:500;display:block;font-size:12px;opacity:.9}
      #close{width:36px;height:36px;font-size:26px}
      section{padding:16px;overflow:auto;overscroll-behavior:contain}
      #intro{font-size:14px}#intro>p{margin:0 0 12px}
      input:not([type=checkbox]),textarea{width:100%;font-size:16px;background:white;border:1px solid #ccd6e5;border-radius:12px;padding:10px 12px}
      #intro input{margin-bottom:10px}
      label{font-size:12px;display:flex;align-items:start;gap:7px;color:#455777}
      input[type=checkbox]{width:17px;height:17px;flex-shrink:0;margin:1px 0}
      #history{background:#f2f5fc;height:min(355px,46dvh);min-height:84px}
      article{background:#fff;margin:0 auto 9px 0;width:fit-content;max-width:88%;border-radius:16px 16px 16px 4px;padding:10px 13px;overflow-wrap:anywhere;white-space:pre-wrap}
      article.mine{background:#174ea6;color:white;margin-left:auto;margin-right:0;border-radius:16px 16px 4px 16px}
      .media{display:grid;gap:4px;margin-top:6px;max-width:100%;min-width:0}
      .media:first-child{margin-top:0}
      .media .view,.media video{width:205px;max-width:100%;height:145px;background:#8195b820;border-radius:10px;overflow:hidden;font-size:12px}
      .view img{width:100%;height:100%;object-fit:contain;display:block;cursor:zoom-in}
      .save{display:flex;align-items:center;text-align:left;gap:6px;padding:7px 8px;min-width:0;border-radius:9px;background:#2253b511;color:#154cb3;font-size:12px}
      .mine .save{color:white;background:#ffffff20}
      .save span{flex:1;overflow-wrap:anywhere;white-space:normal}
      .save svg{flex-shrink:0}
      #viewer{margin:auto;padding:10px;background:#101932;color:white;width:fit-content;max-width:96vw;max-height:96dvh}
      #viewer::backdrop{background:#06102dc9}
      #viewer img{display:block;max-width:90vw;max-height:78dvh;object-fit:contain;margin:auto}
      #viewer div{display:flex;justify-content:space-between;align-items:center;gap:12px}
      #viewer button,#viewer a{padding:9px 12px;color:white;font-size:14px}
      time{font-size:11px;opacity:.78;display:block;margin-top:3px;text-align:right}
      footer{padding:12px 16px max(16px,env(safe-area-inset-bottom))}
      #tools{display:flex;align-items:center;gap:4px}
      #tools button,#emoji button{display:grid;place-items:center;width:39px;height:39px;color:#2850be;background:#f0f4ff;border-radius:12px}
      #tools button:hover,#tools [aria-expanded=true],#emoji button:hover{background:#e2e8ff}
      #emoji{display:grid;grid-template-columns:repeat(6,1fr);justify-items:center;gap:3px;padding:6px;margin-bottom:8px;border-radius:14px;background:#f0f4ff;font-size:21px}
      #emoji button{width:100%;height:34px}
      #picked{max-height:105px;overflow:auto}
      #picked div{display:flex;gap:8px;align-items:center;background:#f0f4ff;padding:3px 8px;margin-bottom:6px;font-size:13px;border-radius:9px}
      #picked span{text-overflow:ellipsis;white-space:nowrap;overflow:hidden;flex:1}
      #picked button{height:32px;width:32px;font-size:20px}
      form[data-drop]:after{content:'Отпустите файлы здесь';display:grid;place-items:center;text-align:center;position:absolute;inset:9px;background:#f2f5fff5;color:#283ea9;font-weight:800;border:2px dashed #5044e1;border-radius:16px;pointer-events:none}
      #forget{display:block;margin:auto}
      #hint{color:#5d6c84;font-size:11px;margin:6px 0}
      footer{overflow:auto;flex-shrink:0;max-height:56dvh}
      #send{font-size:14px;border-radius:12px;padding:12px 14px;background:#ffdb46}
      #bar{display:flex;align-items:center;justify-content:space-between;margin-top:8px}
      #error{font-size:13px;color:#a52816}
      #forget,#older{font-size:12px;color:#355896;padding:6px 0}
      #older{display:block;margin:auto}
      textarea{display:block;resize:vertical;min-height:60px;max-height:22dvh}
      @media(max-width:1090px){:host{--size:58px;--bottom:calc(90px + env(safe-area-inset-bottom));--right:max(14px,env(safe-area-inset-right))}
        #open svg{width:32px}
        #open[data-new]:after{display:none}
        #channels{max-height:calc(100dvh - var(--bottom) - 4px)}
        dialog{margin:auto 0 0;width:100vw;border-radius:20px 20px 0 0}
        dialog,form{max-height:calc(100dvh - 12px)}}
    </style>
    <button id="open" aria-label="Связаться со студией" aria-controls="channels" aria-expanded="false" aria-haspopup="dialog">
      <svg width="37" height="37" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path d="M22 14h2a5 5 0 0 1 5 5v9l-5-3h-6a5 5 0 0 1-5-5v-2" fill="#ffdb46"/>
        <path d="M3 24V10a6 6 0 0 1 6-6h10a6 6 0 0 1 6 6v4a6 6 0 0 1-6 6h-9z" fill="#fff" stroke="#164fba" stroke-width="1.5"/>
        <path d="M9 10h10M9 14h6" stroke="#164fba" stroke-width="2" stroke-linecap="round"/>
      </svg><b></b><i aria-hidden="true"></i>
    </button>
    <dialog aria-label="Чат со студией" class="ym-hide-content">
      <form class="ym-disable-keys" autocomplete="off">
        <header><strong>Custom Studio<small>Печать на одежде</small></strong><button id="close" type="button" aria-label="Свернуть чат">×</button></header>
        <section id="intro">
          <p>Уточните размер, стоимость или сроки. Ответ появится здесь, в этом браузере.</p>
          <input id="name" class="ym-disable-keys" placeholder="Ваше имя" aria-label="Ваше имя" autocomplete="given-name" required maxlength="70">
          <input id="phone" class="ym-disable-keys" type="tel" placeholder="+7 (___) ___-__-__" aria-label="Телефон" autocomplete="tel" required maxlength="32">
          <input id="company" hidden tabindex="-1" autocomplete="off">
          <label><input id="agree" type="checkbox" required>Согласен на обработку имени, телефона и сообщений ИП Малхановым В. А. для ответа на мой вопрос и на сохранение чата в этом браузере.</label>
        </section>
        <section id="history" hidden><button type="button" id="older" hidden>Ранее</button><div id="list" role="log" aria-live="polite"></div></section>
        <footer>
          <div id="error" role="status"></div>
          <div id="picked"></div>
          <div id="emoji" aria-label="Эмодзи" hidden></div>
          <input type="file" id="files" class="ym-disable-keys" accept=".jpg,.jpeg,.png,.gif,.webp,.heic,.heif,.pdf,.psd,.ai,.cdr,.zip,.docx,.xlsx,.pptx,.txt,.mp4,.mov" multiple hidden>
          <textarea id="text" class="ym-disable-keys" rows="2" aria-label="Сообщение" maxlength="2000" placeholder="Ваш вопрос…" required></textarea>
          <div id="bar"><div id="tools">
            <button type="button" id="attach" aria-label="Прикрепить файлы" title="Прикрепить файлы"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 11 12 20a6 6 0 0 1-8-9l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 1 1-3-3l8-8"/></svg></button>
            <button type="button" id="smile" aria-label="Эмодзи" aria-controls="emoji" aria-expanded="false"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8 14q4 5 8 0M9 9v.4M15 9v.4"/></svg></button>
          </div><button id="send">Отправить</button></div>
          <div id="hint">Фото, GIF, видео, документы и ZIP · до 5 файлов, всего 12 МБ</div>
          <button type="button" id="forget" hidden>Забыть чат на устройстве</button>
        </footer>
      </form>
    </dialog>
    <dialog id="viewer" class="ym-hide-content" aria-label="Просмотр фотографии">
      <img alt="">
      <div><a download>Скачать оригинал</a><button type="button" autofocus>Закрыть</button></div>
    </dialog>
    <dialog id="channels" aria-label="Как связаться со студией">
      <button id="write" type="button" autofocus><span class="name">Чат на сайте</span><span class="symbol" style="--tone:#164fba">
        <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 1-13 8l-5 1 1-5a9 9 0 1 1 17-4Z"/><path d="M8 10h8m-8 4h5"/></svg></span></button>
      <a href="https://t.me/cstmstd" target="_blank" rel="noopener noreferrer"><span class="name">Telegram</span><span class="symbol" style="--tone:#159cda">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="white" aria-hidden="true"><path d="M21.8 3.2 2.5 10.7q-2 .9.2 1.6l4.8 1.5L18 7q.9-.5.3.2l-8.5 7.6L17 20q1.6 1.1 2-1l3.7-14.6q.4-1.6-.9-1.2Z"/></svg></span></a>
      <a href="https://vk.com/cstmstd" target="_blank" rel="noopener noreferrer"><span class="name">ВКонтакте</span><span class="symbol" aria-hidden="true" style="--tone:#0878f8;letter-spacing:-1px;font-size:20px">VK</span></a>
      <a href="https://max.ru/u/f9LHodD0cOKXCSHY-8x9y4CnsVZDpuSW8mDdPWQgsaXmqOvgThQMOOQfs94" target="_blank" rel="noopener noreferrer"><span class="name">MAX</span><span class="symbol" aria-hidden="true" style="--tone:linear-gradient(140deg,#16cbef,#365df7 50%,#9b37ec);font-size:14px">MAX</span></a>
      <a href="tel:+79681807908"><span class="name">Позвонить</span><span class="symbol" style="--tone:#09865f">
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 3h4l2 5-3 3q2 4 6 6l3-3 5 2v4q0 2-3 2Q3 19 2 6q0-3 2-3Z"/></svg></span></a>
      <button id="dismiss" type="button" aria-label="Закрыть способы связи"><svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg></button>
    </dialog>`
  const $ = sel => root.querySelector(sel)
  const dlg=$('dialog'), text=$('#text'), log=$('#history'), list=$('#list'), key='studio-chat-v1'
  const fresh=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('')
  let ticket, active=false, busy=false, pending=null, reading=false, latest=0, displayed=[], revision=0
  try{
    ticket=localStorage.getItem(key)
    if(ticket)latest=Number(localStorage.getItem(key+'-seen'))||0
  }catch{}
  function seen(){
    try{if(latest)localStorage.setItem(key+'-seen',String(latest))}catch{}
  }
  const saved=!!ticket
  if(!/^[a-f0-9]{64}$/.test(ticket||'')){ticket=fresh();latest=0}
  function remember(){
    try{localStorage.setItem(key,ticket)}catch{}
  }
  function reset(){
    releaseMedia()
    try{localStorage.removeItem(key);localStorage.removeItem(key+'-seen')}catch{}
    ticket=fresh();active=false;pending=null;latest=0;displayed=[]
    files=[];refreshFiles();emojis(false);$('form').reset();list.replaceChildren();toggle(false)
    $('#open').removeAttribute('data-new');$('#open').setAttribute('aria-label','Связаться со студией');$('#error').textContent=''
  }
  function toggle(value){
    active=value;log.hidden=!active;$('#intro').hidden=active
    $('#forget').hidden=!active
    for(const input of $('#intro').querySelectorAll('input'))input.disabled=active
  }
  const viewer=$('#viewer'), resources=new Map()
  viewer.querySelector('button').onclick=()=>viewer.close()
  viewer.onclose=()=>{
    viewer.querySelector('img').removeAttribute('src')
    viewer.querySelector('a').removeAttribute('href')
  }
  const visible=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      visible.unobserve(entry.target)
      entry.target.loadPreview()
    }
  },{root:log,rootMargin:'100px'})
  function releaseMedia(keep=new Set()){
    for(const [id,item] of resources){
      if(keep.has(id))continue
      if(viewer.open&&viewer.querySelector('img').src===item.url)viewer.close()
      visible.unobserve(item.box)
      if(item.url)URL.revokeObjectURL(item.url)
      resources.delete(id)
    }
  }
  function media(file){
    if(resources.has(file.id))return resources.get(file.id).box
    const box=document.createElement('div'),save=document.createElement('button')
    const item={box}
    resources.set(file.id,item)
    box.className='media'
    const size=file.size>=1048576?(file.size/1048576).toFixed(1)+' МБ':Math.ceil(file.size/1024)+' КБ'
    const label=file.name+' · '+size
    const image=/^image\/(jpeg|gif|webp|png)$/.test(file.type)
    const video=/^video\/(mp4|quicktime)$/.test(file.type)
    async function source(){
      if(item.url)return item.url
      if(!item.pending)item.pending=exchange({file:file.id}).then(blob=>{
        if(resources.get(file.id)!==item||blob.size!==file.size)throw Error()
        item.url=URL.createObjectURL(blob)
        return item.url
      }).finally(()=>{item.pending=null})
      return item.pending
    }
    if(image||video){
      const view=document.createElement('button')
      view.className='view';view.type='button';view.textContent=image?'Загрузка фото…':'▶ Смотреть видео'
      view.setAttribute('aria-label','Открыть '+file.name)
      box.append(view)
      const load=async()=>{
        view.disabled=true
        try{
          const url=await source()
          if(video){
            const player=document.createElement('video')
            player.controls=true;player.playsInline=true;player.src=url
            player.onerror=()=>{player.replaceWith(view);view.textContent='Скачайте видео ниже'}
            view.replaceWith(player)
            player.play().catch(()=>{})
            return
          }
          const img=new Image()
          img.alt=file.name;img.src=url
          await img.decode()
          if(resources.get(file.id)!==item)return
          view.replaceChildren(img)
          view.onclick=()=>{
            viewer.querySelector('img').src=url
            viewer.querySelector('img').alt=file.name
            const link=viewer.querySelector('a')
            link.href=url;link.download=file.name
            viewer.showModal()
          }
        }catch{view.textContent='Повторить загрузку';view.onclick=load}
        finally{view.disabled=false}
      }
      if(image){box.loadPreview=load;visible.observe(box)}
      else view.onclick=load
    }
    save.type='button';save.className='save';save.setAttribute('aria-label','Скачать '+file.name)
    save.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg><span></span>'
    const caption=save.querySelector('span')
    caption.textContent=label
    save.onclick=async()=>{
      save.disabled=true;caption.textContent='Загрузка…'
      try{
        const link=document.createElement('a')
        link.download=file.name;link.href=await source()
        box.append(link);link.click();link.remove()
        caption.textContent=label
      }catch{caption.textContent='Повторить · '+label}
      finally{save.disabled=false}
    }
    box.append(save)
    return box
  }
  function render(result,older=false,sent=false){
    if(!result.active)return
    toggle(true)
    const messages=result.messages
    const prevTop=log.scrollTop, prevHeight=log.scrollHeight
    const end=prevHeight-log.clientHeight-prevTop<50
    const last=messages.at(-1)
    if(!older&&!dlg.open&&last?.studio&&last.id>latest){
      $('#open').setAttribute('data-new','')
      $('#open').setAttribute('aria-label','Новый ответ в чате со студией')
    }
    if(!older)latest=last?.id||0
    if(dlg.open)seen()
    const items=older?[...messages,...displayed]:result.more&&messages.length?
      [...displayed.filter(m=>m.id<messages[0].id),...messages]:messages
    if(older||items.length<=60)$('#older').hidden=!result.more
    if(JSON.stringify(items)===JSON.stringify(displayed))return
    displayed=items
    releaseMedia(new Set(items.flatMap(m=>(m.media||[]).map(f=>f.id))))
    const rows=new Map(Array.from(list.children,node=>[node.dataset.message,node]))
    let cursor=list.firstElementChild
    for(const m of items){
      const prev=rows.get(String(m.id))
      const version=JSON.stringify(m)
      if(prev&&prev.dataset.version===version){
        if(cursor!==prev)list.insertBefore(prev,cursor)
        cursor=prev.nextElementSibling
        continue
      }
      const row=document.createElement('article')
      row.dataset.message=String(m.id);row.dataset.version=version
      row.className=m.studio?'':'mine'
      row.textContent=m.media?.length?m.text:[m.text,...(m.files||[]).map(name=>'📎 '+name)].filter(Boolean).join('\n')
      for(const file of m.media||[])row.append(media(file))
      const time=document.createElement('time')
      time.dateTime=m.time
      time.textContent=(m.studio?'Студия · ':'')+new Date(m.time).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
      row.append(time)
      list.insertBefore(row,cursor)
    }
    while(cursor){const next=cursor.nextElementSibling;cursor.remove();cursor=next}
    if(older)log.scrollTop=prevTop+log.scrollHeight-prevHeight
    else if(sent||end||!prevHeight)log.scrollTop=log.scrollHeight
  }
  async function exchange(extra={}){
    const response=await fetch('https://z53806.adman.cloud/api/visitor-chat',{
      method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
      headers:{'Content-Type':'text/plain;charset=UTF-8'},
      body:JSON.stringify({ticket,...extra}),signal:AbortSignal.timeout(extra.files?.length||extra.file?90000:15000)})
    if(!response.ok)throw Object.assign(Error(),{status:response.status})
    return extra.file?response.blob():response.json()
  }
  function fail(e){
    if(e.status===410)reset()
    $('#error').textContent=({400:'Проверьте имя, номер телефона и текст сообщения.',
      409:'Не удалось связать чат с номером. Свяжитесь со студией по телефону.',
      413:'Слишком большой файл. До 5 файлов общим размером 12 МБ.',
      415:'Проверьте формат файла. Для других форматов используйте ZIP.',
      507:'Сейчас нет места для вложений. Попробуйте позже.',
      410:'Срок хранения доступа истёк. Начните новый чат.',
      429:'Слишком много запросов. Попробуйте позже.'})[e.status]||'Нет связи со студией. Повторите попытку.'
  }
  async function read(older=false){
    if(busy||reading)return
    reading=true
    const current=ticket, version=revision
    try{
      const data=await exchange(older?{before:displayed[0].id}:{})
      if(current===ticket&&!busy&&version===revision){
        render(data,older)
        if(!pending)$('#error').textContent=''
      }
    }catch(e){if(current===ticket&&!busy&&version===revision)fail(e)}
    finally{reading=false}
  }
  function open(question){
    if(!dlg.open)dlg.showModal()
    seen()
    $('#open').removeAttribute('data-new');$('#open').setAttribute('aria-label','Связаться со студией')
    if(!text.value&&question)text.value=question
    if(active)log.scrollTop=log.scrollHeight
    if(saved||active)void read()
    ;(active?text:$('#name')).focus()
  }
  function hide(el,then){
    if(!el.open||el.hasAttribute('data-closing'))return
    const finish=()=>{el.close();delete el.dataset.closing;then?.()}
    if(matchMedia('(prefers-reduced-motion:reduce)').matches)return finish()
    el.dataset.closing=''
    setTimeout(finish,170)
  }
  const menu=$('#channels'),toggleMenu=$('#open')
  for(const node of [dlg,menu])node.oncancel=e=>{e.preventDefault();hide(node)}
  dlg.onclick=e=>{if(e.target===dlg)hide(dlg)}
  toggleMenu.onclick=()=>{
    if(toggleMenu.hasAttribute('data-new'))return open()
    menu.showModal()
    toggleMenu.setAttribute('aria-expanded','true')
  }
  menu.onclose=()=>{
    toggleMenu.setAttribute('aria-expanded','false')
    if(!dlg.open)toggleMenu.focus({preventScroll:true})
  }
  menu.onclick=e=>{
    if(e.target===menu||e.target.closest('a,#dismiss'))hide(menu)
  }
  $('#write').onclick=()=>hide(menu,()=>open())
  dlg.onclose=()=>toggleMenu.focus({preventScroll:true})
  $('#close').onclick=()=>hide(dlg)
  $('#forget').onclick=()=>{if(!busy&&confirm('Убрать доступ к этой переписке на устройстве? История останется в студии.'))reset()}
  $('#older').onclick=()=>read(true)
  window.addEventListener('studio-size-help',e=>open('Подскажите, пожалуйста, замеры модели «'+e.detail+'».'))
  let files=[]
  const fileInput=$('#files'),form=$('form')
  function refreshFiles(){
    text.required=!files.length
    $('#picked').replaceChildren(...files.map((f,i)=>{
      const row=document.createElement('div'), label=document.createElement('span'), remove=document.createElement('button')
      label.textContent=f.name+' · '+Math.ceil(f.size/1024)+' КБ'
      remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Убрать '+f.name)
      remove.onclick=()=>{if(!busy){files.splice(i,1);pending=null;refreshFiles()}}
      row.append(label,remove);return row
    }))
  }
  function attach(batch){
    if(busy||!batch.length)return
    const next=[...files,...batch]
    if(next.length>5||next.reduce((s,f)=>s+f.size,0)>12*1024*1024)return fail({status:413})
    if(next.some(f=>!f.size||!f.name.includes('.')||!fileInput.accept.split(',').includes('.'+f.name.split('.').pop().toLowerCase())))return fail({status:415})
    files=next;pending=null;$('#error').textContent='';refreshFiles()
  }
  function encode(f){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onerror=()=>reject({status:415})
      reader.onload=()=>resolve({
        name:f.name.replace(/[^\p{L}\p{N}_ ()+,.@-]/gu,'_').slice(-110).replace(/^[.]+/,'_'),
        data:reader.result.split(',')[1]})
      reader.readAsDataURL(f)
    })
  }
  $('#attach').onclick=()=>fileInput.click()
  fileInput.onchange=()=>{attach(fileInput.files);fileInput.value=''}
  form.ondragover=e=>{
    if(!e.dataTransfer.types.includes('Files'))return
    e.preventDefault()
    if(!busy)form.dataset.drop=''
  }
  form.ondragleave=e=>{if(!form.contains(e.relatedTarget))delete form.dataset.drop}
  form.ondrop=e=>{e.preventDefault();delete form.dataset.drop;attach(e.dataTransfer.files)}
  text.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();attach(e.clipboardData.files)}}
  function emojis(show){
    $('#emoji').hidden=!show;$('#smile').setAttribute('aria-expanded',String(show))
  }
  $('#smile').onclick=()=>emojis($('#emoji').hidden)
  for(const item of ['😊','👍','❤️','🔥','👏','🙏','😍','🎉','👌','🤝','✨','👕']){
    const b=document.createElement('button')
    b.type='button';b.textContent=item
    b.onclick=()=>{
      if(!busy&&text.value.length+item.length-(text.selectionEnd-text.selectionStart)<=2000)
        text.setRangeText(item,text.selectionStart,text.selectionEnd,'end')
      emojis(false);text.focus()
    }
    $('#emoji').append(b)
  }
  $('form').onsubmit=async e=>{
    e.preventDefault()
    if(busy||(!text.value.trim()&&!files.length))return
    if(!active&&!/^(?:7|8)?[3489]\d{9}$/.test($('#phone').value.replace(/\D/g,'')))return fail({status:400})
    const value=text.value.trim()
    if(pending?.text!==value)pending={key:crypto.randomUUID(),text:value}
    revision++;busy=true;$('#send').disabled=text.disabled=true;$('#error').textContent=''
    $('#send').textContent='Отправляем…';emojis(false)
    try{
      remember()
      if(files.length&&!pending.files)pending.files=await Promise.all(files.map(encode))
      const data=await exchange({...pending,...(active?{}:{name:$('#name').value,phone:$('#phone').value,company:$('#company').value,agree:$('#agree').checked})})
      render(data,false,true);pending=null;text.value='';files=[];refreshFiles()
      $('#name').value=$('#phone').value=''
    }catch(e){fail(e)}
    finally{busy=false;$('#send').textContent='Отправить';$('#send').disabled=text.disabled=false;if(dlg.open)text.focus()}
  }
  text.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches){
      e.preventDefault();$('form').requestSubmit()
    }
  }
  // A checkout ticket starts a separate thread. Neither the order number
  // nor the phone from the form grants access to an existing conversation.
  const claimKey=key+'-checkout'
  async function connectOrder(claim){
    let result
    for(let i=0;i<8;i++){
      try{
        result=await exchange(claim)
        break
      }catch(e){
        if(![425,502,503,504,undefined].includes(e.status))break
        await new Promise(resolve=>setTimeout(resolve,Math.min(500*2**i,4500)))
      }
    }
    if(!result?.active){
      try{sessionStorage.removeItem(claimKey)}catch{}
      open()
      $('#error').textContent='Заказ отправлен. Подключить чат пока не удалось. Вы можете написать студии здесь.'
      return
    }
    revision++
    text.value='';files=[];refreshFiles();emojis(false)
    releaseMedia();list.replaceChildren()
    ticket=claim.ticket;latest=0;displayed=[];pending=null
    try{sessionStorage.removeItem(claimKey)}catch{}
    remember();render(result,false,true);open()
  }
  window.addEventListener('studio-order-chat',e=>{
    if(!/^[a-f0-9]{64}$/.test(e.detail))return
    const claim={ticket:fresh(),key:crypto.randomUUID(),agree:true,receipt:e.detail,text:'Хочу обсудить заказ в чате на сайте.'}
    try{sessionStorage.setItem(claimKey,JSON.stringify(claim))}catch{}
    void connectOrder(claim)
  })
  let claim
  try{claim=JSON.parse(sessionStorage.getItem(claimKey))}catch{}
  if(claim?.receipt)void connectOrder(claim)
  else if(saved)void read()
  let ticks=0
  setInterval(()=>{if(active&&!document.hidden&&(dlg.open||++ticks%5===0))void read()},4000)
})()
