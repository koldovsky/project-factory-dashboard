function desk(token,agent,who,batchId,projectName){
 const $=id=>document.getElementById(id)
 const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 let en=localStorage.getItem('factory.lang')==='en'
 const t=(uk,english)=>en?english:uk
 const time=x=>x?new Date(x).toLocaleString(t('uk-UA','en-GB'),{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'—'
 const waiting=r=>['NEEDS_CLARIFICATION','RETURNED','IN_REVIEW'].includes(r.status)
 const state=()=>({ACCEPTED:t('Прийнято','Accepted'),FAILED:t('Відхилено','Failed'),ERROR:t('Помилка','Error'),QUEUED:t('У черзі','Queued'),CHECKING:t('Перевірка','Checking'),BASELINE:t('Початкова перевірка','Baseline'),CLAUDE:t('Виконується','Running'),NEEDS_CLARIFICATION:t('Уточнити вимоги','Needs input'),RETURNED:t('На доопрацюванні','Changes requested'),IN_REVIEW:t('На погодженні','Awaiting approval'),INTERRUPTED:t('Перервано','Interrupted')})
 const pages=()=>({tasks:t('Задачі','Tasks'),monitor:t('Моніторинг','Monitor'),trace:t('Запуски','Runs'),gates:t('Перевірки','Checks'),cost:t('Витрати','Cost'),evidence:t('Докази','Evidence')})
 let items=[],selected,filter='all',last='',serial=0,view='tasks',focused='',tab='',langDraft,lastReview
 function progress(l){
  if(!l)return ''
  const label=l.phase==='checking'?t('Перевірка','Checking'):l.type==='call'?t('Виклик','Call'):l.type==='result'?t('Результат','Result'):l.type==='response'?t('Відповідь','Response'):l.role==='analysis'?t('Аналіз вимог','Analyzing'):l.phase==='starting'?t('Запуск','Starting'):t('Агент працює','Working')
  return '<span class="live">'+label+(l.name?' · '+esc(l.name):'')+' · '+t('Подій','Events')+' '+esc(l.count)+' <time data-start="'+esc(l.at)+'"></time></span>'
 }
 function tick(){
  for(const el of document.querySelectorAll('time[data-start]'))el.textContent=' · '+Math.max(0,Math.floor((Date.now()-Date.parse(el.dataset.start))/1000))+t(' с',' s')
 }
 setInterval(tick,1000)
 const pill=r=>'<span class="pill '+(waiting(r)?'wait':r.status==='ACCEPTED'?'ok':['FAILED','INTERRUPTED','ERROR'].includes(r.status)?'fail':'busy')+'">'+esc(state()[r.status]||r.status)+'</span>'
 const trace=r=>r.run?'<a href="#trace/'+encodeURIComponent(r.run.key)+'">'+t('Хід виконання','Run timeline')+' ↗</a>':''
 const money=x=>x==null?'—':'$'+Number(x).toFixed(4)
 const count=r=>r.total?esc(r.tests??0)+' / '+esc(r.total):'—'
 const duration=x=>x==null?'—':(x/1000).toFixed(2)+t(' с',' s')
 const tags=()=>({passed:t('Пройдено','Passed'),failed:t('Помилка','Failed'),created:t('Створено','Created'),building:t('Реалізація','Building'),evaluating:t('Перевірка','Evaluating'),accepted:t('Прийнято','Accepted'),rejected:t('Відхилено','Rejected'),running:t('Виконується','Running'),pass:t('Успіх','Pass'),fail:t('Збій','Fail'),blocked:t('Заблоковано','Blocked'),interrupted:t('Перервано','Interrupted'),'attempt-failed':t('Спроба невдала','Attempt failed')})
 const status=s=>esc(tags()[s]||s)
 const runLink=r=>'<a href="#trace/'+encodeURIComponent(r.key)+'">'+esc(r.id)+'</a>'
 function route(){
  const [key,id]=location.hash.slice(1).split('/')
  if(key==='tasks'&&['accepted','pending'].includes(id)){filter=id;$('search').value=''}
  else if(key==='tasks'){filter='all';$('search').value=''}
  view=Object.hasOwn(pages(),key)?key:'tasks'
  try{focused=decodeURIComponent(id||'')}catch{focused=''}
  if($('drawer').open)$('drawer').close()
  render()
 }
 function render(){
  document.documentElement.lang=t('uk','en');document.title=pages()[view]+' · '+(projectName||'Factory Control Room')
  $('lang').textContent=$('switch').textContent=t('EN','UA')
  $('lang').title=t('English','Українська')
  $('mode').textContent=(agent?t('Агент','Agent'):t('Без LLM','No LLM'))+' / '+who.actor
  $('project').textContent=projectName||'Factory Control Room'
  $('close').ariaLabel=t('Закрити','Close')
  $('nav').innerHTML=Object.entries(pages()).map(([k,l])=>'<a class="'+(k===view?'current':'')+'" href="#'+k+'">'+l+'</a>').join('')
  $('heading').textContent=view==='tasks'?t('Черга задач','Task queue'):pages()[view]
  $('filters').hidden=view!=='tasks'
  const queue=items.filter(waiting).length
  const accepted=items.filter(r=>r.status==='ACCEPTED').length
  const runs=items.flatMap(r=>[r.run,r.before]).filter(Boolean).sort((a,b)=>String(b.startedAt).localeCompare(String(a.startedAt)))
  const analysis=items.flatMap(r=>r.analysis||[])
  const spend=runs.reduce((sum,r)=>sum+(r.cost?.usd||0),0)+analysis.reduce((sum,r)=>sum+(r.cost||0),0)
  const active=runs.filter(r=>r.running).length
  const cards=[[t('Виконуються','Running'),active,'monitor'],[t('Очікують рішення','Needs review'),queue,'tasks/pending'],[t('Завершено успішно','Accepted'),accepted+' / '+items.length,'tasks/accepted'],[t('Вартість за API','API equivalent'),(runs.some(r=>r.agent!=='manual'&&r.cost?.usd==null)?'≥ ':'')+money(spend),'cost']]
  $('stats').innerHTML=cards.map(([label,v,to],i)=>'<a href="#'+to+'"><small>'+label+'</small><strong class="'+(i===1?'amber':i===2?'green':'')+'">'+v+'</strong></a>').join('')
  const table=(cols,lines)=>'<div class="table"><table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody id="list">'+(lines.join('')||'<tr><td colspan="7">'+t('Немає записів','No matching records')+'</td></tr>')+'</tbody></table></div>'
  const tr=(...cells)=>'<tr>'+cells.map(s=>'<td>'+s+'</td>').join('')+'</tr>'
  const taskButton=(r,name=r.title||r.id,action='summary')=>'<button class="name" data-id="'+esc(r.id)+'" data-action="'+action+'">'+esc(name)+'</button>'
  const task=t('Задача','Task'),run=t('Запуск','Run'),st=t('Стан','Status'),cost=t('Вартість','Cost'),dur=t('Тривалість','Duration'),actor=t('Виконавець','Agent'),attempt=t('Спроба','Attempt')
  const area=$('workspace')
  if(view==='tasks'){
   $('all').textContent=t('Усі','All')+' · '+items.length
   $('pending').textContent=t('Потребують рішення','Needs review')+' · '+queue
   $('accepted').textContent=t('Прийняті','Accepted')+' · '+accepted
   $('search').placeholder=t('Знайти задачу','Find a task')
   $('search').ariaLabel=$('search').placeholder
   for(const b of document.querySelectorAll('[data-filter]'))b.classList.toggle('active',filter===b.dataset.filter)
   const shown=items.filter(r=>(filter==='all'||(filter==='pending'?waiting(r):r.status==='ACCEPTED'))&&[r.id,r.title].join(' ').toLowerCase().includes($('search').value.trim().toLowerCase())).sort((a,b)=>Number(waiting(b))-Number(waiting(a))||String(b.run?.startedAt).localeCompare(String(a.run?.startedAt)))
   area.innerHTML=table([task,st,t('Тести','Tests'),actor,cost,t('Остання подія','Last event'),''],shown.map(r=>tr(taskButton(r)+'<small>'+(r.title&&r.title!==r.id?esc(r.id)+' · ':'')+(r.run?runLink(r.run):t('Без запуску','No run yet'))+'</small>',pill(r),count(r),esc(r.run?.agent||'—')+(agent?'<br><button class="promptLink" data-id="'+esc(r.id)+'" data-action="prompts">'+t('Промпти','Prompts')+'</button> · <button class="promptLink" data-id="'+esc(r.id)+'" data-action="activity">'+t('Події','Events')+'</button>':''),money(r.run?.cost?.usd),r.live?'<button class="promptLink" data-id="'+esc(r.id)+'" data-action="activity">'+progress(r.live)+'</button>':time(r.run?.endedAt||r.run?.startedAt||r.decisions?.at(-1)?.at),'<button data-id="'+esc(r.id)+'" data-action="'+(waiting(r)?'review':r.run?'code':'summary')+'" class="'+(waiting(r)?'primary':'')+'">'+(waiting(r)?t('Розглянути →','Review →'):r.run?t('‹/› Код','‹/› Code'):t('Деталі','Details'))+'</button>')))
  }else if(view==='monitor'){
   area.innerHTML='<h3>'+t('Виконання задач','Task activity')+'</h3>'+items.map(r=>'<section class="flow">'+taskButton(r)+pill(r)+(r.live?'<button class="promptLink" data-id="'+esc(r.id)+'" data-action="activity">'+progress(r.live)+'</button>':'')+'<div class="steps">'+[t('Вимоги','Requirements'),...(r.baseline?[t('Базова перевірка','Baseline')]:[]),t('Реалізація','Implementation'),t('Приймання','Acceptance')].map((s,i)=>'<span class="'+(i<[Number(!waiting(r)),r.before&&!r.before.running?2:0,r.run&&!r.run.running?(r.baseline?3:2):0,r.status==='ACCEPTED'?4:0].reduce((x,y)=>Math.max(x,y))?'done':'')+'">'+s+'</span>').join('')+'</div>'+trace(r)+'</section>').join('')
  }else if(view==='trace'){
   const chosen=runs.find(r=>r.key===focused||r.id===focused)
   const row=chosen&&items.find(r=>[r.run,r.before].includes(chosen))
   const list=table([run,st,actor,t('Спроби','Attempts'),dur,cost,t('Початок','Started')],runs.map(r=>tr(runLink(r),status(r.outcome),esc(r.agent),esc(r.attempts),duration(r.durationMs),money(r.cost?.usd),time(r.startedAt))))
   area.innerHTML=chosen?'<section><div class="bar"><a href="#trace">← '+pages().trace+'</a><h3>'+esc(chosen.id)+'</h3>'+status(chosen.outcome)+(row?taskButton(row,t('Код задачі','Task code'),'code')+(agent&&chosen.id===row.run?.id?taskButton(row,t('Промпти','Prompts'),'prompts')+taskButton(row,t('Відповіді й інструменти','Responses & tools'),'activity'):''):'')+'</div>'+chosen.events.map(e=>'<div class="event">'+(e.durationMs?'<progress max="'+Math.max(chosen.durationMs||0,e.durationMs)+'" value="'+esc(e.durationMs)+'"></progress>':'')+'<small>'+time(e.at)+' · '+esc(e.actor)+' '+(e.attempt?attempt+' '+esc(e.attempt):'')+'</small><b>'+status(e.title)+'</b> '+duration(e.durationMs)+(e.detail?'<pre>'+esc(e.detail)+'</pre>':'')+'</div>').join('')+'</section>':list
  }else if(view==='gates'){
   area.innerHTML=table([run,t('Перевірка','Gate'),st,t('Тестові випадки','Cases'),dur],runs.flatMap(r=>r.gates.map(g=>tr(runLink(r),esc(g.id),status(g.status),'<div class="cases">'+(g.cases||[]).map(c=>'<span class="'+(c.status==='passed'?'green':'amber')+'" title="'+esc(c.details||c.status)+'">'+(c.status==='passed'?'✓ ':'✕ ')+esc(c.id)+'</span>').join('')+'</div>'+esc(g.detail),duration(g.durationMs)))))
  }else if(view==='cost'){
   const analysisTable=analysis.length?'<h3>'+t('Аналіз вимог','Requirements analysis')+'</h3>'+table([t('Час','Time'),t('Модель','Model'),st,dur,cost],analysis.map(a=>tr(time(a.at),esc(a.model),esc(a.status),duration(a.duration),money(a.cost)))).replace('id="list"','id="analyses"'):''
   const max=Math.max(.000001,...runs.map(r=>r.cost?.usd||0))
   const bars=runs.filter(r=>r.agent!=='manual').map(r=>'<div class="costbar">'+runLink(r)+'<progress max="'+max+'" value="'+esc(r.cost?.usd||0)+'"></progress><code>'+money(r.cost?.usd)+'</code></div>').join('')
   area.innerHTML=analysisTable+(bars?'<section>'+bars+'</section>':'')+'<p>'+t('Вартість прийнятої зміни','Cost per accepted change')+' · '+(accepted?money(spend/accepted):'—')+' · '+t('усі спроби, за наявними звітами CLI','all attempts with available CLI reports')+'</p>'+table([run,actor,t('Модель','Model'),t('Вхід / вихід','Input / output'),dur,cost],runs.flatMap(r=>r.agents.map(a=>tr(runLink(r),esc(a.label),esc(a.model||'—'),esc(a.cost.tokens?.input||0)+' / '+esc(a.cost.tokens?.output||0),duration(a.durationMs),money(a.cost.usd)))))
  }else{
   area.innerHTML=table([task,t('Політика SHA-256','Policy SHA-256'),run,t('Артефакти','Artifacts'),t('Перевірки','Checks')],items.map(r=>tr(taskButton(r),r.digest?'<code title="'+esc(r.digest)+'">'+esc(r.digest.slice(0,16))+'…</code>':'—',r.run?runLink(r.run):'—',r.run?.integrity?.ok===true?t('✓ Перевірено','✓ Verified'):t('Не підтверджено','Unverified'),count(r))))+items.filter(r=>r.run).map(r=>'<details><summary>'+esc(r.id)+' · '+t('Вимога → перевірки','Requirement → checks')+'</summary><p>'+esc(r.rule)+'</p><code>'+esc(r.digest)+'</code>'+r.run.gates.map(g=>'<p>'+esc(g.id)+' → '+(g.cases||[]).map(c=>esc(c.id)+' '+status(c.status)).join(' · ')+'</p>').join('')+trace(r)+'</details>').join('')
  }
 }
 async function request(path,body,retry=true){
  const res=await fetch(path,body?{method:'POST',headers:{'X-Intent':token,'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  if(res.status===419&&retry){
   const current=await request('/session')
   if(current.actor!==who.actor||current.role!==who.role||current.batch!==batchId)throw Error(t('Сеанс змінився. Оновіть сторінку.','Session changed. Reload this page.'))
   token=current.nonce
   return request(path,body,false)
  }
  if(res.status===502)throw Error(t('Агент не повернув перевіреного результату. Перевірте авторизацію та спробуйте ще раз.','No validated response. Check agent authentication and retry.'))
  if(res.status===429)throw Error(t('Агент уже аналізує вимогу. Зачекайте.','Analysis in progress. Please wait.'))
  if(res.status===402)throw Error(t('Вичерпано ліміт аналізів цієї задачі.','Analysis limit reached for this task.'))
  if(!res.ok)throw Error(res.status===409?t('Версія змінилася. Відкрийте задачу ще раз.','Revision changed. Reopen the task.'):res.status===403?t('Недостатньо прав','Insufficient permissions'):t('Перевірте запит і спробуйте ще раз.','Check your request and retry.'))
  return res.json()
 }
 let pollId=0
 async function poll(){
  const version=++pollId
  try{
   const next=await request('/tasks')
   if(version!==pollId)return
   $('connection').textContent=t('Оновлено ','Updated ')+new Date().toLocaleTimeString(t('uk-UA','en-GB'))
   const key=JSON.stringify(next)
   if(last===key)return
   last=key;items=next;render()
   const fresh=items.find(i=>i.id===selected?.id)
   if(fresh&&tab==='activity'){
    const changed=fresh.revision!==selected.revision||!!fresh.run!==!!selected.run
    const update=JSON.stringify(fresh.live)!==JSON.stringify(selected.live)||fresh.analysis.length!==selected.analysis.length
    selected=fresh
    if(changed){$('status').innerHTML=pill(fresh);tabs(fresh)}
    if(update||changed)activity(fresh,true)
   }else if(fresh&&fresh.revision!==selected.revision)openTask(fresh,'summary')
   else if(fresh){
    selected=fresh
    if(tab==='review'&&$('progress'))$('progress').innerHTML=progress(fresh.live)
   }
  }catch{$('connection').textContent=t('Немає зв’язку · повторюємо запит','Offline · reconnecting')}
 }
 function promptCard(item){
  const card=document.createElement('section')
  const label=item.role==='analysis'?t('Аналіз вимог','Requirements analyst'):t('Виконавець','Maker')
  const source={recorded:t('Записано','Recorded'),rebuilt:t('Відтворено з артефактів','Reconstructed from artifacts'),missing:t('Текст недоступний','Text unavailable'),preview:t('Попередній перегляд · не надіслано','Preview · not sent')}
  card.innerHTML='<div class="bar"><b>'+label+(item.attempt?' · '+t('спроба ','attempt ')+esc(item.attempt):'')+'</b><small>'+esc(item.model||'')+' '+(item.at?time(item.at):'')+'</small></div><p class="green">'+esc(source[item.source])+'</p>'
  if(!item.text)return card
  const actions=document.createElement('div')
  actions.className='bar'
  const copy=document.createElement('button')
  copy.type='button';copy.textContent=t('Копіювати промпт','Copy prompt')
  copy.onclick=async()=>{
   try{await navigator.clipboard.writeText(item.text);copy.textContent=t('✓ Скопійовано','✓ Copied')}
   catch{window.prompt(t('Скопіюйте промпт','Copy prompt'),item.text)}
  }
  const download=document.createElement('a')
  download.href='data:text/plain;charset=utf-8,'+encodeURIComponent(item.text)
  download.download=selected.id+'-'+item.role+'-'+item.hash.slice(0,10)+'.txt'
  download.textContent=t('Зберегти .txt ↓','Save .txt ↓')
  actions.append(copy,download)
  const pre=document.createElement('pre')
  pre.textContent=item.text
  const digest=document.createElement('small')
  digest.textContent='SHA-256 · '+item.hash
  card.append(actions,pre,digest)
  if(item.schema){
   const details=document.createElement('details')
   details.innerHTML='<summary>'+t('Схема відповіді JSON','JSON response schema')+'</summary><pre>'+esc(JSON.stringify(item.schema,null,2))+'</pre>'
   card.append(details)
  }
  return card
 }
 let activityId=0,downloadUrl,follow=true
 function releaseDownload(){if(downloadUrl)URL.revokeObjectURL(downloadUrl);downloadUrl=null}
 async function activity(r,refresh=false){
  const version=++activityId
  const gen=serial,body=$('content')
  if(!refresh)body.textContent=t('Читаємо події…','Reading events…')
  try{
   const entries=await request('/activity/'+encodeURIComponent(r.id))
   if(gen!==serial||version!==activityId)return
   const top=body.scrollTop
   const expanded=new Map(Array.from(body.querySelectorAll('details'),d=>[d.dataset.key,d.open]))
   const focus=document.activeElement?.closest('details')?.dataset.key
   releaseDownload()
   body.innerHTML=''
   if(!entries.length)body.textContent=['QUEUED','BASELINE','CLAUDE'].includes(r.status)?state()[r.status]+'…':t('Поки немає завершених викликів агента.','No completed agent calls yet.')
   const pretty=value=>esc(typeof value==='string'?value:JSON.stringify(value,null,2))
   for(const [index,entry] of entries.entries()){
    const card=document.createElement('section')
    const calls=entry.events.filter(e=>e.type==='call')
    card.innerHTML='<div class="bar"><b>'+ (entry.role==='maker'?t('Виконавець · спроба ','Maker · attempt ')+esc(entry.attempt):t('Аналіз вимог','Requirements analyst'))+'</b><small>'+esc(entry.model)+' · '+time(entry.at)+(entry.live?'':' · '+duration(entry.duration)+' · '+money(entry.cost))+'</small></div>'
    if(entry.live){
     const latest=entry.events.at(-1)
     card.innerHTML+='<div class="watch" role="status">'+progress({...entry,type:latest?.type,name:calls.find(c=>c.id===latest?.id)?.name,count:entry.events.length})+'<button type="button" class="promptLink" id="follow" aria-pressed="'+follow+'">'+(follow?t('Зупинити прокрутку','Pause scrolling'):t('До останньої події ↓','Follow latest ↓'))+'</button></div>'
    }
    if(!entry.stream)card.innerHTML+='<p class="amber">'+t('Для цієї спроби не записано події інструментів.','Tool events were not recorded for this attempt.')+'</p>'
    else card.innerHTML+='<p>'+t('Викликів інструментів','Tool calls')+' · '+calls.length+'　'+t('Ходів','Turns')+' · '+esc(entry.turns??'—')+'</p>'
    if(entry.partial||entry.failed)card.innerHTML+='<p class="amber">'+t('Неповний або невдалий запуск','Incomplete or failed run')+'</p><pre>'+pretty(entry.error||'')+'</pre>'
    if(entry.final&&!entry.live)card.innerHTML+='<details open><summary>'+t('Фінальна відповідь','Final response')+'</summary><pre>'+pretty(entry.final)+'</pre></details>'
    for(const [eventIndex,e] of entry.events.entries()){
     const name=calls.find(c=>c.id===e.id)?.name
     const label=e.type==='response'?t('Відповідь','Response'):e.type==='call'?t('Виклик','Call')+' · '+esc(e.name):t('Результат','Result')+' · '+esc(name)+(e.error?' ✕':'')
     const pending=e.type==='call'&&entry.live&&!entry.events.some(x=>x.type==='result'&&x.id===e.id)
     card.insertAdjacentHTML('beforeend','<details data-event="'+eventIndex+'"><summary>'+time(e.at)+'　'+label+(pending?' …':'')+'</summary><small>'+esc(e.id)+'</small><pre>'+pretty(e.text??e.args??e.content)+'</pre></details>')
    }
    if(entry.usage)card.innerHTML+='<details><summary>'+t('Використання токенів','Token usage')+'</summary><pre>'+pretty(entry.usage)+'</pre></details>'
    for(const detail of card.querySelectorAll('details')){
     const key=index+'-'+(detail.dataset.event??detail.firstChild.textContent)
     detail.dataset.key=key
     if(expanded.has(key))detail.open=expanded.get(key)
    }
    if(entry.live){
     body.prepend(card)
     const button=$('follow')
     const setFollow=value=>{
      follow=value
      button.setAttribute('aria-pressed',String(value))
      button.textContent=value?t('Зупинити прокрутку','Pause scrolling'):t('До останньої події ↓','Follow latest ↓')
      if(value)card.querySelector('details[data-event]:last-of-type')?.scrollIntoView({block:'nearest'})
     }
     button.onclick=()=>setFollow(!follow)
     card.addEventListener('click',event=>{if(event.target.closest('summary'))setFollow(false)})
     card.onwheel=event=>{if(event.deltaY<0)setFollow(false)}
    }
    else body.append(card)
   }
   if(entries.length){
    const download=document.createElement('a')
    download.download=r.id+'-events.json'
    const url=URL.createObjectURL(new Blob([JSON.stringify(entries,null,2)],{type:'application/json'}))
    download.href=url
    download.textContent=t('Зберегти події JSON ↓','Download events JSON ↓')
    body.prepend(download)
    downloadUrl=url
    if(refresh){
     body.scrollTop=top
     for(const d of body.querySelectorAll('details'))if(d.dataset.key===focus)d.firstChild.focus({preventScroll:true})
    }
    if(follow&&$('follow'))$('follow').closest('section').querySelector('details[data-event]:last-of-type')?.scrollIntoView({block:'nearest'})
    tick()
   }
  }catch(e){if(gen===serial&&version===activityId)body.textContent=e.message}
 }
 async function prompts(r){
  const gen=serial,body=$('content')
  body.textContent=t('Читаємо журнал…','Reading log…')
  try{
   const entries=await request('/prompts/'+encodeURIComponent(r.id))
   if(gen!==serial)return
   body.innerHTML='<small>'+t('Текст, який фабрика передає агенту. Внутрішні інструкції моделі та її відповіді сюди не входять.','Input supplied to the agent by the factory. Excludes internal instructions and model responses.')+'</small>'
   if(!agent){body.append(t('У цьому режимі агенти не викликались.','No agents were called in this mode.'));return}
   for(const entry of entries)body.append(promptCard(entry))
   if(!entries.some(x=>x.role==='maker')){
    const msg=document.createElement('p')
    msg.textContent=t('Виконавець ще не запускався.','The maker has not run yet.')
    body.append(msg)
   }
   if(waiting(r)&&!r.draft&&['owner','author'].includes(who.role)){
    const link=document.createElement('button')
    link.dataset.tab='review'
    link.textContent=t('Рішення → Переглянути промпт','Decision → Preview prompt')
    body.append(link)
   }
  }catch(e){if(gen===serial)body.textContent=e.message}
 }
 function tabs(r){
  $('tabs').innerHTML=[['summary',t('Деталі','Details')],...(waiting(r)?[['review',t('Рішення','Decision')]]:[]),...(r.run?[['code',t('Зміни коду','Code changes')]]:[]),['prompts',t('Промпти','Prompts')],['activity',t('Відповіді й інструменти','Responses & tools')],['history',t('Історія','History')]].map(([id,title])=>'<button data-tab="'+id+'" class="'+(id===tab?'active':'')+'">'+title+'</button>').join('')
 }
 function openTask(r,section){
  releaseDownload();follow=true
  if($('decision')&&selected?.revision===r.revision)langDraft=Object.fromEntries(new FormData($('decision')))
  else if(selected?.revision!==r.revision){langDraft=null;lastReview=null}
  selected=r;serial++;tab=section
  $('title').textContent=r.title||r.id
  $('status').innerHTML=pill(r)
  tabs(r)
  if(!$('drawer').open)$('drawer').showModal()
  const body=$('content');body.scrollTop=0;body.innerHTML=''
  if(tab==='activity')return activity(r)
  if(tab==='prompts')return prompts(r)
  if(tab==='review')return review(r)
  if(tab==='code'&&r.run)return code(r)
  if(tab==='history'){
   const entries=(r.decisions||[]).map(x=>[x.at,x.action==='approve'?t('Погоджено','Approved'):x.action==='submit'?t('Надіслано','Submitted'):t('Повернено','Returned'),[x.actor,x.text,x.comment,x.hash].filter(Boolean).join(' · ')])
   if(!entries.length&&r.answer)entries.push([r.answer.at,t('Погоджено','Approved'),r.answer.rule])
   for(const run of [r.before,r.run])if(run)entries.push([run.startedAt,run.id,run.outcome+' · '+(run.agent||'manual')+' · '+t('спроби','attempts')+' '+(run.attempts||0)])
   body.innerHTML=entries.map(([date,title,text])=>'<section><small>'+time(date)+'</small><h3>'+esc(title)+'</h3>'+esc(text)+'</section>').join('')||'<p>'+t('Рішення ще не ухвалено.','No decision yet.')+'</p>'
   return
  }
  body.innerHTML='<h3>'+t('Вимоги','Requirements')+'</h3><p>'+esc(r.question)+'</p><p>'+esc(r.answer?.rule||r.rule)+'</p>'+(r.answer?'<p>'+esc(r.answer.kind==='agent'?t('Вимогу проаналізував агент','Analyzed by the agent'):t('Правило від автора','Human rule'))+' · ' +time(r.answer.at)+'</p>'+examples(r.answer.tests):'')+(waiting(r)?'<button class="primary" data-tab="review">'+t('Розглянути вимогу →','Review requirement →')+'</button>':'<section><h3>'+t('Приймання','Acceptance')+' · '+count(r)+'</h3>'+esc(r.run?.failure||'')+'<p>'+trace(r)+'</p><small>'+t('SHA-256 політики','Policy SHA-256')+'</small><code>'+esc(r.digest)+'</code></section>')
 }
 function examples(tests){
  return tests?.length?'<pre>'+tests.map(([input,expected])=>esc(JSON.stringify(input)+' → '+JSON.stringify(expected))).join('\n')+'</pre>':''
 }
 function review(r){
  const area=$('content'),author=who.role==='author',viewer=who.role==='viewer',canEdit=!r.draft&&(author||who.role==='owner')
  const prior=r.decisions?.at(-1)
  const turns=r.conversation||[]
  area.innerHTML='<section class="brief"><small>'+t('Поточні вимоги','Current requirements')+'</small><p>'+esc(r.rule)+'</p></section>'+
   (prior?.action==='return'?'<section>'+esc(prior.actor)+' · '+esc(prior.comment)+'</section>':'')+
   '<div id="dialogue">'+turns.map(x=>'<details><summary>'+esc(x.owner)+'</summary><pre>'+esc(x.analyst)+'</pre></details>').join('')+'</div>'+
   (r.draft?'<section><small>'+t('Автор','Author')+' · '+esc(r.draft.author)+'</small>'+esc(r.draft.text)+'</section>':'')+
   '<form id="decision">'+(viewer||author&&r.draft?'':'<label id="question">'+esc(r.draft?t('Зауваження для повернення','Feedback if requesting changes'):turns.at(-1)?.analyst||r.question||t('Уточніть вимогу','Clarify the requirement'))+'</label><textarea id="reply" name="text" aria-labelledby="question" maxlength="'+(canEdit?6000:500)+'" placeholder="'+(canEdit?t('Дайте відповідь або вставте вимоги повністю…','Reply or paste the full requirements…'):t('Причина повернення','Reason for returning'))+'"></textarea>')+
   (canEdit?'<small>'+(agent?t('Агент проаналізує відповідь.','An agent will analyze your reply.'):t('Офлайн · ваша відповідь стане правилом для погодження. Інструменти не викликаються.','Offline · your reply becomes the rule for approval. No tools will run.'))+'</small><div class="bar">'+(agent?'<button type="button" id="previewPrompt">'+t('Промпт','Prompt')+'</button>':'')+'<button class="primary" type="button" id="previewBtn">'+(agent?t('Відповісти агенту →','Send response →'):t('Переглянути правило →','Preview rule →'))+'</button></div>':'')+
   '<div id="progress"></div><div id="previewText"></div><div id="preview"></div><p id="err" role="alert"></p>'+
   (viewer||author&&r.draft?'':'<div class="bar">'+(author?'':'<button type="button" id="back">'+t('Повернути на доопрацювання','Request changes')+'</button>')+'<button type="submit" class="primary" hidden disabled id="approve">'+(author?t('Надіслати на погодження','Submit for approval'):agent?t('Погодити й запустити','Approve and run'):t('Погодити','Approve'))+'</button></div>')+'</form>'
  const form=$('decision')
  let hash='',seq=0
  const data=()=>({id:r.id,revision:r.revision,values:Object.fromEntries(new FormData(form))})
  function preview(draft){
   if(draft.question){
    $('preview').replaceChildren()
    $('question').textContent=draft.question
    const previous=form.elements.text.value
    if(previous){
     const record=document.createElement('details')
     record.innerHTML='<summary>'+esc(previous)+'</summary><p>'+esc(draft.question)+'</p>'
     $('dialogue').append(record)
     form.elements.text.value=''
    }
    form.elements.text.focus()
    return
   }
   hash=draft.hash
   $('preview').innerHTML='<section><h3>'+t('Правило до виконання','Proposed rule')+(draft.meta?' · '+duration(draft.meta.duration)+' · '+money(draft.meta.cost):'')+'</h3><p class="rule">'+esc(draft.rule)+'</p>'+examples(draft.tests)+'<small>SHA-256 · '+esc(hash.slice(0,16))+'</small></section><p>'+t('Перевірте правило перед погодженням задачі ','Check the rule before approving task ')+esc(r.id)+'.</p>'
   if($('approve')){$('approve').disabled=false;$('approve').hidden=false}
  }
  if(r.draft)preview(r.draft)
  if(canEdit){
   if(langDraft){for(const [k,v] of Object.entries(langDraft))if(form.elements[k])form.elements[k].value=v;langDraft=null}
   if(lastReview)preview(lastReview)
   form.oninput=e=>{seq++;lastReview=null;hash='';$('previewText').replaceChildren();$('approve').disabled=true;$('approve').hidden=true;$('preview').innerHTML='';$('err').textContent=''}
   let previewSeq=0
   if($('previewPrompt'))$('previewPrompt').onclick=async()=>{
    const requestId=++previewSeq,version=seq
    const payload=data()
    if(!payload.values.text.trim()){$('err').textContent=t('Введіть відповідь.','Enter your response.');return}
    $('err').textContent=''
    try{
     const item=await request('/prompt-preview',payload)
     if(form.isConnected&&requestId===previewSeq&&version===seq)$('previewText').replaceChildren(promptCard(item))
    }catch(e){if(form.isConnected)$('err').textContent=e.message}
   }
   $('previewBtn').onclick=async()=>{
    lastReview=null
    const n=++seq
    $('previewText').replaceChildren()
    const button=$('previewBtn')
    const values=data().values
    if(!values.text.trim()){$('err').textContent=t('Введіть відповідь.','Enter your response.');return}
    hash='';$('approve').disabled=true;$('approve').hidden=true;button.disabled=true
    $('preview').textContent=agent?t('Агент аналізує відповідь…','The agent is analyzing the response…'):''
    $('err').textContent=''
    try{
     const draft=await request('/proposal',data())
     if(n===seq&&form.isConnected){lastReview=draft;preview(draft)}
    }catch(e){if(form.isConnected&&n===seq){$('preview').textContent='';$('err').textContent=e.message}}
    finally{button.disabled=false}
   }
  }
  async function submit(action){
   const comment=action==='return'?form.elements.text.value.trim():''
   if(comment.length>500){$('err').textContent=t('Скоротіть причину до 500 знаків.','Limit the reason to 500 characters.');return}
   if(action==='return'&&!comment){$('err').textContent=t('Додайте причину повернення.','Give a reason for requesting changes.');return}
   const payload={...data(),hash,comment,action}
   for(const field of form.elements)field.disabled=true
   try{
    await request('/decision',payload)
    if(form.isConnected){
     if(agent&&action==='approve')openTask(r,'activity')
     else $('drawer').close()
    }
    await poll()
   }catch(e){if(form.isConnected){$('err').textContent=e.message;for(const field of form.elements)field.disabled=false;$('approve').disabled=!hash}}
  }
  form.onsubmit=e=>{e.preventDefault();if(hash&&$('approve')&&!$('approve').disabled)submit(author?'submit':'approve')}
  if($('back'))$('back').onclick=()=>submit('return')
 }
 function lineDiff(oldText,newText){
  const lines=text=>text.match(/[^\n]*\n|[^\n]+$/g)||[]
  const a=lines(oldText),b=lines(newText),out=[]
  function emit(prefix,line){
   out.push(prefix+' '+line.replace(/\r?\n$/,''))
   if(!line.endsWith('\n'))out.push('\\ '+t('Немає переносу в кінці файлу','No newline at end of file'))
  }
  let i=0,end=a.length,stop=b.length
  while(i<end&&a[i]===b[i])emit(' ',a[i++])
  while(end>i&&stop>i&&a[end-1]===b[stop-1]){end--;stop--}
  // Bound memory for large rewrites by replacing the entire changed region.
  const start=i,width=stop-start+1,size=(end-start+1)*width
  const lengths=size<=2000000?new Uint32Array(size):null
  const at=(x,y)=>(x-start)*width+y-start
  if(lengths)for(let x=end-1;x>=start;x--)for(let y=stop-1;y>=start;y--){
   lengths[at(x,y)]=a[x]===b[y]?1+lengths[at(x+1,y+1)]:Math.max(lengths[at(x+1,y)],lengths[at(x,y+1)])
  }
  let j=start
  while(i<end||j<stop){
   if(i<end&&j<stop&&a[i]===b[j]){emit(' ',a[i++]);j++}
   else if(j===stop||i<end&&(!lengths||lengths[at(i+1,j)]>=lengths[at(i,j+1)]))emit('-',a[i++])
   else emit('+',b[j++])
  }
  while(i<a.length)emit(' ',a[i++])
  return out
 }
 async function code(r){
  const generation=serial
  const area=$('content')
  area.textContent=t('Читаємо файли…','Reading files…')
  try{
   const loaded=await request('/files/'+encodeURIComponent(r.id))
   if(serial!==generation)return
   const {files,before={}}=loaded
   const names=[...new Set([...Object.keys(files),...Object.keys(before)])]
   const added=n=>!Object.hasOwn(before,n)
   const deleted=n=>!Object.hasOwn(files,n)
   const changed=n=>added(n)||deleted(n)||before[n]!==files[n]
   names.sort((a,b)=>Number(changed(b))-Number(changed(a))||a.localeCompare(b))
   const match=loaded.verified&&r.run.integrity?.ok!==false
   area.innerHTML='<p class="'+(match?'green':'amber')+'">'+(match?t('✓ Код збігається зі знімком запуску · ','✓ Code matches run snapshot · ')+esc(loaded.digest.slice(0,12)):t('Версію файлів не підтверджено','File version unverified'))+'</p><div id="files" class="bar"></div><div class="bar" id="versions"></div><div class="bar"><button id="copy">'+t('Копіювати','Copy')+'</button><a id="download">'+t('Зберегти файл ↓','Download ↓')+'</a>'+trace(r)+'</div><pre id="source"></pre>'
   const omitted=loaded.omitted?' · '+t('Пропущено файлів','Files omitted')+' '+loaded.omitted:''
   if(!names.length){area.textContent=t('Немає змін для показу.','No changes to show.')+omitted;return}
   area.querySelector('p').append(omitted)
   function show(name,mode=deleted(name)?'before':'after'){
    $('files').replaceChildren(...names.map(n=>{
     const button=document.createElement('button')
     button.textContent=n
     button.classList.toggle('active',n===name)
     button.onclick=()=>show(n)
     return button
    }))
    const label=added(name)?t('Додано','Added'):deleted(name)?t('Видалено','Deleted'):changed(name)?t('Змінено','Modified'):t('Без змін','Unchanged')
    const modes=[['diff',t('Зміни','Diff')],['before',t('До','Before')],['after',t('Після','After')]]
    $('versions').replaceChildren(label,...modes.map(([key,title])=>{
     const button=document.createElement('button')
     button.textContent=title
     button.classList.toggle('active',key===mode)
     button.disabled=key==='before'&&added(name)||key==='after'&&deleted(name)
     button.onclick=()=>show(name,key)
     return button
    }))
    const diff=mode==='diff'
    const text=diff?lineDiff(added(name)?'':before[name],deleted(name)?'':files[name]).join('\n'):mode==='before'?before[name]:files[name]
    $('source').innerHTML=text.split('\n').map((l,i)=>'<span class="'+(diff&&l.startsWith('+')?'add':diff&&l.startsWith('-')?'del':'')+'"><i>'+String(i+1).padStart(3)+'</i>'+esc(l)+'</span>').join('')
    $('download').download=name.split('/').at(-1)+(diff?'.diff.txt':'')
    releaseDownload()
    downloadUrl=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}))
    $('download').href=downloadUrl
    $('copy').textContent=t('Копіювати','Copy')
    $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(text);$('copy').textContent=t('✓ Скопійовано','✓ Copied')}catch{window.prompt(t('Скопіюйте код','Copy the code'),text)}}
   }
   show(names[0])
  }catch(e){if(serial===generation)area.textContent=e.message}
 }
 $('workspace').onclick=e=>{const b=e.target.closest('[data-id]');if(b)openTask(items.find(r=>r.id===b.dataset.id),b.dataset.action||'summary')}
 $('drawer').onclick=e=>{if(e.target.dataset.tab)openTask(selected,e.target.dataset.tab)}
 $('drawer').onclose=()=>{releaseDownload();selected=null;langDraft=null;lastReview=null;serial++}
 $('close').onclick=()=>$('drawer').close()
 $('search').oninput=render
 for(const b of document.querySelectorAll('[data-filter]'))b.onclick=()=>{filter=b.dataset.filter;render()}
 $('lang').onclick=$('switch').onclick=()=>{
  en=!en;localStorage.setItem('factory.lang',en?'en':'uk')
  if($('decision'))langDraft=Object.fromEntries(new FormData($('decision')))
  render()
  if(selected)openTask(selected,tab)
 }
 window.addEventListener('hashchange',route)
 route()
 if(agent){
  const stream=new EventSource('/updates')
  let queued=false
  stream.onmessage=e=>{
   const {id}=JSON.parse(e.data)
   if(!id&&selected&&tab==='activity')activity(selected,true)
   if(!queued){
    queued=true
    setTimeout(()=>{queued=false;poll()},40)
   }
  }
  stream.onerror=()=>{$('connection').textContent=t('Відновлюємо потік подій…','Reconnecting to stream…')}
 }
 async function loop(){await poll();setTimeout(loop,2000)}
 loop()
}
export function home(who,nonce,real,batch,projectName){
 const args=JSON.stringify([nonce,Boolean(real),who,batch,projectName]).replaceAll('<','\\u003c')
 const attr=String(nonce).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 return `<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Factory Control Room · Задачі</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#090d13;color:#e2eaf4;font:15px/1.5 system-ui;color-scheme:dark}
main,header{max-width:1460px;padding:0 4%;margin:auto}header,.bar,nav{display:flex;align-items:center;gap:14px;flex-wrap:wrap}header{padding-block:21px;border-bottom:1px solid #242c38}header b{font-size:19px;letter-spacing:-.6px}header b:before{content:'◈';color:#56deb0;margin-right:10px}header a,nav a,a{color:#98caff;text-decoration:none}header a:hover,a:hover{text-decoration:underline}
small{display:block;color:#9caec4;font:13px/1.6 ui-monospace,monospace}#mode{margin-left:auto}
h1{font-size:32px;letter-spacing:-1px;margin:32px 0 20px}h2,h3{margin:10px 0}h2{font-size:23px}h3{font-size:16px}
button,input,select,textarea{font:inherit;border-radius:7px;background:#131c28;border:1px solid #304053;color:inherit;padding:8px 12px;max-width:100%}button{cursor:pointer;font-size:14px;font-weight:550}button:hover{background:#24344a}button:disabled{opacity:.45;cursor:default}.primary{color:#071b19;background:#72e4bd;border-color:transparent}.primary:hover{background:#a1ffde}.name{padding:0;border:none;background:none;color:#c4ddfc;font:600 16px monospace}.name:hover{background:none;text-decoration:underline}
nav{gap:6px;margin-bottom:18px}nav button{background:transparent;border-color:transparent;color:#a4b2c8}.active{color:#b8f8de;background:#12372d;border-color:#29604c}input{margin-left:auto;width:215px}
.table{overflow:auto;border:1px solid #273341;border-radius:12px}table{width:100%;border-collapse:collapse;text-align:left;white-space:nowrap;background:#0e151f}th,td{padding:20px 16px;border-bottom:1px solid #202e3d}th{font-size:13px;font-weight:520;background:#141e2a;color:#acbacd;padding-block:13px}tr:last-child td{border:0}tr:hover td{background:#131e2b}td:last-child{text-align:right}td small{font-size:12px;margin-top:4px}.pill{display:inline-flex;align-items:center;gap:8px;border-radius:16px;padding:4px 10px;font-size:13px;font-weight:550}.pill:before{content:'';height:7px;width:7px;border-radius:50%;background:currentColor}.wait,.amber{color:#ffcb7e}.wait{background:#362918}.ok,.green{color:#78e3b6}.ok{background:#11332b}.busy{background:#173554;color:#9ed5ff}.fail,#err{color:#ff9393}.fail{background:#42232a}
dialog{width:min(850px,100vw);max-width:100%;margin:0 0 0 auto;height:100dvh;max-height:100dvh;background:#0c131d;border:0;border-left:1px solid #2d3d52;color:inherit;padding:0;overflow:hidden}dialog[open]{display:flex;flex-direction:column}dialog::backdrop{background:#02050aba}dialog>.bar{padding:20px 24px 8px}#close{margin-left:auto}#tabs{padding:0 24px 12px;margin:0;border-bottom:1px solid #253141}#content{overflow:auto;padding:20px 24px;overflow-wrap:anywhere}section{padding:16px;border:1px solid #2d3b4e;border-radius:10px;margin:14px 0;background:#111b28}label{display:block;margin:13px 0}select,textarea{display:block;width:100%;margin-top:6px}textarea{min-height:68px}pre,code{font:14px/1.65 Consolas,monospace;display:block}pre{white-space:pre-wrap;overflow-wrap:anywhere}#files{gap:6px;margin-bottom:16px}#files button{font:13px monospace;max-width:100%;overflow-wrap:anywhere}.rule{white-space:pre-wrap}#project{overflow-wrap:anywhere}#source{background:#080d14;padding:14px 0;overflow:auto;border:1px solid #263347;border-radius:9px;white-space:pre}#source span{display:block;width:max-content;min-width:100%;padding-right:16px}i{user-select:none;color:#788ba2;font-style:normal;margin-right:18px}.add{background:#0d3028;color:#9af3cf}.del{background:#3e1c27;color:#ffadb8}
@media(max-width:740px){#mode,input{margin-left:0}header{gap:9px}header b{width:100%}th,td{padding:12px 9px}h1{font-size:24px}thead{display:none}tr{display:grid;grid-template-columns:1fr auto;align-items:center;border-bottom:1px solid #2d3b4e}td{border:0;white-space:normal}td:first-child{grid-column:1/-1}td:nth-child(4),td:nth-child(5),td:nth-child(6){display:none}td:last-child{grid-column:1/-1;text-align:left}#content,dialog>.bar,#tabs{padding:12px}input{width:100%}}
details{border-bottom:1px solid #273341;padding:15px 0;overflow-wrap:anywhere}summary{cursor:pointer;color:#a9dafe}progress{accent-color:#63dfbe;width:100%;height:10px}.event progress{float:right;width:25%}.costbar{display:grid;grid-template-columns:minmax(0,230px) 1fr 85px;align-items:center;gap:12px;overflow-wrap:anywhere}.costbar code{text-align:right}
.live{display:inline-flex;align-items:center;gap:5px;color:#75f0ce;font-size:13px;font-variant-numeric:tabular-nums}.live:before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor;box-shadow:0 0 10px #40efbf}.watch{display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;gap:10px;position:sticky;top:0;background:#10252a;padding:10px;border-radius:6px;z-index:1;margin:10px 0}.promptLink{border:0;padding:0;color:#98caff;background:transparent;font-size:13px}.promptLink:hover{text-decoration:underline}#content pre{overflow-wrap:anywhere}#previewText section{max-height:330px;overflow:auto}
#drawer{width:min(890px,100vw)}#drawer>.bar,#tabs{flex-shrink:0}#drawer>.bar{padding:12px 20px;gap:8px}#tabs{gap:4px;padding:0 16px 10px}#tabs button{font-size:13px;padding:7px 10px}#content{min-width:0}#decision .bar{margin-top:14px}#question{font-weight:550;color:#b7defd}#reply{min-height:124px;resize:vertical;margin-bottom:8px}.brief{margin-top:0}.brief p{white-space:pre-wrap;margin-bottom:2px}#dialogue summary{white-space:pre-wrap}#title{min-width:0;overflow-wrap:anywhere}#drawer section pre{max-height:50vh;overflow:auto}#content details pre{white-space:pre-wrap}#content summary{overflow-wrap:anywhere}
@media(max-width:600px){#drawer>.bar{padding:8px 12px}#title{font-size:17px}#status{order:4}#tabs{padding:0 8px 6px}#tabs button{font-size:12px;padding:5px}#drawer>.bar button{padding:5px 8px}#drawer .bar{gap:6px}}
[hidden]{display:none!important}#nav{display:flex;gap:5px;flex-wrap:wrap}#nav a{color:#a5b6cc;padding:7px 10px;border-radius:7px;font-weight:550;font-size:14px}#nav a.current{background:#17352e;color:#80ecc2}#nav a:hover{background:#193043;text-decoration:none}
#stats{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid #263549;margin:22px 0;background:linear-gradient(100deg,#111f2e,#0c151e);border-radius:12px}
#stats a{padding:15px 22px;border-right:1px solid #263549;text-decoration:none;color:#e3edfc}
#stats a:hover{background:#193043}#stats a:last-child{border:0}
#stats strong{font:600 24px/1.45 ui-monospace,monospace}
#mode{max-width:220px;overflow-wrap:anywhere}#workspace section{overflow-wrap:anywhere}.steps,.cases{display:flex;gap:9px;flex-wrap:wrap;margin:12px 0}.steps span{flex:1;min-width:100px;padding:8px 0;border-top:3px solid #2b3747;color:#9babbd}.steps span.done{border-color:#62deb7;color:#adf1db}
.event{border-left:2px solid #306657;padding:10px 18px;margin:5px 0;background:#101c28}.flow .pill{margin-left:12px}.cases span{font:13px monospace;background:#101e2c;padding:6px}.bar input{display:block;margin:4px 0}
@media(max-width:740px){#stats{grid-template-columns:1fr 1fr}#stats a{padding:10px}#stats strong{font-size:19px}#stats small{font-size:11px}#nav a{padding:4px;font-size:13px}#workspace td{display:block;grid-column:1/-1;text-align:left;overflow-wrap:anywhere}td:empty{display:none!important}#mode{margin-right:auto}#workspace td{padding:6px 12px}.bar{gap:8px}#workspace tr{grid-template-columns:minmax(0,1fr)}}
</style>
<header><b id="project">Factory Control Room</b><div id="nav"></div><small id="mode"></small><button id="lang">EN</button></header>
<main><div id="stats"></div><h1 id="heading"></h1><nav id="filters"><button id="all" data-filter="all"></button><button id="pending" data-filter="pending"></button><button id="accepted" data-filter="accepted"></button><input type="search" id="search"></nav><div id="workspace"></div><p><small id="connection"></small></p></main>
<dialog id="drawer" aria-labelledby="title"><div class="bar"><h2 id="title"></h2><span id="status"></span><button id="close">✕</button><button id="switch">EN</button></div><nav id="tabs"></nav><div id="content"></div></dialog>
<script type="module" nonce="${attr}">(${desk.toString()})(...${args})</script></html>`
}
