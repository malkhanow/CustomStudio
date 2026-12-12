/* Checkout drafts are scoped to a tab. Large artwork stays in IndexedDB. */
window.checkout = (() => {
  const keys = ['cart','form','orderSource','attachment','orderMockupDataUrl','orderSnapshot','design','designBack',
    'backEnabled','studioDraft','textFront','textBack','garmentColor','designerServices','cComment','cProduct',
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
  async function submit(state,snapshot,parsePrice) {
    const {form,orderSource} = state;
    if (!form.name.trim() || !form.contact.trim()) throw Error('Введите имя и телефон или Telegram.');
    if(orderSource==='constructor'&&!snapshot)throw Error('Вернитесь в конструктор и сохраните макет.');
    let positions;
    if (orderSource === 'cart') positions = Object.values(state.cart);
    else if (orderSource === 'constructor') positions = snapshot?.files ? [snapshot] : [{name:snapshot.product,price:snapshot.totalPrice,
      size:snapshot.size,color:snapshot.colorName,method:snapshot.method,printSide:snapshot.printSide,
      qty:1,comment:state.cComment,images:[state.orderMockupDataUrl,state.design.src,state.backEnabled && state.designBack.src]}];
    else positions = [{...form,name:form.product || 'Заявка с сайта'}];
    if (!positions.length) throw Error('Добавьте изделие в корзину.');
    let total = 0, unpriced = false;
    const items = positions.map(p => {
      const unit = parsePrice(p.price);
      if (unit == null) unpriced = true;
      else total += unit * (p.qty || 1);
      const description = [p.name || p.product,p.size,p.color || p.garmentColorName,p.method,p.printSide,
        p.qty && ('Количество: ' + p.qty),p.price && ('Цена за штуку: ' + p.price),p.comment].filter(Boolean).join(' · ');
      const files = p.files || (p.images || [p.photo]).filter(Boolean).map((src,i) => {
        const ext = /^data:image\/(png|jpeg|webp|gif)/i.exec(src)?.[1] || 'bin';
        return {name:'image-' + (i+1) + '.' + ext,src};
      });
      return {description,files};
    });
    const limitError = 'Размер заказа с файлами превышает 32 МиБ. Уменьшите изображения или свяжитесь со студией.';
    if (orderSource === 'home' && state.attachment) {
      if (state.attachment.size > 24 * 1024 * 1024) throw Error(limitError);
      items[0].files.push({name:state.attachment.name,src:await fileData(state.attachment)});
    }
    const body = JSON.stringify({name:form.name.trim(),contact:form.contact.trim(),source:orderSource,total,unpriced,items});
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
  }
  return {ready,save,submit,seed,get storageWarning() { return storageWarning; }};
})();
