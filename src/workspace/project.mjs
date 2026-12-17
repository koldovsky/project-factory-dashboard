import fs from 'node:fs'
import {resolve,relative,dirname,join,isAbsolute} from 'node:path'
import {randomUUID} from 'node:crypto'

const excluded=['.git','node_modules']
const under=(base,path)=>{
 const rel=relative(base,path)
 return !isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('../')&&!rel.startsWith('..\\')
}
export function openProject(file,root,{treeManifest,sha256,loadControl,verifyControl}){
 const path=fs.realpathSync(file),base=dirname(path)
 const config=JSON.parse(fs.readFileSync(path,'utf8'))
 if(config?.version!==1||typeof config.name!=='string'||!config.name.trim()||!Array.isArray(config.tasks)||!config.tasks.length)throw Error('Expected version 1, name and nonempty tasks')
 const defs=Object.create(null),seen=new Set()
 function source(value,policy=false){
  if(typeof value!=='string'||!value||isAbsolute(value))throw Error('Expected a project-relative directory')
  const dir=fs.realpathSync(resolve(base,value))
  if(!under(base,dir)||under(dir,root)||under(root,dir)||!fs.statSync(dir).isDirectory())throw Error('Source outside project or overlaps run storage')
  const exclude=policy?[]:excluded
  return {dir,exclude,digest:treeManifest(dir,{exclude}).digest}
 }
 for(const item of config.tasks){
  const {id,question,analysisInstructions,approved,baseline}=item
  if(typeof id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/.test(id)||id.endsWith('.')||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(id)||seen.has(id.toLowerCase()))throw Error('Invalid or duplicate task ID')
  seen.add(id.toLowerCase())
  if((question!==undefined&&(typeof question!=='string'||!question.trim()))||(analysisInstructions!==undefined&&typeof analysisInstructions!=='string')||(approved!==undefined&&typeof approved!=='boolean')||(baseline!==undefined&&typeof baseline!=='boolean')||(approved&&question))throw Error('Invalid admission policy for '+id)
  if(item.exampleCount!=null&&(!Number.isInteger(item.exampleCount)||item.exampleCount<0||item.exampleCount>50))throw Error('Invalid exampleCount')
  const control=source(item.control,true),candidate=source(item.candidate),reference=item.reference===undefined?null:source(item.reference)
  for(const target of [candidate,reference].filter(Boolean)){
   if(under(target.dir,control.dir)||under(control.dir,target.dir))throw Error('Control must be separate from code')
  }
  const {task}=item.policyDigest?verifyControl(control.dir,item.policyDigest):loadControl(control.dir)
  if(task.id!==id)throw Error('Control task ID mismatch for '+id)
  if(fs.existsSync(join(control.dir,'seal.json'))&&!item.policyDigest)throw Error('Supply policyDigest for sealed controls')
  if(item.policyDigest&&!approved)throw Error('A sealed task requires explicit approval. Use a new unsealed control to revise requirements.')
  if(!approved&&fs.existsSync(join(control.dir,'decision.json')))throw Error('decision.json is reserved for approved requirements')
  defs[id]={id,exampleCount:item.exampleCount,question,analysisInstructions,control,candidate,reference,task,approved,baseline,policyDigest:item.policyDigest}
 }
 const fingerprint=sha256(JSON.stringify([config,defs]))
 return {defs,fingerprint,name:config.name,projectKey:sha256(path)}
}

export function stage(source,dest,treeManifest){
 fs.cpSync(source.dir,dest,{recursive:true,force:false,errorOnExist:true,filter:path=>!source.exclude.includes(relative(source.dir,path))&&!fs.lstatSync(path).isSymbolicLink()})
 if(treeManifest(dest).digest!==source.digest)throw Error('Project changed during execution. Review the new input and start a fresh batch.')
}

export function lock(directory){
 const file=join(directory,'owner.lock')
 const token=JSON.stringify({pid:process.pid,id:randomUUID()})
 try{fs.writeFileSync(file,token,{flag:'wx',mode:0o600})}
 catch(error){
  if(error.code!=='EEXIST')throw error
  throw Error('Workspace locked. Check the PID in '+file+' before removing a stale lock.')
 }
 process.on('exit',()=>{if(fs.existsSync(file)&&fs.readFileSync(file,'utf8')===token)fs.unlinkSync(file)})
 process.once('SIGINT',()=>process.exit(130))
 process.once('SIGTERM',()=>process.exit(143))
}

export function readChanges(folder,treeManifest,sha256){
 const dir=join(folder,'candidate'),beforeDir=join(folder,'before')
 const before=Object.create(null),files=Object.create(null)
 if(!fs.existsSync(dir)||!fs.existsSync(beforeDir))return {files,before}
 const prior=treeManifest(beforeDir,{exclude:excluded}),after=treeManifest(dir,{exclude:excluded})
 let remaining=4*1024*1024,omitted=0
 const names=[...new Set([...Object.keys(after.files),...Object.keys(prior.files)])]
 for(const name of names){
  if(prior.files[name]===after.files[name])continue
  if(/(^|\/)(\.env($|\.)|\.npmrc|\.netrc|\.ssh|id_rsa|credentials|.*\.(pem|key|p12)$)/i.test(name)){omitted++;continue}
  const pair=[]
  for(const [base,manifest,out] of [[dir,after,files],[beforeDir,prior,before]]){
   if(!Object.hasOwn(manifest.files,name))continue
   const path=join(base,name),stat=fs.lstatSync(path)
   if(!stat.isFile()||stat.nlink!==1||stat.size>256000||stat.size>remaining||fs.realpathSync(path)!==path)break
   const bytes=fs.readFileSync(path)
   if(bytes.includes(0)||!Buffer.from(bytes.toString()).equals(bytes)||sha256(bytes)!==manifest.files[name])break
   pair.push([out,bytes.toString()])
   remaining-=bytes.length
  }
  if(pair.length!==Number(name in prior.files)+Number(name in after.files)){omitted++;continue}
  for(const [out,text] of pair)out[name]=text
 }
 return {before,files,omitted,actual:after.digest}
}
