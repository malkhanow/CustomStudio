/* Checkout drafts are scoped to a tab. Large artwork stays in IndexedDB. */
window.checkout = (() => {
  const keys = ['cart','form','orderSource','attachment','orderMockupDataUrl','orderSnapshot','design','designBack',
    'backEnabled','studioDraft','studioEdit','textFront','textBack','garmentColor','designerServices','cComment','cProduct',
    'cSize','cMethod','orderSeed','formSubmitted'];
  let db, tab, previous;
  let storageWarning = false;
  function warnStorage() {
    previous = null;
    if (storageWarning) return;
    storageWarning = true;
    window.dispatchEvent(new Event('studio-draft-warning'));
  }
  const seed = () => crypto.randomUUID();
  const ready = (async () => {
    try {
      tab = sessionStorage.getItem('studio-tab') || seed();
      sessionStorage.setItem('studio-tab',tab);
      db = await new Promise((resolve,reject) => {
        const open = indexedDB.open('studio-checkout',1);
        open.onupgradeneeded = () => open.result.createObjectStore('drafts');
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const store = db.transaction('drafts','readwrite').objectStore('drafts');
      const cutoff = Date.now() - 86400000;
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (row) { if (row.value.time < cutoff) row.delete(); row.continue(); }
      };
      return await new Promise((resolve,reject) => {
        const query = store.get(tab);
        query.onsuccess = () => resolve(query.result?.time >= cutoff ? query.result.state : {});
        query.onerror = () => reject(query.error);
      });
    } catch { warnStorage(); return {}; }
  })();
  function save(state) {
    if (!db || (previous && keys.every(k => previous[k] === state[k]))) return;
    const draft = Object.fromEntries(keys.map(k => [k,state[k]]));
    try {
      const tx = db.transaction('drafts','readwrite');
      tx.objectStore('drafts').put({time:Date.now(),state:draft},tab);
      previous = draft;
      tx.onabort = warnStorage;
    } catch { warnStorage(); }
  }
  async function fileData(file) {
    return new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }
  const limitError = 'Размер заказа с файлами превышает 32 МиБ. Уменьшите изображения или свяжитесь со студией.';
  function lineTotal(p,parsePrice) {
    const unit = parsePrice(p.price);
    return unit == null ? null : unit * (p.qty || 1) + (p.serviceFee || 0);
  }
  function orderItems(positions) {
    // The FARA receiver treats image-1.png as a preview. The other files are print originals.
    const originals = new Map();
    return positions.map((p,index) => {
      if (p.design) {
        const files = [{name:'image-1.png',src:p.photo}];
        const refs = [];
        for (const id of window.studioPrint.printed(p.design)) {
          const z = p.design.zones[id];
          if (!z.src) continue;
          if (!originals.has(z.src)) {
            const name = 'source-'+id+'-'+z.name;
            files.push({name,src:z.src});
            originals.set(z.src,(index+1)+'-'+name);
          }
          refs.push(window.studioPrint.sides[id]+' — '+originals.get(z.src));
        }
        const costs = p.charges.map(c=>c.label+' '+(c.once?'от ':'')+window.studioPrint.rub(c.amount)+(c.once?' за макет':' за шт.'));
        const description = [p.name,p.garmentColorName,p.size,p.qty+' шт.',p.method,p.printSide,
          ...costs,'По позиции '+(p.serviceFee?'от ':'')+window.studioPrint.rub(window.studioPrint.receipt(p.design).total),
          p.comment,...refs].filter(Boolean).join(' · ');
        return {description,files};
      }
      const description = [p.name || p.product,p.size,p.color || p.garmentColorName,p.method,p.printSide,
        p.qty && ('Количество: ' + p.qty),p.price && ('Цена за штуку: ' + p.price),p.comment].filter(Boolean).join(' · ');
      const files = p.files || (p.images || [p.photo]).filter(Boolean).map((src,i) => {
        const ext = /^data:image\/(png|jpeg|webp|gif)/i.exec(src)?.[1] || 'bin';
        return {name:'image-' + (i+1) + '.' + ext,src};
      });
      return {description,files};
    });
  }
  function checkSize(positions) {
    const items = orderItems(positions);
    if (items.length > 500 || items.reduce((n,it)=>n+it.files.length,0)>500)
      throw new RangeError('Слишком много позиций или файлов. Разделите заказ на части.');
    const bytes = items.reduce((n,it)=>n+it.files.reduce((sum,f)=>sum+f.src.length,0),0);
    if (bytes > 32*1024*1024 || new TextEncoder().encode(JSON.stringify(items)).length > 32*1024*1024-2048)
      throw new RangeError(limitError);
  }
  async function submit(state,snapshot,parsePrice) {
    const {form,orderSource} = state;
    if (!form.name.trim() || !form.contact.trim()) throw Error('Введите имя и телефон или Telegram.');
    if(orderSource==='constructor'&&!snapshot)throw Error('Вернитесь в конструктор и сохраните макет.');
    let positions;
    if (orderSource === 'cart') positions = Object.values(state.cart);
    else if (orderSource === 'constructor' && snapshot.items) positions = snapshot.items;
    else if (orderSource === 'constructor') positions = snapshot?.files ? [snapshot] : [{name:snapshot.product,price:snapshot.totalPrice,
      size:snapshot.size,color:snapshot.colorName,method:snapshot.method,printSide:snapshot.printSide,
      qty:1,comment:state.cComment,images:[state.orderMockupDataUrl,state.design.src,state.backEnabled && state.designBack.src]}];
    else positions = [{...form,name:form.product || 'Заявка с сайта'}];
    if (!positions.length) throw Error('Добавьте изделие в корзину.');
    let total = 0, unpriced = false;
    const items = orderItems(positions);
    for (const p of positions) {
      const sum = lineTotal(p,parsePrice);
      if (sum == null) unpriced = true;
      else total += sum;
    }
    if (orderSource === 'home' && state.attachment) {
      if (state.attachment.size > 24 * 1024 * 1024) throw Error(limitError);
      items[0].files.push({name:state.attachment.name,src:await fileData(state.attachment)});
    }
    const telegram=(form.telegram||'').trim().replace(/^(?:https?:\/\/)?t\.me\//i,'').replace(/^@/,'').replace(/\/$/,'').toLowerCase();
    if(telegram && (!/^[a-z][a-z0-9_]{2,31}$/.test(telegram) || !/^[+\d ().-]{7,30}$/.test(form.contact.trim())))
      throw Error('Укажите телефон в первом поле и ник Telegram во втором. Для связи только через Telegram оставьте ник в первом поле.');
    const body = JSON.stringify({name:form.name.trim(),contact:form.contact.trim(),...(telegram?{telegram}:{}),source:orderSource,total,unpriced,items});
    const bytes = new TextEncoder().encode(state.orderSeed + body);
    if (bytes.length - state.orderSeed.length > 32*1024*1024) throw Error(limitError);
    const digest = await crypto.subtle.digest('SHA-256',bytes);
    const id = Array.from(new Uint8Array(digest),b => b.toString(16).padStart(2,'0')).join('');
    // Slow uploads may take minutes. Stop only after 90 seconds without progress.
    await new Promise((resolve,reject) => {
      const request = new XMLHttpRequest();
      let timer;
      const fail = message => reject(Error(message));
      const activity = () => {
        clearTimeout(timer);
        timer = setTimeout(() => request.abort(),90000);
      };
      request.open('POST','https://z53806.adman.cloud/api/site-orders');
      request.responseType = 'json';
      request.setRequestHeader('Content-Type','application/json');
      request.setRequestHeader('Idempotency-Key',id);
      request.upload.onprogress = request.upload.onload = activity;
      request.onloadend = () => clearTimeout(timer);
      request.onerror = request.onabort = () => fail('Подтверждение не получено. Проверьте связь и повторите отправку.');
      request.onload = () => {
        const receipt = request.response;
        if (request.status >= 200 && request.status < 300 && receipt?.accepted === true && receipt.id === id) resolve();
        else if (request.status === 413) fail(limitError);
        else if (request.status === 422) fail('Проверьте длину текста и формат вложений.');
        else if (request.status === 429) fail('Слишком много попыток. Повторите отправку немного позже.');
        else fail('Студия пока не подтвердила приём заказа.');
      };
      activity();
      request.send(body);
    });
    return id;
  }
  return {ready,save,submit,seed,lineTotal,checkSize,get storageWarning() { return storageWarning; }};
})();
