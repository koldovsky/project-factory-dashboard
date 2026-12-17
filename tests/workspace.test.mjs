import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'
import {openProject} from '../src/workspace/project.mjs'

test('invalid admission data fails before any worker runs',()=>{
 const cwd=fs.mkdtempSync(join(tmpdir(),'invalid-workspace-'))
 const path=join(cwd,'factory.json')
 for(const entry of [{id:'../bad'},{id:'task',approved:'yes'},{id:'task',approved:true,question:'What?'}]){
  fs.writeFileSync(path,JSON.stringify({version:1,name:'Test',tasks:[entry]}))
  assert.throws(()=>openProject(path,cwd,{}),/Invalid/)
 }
})

test('independent project tasks, stale approvals, changed files and immutable sources',{timeout:120000},async()=>{
 const cwd=fs.mkdtempSync(join(tmpdir(),'factory-integration-'))
 const write=(path,value)=>fs.writeFileSync(join(cwd,path),typeof value==='string'?value:JSON.stringify(value))
 for(const dir of ['original/lib','revision/lib','checks-a','checks-b'])fs.mkdirSync(join(cwd,dir),{recursive:true})
 write('original/lib/value.txt','old')
 write('revision/lib/value.txt','new')
 write('original/removed.txt','old')
 write('revision/added.txt','new')
 write('revision/.env','private')
 const tasks=['a','b'].map(id=>{
  const control='checks-'+id
  write(control+'/profile.json',{schemaVersion:1,id:'custom',description:'Check text',instructions:['Fix a text file.'],requiredCheckKinds:['command'],defaults:{maxAttempts:1}})
  write(control+'/task.json',{schemaVersion:1,id,profile:'custom',title:'Modify text',intent:'Update text',requirements:[{id:'R1',description:'New value',checkIds:['content']}],checks:[{id:'content',kind:'command',dependsOn:[],expectedCases:['text'],timeoutMs:10000,argv:['node','{control}/check.mjs']}],budget:{maxAttempts:1,agentTimeoutMs:60000}})
  write(control+'/check.mjs',`import fs from 'node:fs'
   const ok=fs.readFileSync(process.env.FACTORY_CANDIDATE_DIR+'/lib/value.txt','utf8')==='new'
   const status=ok?'passed':'failed'
   console.log(JSON.stringify({status,cases:[{id:'text',status}]}))
   process.exitCode=Number(!ok)`)
  return {id,candidate:'original',reference:'revision',control,baseline:true}
 })
 write('factory.json',{version:1,name:'Review queue',tasks})
 const proc=spawn(process.execPath,[fileURLToPath(new URL('../factory.mjs',import.meta.url)),'--project=factory.json','--port=4379'],{cwd,stdio:['ignore','pipe','inherit']})
 const url='http://127.0.0.1:4379'
 const get=async path=>await (await fetch(url+path)).json()
 try{
  let data=''
  for await(const chunk of proc.stdout){data+=chunk;if(data.includes(url))break}
  assert.ok(data.includes(url))
  const {nonce}=await get('/session')
  const post=(path,body,key=nonce)=>fetch(url+path,{method:'POST',headers:{origin:url,'x-intent':key},body:JSON.stringify(body)})
  const [a,b]=await get('/tasks')
  assert.equal(a.status,'NEEDS_CLARIFICATION')
  const request={id:b.id,revision:b.revision,values:{text:'Use new text'}}
  assert.equal((await post('/proposal',request,'bad')).status,419)
  const draft=await (await post('/proposal',request)).json()
  const approval={...request,hash:draft.hash,action:'approve'}
  assert.equal((await post('/decision',{...approval,id:a.id,revision:a.revision})).status,409)
  assert.equal((await post('/decision',approval)).status,202)
  assert.equal((await post('/decision',approval)).status,409)
  let after
  for(let i=0;i<100;i++){after=await get('/tasks');if(after[1].status==='ACCEPTED')break;await wait(200)}
  assert.equal(after[0].revision,a.revision)
  assert.equal(after[1].status,'ACCEPTED')
  assert.equal(after[1].tests,1)
  const change=await get('/files/b')
  assert.equal(change.verified,true)
  assert.equal(change.files['lib/value.txt'],'new')
  assert.equal(change.before['removed.txt'],'old')
  assert.equal(change.files['added.txt'],'new')
  assert.equal(change.omitted,1)
  assert.equal(change.files['.env'],undefined)
  assert.equal(fs.readFileSync(join(cwd,'original/lib/value.txt'),'utf8'),'old')
 }finally{proc.kill()}
})
