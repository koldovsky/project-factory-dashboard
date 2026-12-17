import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
test('workspace rejects stale writes and continues only the clarified task', {timeout:120000}, async()=>{
 const cwd=mkdtempSync(join(tmpdir(),'factory-integration-'))
 const proc=spawn(process.execPath,[fileURLToPath(new URL('../factory.mjs',import.meta.url)),'--port=4379'],{cwd,stdio:['ignore','pipe','inherit']})
 const url='http://127.0.0.1:4379'
 const rows=async()=>await (await fetch(url+'/tasks')).json()
 try{
  const ready=async()=>{let data='';for await(const chunk of proc.stdout){data+=chunk;if(data.includes(url))return}throw Error('No server')}
  await ready()
  const token=(await (await fetch(url+'/session')).json()).nonce
  const post=(path,body,key=token)=>fetch(url+path,{method:'POST',headers:{origin:url,'x-intent':key},body:JSON.stringify(body)})
  let current=await rows()
  for(let i=0;i<100&&current.filter(r=>r.status==='ACCEPTED').length<3;i++){await wait(200);current=await rows()}
  assert.equal(current.at(-1).status,'NEEDS_CLARIFICATION')
  const {id,revision}=current.at(-1)
  const request={id,revision,values:{text:'0671234567 → +380671234567'}}
  assert.equal((await post('/proposal',request,'stale')).status,419)
  const draft=await (await post('/proposal',request)).json()
  const approval={...request,hash:draft.hash,action:'approve'}
  assert.equal((await post('/decision',approval)).status,202)
  assert.equal((await post('/decision',approval)).status,409)
  let after=await rows()
  for(let i=0;i<100&&after.at(-1).status!=='ACCEPTED';i++){await wait(200);after=await rows()}
  assert.equal(after.at(-1).tests,7)
  assert.deepEqual(after.slice(0,3).map(r=>r.digest),current.slice(0,3).map(r=>r.digest))
  assert.deepEqual(await (await fetch(url+'/activity/'+id)).json(),[])
 }finally{proc.kill()}
})
