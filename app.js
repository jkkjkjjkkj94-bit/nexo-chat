import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
const $=id=>document.getElementById(id), el=(tag,cls='',value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e};
const paths={panelRail:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16"/>',panelList:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M11 4v16M5.5 8h3M5.5 12h3M5.5 16h3"/>',person:'<circle cx="12" cy="8" r="3.2"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>',people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2"/>',chevron:'<path d="m9 6 6 6-6 6"/>',inbox:'<path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 10 10 0 0 1-4-.9L3 21l1.8-4.7A8.5 8.5 0 1 1 21 11.5Z"/>',archive:'<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v12h14V8M9 12h6"/>',plus:'<path d="M12 5v14M5 12h14"/>',theme:'<path d="M20.8 13.4A9 9 0 0 1 10.6 3.2 9 9 0 1 0 20.8 13.4Z"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1-2 3 2 2-1 3 3 3 3-1 2 3 4-1 1-3 3-1 1-4-3-2V6l-3-2-3 1Z"/>',logout:'<path d="M10 3H4v18h6m4-14 5 5-5 5m5-5H9"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',back:'<path d="m15 5-7 7 7 7"/>',attach:'<path d="m8 13 6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l9-9"/>',send:'<path d="m3 3 18 9-18 9 4-9-4-9Zm4 9h14"/>'};
function icon(name){const t=document.createElement('template');t.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;return t.content.firstElementChild}
for(const [id,name] of Object.entries({'club-groups':'people','club-directory':'person','toggle-rail':'panelRail','toggle-sidebar':'panelList',inbox:'inbox',archive:'archive','new-chat':'plus','new-chat2':'plus',theme:'theme',settings:'settings',logout:'logout','search-icon':'search','empty-icon':'inbox',back:'back','find-msg':'search','chat-options':'more',attach:'attach',send:'send'}))$(id).append(icon(name));
let db,me,profile,active=null,archive=false,groupsOnly=false,chats=[],members=[],profiles=new Map(),last=new Map(),messages=[],reply=null,channel,heartbeat,refreshTimer,typingTimer,lastTyping=0,toastTimer,epoch=0,chatEpoch=0,sendBusy=false;
const cache=new Map();
/* Feedback visual global, inclusive nos controles criados dinamicamente. */
const feedbackTimers=new WeakMap();
document.addEventListener('click',event=>{
 const target=event.target instanceof Element?event.target.closest('button, a[href], input:not([type="hidden"]), textarea, select, summary, [role="button"], [role="tab"]'):null;
 if(!target||target.matches(':disabled,[aria-disabled="true"]'))return;
 clearTimeout(feedbackTimers.get(target));
 target.classList.add('nexo-pressed');
 feedbackTimers.set(target,setTimeout(()=>{target.classList.remove('nexo-pressed');feedbackTimers.delete(target)},180));
},true);

function toast(s){$('toast').textContent=s;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),4000)}
function fail(e){console.error(e);toast(e?.message||String(e))}function check(r){if(r.error)throw r.error;return r.data}function run(fn){return async (...a)=>{try{await fn(...a)}catch(e){fail(e)}}}function on(id,event,fn){$(id).addEventListener(event,run(fn))}const panelPrefs={rail:false,sidebar:false};
try{const saved=JSON.parse(localStorage.getItem('nexo-panels')||'{}');panelPrefs.rail=saved?.rail===true;panelPrefs.sidebar=saved?.sidebar===true}catch{}
function applyPanels(){
 const app=$('app');app.classList.toggle('rail-collapsed',panelPrefs.rail);app.classList.toggle('sidebar-collapsed',panelPrefs.sidebar);
 for(const [key,label] of [['rail','menu lateral'],['sidebar','lista de conversas']]){const b=$('toggle-'+key),hidden=panelPrefs[key],title=(hidden?'Expandir ':'Recolher ')+label;b.setAttribute('aria-expanded',String(!hidden));b.setAttribute('aria-label',title);b.title=title;b.classList.toggle('is-collapsed',hidden)}
 try{localStorage.setItem('nexo-panels',JSON.stringify(panelPrefs))}catch{}
}
for(const key of ['rail','sidebar'])on('toggle-'+key,'click',()=>{panelPrefs[key]=!panelPrefs[key];applyPanels()});
function revealSidebar(){if(panelPrefs.sidebar){panelPrefs.sidebar=false;applyPanels()}}
applyPanels();
function button(label,fn,cls='outline'){const b=el('button',cls,label);b.type='button';b.onclick=run(fn);return b}const pageStack=[];
let pageConfirm=null,returnFocus=null;
function pageOpen(){return !$('dialog').hidden}
function pageSnapshot(){return {title:$('dialog-title').textContent,body:$('dialog-body'),footer:$('dialog-footer'),scroll:$('dialog-body').scrollTop}}
function mountPage(state){$('dialog-title').textContent=state.title;$('dialog-body').replaceWith(state.body);$('dialog-footer').replaceWith(state.footer);$('dialog').hidden=false;$('app').classList.add('page-open');$('dialog-title').focus({preventScroll:true});state.body.scrollTop=state.scroll||0}
function dialog(title,replace=false){
 if(!pageOpen()){pageStack.length=0;returnFocus=document.activeElement}
 else if(!replace)pageStack.push(pageSnapshot());
 const b=el('div','stack');b.id='dialog-body';b.tabIndex=0;b.setAttribute('role','region');b.setAttribute('aria-label','Conteúdo da página');
 const footer=el('footer');footer.id='dialog-footer';footer.hidden=true;
 mountPage({title,body:b,footer,scroll:0});return b;
}
function close(){if(pageConfirm){const resolve=pageConfirm;pageConfirm=null;resolve(false)}pageStack.length=0;$('dialog').hidden=true;$('app').classList.remove('page-open');$('dialog-body').replaceChildren();$('dialog-footer').replaceChildren();$('dialog-footer').hidden=true;if(returnFocus?.isConnected&&returnFocus.getClientRects().length)returnFocus.focus({preventScroll:true});returnFocus=null}
function backPage(){if(pageConfirm){const resolve=pageConfirm;pageConfirm=null;resolve(false)}const prev=pageStack.pop();if(prev)mountPage(prev);else close()}
function askConfirm(message){return new Promise(resolve=>{const b=dialog('Confirmar ação');pageConfirm=resolve;b.append(el('p','inline-confirm-copy',message));function finish(ok){pageConfirm=null;backPage();resolve(ok)}b.append(button('Confirmar',()=>finish(true),'primary'),button('Cancelar',()=>finish(false),'outline'))})}
function field(parent,label,value='',type='text'){const l=el('label','',label),i=el(type==='textarea'?'textarea':'input');if(type!=='textarea')i.type=type;else i.rows=3;i.value=value;l.append(i);parent.append(l);return i}function checkbox(parent,label,value){const l=el('label','check'),i=el('input');i.type='checkbox';i.checked=value;l.append(i,document.createTextNode(label));parent.append(l);return i}function fmt(t){return t?new Date(t).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):''}function short(m){return !m?'Sem mensagens':m.deleted?'Mensagem excluída':m.body||m.file_name||'Anexo'}
function signed(bucket,path){const key=bucket+':'+path,hit=cache.get(key);if(hit&&hit.until>Date.now())return Promise.resolve(hit.url);return db.storage.from(bucket).createSignedUrl(path,90).then(r=>{const url=check(r).signedUrl;cache.set(key,{url,until:Date.now()+60000});return url})}
function avatar(p,name){const a=el('span','avatar',(name||p?.name||'?').slice(0,2).toUpperCase());if(p?.avatar)signed('nexo-avatars',p.avatar).then(url=>{const i=el('img');i.src=url;i.alt='';a.replaceChildren(i)}).catch(()=>{});return a}
function chatAvatar(c){if(c?.kind!=='group')return avatar(peer(c),title(c));const a=avatar(null,title(c));if(c.group_avatar)signed('nexo-group-avatars',c.group_avatar).then(url=>{const i=el('img');i.src=url;i.alt='';a.replaceChildren(i)}).catch(()=>{});return a}
function updateThreadProfile(c){if(!c)return;$('thread-title').textContent=title(c);const target=$('thread-avatar');const key=[c.id,title(c),c.group_avatar||peer(c)?.avatar||''].join('|');if(target.dataset.key!==key||!target.firstChild){target.dataset.key=key;target.replaceChildren(chatAvatar(c));}}
function myMember(id){return members.find(m=>m.chat_id===id&&m.user_id===me?.id)}function others(id){return members.filter(m=>m.chat_id===id&&m.user_id!==me?.id)}function peer(c){return c?.kind==='direct'?profiles.get(others(c.id)[0]?.user_id):null}function title(c){return c?.kind==='group'?c.title:peer(c)?.name||'Contato indisponível'}function selected(){return chats.find(c=>c.id===active)}function patchProfile(){const f=$('my-profile'),p=el('div');p.append(el('strong','',profile.name),el('small','',`@${profile.username}`));f.replaceChildren(avatar(profile),p)}
function theme(v){document.documentElement.classList.toggle('dark',v==='dark');localStorage.setItem('nexo-theme',v)}theme(localStorage.getItem('nexo-theme')||'light');on('theme','click',()=>theme(document.documentElement.classList.contains('dark')?'light':'dark'));
let authBusy=false;
async function authRequest(fn){if(authBusy)return;authBusy=true;const buttons=$('auth-form').querySelectorAll('button');buttons.forEach(b=>b.disabled=true);try{return check(await fn())}finally{authBusy=false;buttons.forEach(b=>b.disabled=false)}}
$('close-dialog').append(icon('back'));on('close-dialog','click',backPage);
on('auth-form','submit',async e=>{e.preventDefault();if(!db)throw Error('Serviço de autenticação indisponível.');await authRequest(()=>db.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value}))});
on('signup','click',async()=>{if(!db)throw Error('Serviço de autenticação indisponível.');if(!$('auth-form').reportValidity())return;const d=await authRequest(()=>db.auth.signUp({email:$('email').value.trim(),password:$('password').value}));if(d&&!d.session)toast('Confira seu e-mail para confirmar o cadastro. Se a confirmação estiver desativada, o acesso será imediato.')});
on('setup-form','submit',async e=>{e.preventDefault();check(await db.from('nexo_profiles').insert({id:me.id,name:$('setup-name').value.trim(),username:$('setup-user').value.trim(),company:$('setup-company').value.trim(),specialty:$('setup-specialty').value.trim(),business_city:$('setup-city').value.trim()}));await session(me)});for(const id of ['logout','setup-exit'])on(id,'click',async()=>{if(profile?.show_online)await db.from('nexo_profiles').update({last_seen:null}).eq('id',me.id);check(await db.auth.signOut())});
async function session(user){pendingChatSelection=null;const v=++epoch;clearInterval(heartbeat);clearInterval(refreshTimer);clearTimeout(scheduled);clearTimeout(typingTimer);needThread=false;profile=null;if(pageOpen())close();if(channel){await db.removeChannel(channel);channel=null}me=user;active=null;chatEpoch++;chats=[];members=[];profiles=new Map();last=new Map();messages=[];cache.clear();$('app').classList.remove('open');$('thread').hidden=true;$('empty').hidden=false;$('app').hidden=true;$('gate').hidden=false;$('auth-form').hidden=!!user;$('password').value='';$('setup-form').querySelector('button[type=submit],button:not([type])').disabled=false;$('setup-form').hidden=true;if(!user){profile=null;$('gate-note').textContent='Entre com seu e-mail e senha para acessar o clube.';return}const p=check(await db.from('nexo_profiles').select('*').eq('id',user.id).maybeSingle());if(v!==epoch)return;profile=p;if(!profile){$('gate-note').textContent='Complete seu perfil profissional. A participação no diretório é opcional e pode ser ativada nas configurações.';$('setup-form').hidden=false;return}$('gate').hidden=true;$('app').hidden=false;patchProfile();await refresh();if(v!==epoch)return;
 channel=db.channel('nexo-sync-'+user.id).on('postgres_changes',{event:'*',schema:'public',table:'nexo_messages'},e=>{if(v!==epoch)return;const m=e.new;if(e.eventType==='INSERT'&&m.sender!==me.id){const own=myMember(m.chat_id);if(own&&!own.muted){toast('Nova mensagem');if(document.hidden&&'Notification'in window&&Notification.permission==='granted')new Notification('Nexo — nova mensagem')}}scheduleRefresh(m?.chat_id===active)}).on('postgres_changes',{event:'*',schema:'public',table:'nexo_members'},()=>{if(v===epoch)scheduleRefresh(false)}).on('postgres_changes',{event:'*',schema:'public',table:'nexo_chats'},()=>scheduleRefresh(false)).on('postgres_changes',{event:'UPDATE',schema:'public',table:'nexo_preferences'},()=>scheduleRefresh(false)).subscribe(status=>{if(v!==epoch)return;if(status==='SUBSCRIBED'){scheduleRefresh(true)}else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){toast('Conexão em tempo real instável. Sincronização periódica ativa.')}});
 heartbeat=setInterval(()=>run(async()=>{if(profile?.show_online)check(await db.from('nexo_profiles').update({last_seen:new Date().toISOString()}).eq('id',me.id));updateStatus()})(),25000);if(profile.show_online)await db.from('nexo_profiles').update({last_seen:new Date().toISOString()}).eq('id',me.id);refreshTimer=setInterval(()=>scheduleRefresh(true),30000);
}
let scheduled,needThread=false,refreshing=false;function scheduleRefresh(thread){if(!me||!profile)return;needThread||=thread;clearTimeout(scheduled);scheduled=setTimeout(run(async()=>{if(refreshing){scheduleRefresh(needThread);return}refreshing=true;const t=needThread;needThread=false;try{await refresh();if(t&&active)await loadMessages(false)}finally{refreshing=false}}),350)}
async function refresh(){const v=epoch;if(!me||!profile)return;const [c,m,pref]=await Promise.all([db.from('nexo_chats').select('*').order('created_at',{ascending:false}),db.from('nexo_members').select('*'),db.from('nexo_preferences').select('*')]);const cs=check(c),psettings=check(pref),ms=check(m).map(x=>({...x,...(psettings.find(p=>p.chat_id===x.chat_id&&p.user_id===x.user_id)||{})}));const ids=[...new Set(ms.map(x=>x.user_id))];const ps=ids.length?check(await db.from('nexo_profiles').select('*').in('id',ids)):[];const entries=await Promise.all(cs.map(async c=>[c.id,check(await db.from('nexo_messages').select('*').eq('chat_id',c.id).order('created_at',{ascending:false}).limit(1).maybeSingle())]));if(v!==epoch)return;chats=cs;members=ms;profiles=new Map(ps.map(p=>[p.id,p]));last=new Map(entries);chats.sort((a,b)=>new Date(last.get(b.id)?.created_at||b.created_at)-new Date(last.get(a.id)?.created_at||a.created_at));renderList();updateStatus();if(active&&selected()){updateThreadProfile(selected());renderReceiptLabels();}for(const [id,msg] of entries){const own=myMember(id);if(msg&&own&&(!own.last_delivered||msg.created_at>own.last_delivered))await db.from('nexo_members').update({last_delivered:msg.created_at}).eq('chat_id',id).eq('user_id',me.id)}}
let pendingChatSelection=null;
async function selectChatFromList(id){
 const token={id,session:epoch,chatVersion:chatEpoch};
 pendingChatSelection=token;
 for(const item of $('chat-list').querySelectorAll('.chat-item')){
  item.classList.toggle('is-selecting',item.dataset.chatId===id);
 }
 // Exibe o feedback antes de ocultar a lista no celular.
 await new Promise(resolve=>setTimeout(resolve,160));
 if(pendingChatSelection!==token)return;
 pendingChatSelection=null;
 if(epoch!==token.session||chatEpoch!==token.chatVersion||!chats.some(c=>c.id===id)||pageOpen()){renderList();return;}
 await openChat(id);
}
function renderList(){const q=$('chat-search').value.toLowerCase(),list=$('chat-list');list.replaceChildren();const filtered=chats.filter(c=>!!myMember(c.id)?.archived===archive&&(!groupsOnly||c.kind==='group')&&(title(c).toLowerCase().includes(q)||short(last.get(c.id)).toLowerCase().includes(q)));for(const c of filtered){const m=last.get(c.id),own=myMember(c.id),b=button('',()=>selectChatFromList(c.id),'chat-item'+(c.id===active?' active':'')+(pendingChatSelection?.id===c.id?' is-selecting':'')),info=el('div','chat-info');b.dataset.chatId=c.id;if(c.id===active)b.setAttribute('aria-current','true');info.append(el('strong','',title(c)),el('small','',(own?.muted?'Silenciada · ':'')+short(m)));const meta=el('div');meta.append(el('small','chat-time',fmt(m?.created_at)));if(m&&m.sender!==me.id&&(!own?.last_read||m.created_at>own.last_read))meta.append(el('div','unread','Nova'));b.append(chatAvatar(c),info,meta);list.append(b)}if(!filtered.length)list.append(el('p','hint',archive?'Nenhuma conversa arquivada.':groupsOnly?'Você ainda não participa de grupos empresariais.':'Nenhuma conversa encontrada.'))}
function switchList(val,groups=false){pendingChatSelection=null;if(pageOpen())close();revealSidebar();archive=val;groupsOnly=groups;$('inbox').classList.toggle('selected',!val&&!groups);$('archive').classList.toggle('selected',val);$('club-groups').classList.toggle('selected',groups);$('list-title').textContent=val?'Arquivadas.':groups?'Meus grupos.':'Conversas.';renderList()}on('inbox','click',()=>switchList(false));on('archive','click',()=>switchList(true));on('club-groups','click',()=>switchList(false,true));on('chat-search','input',renderList);
async function openChat(id){pendingChatSelection=null;if(pageOpen())close();active=id;chatEpoch++;reply=null;$('reply-bar').hidden=true;$('msg-search-wrap').hidden=true;$('msg-search').value='';$('message').value='';$('empty').hidden=true;$('thread').hidden=false;$('app').classList.add('open');$('messages').replaceChildren(el('p','hint','Carregando…'));const c=selected();updateThreadProfile(c);renderList();updateStatus();await loadMessages(true)}
function updateStatus(){if(!active)return;const c=selected(),o=others(active),p=peer(c);let s=c?.kind==='group'?`${o.length+1} participantes`:p?.show_online&&p.last_seen&&Date.now()-Date.parse(p.last_seen)<65000?'Online':'';if(o.some(m=>m.typing_until&&Date.parse(m.typing_until)>Date.now()))s='Digitando…';$('thread-status').textContent=s||' '}
setInterval(updateStatus,1000);on('back','click',()=>{pendingChatSelection=null;$('app').classList.remove('open');active=null;chatEpoch++;$('thread').hidden=true;$('empty').hidden=false;renderList()});
function receipt(m){if(m.sender!==me.id)return '';const o=others(m.chat_id);if(o.length&&o.every(x=>x.last_read&&x.last_read>=m.created_at))return ' ✓✓ Lida';if(o.length&&o.every(x=>x.last_delivered&&x.last_delivered>=m.created_at))return ' ✓✓ Entregue';return ' ✓ Enviada'}function meta(m){return `${fmt(m.created_at)}${m.edited_at&&!m.deleted?' · editada':''}${receipt(m)}`}function renderReceiptLabels(){for(const m of messages){const n=document.getElementById('meta-'+m.id);if(n)n.textContent=meta(m)}}
let olderThan=null;async function loadMessages(scroll,older=false){const id=active,v=chatEpoch;if(!id)return;let q=db.from('nexo_messages').select('*').eq('chat_id',id).order('created_at',{ascending:false}).limit(100);const search=$('msg-search').value.trim();if(search)q=q.ilike('body','%'+search.replace(/[\\%_]/g,'\\$&')+'%');if(older&&olderThan)q=q.lt('created_at',olderThan);const rows=check(await q);if(v!==chatEpoch||id!==active)return;messages=older?[...rows.reverse(),...messages]:rows.reverse();olderThan=messages[0]?.created_at||null;renderMessages(scroll,rows.length===100);if(!older&&!search&&document.visibilityState==='visible'&&me){const latest=messages.at(-1);const own=myMember(id);if(latest&&(!own?.last_read||latest.created_at>own.last_read))check(await db.from('nexo_members').update({last_delivered:latest.created_at,last_read:latest.created_at}).eq('chat_id',id).eq('user_id',me.id))}}
function renderMessages(scroll,more){const box=$('messages'),bottom=box.scrollHeight-box.scrollTop-box.clientHeight<110;box.replaceChildren();if(more)box.append(button('Carregar anteriores',()=>loadMessages(false,true)));for(const m of messages){const r=el('div','message-row'+(m.sender===me.id?' mine':'')),b=el('div','bubble');if(selected()?.kind==='group'&&m.sender!==me.id)b.append(el('div','sender',profiles.get(m.sender)?.name||'Participante'));if(m.reply_to){const ref=messages.find(x=>x.id===m.reply_to);b.append(el('div','quoted',ref?short(ref):'Mensagem anterior'))}b.append(el('p','',m.deleted?'Mensagem excluída':m.body));if(m.attachment&&!m.deleted){const a=button('Abrir '+(m.file_name||'anexo'),async()=>{const url=await signed('nexo-media',m.attachment);const link=el('a','',m.file_name||'Abrir arquivo');link.href=url;link.target='_blank';link.rel='noopener noreferrer';if(/^(image|audio|video)\//.test(m.mime||'')){const tag=m.mime.startsWith('image/')?'img':m.mime.startsWith('audio/')?'audio':'video';const media=el(tag);media.src=url;if(tag!=='img')media.controls=true;else media.alt='Imagem anexada';a.replaceWith(media,link)}else a.replaceWith(link)});b.append(a)}const sm=el('small','',meta(m));sm.id='meta-'+m.id;b.append(sm);r.append(b);if(!m.deleted){const opt=button('',()=>messageMenu(m),'');opt.setAttribute('aria-label','Opções da mensagem');opt.append(icon('more'));r.append(opt)}box.append(r)}if(!messages.length)box.append(el('p','hint','Nenhuma mensagem.'));if(scroll||bottom)box.scrollTop=box.scrollHeight}
function messageMenu(m){const b=dialog('Mensagem');b.append(button('Responder',()=>{reply=m.id;$('reply-text').textContent='Respondendo: '+short(m);$('reply-bar').hidden=false;close();$('message').focus()}));if(m.sender===me.id){if(!m.attachment)b.append(button('Editar',()=>{const d=dialog('Editar mensagem'),i=field(d,'Mensagem',m.body);d.append(button('Salvar',async()=>{if(!i.value.trim())throw Error('Mensagem vazia');check(await db.from('nexo_messages').update({body:i.value.trim()}).eq('id',m.id));close();await loadMessages(false)},'primary'))}));b.append(button('Excluir para todos',async()=>{if(!await askConfirm('Excluir esta mensagem?'))return;check(await db.from('nexo_messages').update({deleted:true}).eq('id',m.id));close();await loadMessages(false)}))}}
on('cancel-reply','click',()=>{reply=null;$('reply-bar').hidden=true});on('find-msg','click',()=>{$('msg-search-wrap').hidden=!$('msg-search-wrap').hidden;if(!$('msg-search-wrap').hidden)$('msg-search').focus()});on('clear-search','click',async()=>{$('msg-search-wrap').hidden=true;$('msg-search').value='';await loadMessages(false)});on('msg-search','input',()=>{clearTimeout(typingTimer);typingTimer=setTimeout(run(()=>loadMessages(false)),300)});document.addEventListener('visibilitychange',()=>{if(active&&!pageOpen()&&document.visibilityState==='visible')run(()=>loadMessages(false))()});
async function send(file){if(sendBusy||!active)return;const chat=active,v=chatEpoch,body=$('message').value.trim(),ref=reply;if(!body&&!file)return;sendBusy=true;$('send').disabled=true;$('attach').disabled=true;let path=null;try{if(file){if(file.size>25*1024*1024)throw Error('Limite de 25 MB por arquivo.');path=`${chat}/${me.id}/${crypto.randomUUID()}`;check(await db.storage.from('nexo-media').upload(path,file,{contentType:file.type,upsert:false}))}try{check(await db.from('nexo_messages').insert({chat_id:chat,sender:me.id,body,attachment:path,file_name:file?.name||null,mime:file?.type||null,reply_to:ref}))}catch(e){if(path)await db.storage.from('nexo-media').remove([path]);throw e}await db.from('nexo_members').update({typing_until:null}).eq('chat_id',chat).eq('user_id',me.id);if(v===chatEpoch){$('message').value='';reply=null;$('reply-bar').hidden=true;await loadMessages(true)}scheduleRefresh(false)}finally{sendBusy=false;$('send').disabled=false;$('attach').disabled=false;$('file').value=''}}
on('composer','submit',async e=>{e.preventDefault();await send()});on('message','keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit()}});on('message','input',async()=>{if(!active||Date.now()-lastTyping<3000)return;lastTyping=Date.now();check(await db.from('nexo_members').update({typing_until:new Date(Date.now()+6000).toISOString()}).eq('chat_id',active).eq('user_id',me.id))});on('attach','click',()=>$('file').click());on('file','change',async()=>{const f=$('file').files[0];const id=active,v=chatEpoch;if(f&&await askConfirm('Enviar '+f.name+'?')&&active===id&&chatEpoch===v)await send(f);else $('file').value='' });
function newChat(){
 const b=dialog('Nova conversa');
 b.append(el('p','choice-intro','Como você deseja conversar?'));
 const choices=el('div','new-chat-choices');
 function choice(label,desc,group){
  const item=button('',()=>contactPicker(group),'chat-choice');
  const symbol=el('span','choice-icon'),copy=el('span','choice-copy'),arrow=el('span','choice-arrow');
  symbol.append(icon(group?'people':'person'));copy.append(el('strong','',label),el('small','',desc));arrow.append(icon('chevron'));
  item.append(symbol,copy,arrow);return item;
 }
 choices.append(choice('Conversa individual','Buscar um usuário',false),choice('Criar grupo empresarial','Reunir profissionais de especialidades diferentes',true));
 b.append(choices);
}
function contactPicker(group){
 const b=dialog(group?'Novo grupo empresarial':'Nova conversa'),chosen=new Map();
 const name=group?field(b,'Nome do grupo'):null;if(name){name.maxLength=80;name.placeholder='Ex.: Núcleo empresarial';}
 const q=field(b,'Nome de usuário');q.placeholder='@usuario';q.maxLength=31;
 const result=el('div','contact-results'),picked=el('div','selected-contacts'),count=el('p','','');
 const feedback=el('p','club-form-feedback');feedback.setAttribute('role','alert');feedback.hidden=true;function showError(message){feedback.textContent=message;feedback.hidden=false;feedback.scrollIntoView({block:'nearest'});}const searchButton=button('Buscar usuário',search);
 b.append(searchButton,result,count,picked,feedback);
 const footer=$('dialog-footer');footer.hidden=false;
 const submit=button(group?'Criar grupo':'Abrir conversa',async()=>{
  feedback.hidden=true;if(!chosen.size){showError('Selecione pelo menos um contato.');return;}
  if(group&&!name.value.trim()){showError('Informe o nome do grupo.');return;}if(group){const keys=[profile.specialty,...[...chosen.values()].map(p=>p.specialty)].map(v=>(v||'').trim().toLowerCase()).filter(Boolean);if(new Set(keys).size!==keys.length){showError('Cada grupo admite apenas uma vaga por especialidade cadastrada.');return;}}
  submit.disabled=true;
  try{const id=check(await db.rpc('nexo_open_chat',{ids:[...chosen.keys()],label:group?name.value.trim():null}));close();await refresh();switchList(!!myMember(id)?.archived,group&&!myMember(id)?.archived);await openChat(id);if(group)toast('Grupo empresarial criado.');}catch(e){if(pageOpen()){showError(e?.code==='23505'&&group?'Uma especialidade já está ocupada neste grupo.':(e?.message||'Não foi possível criar a conversa.'));}else{fail(e);}}finally{submit.disabled=false;}
 },'primary');
 footer.append(submit);
 b.append(el('p','','Somente perfis que permitem ser encontrados ou que já compartilham uma conversa podem ser selecionados.'));if(group)b.append(el('p','','Perfis sem especialidade podem participar provisoriamente. A vaga será definida quando completarem o perfil.'));
 function draw(){
  feedback.hidden=true;picked.replaceChildren();count.textContent=group?chosen.size+' de 20 convidados selecionados':(chosen.size?'Contato selecionado':'');
  for(const p of chosen.values()){const row=el('div','contact');row.append(avatar(p),el('span','',p.name+(p.specialty?' · '+p.specialty:group?' · Especialidade pendente':'')),button('Remover',()=>{chosen.delete(p.id);draw()}));picked.append(row)}
  submit.disabled=!chosen.size||(group&&!name.value.trim());
 }
 async function search(){
  const term=q.value.trim().toLowerCase().replace(/^@/,'');if(!/^[a-z0-9_]{3,30}$/.test(term))throw Error('Digite o nome de usuário exato.');
  searchButton.disabled=true;result.replaceChildren();
  try{const p=check(await db.from('nexo_profiles').select('*').eq('username',term).neq('id',me.id).maybeSingle());
  if(!p){result.append(el('p','','Contato não encontrado ou privado.'));return}
  const row=el('div','contact');row.append(avatar(p),el('span','',p.name+' (@'+p.username+')'+(p.specialty?' · '+p.specialty:'')),button(chosen.has(p.id)?'Selecionado':'Selecionar',()=>{if(!group)chosen.clear();if(!chosen.has(p.id)&&chosen.size>=20)throw Error('Limite de 20 convidados.');chosen.set(p.id,p);q.value='';result.replaceChildren();draw();q.focus()}));result.append(row);
  }finally{searchButton.disabled=false;}
 }
 q.addEventListener('keydown',run(async e=>{if(e.key==='Enter'){e.preventDefault();await search()}}));
 if(name)name.addEventListener('input',draw);draw();
}
for(const id of ['new-chat','new-chat2','empty-new'])on(id,'click',()=>{if(pageOpen())close();newChat()});
function chatOptions(){const c=selected();if(!c)return;const own=myMember(c.id),b=dialog(c.kind==='group'?'Grupo empresarial':'Opções da conversa');b.append(button('Ver perfil',()=>conversationProfile(c)));if(c.kind==='group')b.append(button('Membros do grupo',()=>groupMembers(c)),button('Agenda de reuniões',()=>groupMeetings(c)));async function change(p){check(await db.from('nexo_preferences').update(p).eq('chat_id',c.id).eq('user_id',me.id));close();await refresh()}b.append(button(own.archived?'Desarquivar':'Arquivar',()=>change({archived:!own.archived})),button(own.muted?'Ativar notificações':'Silenciar',()=>change({muted:!own.muted})));for(const p of others(c.id)){const name=profiles.get(p.user_id)?.name||'Contato';b.append(button('Bloquear '+name,async()=>{if(!await askConfirm('Bloquear novas conversas individuais com este contato?'))return;const r=await db.from('nexo_blocks').insert({owner:me.id,target:p.user_id});if(r.error&&r.error.code!=='23505')throw r.error;close();await refresh();toast('Contato bloqueado.')}),button('Denunciar '+name,()=>{const d=dialog('Denunciar usuário'),reason=field(d,'Motivo');d.append(button('Enviar denúncia',async()=>{if(!reason.value.trim())throw Error('Informe um motivo.');check(await db.from('nexo_reports').insert({reporter:me.id,target:p.user_id,reason:reason.value.trim()}));close();toast('Denúncia registrada.');},'primary'))}))}}on('chat-options','click',chatOptions);
function settings(){const b=dialog('Perfil empresarial e privacidade'),name=field(b,'Nome',profile.name),username=field(b,'Nome de usuário',profile.username),bio=field(b,'Descrição',profile.bio,'textarea'),photo=field(b,'Foto de perfil','','file');photo.accept='image/jpeg,image/png,image/webp';name.maxLength=80;username.maxLength=30;bio.maxLength=240;bio.placeholder='Apresente sua atuação profissional';b.append(el('h3','profile-section','Empresa'));const company=field(b,'Empresa',profile.company||''),specialty=field(b,'Especialidade profissional',profile.specialty||''),city=field(b,'Cidade da empresa',profile.business_city||'');company.maxLength=100;specialty.maxLength=80;city.maxLength=80;b.append(el('h3','profile-section','Privacidade'));const discover=checkbox(b,'Permitir que encontrem meu perfil pelo nome de usuário',profile.discoverable),online=checkbox(b,'Exibir status online',profile.show_online),directory=checkbox(b,'Participar do diretório empresarial (também habilite a descoberta acima)',profile.club_directory);const footer=$('dialog-footer');footer.hidden=false;footer.append(button('Salvar perfil',async()=>{let path=profile.avatar;const f=photo.files[0];if(f){if(f.size>5*1024*1024)throw Error('A foto deve ter até 5 MB.');path=`${me.id}/${crypto.randomUUID()}`;check(await db.storage.from('nexo-avatars').upload(path,f,{contentType:f.type}))}const patch={company:company.value.trim(),specialty:specialty.value.trim(),business_city:city.value.trim(),club_directory:directory.checked,name:name.value.trim(),username:username.value.trim(),bio:bio.value,avatar:path,discoverable:discover.checked,show_online:online.checked,last_seen:online.checked?new Date().toISOString():null};profile=check(await db.from('nexo_profiles').update(patch).eq('id',me.id).select().single());patchProfile();close();toast('Perfil atualizado.');},'primary'));b.append(el('h3','profile-section','Preferências'));b.append(button('Alternar tema',()=>theme(document.documentElement.classList.contains('dark')?'light':'dark')),button('Sair da conta',async()=>{check(await db.auth.signOut())}),button('Permitir notificações no navegador',async()=>{if(!('Notification'in window))throw Error('Navegador não oferece notificações.');const p=await Notification.requestPermission();toast(p==='granted'?'Notificações autorizadas.':'Permissão não concedida.')}),button('Contatos bloqueados',async()=>{const d=dialog('Contatos bloqueados'),rows=check(await db.from('nexo_blocks').select('target').eq('owner',me.id));if(!rows.length)d.append(el('p','','Nenhum contato bloqueado.'));for(const r of rows)d.append(button('Desbloquear '+r.target.slice(0,8),async()=>{check(await db.from('nexo_blocks').delete().eq('owner',me.id).eq('target',r.target));close();toast('Contato desbloqueado.');await refresh()}))}));b.append(el('p','','Notificações funcionam enquanto o aplicativo permanece aberto.'))}on('settings','click',()=>{if(pageOpen())close();settings()});

function professionalRow(p,extra=''){
 const row=el('div','club-member-row'),copy=el('span','club-member-copy');
 copy.append(el('strong','',p.name||'Membro'),el('small','',[extra||p.specialty,p.company,p.business_city].filter(Boolean).join(' · ')||'Perfil profissional'));
 const link=button('',async()=>{
  if(link.dataset.opening==='true')return;
  const container=row.parentElement;
  if(container)for(const item of container.querySelectorAll('.club-member-row.is-selected'))item.classList.remove('is-selected');
  row.classList.add('is-selected');
  link.dataset.opening='true';
  const currentEpoch=epoch;
  try{
   if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)await new Promise(resolve=>setTimeout(resolve,120));
   if(row.isConnected&&pageOpen()&&epoch===currentEpoch)await contactProfile(p.id);
  }finally{delete link.dataset.opening;}
 },'member-profile-link');link.setAttribute('aria-label','Abrir perfil de '+(p.name||'membro'));link.append(avatar(p),copy);row.append(link);return row;
}
async function directory(){
 const b=dialog('Diretório empresarial');b.append(el('p','','Somente membros que optaram por aparecer no diretório e autorizaram a descoberta do perfil.'));
 const q=field(b,'Buscar por nome, empresa ou especialidade'),results=el('div','club-directory-list');q.placeholder='Digite para filtrar';b.append(results);
 const rows=check(await db.from('nexo_profiles').select('id,name,username,avatar,company,specialty,business_city').eq('club_directory',true).eq('discoverable',true).order('name').limit(100));
 function draw(){results.replaceChildren();const term=q.value.trim().toLowerCase();for(const p of rows.filter(x=>[x.name,x.company,x.specialty,x.business_city].join(' ').toLowerCase().includes(term))){const row=professionalRow(p);if(p.id!==me.id)row.append(button('Conversar',async()=>{const id=check(await db.rpc('nexo_open_chat',{ids:[p.id],label:null}));close();await refresh();switchList(!!myMember(id)?.archived);await openChat(id)},'outline'));results.append(row)}if(!results.children.length)results.append(el('p','hint','Nenhum membro encontrado.'))}
 q.addEventListener('input',draw);draw();
}
on('club-directory','click',()=>{if(pageOpen())close();return directory()});
function groupMembers(c){const b=dialog('Membros · '+c.title);for(const m of members.filter(x=>x.chat_id===c.id)){const p=profiles.get(m.user_id)||(m.user_id===me.id?profile:null);if(p)b.append(professionalRow(p,m.club_specialty_pending?'Especialidade pendente':m.club_specialty||p.specialty));else b.append(el('p','','Participante indisponível'))}}
async function groupMeetings(c,replace=false){
 const b=dialog('Agenda · '+c.title,replace);
 const rows=check(await db.from('nexo_meetings').select('*').eq('chat_id',c.id).eq('cancelled',false).gte('starts_at',new Date().toISOString()).order('starts_at').limit(100));
 if(!rows.length)b.append(el('p','hint','Nenhuma reunião futura agendada.'));
 for(const m of rows){const row=el('div','club-meeting');row.append(el('strong','',m.title),el('small','',new Date(m.starts_at).toLocaleString('pt-BR')));if(m.meeting_url){try{const u=new URL(m.meeting_url);if(u.protocol==='https:'){const link=el('a','','Abrir reunião');link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';row.append(link)}}catch{}}if(m.organizer===me.id)row.append(button('Cancelar reunião',async()=>{if(!await askConfirm('Cancelar esta reunião?'))return;check(await db.from('nexo_meetings').update({cancelled:true}).eq('id',m.id));await groupMeetings(c,true)}));b.append(row)}
 if(c.created_by===me.id)b.append(button('Agendar reunião',()=>meetingForm(c),'primary'));
}
function meetingForm(c){const b=dialog('Agendar reunião'),name=field(b,'Título'),date=field(b,'Data e horário','','datetime-local'),url=field(b,'Link HTTPS da videoconferência (opcional)','','url');name.maxLength=100;url.maxLength=500;b.append(button('Salvar reunião',async()=>{const d=new Date(date.value);if(!name.value.trim()||!Number.isFinite(d.getTime())||d<=new Date())throw Error('Informe um título e um horário futuro.');const link=url.value.trim();if(link&&new URL(link).protocol!=='https:')throw Error('Use um link HTTPS.');check(await db.from('nexo_meetings').insert({chat_id:c.id,organizer:me.id,title:name.value.trim(),starts_at:d.toISOString(),meeting_url:link}));toast('Reunião agendada.');backPage();await groupMeetings(c,true)},'primary'))}


function infoLine(b,label,value){const row=el('div','profile-info-line');row.append(el('small','',label),el('div','',value||'Não informado'));b.append(row)}
function profileHero(b,photo,name,subtitle){const hero=el('div','profile-hero');hero.append(photo,el('h3','',name),el('p','',subtitle));b.append(hero)}
async function contactProfile(id){
 const b=dialog('Perfil do contato');b.append(el('p','hint','Carregando…'));
 const p=check(await db.from('nexo_profiles').select('id,name,username,bio,avatar,company,specialty,business_city').eq('id',id).maybeSingle());
 if(!b.isConnected||!pageOpen()||$('dialog-title').textContent!=='Perfil do contato')return;
 b.replaceChildren();if(!p){b.append(el('p','hint','Perfil indisponível ou privado.'));return}
 profileHero(b,avatar(p),p.name,'@'+p.username);
 infoLine(b,'Descrição',p.bio);infoLine(b,'Empresa',p.company);infoLine(b,'Especialidade profissional',p.specialty);infoLine(b,'Cidade da empresa',p.business_city);
}
async function conversationProfile(c,replace=false){
 if(!c)return;if(c.kind!=='group'){const id=others(c.id)[0]?.user_id;if(id)await contactProfile(id);return}
 const b=dialog('Informações do grupo',replace);b.append(el('p','hint','Carregando…'));
 const [cr,mr]=await Promise.all([db.from('nexo_chats').select('*').eq('id',c.id).maybeSingle(),db.from('nexo_members').select('user_id,club_specialty,club_specialty_pending').eq('chat_id',c.id)]);
 const g=check(cr),ms=check(mr);if(!g)throw Error('Grupo indisponível.');
 const ps=ms.length?check(await db.from('nexo_profiles').select('id,name,username,avatar,specialty,company,business_city').in('id',ms.map(m=>m.user_id))):[];
 if(!b.isConnected||!pageOpen())return;
 const byId=new Map(ps.map(p=>[p.id,p]));b.replaceChildren();
 profileHero(b,chatAvatar(g),g.title,ms.length+(ms.length===1?' membro':' membros'));
 infoLine(b,'Descrição',g.description||'Sem descrição');
 infoLine(b,'Criado em',new Date(g.created_at).toLocaleDateString('pt-BR'));
 b.append(button('Agenda de reuniões',()=>groupMeetings(g)));
 if(g.created_by===me.id)b.append(button('Editar informações',()=>editGroup(g),'primary'));
 b.append(el('h3','profile-section','Membros · '+ms.length));
 for(const m of ms){const p=byId.get(m.user_id);if(!p){b.append(el('p','','Participante indisponível'));continue}
 const row=professionalRow(p,m.club_specialty_pending?'Especialidade pendente':m.club_specialty||p.specialty);
 if(m.user_id===g.created_by)row.append(el('small','group-admin','Administrador'));
 b.append(row)}
}
function editGroup(g){
 const b=dialog('Editar grupo'),name=field(b,'Nome do grupo',g.title),description=field(b,'Descrição',g.description||'','textarea'),photo=field(b,'Foto do grupo','','file');
 name.maxLength=80;description.maxLength=1000;description.placeholder='Apresente o propósito do grupo';photo.accept='image/jpeg,image/png,image/webp';
 const remove=checkbox(b,'Remover foto atual',false),feedback=el('p','club-form-feedback');feedback.hidden=true;feedback.setAttribute('role','alert');b.append(feedback);
 const footer=$('dialog-footer');footer.hidden=false;
 const save=button('Salvar informações',async()=>{feedback.hidden=true;save.disabled=true;try{if(!name.value.trim())throw Error('Informe o nome do grupo.');let path=remove.checked?null:g.group_avatar;const f=photo.files[0];if(f){if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>5*1024*1024)throw Error('Escolha uma imagem JPG, PNG ou WebP de até 5 MB.');path=g.id+'/'+crypto.randomUUID();check(await db.storage.from('nexo-group-avatars').upload(path,f,{contentType:f.type}));}
 const updated=check(await db.from('nexo_chats').update({title:name.value.trim(),description:description.value.trim(),group_avatar:path}).eq('id',g.id).select().single());
 await refresh();toast('Informações atualizadas.');if(b.isConnected&&pageOpen()){backPage();await conversationProfile(updated,true);}
 }catch(e){feedback.textContent=e?.message||'Não foi possível salvar as informações.';feedback.hidden=false;}finally{save.disabled=false;}},'primary');footer.append(save);
}
on('thread-profile','click',()=>conversationProfile(selected()));

async function boot(){if(!SUPABASE_URL||!SUPABASE_KEY){$('gate-note').textContent='Configure a URL e a chave pública em config.js para conectar o aplicativo.';$('auth-form').querySelectorAll('button').forEach(b=>b.disabled=true);return}const {createClient}=await import('https://esm.sh/@supabase/supabase-js@2.49.4?bundle');db=createClient(SUPABASE_URL,SUPABASE_KEY);let pendingAuth;db.auth.onAuthStateChange((event,s)=>{if(event==='INITIAL_SESSION'||event==='SIGNED_OUT'||(event==='SIGNED_IN'&&s?.user.id!==me?.id)){clearTimeout(pendingAuth);pendingAuth=setTimeout(run(()=>session(s?.user||null)),0)}});window.addEventListener('online',()=>scheduleRefresh(true));}
boot().catch(e=>{$('gate-note').textContent='Não foi possível conectar ao serviço. Verifique a internet e recarregue a página.'; $('auth-form').querySelectorAll('button').forEach(b=>b.disabled=true);fail(e)});
