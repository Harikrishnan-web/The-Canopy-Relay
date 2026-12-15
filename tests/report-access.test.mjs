import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setupReportAccess} from '../assets/report-access.js';

test('the admin entry point remains in documentation only on the public site',()=>{
  const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
  for(const page of ['index.html','scan.html'])assert.doesNotMatch(read(page),/admin\.html/i);
  assert.match(read('README.md'),/https:\/\/harikrishnan-web\.github\.io\/The-Canopy-Relay\/admin\.html/);
  assert.match(read('admin.html'),/id="login"/);
});

test('report changes require successful, current authorization',async t=>{
  const fields={},get=k=>fields[k]??={focus(){}};
  const dialog={querySelector:get,setAttribute(){},showModal(){this.open=true;},close(){this.open=false;}};
  const values=new Map([['canopy:period:a','100']]);
  const mocks={
    document:{body:{append(){}},createElement:()=>dialog,getElementById:get},
    localStorage:{setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}
  };
  for(const [key,value] of Object.entries(mocks)){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
  }
  let farm={id:'a',name:'Test'},refreshes=0;
  const gate=setupReportAccess({getFarm:()=>farm,refresh:()=>refreshes++,verify:async secret=>{
    if(secret!=='test-success')throw {code:'auth/invalid-credential'};
  }});
  const send=secret=>{get('input').value=secret;return get('form').onsubmit({preventDefault(){}});};
  gate.open(false);
  await send('bad');
  assert.equal(values.get('canopy:period:a'),'100');
  assert.equal(get('input').value,'');
  const cancelled=send('test-success');
  dialog.oncancel();
  await cancelled;
  assert.equal(refreshes,0);
  gate.open(false);
  const stale=send('test-success');
  farm.id='b';
  await stale;
  assert.deepEqual([...values],[['canopy:period:a','100']]);
  gate.close();
  farm.id='a';
  gate.open(false);
  await send('test-success');
  assert.ok(Number(values.get('canopy:period:a'))>100);
  gate.open(true);
  await send('bad');
  assert.equal(values.size,1);
  await send('test-success');
  assert.equal(values.size,0);
  assert.equal(refreshes,2);
});
