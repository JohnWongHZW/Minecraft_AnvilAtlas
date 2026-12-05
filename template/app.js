import {timeText} from './daylight.js';
import {icons} from './icons.js';
import {audio} from './sound.js';
import {buildFlight,formatTime} from './flight.js';
import {routeNames} from './race.js';
import {bindMap} from './map-controls.js';
import {asset} from './assets.js';
import {t,setLangPreference,getLangPreference} from './i18n.js';

const $=id=>document.getElementById(id);
const storePrefix='anvilAtlas.'+(location.pathname||'world')+'.';
function read(key,fallback){try{return JSON.parse(localStorage.getItem(storePrefix+key))??fallback}catch{return fallback}}
function save(key,val){try{localStorage.setItem(storePrefix+key,JSON.stringify(val))}catch{}}
const settings=Object.assign({music:.38,sfx:.72,muted:false,distance:1450,quality:'auto',sensitivity:1,intro:false,stats:false,time:15.5,lang:'auto'},read('settings',{}));
if(![0,30,60,120].includes(settings.fpsLimit))settings.fpsLimit=60;
const urlLang=new URLSearchParams(location.search).get('lang');
setLangPreference((urlLang==='zh'||urlLang==='en')?urlLang:(settings.lang||'auto'));

const visited=new Set(read('visited',[])),history=read('flights',[]);
let flight=null,building=null,data=null,dataLoading=null,panelID='',toastTimer=0,busy=false,lastFocus=null,selected=null,fromPause=false;
const content=$('panelContent'),deck=$('backdrop');
let routeList,mapControls;

function sync(){
 audio.setVolumes(settings.music,settings.sfx);
 audio.setMuted(settings.muted);
 const btn=document.querySelector('[data-action="mute"]');
 if(btn){btn.firstElementChild.dataset.i=settings.muted?'muted':'volume';btn.setAttribute('aria-pressed',String(settings.muted));icons(btn)}
 save('settings',settings);
}
function refreshLanguage(){
 $('switchMode').textContent=flight?.mode==='race'?t('switchToTour'):t('switchToRace');
 flight?.refreshLabels?.();
 if(panelID==='settings')settingsPanel();
 else if(panelID==='pause')pausePanel();
 else if(panelID==='help')help();
 else if(panelID==='time')panel('time',t('timeTitle'),'TIME OF DAY',timeControls());
 else if(panelID==='records')records();
 else if(panelID==='routes')routes();
 else if(panelID==='map')mapPanel();
}
function notify(text){clearTimeout(toastTimer);$('toast').textContent=text;$('toast').classList.add('on');toastTimer=setTimeout(()=>$('toast').classList.remove('on'),2450)}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function readAsset(name){
 const r=await fetch(asset('assets/'+name+'.json'));if(!r.ok)throw Error(t('errReadData'));return r.json();
}
async function getData(){
 if(data)return data;
 if(!dataLoading)dataLoading=Promise.all([readAsset('landmarks'),readAsset('visit-points')]).then(([landmarks,visits])=>data={...landmarks,visits}).catch(e=>{dataLoading=null;throw e});
 return dataLoading;
}
function loading(txt,p){$('loader').hidden=false;$('loadingText').textContent=txt;document.querySelector('.load-track b').style.width=Math.round(p*100)+'%'}
async function engine(){
 if(flight)return flight;
 if(!building)building=(async()=>{
  loading(t('loadingWorld'),.05);
  try{
   flight=await buildFlight({
    data:await getData(),settings,progress:p=>loading(t('loadingWorld'),p),notify,sound:t0=>audio.play(t0),
    onArea:p=>{if(p?.id&&!visited.has(p.id)){visited.add(p.id);save('visited',[...visited])}},
    onFinish:finish,onError:m=>{showFallback(m);notify(m)}
   });
   return flight;
  }finally{building=null;$('loader').hidden=true}
 })();
 return building;
}
function panel(id,title,code,html,wide=false){
 mapControls?.dispose();mapControls=null;
 if(deck.hidden)lastFocus=document.activeElement;
 panelID=id;deck.hidden=false;deck.classList.toggle('time-panel',id==='time');
 deck.firstElementChild.classList.toggle('wide',wide);
 $('panelTitle').textContent=title;$('panelCode').textContent=code;
 content.innerHTML=html;icons(content);flight?.pause(true);
 deck.querySelector('[data-action="close"]').focus({preventScroll:true});
}
function hide(resume=true){
 mapControls?.dispose();mapControls=null;deck.hidden=true;panelID='';
 if(resume&&flight?.mode)flight.pause(false);else if(resume)lastFocus?.focus?.({preventScroll:true});
}
function close(){
 if(panelID==='finish'){handle(()=>startTour());return}
 if(fromPause&&panelID!=='pause'){fromPause=false;pausePanel();return}
 hide();fromPause=false;
}
function showFallback(msg=t('fallbackTitle')){
 fromPause=false;flight?.stop();hide(false);
 $('fallbackTitle').textContent=msg;
 $('lobby').hidden=false;$('game').hidden=true;$('toast').classList.remove('on');
 document.querySelector('.brand')?.focus({preventScroll:true});
}
async function orientMobile(force=false){
 if(!force&&!matchMedia('(pointer:coarse)').matches)return;
 try{
  if(!document.fullscreenElement&&document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen({navigationUI:'hide'});
  await screen.orientation?.lock?.('landscape');
 }catch{}
}
function enter(){fromPause=false;hide(false);$('lobby').hidden=true;$('game').hidden=false;audio.start()}
async function startTour(point){
 $('switchMode').textContent=t('switchToRace');
 if(window.parent===window)orientMobile();
 const e=await engine();enter();
 const timer=setTimeout(()=>loading(t('loadingBlocks'),.7),220);
 try{await e.startTour(point);if(point)notify(t('teleportedTo',{name:point.name}))}catch(error){showFallback(t('errLoadRetry'));throw error}finally{clearTimeout(timer);$('loader').hidden=true}
}
async function goToPlace(){
 if(!selected||flight?.mode==='race')return;
 if(flight?.mode!=='tour')return startTour(selected);
 const timer=setTimeout(()=>loading(t('loadingPlace',{name:selected.name}),.7),220);
 try{await flight.teleport(selected);fromPause=false;hide();notify(t('teleportedTo',{name:selected.name}))}finally{clearTimeout(timer);$('loader').hidden=true}
}
function pausePanel(){
 if(!flight?.mode)return;fromPause=false;
 const isRace=flight.mode==='race';
 const recordBtn=routeNames.length?'<button class="secondary" data-action="records">'+esc(t('records'))+'</button>':'';
 panel('pause',t('pauseTitle'),'PAUSED',
  '<button class="primary widebtn" data-action="close">'+esc(t('continueTour'))+'</button><div class="row-buttons">'
  +'<button class="secondary" data-action="settings">'+esc(t('settingsTitle'))+'</button>'
  +'<button class="secondary" data-action="help">'+esc(t('helpTitle'))+'</button>'
  +recordBtn
  +'<button class="secondary" data-action="home">'+esc(isRace?t('backToTour'):t('backToSpawn'))+'</button></div>');
}
async function routes(){
 routeList??=(await readAsset('routes')).routes;
 panel('routes',t('routesTitle'),'ELYTRA RACING',
  '<p class="dialog-msg">'+esc(t('routesDesc'))+'</p>'
  +routeList.map((r,i)=>'<button class="route" data-route="'+esc(r.id)+'"><span class="route-index">'+String(i+1).padStart(2,'0')+'</span><span><strong>'+esc(r.name)+'</strong><small>'+esc(t('routeDefaultSub'))+'</small><small>'+esc(t('routeMeta',{len:r.length,gates:r.count-1}))+'</small></span><i data-i="arrow"></i></button>').join('')
  +'<div class="row-buttons"><button class="secondary" data-action="records">'+esc(t('viewRecords'))+'</button></div>');
}
async function startRace(id){
 $('switchMode').textContent=t('switchToTour');
 if(window.parent===window)orientMobile();
 const e=await engine();enter();await e.startRace(id);
 notify(t('raceAutoGlide'));
}
function finish(rs,id){
 const route=(routeNames.find(r=>r[0]===id)||[id,id])[1];
 history.unshift({route,id,time:rs.time,score:rs.score,date:Date.now()});history.splice(15);save('flights',history);
 panel('finish',rs.newRecord?t('finishNewRecord'):t('finishTitle'),'RACE COMPLETE',
  '<p class="dialog-msg">'+esc(t('finishSub',{route}))+'</p>'
  +'<div class="statrow"><span>'+esc(t('statTime'))+'</span><b>'+formatTime(rs.time)+'</b></div>'
  +'<div class="statrow"><span>'+esc(t('statScore'))+'</span><b>'+rs.score+'</b></div>'
  +'<div class="statrow"><span>'+esc(t('statBest'))+'</span><b>'+formatTime(rs.best)+'</b></div>'
  +'<div class="row-buttons"><button class="primary" data-route="'+esc(id)+'">'+esc(t('flyAgain'))+'</button><button class="secondary" data-action="home">'+esc(t('backToTour'))+'</button></div>');
}
function records(){
 const rows=routeNames.map(([id,n])=>{
  let best=null;try{const v=Number(localStorage.getItem(storePrefix+'race.v1.'+id));if(v>0)best=v}catch{}
  return '<div class="statrow"><span>'+esc(n)+'</span><b>'+(best?formatTime(best):esc(t('notFinished')))+'</b></div>';
 }).join('');
 panel('records',t('records'),'FLIGHT LOG',
  '<p class="dialog-msg">'+esc(t('recordsVisited',{done:visited.size,total:data?.landmarks.length||0}))+'</p>'
  +rows+(history.length?'<p class="audio-source">'+esc(t('recentFlights'))+'</p>'+history.slice(0,5).map(h=>'<div class="statrow"><span>'+esc(t('recentScore',{route:h.route,score:h.score}))+'</span><b>'+formatTime(h.time)+'</b></div>').join(''):'<p class="fine">'+esc(t('recordsEmpty'))+'</p>'));
}
function timeControls(){
 return '<label class="setting-row"><span class="time-label">'+esc(t('worldTime'))+'</span><input type="range" min="0" max="23.75" step=".25" data-setting="time" aria-label="'+esc(t('worldTime'))+'" value="'+settings.time+'"><output>'+timeText(settings.time)+'</output></label><div class="time-presets">'
  +[[6,t('presetDawn')],[12,t('presetNoon')],[16.5,t('presetAfternoon')],[17.75,t('presetDusk')],[0,t('presetMidnight')]].map(([h,n])=>'<button data-hour="'+h+'">'+esc(n)+'</button>').join('')+'</div>';
}
function setHour(hour){
 settings.time=Number(hour);save('settings',settings);flight?.renderSettings();
 const t0=content.querySelector('[data-setting="time"]');
 if(t0){t0.value=settings.time;t0.nextElementSibling.value=timeText(settings.time)}
}
function settingsPanel(){
 const sliders=[['music',t('setMusic'),0,100,1,Math.round(settings.music*100),'%'],['sfx',t('setSfx'),0,100,1,Math.round(settings.sfx*100),'%'],['distance',t('setDist'),450,2400,50,settings.distance,t('unitBlocks')],['sensitivity',t('setSens'),50,170,5,Math.round(settings.sensitivity*100),'%']];
 const curLang=getLangPreference();
 panel('settings',t('settingsTitle'),'SETTINGS',
  timeControls()
  +sliders.map(([id,n,min,max,step,v,s])=>'<label class="setting-row"><span>'+esc(n)+'</span><input type="range" aria-label="'+esc(n)+'" data-setting="'+id+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+v+'"><output>'+v+esc(s)+'</output></label>').join('')
  +'<label class="setting-row"><span>'+esc(t('setFps'))+'</span><select id="fpsLimit">'+[30,60,120,0].map(n=>'<option value="'+n+'" '+(settings.fpsLimit===n?'selected':'')+'>'+(n?n+' FPS':esc(t('fpsUnlimited')))+'</option>').join('')+'</select></label>'
  +'<label class="setting-row"><span>'+esc(t('setQuality'))+'</span><select id="quality">'+[['auto',t('qAuto')],['high',t('qHigh')],['low',t('qLow')]].map(([v,n])=>'<option value="'+v+'" '+(settings.quality===v?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label>'
  +'<label class="setting-row"><span>'+esc(t('setLang'))+'</span><select id="langSetting">'+[['auto',t('langAuto')],['zh','中文'],['en','English']].map(([v,n])=>'<option value="'+v+'" '+(curLang===v?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label>'
  +'<label class="setting-row"><span>'+esc(t('setStats'))+'</span><input type="checkbox" id="statsSetting" '+(settings.stats?'checked':'')+'></label>'
  +'<div class="row-buttons"><button class="secondary" data-action="full">'+esc(t('toggleFull'))+'</button></div>');
}
function help(){
 const h=t('helpRows');
 panel('help',t('helpTitle'),'CONTROLS',
  h.map(([label,...keys])=>'<div class="help-row"><span>'+esc(label)+'</span><div>'+keys.map(k=>'<kbd>'+esc(k)+'</kbd>').join(' ')+'</div></div>').join('')
  +'<p class="fine">'+esc(t('helpFine'))+'</p>');
}
function mapTargets(place,index){
 if(!place.labelRect)return '<button class="marker" data-place="'+index+'" style="left:'+place.u*100+'%;top:'+place.v*100+'%" aria-label="'+esc(place.name)+'"><span class="place-caption">'+esc(place.name)+'</span></button>';
 const [x,y,width,height]=place.labelRect||[place.u,place.v,0,0];
 const name=esc(place.name);
 return '<button class="marker" data-place="'+index+'" aria-label="'+name+'" title="'+name+'" style="left:'+place.u*100+'%;top:'+place.v*100+'%"></button>'
  +'<button class="map-label-hit" data-place="'+index+'" tabindex="-1" aria-hidden="true" title="'+name+'" style="left:'+x*100+'%;top:'+y*100+'%;width:'+width*100+'%;height:'+height*100+'%"></button>';
}
async function mapPanel(){
 const d=await getData();
 if(!selected&&d.landmarks.length)selected=d.landmarks[0];
 if(selected&&!d.landmarks.some(p=>p.id===selected.id))selected=d.landmarks[0]||null;
 panel('map',t('mapTitle'),'WORLD ATLAS',
  '<div class="map-layout"><div class="atlas-viewport"><div class="map-stage"><img draggable="false" src="'+asset(d.map.image)+'" alt="'+esc(t('mapAlt'))+'">'+d.landmarks.map(mapTargets).join('')+'</div></div><div class="atlas-side"><label class="map-zoom">'+esc(t('mapZoom'))+' <input id="mapZoom" type="range" min="100" max="500" step="5" value="100"><output>100%</output></label><input class="map-search" id="search" placeholder="'+esc(t('mapSearchPh'))+'" aria-label="'+esc(t('mapSearchAria'))+'"><div class="landmark-list"></div><div class="map-details"></div></div></div>',true);
 if(flight?.mode){
  const p=flight.position,el=document.createElement('span');
  el.className='playerdot';el.title=t('playerPos');
  el.style.left=(p.x-d.map.minX)/(d.map.maxX-d.map.minX)*100+'%';
  el.style.top=(p.z-d.map.minZ)/(d.map.maxZ-d.map.minZ)*100+'%';
  content.querySelector('.map-stage').append(el);
 }
 mapControls=bindMap(content,d.map);drawList();
 if(selected)selectPlace(selected);
 else content.querySelector('.map-details').innerHTML='<p class="fine">'+esc(t('mapNoPlaces'))+'</p>';
}
function drawList(){
 const q=$('search').value.trim().toLowerCase(),list=content.querySelector('.landmark-list');
 if(!data.landmarks.length){list.innerHTML='<span class="fine">'+esc(t('mapListEmpty'))+'</span>';return}
 list.innerHTML=data.landmarks.map((p,i)=>(p.name+(p.category||'')).toLowerCase().includes(q)?'<button data-place="'+i+'" class="'+(p.id===selected?.id?'selected':'')+'">'+esc(p.name)+'</button>':'').join('')||'<span class="fine">'+esc(t('mapNoMatch'))+'</span>';
}
function selectPlace(p){
 selected=p;
 content.querySelectorAll('[data-place]').forEach(b=>b.classList.toggle('selected',data.landmarks[+b.dataset.place].id===p.id));
 const options=flight?.mode==='race'?'<button class="secondary widebtn" disabled>'+esc(t('mapRaceLocked'))+'</button>':'<button class="primary widebtn" data-action="teleport">'+esc(t('mapTeleport'))+'</button>';
 content.querySelector('.map-details').innerHTML='<h3>'+esc(p.name)+'</h3><small>X '+Math.round(p.x)+'　Y '+Math.round(p.y)+'　Z '+Math.round(p.z)+'</small><p>'+esc(p.description||t('mapNoDesc'))+'</p>'+options;
}
async function action(a){
 switch(a){
 case 'home':await startTour();break;
 case 'switchMode':if(flight?.mode==='race')await startTour();else await routes();break;
 case 'tour':await startTour();break;
 case 'routes':await routes();break;
 case 'records':if(panelID==='pause')fromPause=true;records();break;
 case 'map':await mapPanel();break;
 case 'teleport':await goToPlace();break;
 case 'time':panel('time',t('timeTitle'),'TIME OF DAY',timeControls());break;
 case 'settings':case 'help':if(panelID==='pause')fromPause=true;a==='settings'?settingsPanel():help();break;
 case 'close':close();break;
 case 'pause':pausePanel();break;
 case 'camera':flight?.changeCamera();break;
 case 'locomotion':flight?.changeLocomotion();break;
 case 'interact':flight?.interact();break;
 case 'boost':flight?.boost();break;
 case 'skip':flight?.skip();break;
 case 'mute':settings.muted=!settings.muted;sync();notify(settings.muted?t('soundMuted'):t('soundOn'));break;
 case 'full':if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();break;
 case 'orient':await orientMobile(true);break;
 }
}
async function handle(fn){
 if(busy)return;busy=true;
 try{await fn()}catch(e){console.error(e);if(!flight?.mode){showFallback(t('errLoadRetry'))}notify(t('errActionFailed',{msg:e.message||t('errRetryShort')}))}finally{busy=false;$('loader').hidden=true}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(!b.disabled){audio.start();if(b.dataset.action!=='mute')audio.play('click')}
 if(b.dataset.hour!==undefined){setHour(b.dataset.hour);return}
 if(b.dataset.place!==undefined){selectPlace(data.landmarks[+b.dataset.place]);if(b.closest('.landmark-list'))mapControls.center(selected.u,selected.v);return}
 if(b.dataset.route){handle(()=>startRace(b.dataset.route));return}
 if(b.dataset.action)handle(()=>action(b.dataset.action));
});
content.addEventListener('input',e=>{
 const el=e.target;if(el.id==='search'){drawList();return}
 const k=el.dataset.setting;if(k==='time'){setHour(el.value);return}
 if(k){settings[k]=k==='distance'?+el.value:+el.value/100;el.nextElementSibling.value=el.value+(k==='distance'?t('unitBlocks'):'%');sync();if(k==='distance')flight?.renderSettings()}
});
content.addEventListener('change',e=>{
 const el=e.target;
 if(el.id==='fpsLimit'){settings.fpsLimit=Number(el.value);sync()}
 if(el.id==='statsSetting'){settings.stats=el.checked;sync()}
 if(el.id==='quality'){settings.quality=el.value;sync()}
 if(el.id==='langSetting'){settings.lang=el.value;setLangPreference(settings.lang);sync();refreshLanguage()}
});
deck.addEventListener('click',e=>{if(e.target===deck)close()});
const flightKeys=new Set(['KeyW','KeyA','KeyS','KeyD','KeyC','ShiftLeft','ShiftRight','KeyR','Space','ArrowLeft','ArrowRight','ArrowUp','ArrowDown']);
document.addEventListener('keydown',e=>{
 if(busy)return;
 if(panelID){
  if(e.code==='KeyM'&&panelID==='map'&&e.target.tagName!=='INPUT'){e.preventDefault();close();return}
  if(e.code==='Escape'){e.preventDefault();close()}
  if(e.code==='Tab'){const tabs=[...deck.querySelectorAll('button:not(:disabled),input,select,[tabindex="0"]')].filter(b=>b.offsetParent);if(tabs.length&&((e.shiftKey&&document.activeElement===tabs[0])||(!e.shiftKey&&document.activeElement===tabs.at(-1)))){e.preventDefault();tabs[e.shiftKey?tabs.length-1:0].focus()}}
  return;
 }
 if(!flight?.mode)return;
 if(flightKeys.has(e.code))e.preventDefault();
 if(e.code==='Space'&&flight.intro){flight.skip();return}
 if(e.code==='Escape'){pausePanel();return}
 if(!e.repeat&&e.code==='KeyM'){handle(mapPanel);return}
 if(!e.repeat&&e.code==='KeyV')flight.changeCamera();
 if(!e.repeat&&e.code==='KeyF')flight.changeLocomotion();
 if(!e.repeat&&e.code==='KeyE')flight.interact();
 if(flightKeys.has(e.code))flight.key(e.code,true);
});
document.addEventListener('keyup',e=>{if(flightKeys.has(e.code))flight?.key(e.code,false)});
function pauseIfActive(){if(window.parent!==window)return;if(flight?.mode&&!panelID&&!busy)pausePanel()}
let hadLock=false;
document.addEventListener('pointerlockchange',()=>{const locked=document.pointerLockElement===$('view');if(hadLock&&!locked)pauseIfActive();hadLock=locked});
window.addEventListener('blur',pauseIfActive);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseIfActive()});
icons();sync();getData().catch(()=>{});
if(matchMedia('(pointer:coarse)').matches){screen.orientation?.lock?.('landscape')?.catch(()=>{})}

$('switchMode').hidden=routeNames.length===0;
handle(async()=>{
 await startTour();
 if(window.parent!==window)parent.postMessage({type:'studio-ready'},location.origin);
});
if(window.parent!==window)window.addEventListener('message',async e=>{
 if(e.source!==parent||e.origin!==location.origin||!flight)return;
 const p=e.data;
 if(p?.type==='studio-lang'&&(p.lang==='zh'||p.lang==='en')){
  setLangPreference(p.lang);
  refreshLanguage();
 }
 if(p?.type==='studio-points')flight.previewPoints(p.points);
 if(p?.type==='studio-visit'){
  hide();
  if(flight.mode!=='tour')await startTour();
  await flight.teleport(p.point,p.lookAt);
  flight.renderSettings();
 }
 if(p?.type==='studio-race'&&p.id){
  hide();
  await handle(()=>startRace(p.id));
 }
});
