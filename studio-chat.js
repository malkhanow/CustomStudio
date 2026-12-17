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
      #open{position:relative;display:flex;align-items:center;gap:8px;padding:13px 19px;border-radius:28px;background:#174ea6;color:#fff;box-shadow:0 6px 24px #0e317537}
      #open[data-new]:after{content:'';position:absolute;right:1px;top:0;width:13px;height:13px;background:#ffdb46;border:2px solid white;border-radius:50%}
      dialog{color:inherit;border:0;border-radius:22px;margin:auto 22px 22px auto;padding:0;width:min(385px,95vw);max-width:100%;max-height:calc(100dvh - 44px);box-shadow:0 15px 70px #11224544}
      dialog::backdrop{background:#121f391c}
      form{display:flex;flex-direction:column;max-height:calc(100dvh - 44px)}
      header{background:#174ea6;color:white;display:flex;align-items:center;justify-content:space-between;padding:15px 18px;font-size:16px}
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
      time{font-size:11px;opacity:.78;display:block;margin-top:3px;text-align:right}
      footer{padding:12px 16px max(16px,env(safe-area-inset-bottom))}
      #send{font-size:14px;border-radius:12px;padding:12px 14px;background:#ffdb46}
      #bar{display:flex;align-items:center;justify-content:space-between;margin-top:8px}
      #error{font-size:13px;color:#a52816}
      #forget,#older{font-size:12px;color:#355896;padding:6px 0}
      #older{display:block;margin:auto}
      textarea{display:block;resize:vertical;min-height:60px;max-height:22dvh}
      @media(max-width:1090px){:host{bottom:calc(88px + env(safe-area-inset-bottom));right:12px}
        #open{padding:13px}#open span{display:none}
        dialog{margin:auto 0 0;width:100vw;border-radius:20px 20px 0 0}
        dialog,form{max-height:calc(100dvh - 12px)}}
    </style>
    <button id="open" aria-label="Чат со студией" aria-haspopup="dialog">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M21 12a9 9 0 0 1-13 8l-5 1 1-5a9 9 0 1 1 17-4Z"/><path d="M8 10h8m-8 4h5"/></svg><span>Чат со студией</span>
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
          <textarea id="text" class="ym-disable-keys" rows="2" aria-label="Сообщение" maxlength="2000" placeholder="Ваш вопрос…" required></textarea>
          <div id="bar"><button type="button" id="forget" hidden>Забыть чат на устройстве</button><span></span><button id="send">Отправить</button></div>
        </footer>
      </form>
    </dialog>`
  const $ = sel => root.querySelector(sel)
  const dlg=$('dialog'), text=$('#text'), log=$('#history'), list=$('#list'), key='studio-chat-v1'
  const fresh=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('')
  let ticket, active=false, busy=false, pending=null, reading=false, latest=0, displayed=[], revision=0
  try{ticket=localStorage.getItem(key)}catch{}
  const saved=!!ticket
  if(!/^[a-f0-9]{64}$/.test(ticket||''))ticket=fresh()
  function remember(){
    try{localStorage.setItem(key,ticket)}catch{}
  }
  function reset(){
    try{localStorage.removeItem(key)}catch{}
    ticket=fresh();active=false;pending=null;latest=0;displayed=[]
    $('form').reset();list.replaceChildren();toggle(false)
    $('#open').removeAttribute('data-new');$('#error').textContent=''
  }
  function toggle(value){
    active=value;log.hidden=!active;$('#intro').hidden=active
    $('#forget').hidden=!active
    for(const input of $('#intro').querySelectorAll('input'))input.disabled=active
  }
  function render(result,older=false,sent=false){
    if(!result.active)return
    toggle(true)
    const messages=result.messages
    const prevTop=log.scrollTop, prevHeight=log.scrollHeight
    const end=prevHeight-log.clientHeight-prevTop<50
    const last=messages.at(-1)
    if(!dlg.open&&last?.studio&&last.id>latest)$('#open').setAttribute('data-new','')
    if(!older)latest=last?.id||0
    const items=older?[...messages,...displayed]:result.more&&messages.length?
      [...displayed.filter(m=>m.id<messages[0].id),...messages]:messages
    if(older||items.length<=60)$('#older').hidden=!result.more
    if(JSON.stringify(items)===JSON.stringify(displayed))return
    displayed=items
    list.replaceChildren(...items.map(m=>{
      const row=document.createElement('article')
      row.className=m.studio?'':'mine'
      row.textContent=m.text
      const time=document.createElement('time')
      time.dateTime=m.time
      time.textContent=(m.studio?'Студия · ':'')+new Date(m.time).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
      row.append(time);return row
    }))
    if(older)log.scrollTop=prevTop+log.scrollHeight-prevHeight
    else if(sent||end||!prevHeight)log.scrollTop=log.scrollHeight
  }
  async function exchange(extra={}){
    const response=await fetch('https://z53806.adman.cloud/api/visitor-chat',{
      method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
      headers:{'Content-Type':'text/plain;charset=UTF-8'},
      body:JSON.stringify({ticket,...extra}),signal:AbortSignal.timeout(15000)})
    if(!response.ok)throw Object.assign(Error(),{status:response.status})
    return response.json()
  }
  function fail(e){
    if(e.status===410)reset()
    $('#error').textContent=({400:'Проверьте имя, номер телефона и текст сообщения.',
      409:'Не удалось связать чат с номером. Свяжитесь со студией по телефону.',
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
    $('#open').removeAttribute('data-new')
    if(!text.value&&question)text.value=question
    if(active)log.scrollTop=log.scrollHeight
    if(saved||active)void read()
    ;(active?text:$('#name')).focus()
  }
  $('#open').onclick=()=>open()
  $('#close').onclick=()=>dlg.close()
  $('#forget').onclick=()=>{if(!busy&&confirm('Убрать доступ к этой переписке на устройстве? История останется в студии.'))reset()}
  $('#older').onclick=()=>read(true)
  window.addEventListener('studio-size-help',e=>open('Подскажите, пожалуйста, замеры модели «'+e.detail+'».'))
  $('form').onsubmit=async e=>{
    e.preventDefault()
    if(busy||!text.value.trim())return
    if(!active&&!/^(?:7|8)?[3489]\d{9}$/.test($('#phone').value.replace(/\D/g,'')))return fail({status:400})
    const value=text.value.trim()
    if(pending?.text!==value)pending={key:crypto.randomUUID(),text:value}
    revision++;busy=true;$('#send').disabled=text.disabled=true;$('#error').textContent=''
    try{
      remember()
      const data=await exchange({...pending,...(active?{}:{name:$('#name').value,phone:$('#phone').value,company:$('#company').value,agree:$('#agree').checked})})
      render(data,false,true);pending=null;text.value=''
      $('#name').value=$('#phone').value=''
    }catch(e){fail(e)}
    finally{busy=false;$('#send').disabled=text.disabled=false;if(dlg.open)text.focus()}
  }
  text.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches){
      e.preventDefault();$('form').requestSubmit()
    }
  }
  if(saved)void read()
  let ticks=0
  setInterval(()=>{if(active&&!document.hidden&&(dlg.open||++ticks%5===0))void read()},4000)
})()
