import { test } from 'node:test';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { openOrders, orderServer, deliverNext } from './orders.mjs';

const key = 'a'.repeat(64);
const fixture = {name:'Тест',contact:'@example_test',source:'cart',total:16100,unpriced:false,
  items:[1,4,1,1].map(q => ({description:'Толстовка × '+q,files:[{name:'hoodie.jpg',src:'uploads/models/black-hoodie-front.jpg'}]}))};

async function setup(t,path=':memory:') {
  const db = openOrders(path);
  const server = orderServer(db);
  await new Promise(r => server.listen(0,'127.0.0.1',r));
  t.after(async () => { await new Promise(r=>server.close(r)); db.close(); });
  const post = (order,id=key) => fetch('http://127.0.0.1:'+server.address().port+'/api/orders',{
    method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':id},body:JSON.stringify(order)});
  return {db,post};
}

test('simultaneous attempts receive one durable order and matching receipts',async t=>{
  const {db,post}=await setup(t);
  const responses=await Promise.all([post(fixture),post(fixture)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,201]);
  for(const res of responses) assert.deepEqual(await res.json(),{accepted:true,id:key});
  assert.equal((await post({...fixture,total:0})).status,409);
  assert.equal(db.prepare('select count(*) n from orders').get().n,1);
});

test('accepts 100 lines and artwork, rejects empty contacts and oversized body',async t=>{
  const {db,post}=await setup(t);
  const item={description:'Печать на двух сторонах',files:[1,2,3].map(i=>({name:i+'.png',src:'data:image/png;base64,'+Buffer.alloc(16384,i).toString('base64')}))};
  const large={...fixture,items:Array(100).fill(item)};
  assert.equal((await post(large)).status,201);
  assert.deepEqual(JSON.parse(db.prepare('select payload from orders').get().payload),large);
  assert.equal((await post({...fixture,contact:' '})).status,422);
  assert.equal((await post({...fixture,name:'a'.repeat(32*1024*1024)})).status,413);
});

test('lost CRM response is reconciled without a second create; verifies attachments',async t=>{
  const {db,post}=await setup(t);
  await post({...fixture,items:[{description:'Макет',files:[{name:'mockup.png',src:'data:image/png;base64,YQ=='}]}]});
  let creates=0, visible=false, uploaded=false;
  async function crm(method,params) {
    if(method==='crm.lead.list') return visible ? [{ID:'42'}] : [];
    if(method==='crm.lead.add'){
      creates++;
      assert.deepEqual(params.fields.UF_CRM_123,[{fileData:['1-mockup.png','YQ==']}]);
      throw Error('Ack lost');
    }
    assert.equal(method,'crm.lead.get');
    return {UF_CRM_123:uploaded?[{id:'4'}]:[]};
  }
  for(const n of [1,2]) await deliverNext(db,crm,'UF_CRM_123',n*1e8);
  assert.equal(creates,1);
  visible=true;
  await deliverNext(db,crm,'UF_CRM_123',3e8);
  assert.equal(db.prepare('select delivered from orders').get().delivered,0);
  uploaded=true;
  await deliverNext(db,crm,'UF_CRM_123',4e8);
  assert.equal(db.prepare('select delivered from orders').get().delivered,1);
  assert.equal(creates,1);
});

test('a restarted handler returns the saved receipt and keeps the original files',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'studio-order-test-'));
  const path=join(directory,'orders.sqlite');
  try {
    await t.test('accept before restart',async part=>{
      const {post}=await setup(part,path);
      assert.equal((await post(fixture)).status,201);
    });
    await t.test('recover on reopen',async part=>{
      const {db,post}=await setup(part,path);
      assert.equal((await post(fixture)).status,200);
      assert.deepEqual(JSON.parse(db.prepare('select payload from orders').get().payload),fixture);
    });
  } finally {
    for (const suffix of ['', '-wal', '-shm']) await rm(path+suffix,{force:true});
    await rmdir(directory);
  }
});
