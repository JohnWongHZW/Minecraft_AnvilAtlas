import {timeText} from './daylight.js';
import {icons} from './icons.js';
import {audio} from './sound.js';
import {buildFlight,formatTime} from './flight.js';
import {routeNames} from './race.js';
import {bindMap} from './map-controls.js';
import {asset} from './assets.js';

const $=id=>document.getElementById(id);
const storePrefix='anvilAtlas.'+(location.pathname||'world')+'.';
function read(key,fallback){try{return JSON.parse(localStorage.getItem(storePrefix+key))??fallback}catch{return fallback}}
function save(key,val){try{localStorage.setItem(storePrefix+key,JSON.stringify(val))}catch{}}
const settings=Object.assign({music:.38,sfx:.72,muted:false,distance:1450,quality:'auto',sensitivity:1,intro:false,stats:false,time:15.5},read('settings',{}));
if(![0,30,60,120].includes(settings.fpsLimit))settings.fpsLimit=60;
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
function notify(text){clearTimeout(toastTimer);$('toast').textContent=text;$('toast').classList.add('on');toastTimer=setTimeout(()=>$('toast').classList.remove('on'),2450)}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function readAsset(name){
 const r=await fetch(asset('assets/'+name+'.json'));if(!r.ok)throw Error('未能读取世界资料');return r.json();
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
  loading('正在载入世界地图',.05);
  try{
   flight=await buildFlight({
    data:await getData(),settings,progress:p=>loading('正在载入世界地图',p),notify,sound:t=>audio.play(t),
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
function showFallback(msg='世界实景已暂停'){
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
 $('switchMode').textContent='切换到竞速模式';
 if(window.parent===window)orientMobile();
 const e=await engine();enter();
 const timer=setTimeout(()=>loading('正在载入附近方块',.7),220);
 try{await e.startTour(point);if(point)notify('已传送至 '+point.name)}catch(error){showFallback('载入失败，请重试');throw error}finally{clearTimeout(timer);$('loader').hidden=true}
}
async function goToPlace(){
 if(!selected||flight?.mode==='race')return;
 if(flight?.mode!=='tour')return startTour(selected);
 const timer=setTimeout(()=>loading('正在载入 '+selected.name,.7),220);
 try{await flight.teleport(selected);fromPause=false;hide();notify('已传送至 '+selected.name)}finally{clearTimeout(timer);$('loader').hidden=true}
}
function pausePanel(){
 if(!flight?.mode)return;fromPause=false;
 const isRace=flight.mode==='race';
 const recordBtn=routeNames.length?'<button class="secondary" data-action="records">飞行记录</button>':'';
 panel('pause','浏览暂停','PAUSED',
  '<button class="primary widebtn" data-action="close">继续游览</button><div class="row-buttons">'
  +'<button class="secondary" data-action="settings">游戏设置</button>'
  +'<button class="secondary" data-action="help">操作指南</button>'
  +recordBtn
  +'<button class="secondary" data-action="home">'+(isRace?'返回观光':'回到出生点')+'</button></div>');
}
async function routes(){
 routeList??=(await readAsset('routes')).routes;
 panel('routes','选择竞速赛道','ELYTRA RACING',
  '<p class="dialog-msg">依次穿过所有检查点并抵达终点。每收集 3 份火药可按 Shift 燃放烟花加速。</p>'
  +routeList.map((r,i)=>'<button class="route" data-route="'+esc(r.id)+'"><span class="route-index">'+String(i+1).padStart(2,'0')+'</span><span><strong>'+esc(r.name)+'</strong><small>'+esc(r.subtitle)+'</small><small>'+r.length+' 格 · '+(r.count-1)+' 个检查点 + 终点</small></span><i data-i="arrow"></i></button>').join('')
  +'<div class="row-buttons"><button class="secondary" data-action="records">查看飞行记录</button></div>');
}
async function startRace(id){
 $('switchMode').textContent='切换到观光模式';
 if(window.parent===window)orientMobile();
 const e=await engine();enter();await e.startRace(id);
 notify('自动滑翔已开启 · 拖动画面或按 A / D 转向');
}
function finish(rs,id){
 const route=(routeNames.find(r=>r[0]===id)||[id,id])[1];
 history.unshift({route,id,time:rs.time,score:rs.score,date:Date.now()});history.splice(15);save('flights',history);
 panel('finish',rs.newRecord?'新的个人纪录！':'赛道完成','RACE COMPLETE',
  '<p class="dialog-msg">'+esc(route)+' · 已抵达终点</p>'
  +'<div class="statrow"><span>完赛用时</span><b>'+formatTime(rs.time)+'</b></div>'
  +'<div class="statrow"><span>火药积分</span><b>'+rs.score+'</b></div>'
  +'<div class="statrow"><span>个人最佳</span><b>'+formatTime(rs.best)+'</b></div>'
  +'<div class="row-buttons"><button class="primary" data-route="'+esc(id)+'">再飞一次</button><button class="secondary" data-action="home">返回观光</button></div>');
}
function records(){
 const rows=routeNames.map(([id,n])=>{
  let best=null;try{const v=Number(localStorage.getItem(storePrefix+'race.v1.'+id));if(v>0)best=v}catch{}
  return '<div class="statrow"><span>'+esc(n)+'</span><b>'+(best?formatTime(best):'尚未完赛')+'</b></div>';
 }).join('');
 panel('records','飞行记录','FLIGHT LOG',
  '<p class="dialog-msg">已探访 '+visited.size+' / '+(data?.landmarks.length||0)+' 处传送点</p>'
  +rows+(history.length?'<p class="audio-source">最近飞行</p>'+history.slice(0,5).map(h=>'<div class="statrow"><span>'+esc(h.route)+' · '+esc(h.score)+' 分</span><b>'+formatTime(h.time)+'</b></div>').join(''):'<p class="fine">完成任一赛道后，成绩会自动保存在当前浏览器。</p>'));
}
function timeControls(){
 return '<label class="setting-row"><span class="time-label">世界时间</span><input type="range" min="0" max="23.75" step=".25" data-setting="time" aria-label="世界时间" value="'+settings.time+'"><output>'+timeText(settings.time)+'</output></label><div class="time-presets">'
  +[[6,'清晨'],[12,'正午'],[16.5,'午后'],[17.75,'黄昏'],[0,'午夜']].map(([h,n])=>'<button data-hour="'+h+'">'+n+'</button>').join('')+'</div>';
}
function setHour(hour){
 settings.time=Number(hour);save('settings',settings);flight?.renderSettings();
 const t=content.querySelector('[data-setting="time"]');
 if(t){t.value=settings.time;t.nextElementSibling.value=timeText(settings.time)}
}
function settingsPanel(){
 const sliders=[['music','背景音乐',0,100,1,Math.round(settings.music*100),'%'],['sfx','音效音量',0,100,1,Math.round(settings.sfx*100),'%'],['distance','渲染视距',450,2400,50,settings.distance,' 格'],['sensitivity','转向灵敏度',50,170,5,Math.round(settings.sensitivity*100),'%']];
 panel('settings','游戏设置','SETTINGS',
  timeControls()
  +sliders.map(([id,n,min,max,step,v,s])=>'<label class="setting-row"><span>'+n+'</span><input type="range" aria-label="'+n+'" data-setting="'+id+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+v+'"><output>'+v+s+'</output></label>').join('')
  +'<label class="setting-row"><span>帧率上限</span><select id="fpsLimit">'+[30,60,120,0].map(n=>'<option value="'+n+'" '+(settings.fpsLimit===n?'selected':'')+'>'+(n?n+' FPS':'无上限')+'</option>').join('')+'</select></label>'
  +'<label class="setting-row"><span>画面精度</span><select id="quality">'+[['auto','自适应'],['high','高清'],['low','省电']].map(([v,n])=>'<option value="'+v+'" '+(settings.quality===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'
  +'<label class="setting-row"><span>显示性能数据</span><input type="checkbox" id="statsSetting" '+(settings.stats?'checked':'')+'></label>'
  +'<div class="row-buttons"><button class="secondary" data-action="full">切换全屏</button></div>');
}
function help(){
 const h=[['移动 / 疾跑','W A S D','R'],['转向','鼠标 / 拖动','方向键'],['切换步行和飞行','F','双击空格'],['跳跃或上升 / 潜行或下降','空格','Shift 或 C'],['瞄准门后开关','E','右键'],['世界地图 / 切换观光视角','M','V'],['竞速转向 / 燃放烟花','A D','Shift'],['暂停','Esc']];
 panel('help','操作指南','CONTROLS',
  h.map(([label,...keys])=>'<div class="help-row"><span>'+label+'</span><div>'+keys.map(k=>'<kbd>'+k+'</kbd>').join(' ')+'</div></div>').join('')
  +'<p class="fine">点击画面可用鼠标环视。触屏使用左侧摇杆移动，拖动右侧画面转向。竞速模式会自动滑翔，撞击地形后回到上一检查点并罚时 3 秒。</p>');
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
 panel('map','世界俯视地图','WORLD ATLAS',
  '<div class="map-layout"><div class="atlas-viewport"><div class="map-stage"><img draggable="false" src="'+asset(d.map.image)+'" alt="世界俯视平面图">'+d.landmarks.map(mapTargets).join('')+'</div></div><div class="atlas-side"><label class="map-zoom">缩放 <input id="mapZoom" type="range" min="100" max="500" step="5" value="100"><output>100%</output></label><input class="map-search" id="search" placeholder="搜索传送点名称" aria-label="搜索传送点"><div class="landmark-list"></div><div class="map-details"></div></div></div>',true);
 if(flight?.mode){
  const p=flight.position,el=document.createElement('span');
  el.className='playerdot';el.title='当前位置';
  el.style.left=(p.x-d.map.minX)/(d.map.maxX-d.map.minX)*100+'%';
  el.style.top=(p.z-d.map.minZ)/(d.map.maxZ-d.map.minZ)*100+'%';
  content.querySelector('.map-stage').append(el);
 }
 mapControls=bindMap(content,d.map);drawList();
 if(selected)selectPlace(selected);
 else content.querySelector('.map-details').innerHTML='<p class="fine">此世界未设置传送点，可拖动或缩放查看俯视图。</p>';
}
function drawList(){
 const q=$('search').value.trim(),list=content.querySelector('.landmark-list');
 if(!data.landmarks.length){list.innerHTML='<span class="fine">暂无传送点</span>';return}
 list.innerHTML=data.landmarks.map((p,i)=>(p.name+(p.category||'')).includes(q)?'<button data-place="'+i+'" class="'+(p.id===selected?.id?'selected':'')+'">'+esc(p.name)+'</button>':'').join('')||'<span class="fine">没有找到匹配地点</span>';
}
function selectPlace(p){
 selected=p;
 content.querySelectorAll('[data-place]').forEach(b=>b.classList.toggle('selected',data.landmarks[+b.dataset.place].id===p.id));
 const options=flight?.mode==='race'?'<button class="secondary widebtn" disabled>竞速中 · 传送关闭</button>':'<button class="primary widebtn" data-action="teleport">传送到这里</button>';
 content.querySelector('.map-details').innerHTML='<h3>'+esc(p.name)+'</h3><small>X '+Math.round(p.x)+'　Y '+Math.round(p.y)+'　Z '+Math.round(p.z)+'</small><p>'+esc(p.description||'暂无地点说明')+'</p>'+options;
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
 case 'time':panel('time','世界时刻','TIME OF DAY',timeControls());break;
 case 'settings':case 'help':if(panelID==='pause')fromPause=true;a==='settings'?settingsPanel():help();break;
 case 'close':close();break;
 case 'pause':pausePanel();break;
 case 'camera':flight?.changeCamera();break;
 case 'locomotion':flight?.changeLocomotion();break;
 case 'interact':flight?.interact();break;
 case 'boost':flight?.boost();break;
 case 'skip':flight?.skip();break;
 case 'mute':settings.muted=!settings.muted;sync();notify(settings.muted?'声音已关闭':'声音已开启');break;
 case 'full':if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();break;
 case 'orient':await orientMobile(true);break;
 }
}
async function handle(fn){
 if(busy)return;busy=true;
 try{await fn()}catch(e){console.error(e);if(!flight?.mode){showFallback('载入失败，请重试')}notify('未能完成操作 · '+(e.message||'请重试'))}finally{busy=false;$('loader').hidden=true}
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
 const t=e.target;if(t.id==='search'){drawList();return}
 const k=t.dataset.setting;if(k==='time'){setHour(t.value);return}
 if(k){settings[k]=k==='distance'?+t.value:+t.value/100;t.nextElementSibling.value=t.value+(k==='distance'?' 格':'%');sync();if(k==='distance')flight?.renderSettings()}
});
content.addEventListener('change',e=>{
 const t=e.target;
 if(t.id==='fpsLimit'){settings.fpsLimit=Number(t.value);sync()}
 if(t.id==='statsSetting'){settings.stats=t.checked;sync()}
 if(t.id==='quality'){settings.quality=t.value;sync()}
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
