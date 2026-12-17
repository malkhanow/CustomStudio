import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const site = new URL('../', import.meta.url);
const window = {dispatchEvent() {}};
const requests = [];
// Complete the browser request locally. No connection to the production receiver.
class Request {
  upload = {};
  open() {}
  setRequestHeader(name,value) {
    if (name==='Idempotency-Key') this.key=value;
  }
  send(body) {
    requests.push(JSON.parse(body));
    this.status=201;
    this.response={accepted:true,id:this.key};
    this.onload();
    this.onloadend();
  }
}
for (const file of ['print-model.js','checkout.js']) {
  runInNewContext(readFileSync(new URL(file,site),'utf8'),{
    window,crypto,Event,TextEncoder,setTimeout,clearTimeout,XMLHttpRequest:Request
  });
}
const model = window.studioPrint;
const parsePrice = s => Number(s.replace(/\D/g,''));
const preview = 'data:image/png;base64,iVBORw0KGgo=';
const source = {src:'data:image/png;base64,QQ==',name:'file.png',ratio:1,w:.5};

test('both colours resolve to real assets, opposite sleeves reflect the print area',()=>{
  let sleeves=0;
  for (const product of Object.keys(model.products)) {
    const d=model.create(product);
    for(const black of model.kind(d)==='vest'?[false]:[false,true]) {
      d.black=black;
      for(const id of model.ids(d)) {
        const path=model.photo(d,id);
        assert.ok(existsSync(new URL(path,site)),path);
        if(product==='Худи оверсайз')assert.match(path,/print\/hoodie-wide-/);
        const [x,y,w,h]=model.zone(d,id);
        assert.ok(x>=0&&y>=0&&x+w<=1000&&y+h<=1000);
      }
      if(!model.ids(d).includes('left'))continue;
      sleeves++;
      assert.equal(model.photo(d,'left'),model.photo(d,'right'));
      const webp=readFileSync(new URL(model.photo(d,'left'),site));
      assert.equal(webp.toString('ascii',12,16),'VP8X');
      assert.ok(webp[20]&0x10,'sleeve must have a prepared alpha channel');
      const [x,y,w,h,,angle]=model.zone(d,'left');
      const [right,top,rw,rh,,rotation]=model.zone(d,'right');
      assert.equal(right,1000-x-w);
      assert.equal(top,y);
      assert.equal(rotation,-angle);
      assert.equal(rw*rh,w*h);
      assert.ok(w*h>(h>520&&w<300?222*481:370*301));
    }
  }
  assert.equal(sleeves,16);
});

test('warm only the selected product, reuse in-flight sleeves and retry failed requests',async()=>{
  const requests=[],timers=new Set();
  class Image {
    naturalWidth=1000;
    naturalHeight=1000;
    async decode(){
      requests.push(this.src.split('?')[0]);
      if(this.src==='broken')throw Error('offline');
    }
  }
  const scope={studioPrint:model};
  runInNewContext(readFileSync(new URL('print-render.js',site),'utf8'),{
    window:scope,Image,
    setTimeout(fn){timers.add(fn);return fn;},
    clearTimeout(fn){timers.delete(fn);}
  });
  const paint=scope.studioRender.renderer();
  const d=model.create();
  paint.warm(model.create('Поло'),'front');
  const original=paint.image(source.src);
  const front=paint.image(model.photo(d,'front'));
  paint.warm(d,'front');
  paint.warm(d,'back');
  assert.equal(timers.size,1);
  for(const fn of timers)fn();
  assert.equal(requests.length,7);
  const sleeve=paint.image(model.photo(d,'left'));
  assert.equal(sleeve,paint.image(model.photo(d,'right')));
  assert.equal(front,paint.image(model.photo(d,'front')));
  assert.equal(original,paint.image(source.src));
  for(const black of [true,false]){
    for(const id of model.ids(d))assert.ok(requests.includes(model.photo({...d,black},id)));
  }
  await Promise.all([original,front,sleeve]);
  await assert.rejects(paint.image('broken'));
  await assert.rejects(paint.image('broken'));
  assert.equal(requests.filter(src=>src==='broken').length,2);
  paint.warm(model.create('Шоппер'),'back');
  paint.dispose();
  assert.equal(timers.size,0);
});

test('formats, multiple sizes and one design fee per position',()=>{
  const d=model.create();
  d.quantities={M:2,L:3};
  d.services.prep=true;
  Object.assign(d.zones.front,source);
  Object.assign(d.zones.left,{text:'Ёж'});
  for(const [w,format,amount] of [[.2,'А6',400],[.4,'А5',500],[.5,'А4',600],[.8,'А3',700],[1,'А2',1000]]) {
    d.zones.front.w=w;
    assert.equal(model.printCharge(d,'front').format,format);
    const total=(650+amount+400)*5+300;
    assert.equal(model.receipt(d).total,total);
    assert.equal(window.checkout.lineTotal(model.position(d,preview),parsePrice),total);
  }
  model.changeProduct(d,'Шоппер');
  assert.equal(model.quantity(d),5);
  assert.equal(model.printed(d).join(','),'front');
  assert.equal(model.sizeText(d),'5 шт.');
  model.changeProduct(d,'Женская футболка');
  assert.equal(model.sizeText(d),'M × 5');
  assert.ok(model.sizes(d).includes('XS'));
});

test('checkout lists sizes in the same order as the editable rows',()=>{
  const d=model.create();
  d.quantities={XL:2,S:3};
  const first=model.position(d,preview);
  assert.equal(first.size,'XL × 2, S × 3');
  assert.equal(first.qty,5);
  delete d.quantities.XL;
  assert.equal(model.sizeText(d),'S × 3');
  assert.equal(model.receipt(d).total,3*650);
});

test('direct order and mixed cart keep one PNG per mockup, separate originals and identical prices',async()=>{
  const d=model.create();
  d.services.quality=true;
  d.quantities={M:2,L:1};
  for(const id of model.ids(d))Object.assign(d.zones[id],source);
  const second=structuredClone(d);
  second.product='Свитшот';second.black=true;second.quantities={XL:1};
  const items=[model.position(d,preview),model.position(second,preview)];
  const total=items.reduce((sum,p)=>sum+model.receipt(p.design).total,0);
  for(const orderSource of ['constructor','cart']){
    const cart={a:items[0],b:items[1],c:{name:'Кепка',price:'500 ₽',qty:2,photo:'uploads/belaya-kepka-pered.jpg'}};
    await window.checkout.submit({form:{name:'Test',contact:'@example'},orderSeed:'test',cart,orderSource},{items},parsePrice);
    const order=requests.pop();
    assert.equal(order.source,orderSource);
    assert.equal(order.total,total+(orderSource==='cart'?1000:0));
    assert.equal(order.items.length,orderSource==='cart'?3:2);
    assert.match(order.items[0].description,/M × 2, L × 1/);
    assert.match(order.items[1].description,/Свитшот · Чёрный · XL × 1/);
    for(const it of order.items.slice(0,2)){
      assert.deepEqual(it.files[0],{name:'image-1.png',src:preview});
      assert.match(it.description,/Правый рукав — 1-source-front-file.png/);
    }
    assert.equal(order.items[0].files.length,2);
    assert.equal(order.items[1].files.length,1);
  }
  assert.throws(()=>window.checkout.checkSize([{...items[0],photo:'a'.repeat(32*1024*1024)}]),/32 МиБ/);
});

test('print alignment isolates sides, respects each axis and leaves price and original untouched',()=>{
  const d=model.create()
  const z=d.zones.front
  Object.assign(z,source,{x:.38,y:.61,text:'Studio',tx:.7,ty:.8})
  const back=JSON.stringify(d.zones.back)
  const price=JSON.stringify(model.receipt(d))
  assert.equal(model.centerLayer(z,'art','x'),true)
  assert.deepEqual([z.x,z.y,z.tx,z.ty],[.5,.61,.7,.8])
  assert.equal(model.centerLayer(z,'art','x'),false)
  model.centerLayer(z,'text','y')
  assert.deepEqual([z.x,z.y,z.tx,z.ty],[.5,.61,.7,.5])
  model.centerLayer(z,'art','both')
  assert.deepEqual([z.x,z.y,z.tx,z.ty],[.5,.5,.7,.5])
  assert.equal(JSON.stringify(d.zones.back),back)
  assert.equal(JSON.stringify(model.receipt(d)),price)
  assert.equal(z.src,source.src)
})

test('drag threshold is in screen pixels and covers every printable area',()=>{
  for(const product of Object.keys(model.products)){
    const d=model.create(product)
    for(const id of model.ids(d)){
      const [,,width,height]=model.zone(d,id)
      for(const size of [width,height]){
        assert.equal(model.snapCoord(size/2+10,size*.2,size,.5,6),.5)
        assert.ok(model.snapCoord(size/2+10,size*.2,size,.5,0)>.5)
        assert.ok(model.snapCoord(size/2+18,size*.2,size,.5,6)>.5)
        assert.ok(Math.abs(model.snapCoord(-200,size*.2,size,.5,6)-.1)<1e-8)
      }
    }
  }
})
