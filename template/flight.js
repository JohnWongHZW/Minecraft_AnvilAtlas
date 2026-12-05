import * as T from './vendor/three.module.js';
import {createDaylight,timeText} from './daylight.js';
import {loadWorld} from './world-render.js';
import {createWalker} from './walking-avatar.js';
import {asset} from './assets.js';
import {createRace,createSteve,prepareRaceTextures} from './race.js';
import {t,isEn} from './i18n.js';

const $=id=>document.getElementById(id);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const formatTime=s=>{const h=Math.floor(s*100);return String(Math.floor(h/6000)).padStart(2,'0')+':'+String(Math.floor(h/100)%60).padStart(2,'0')+'.'+String(h%100).padStart(2,'0')};
export async function buildFlight({data,settings,progress,notify,sound,onFinish,onArea,onError}){
 const canvas=$('view'),renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
 renderer.outputColorSpace=T.SRGBColorSpace;
 const scene=new T.Scene(),skyColor=new T.Color(0xc6dee2);scene.background=skyColor;scene.fog=new T.Fog(skyColor,550,1800);
 const cam=new T.PerspectiveCamera(66,1,.12,7000);cam.rotation.order='YXZ';
 const hemi=new T.HemisphereLight(0xfff6e5,0x969b8d,2.25),sun=new T.DirectionalLight(0xffecc4,2.25);sun.position.set(-430,790,-360);scene.add(hemi,sun);
 const ground=new T.Mesh(new T.PlaneGeometry(9800,9800),new T.MeshBasicMaterial({color:0xbbc9b1}));ground.rotation.x=-Math.PI/2;ground.position.y=-66;scene.add(ground);
 const world=await loadWorld(T,scene,progress);
 let daylight=null,environmentStarted=false,environmentReady=false,environmentError=false;
 function streamEnvironment(){
  if(!environmentStarted){
   environmentStarted=true;
   createDaylight(scene,hemi,sun,ground,world).then(env=>{
    daylight=env;daylight.set(settings.time);previousYaw=NaN;daylight.sky.position.copy(cam.position);wake();
   }).catch(()=>{world.setLight(new T.Vector3(-.5,.8,.2),new T.Vector3(.75,.78,.82),new T.Vector3(.52,.46,.35),new T.Vector4(0,0,1,0),0)});
  }
  if(!environmentReady&&!environmentError){
   environmentReady=true;Promise.resolve(world.startStreaming()).catch(()=>{environmentReady=false;environmentError=true;notify(t('errStreamFailed'))});
  }
 }
 const pos=new T.Vector3(),prev=new T.Vector3(),dir=new T.Vector3(),side=new T.Vector3(),focus=new T.Vector3(),ahead=new T.Vector3(),projection=new T.Vector3(),desiredCamera=new T.Vector3();
 const steve=createSteve(T),walker=createWalker(T);scene.add(steve,walker.group);
 const doorOutline=new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(1,1,1)),new T.LineBasicMaterial({color:0x101010,transparent:true,opacity:.68}));
 doorOutline.visible=false;doorOutline.renderOrder=8;scene.add(doorOutline);
 let lastDoorCheck=0,submerged=false,currentFov=66;
 let clearWarningTimer=0;
 function raceNotice(message,effect='click',central=false){
  if(central){
   const el=$('raceWarning');clearTimeout(clearWarningTimer);el.hidden=false;el.textContent=message;el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash');clearWarningTimer=setTimeout(()=>{el.hidden=true;el.textContent=''},2700);
  }else notify(message);
  sound(effect);
 }
 const race=createRace({THREE:T,scene,landmarks:data.landmarks,heightAt:world.heightAt,notify:raceNotice});
 const img=new Image();img.src=asset(data.map?.image||'assets/world/overhead.webp');const mini=$('minimap'),ctx=mini.getContext('2d');
 let mode='',cameraMode=0,yaw=0,pitch=0,running=false,paused=false,intro=-1,last=0,elapsed=0,uiTime=0,lastArea='',danger=false,lastBoundarySound=-100,rs=null,routeID='',stickX=0,stickY=0,frame=0,miniRoute=null,keys=new Set(),lookTouch=null,stickTouch=null;
 const feet=new T.Vector3(),delta=new T.Vector3(),probe=new T.Vector3();
 let walking=false,grounded=false,crouching=false,vy=0,eyeHeight=1.62,stepDistance=0,stride=0,footfall=0,jumpHeld=false,forcedBoost=false;
 let lastSpace=-1000,arrival=0,dragStart=null,lastLook=null;
 const bodyOptions={radius:.30,height:1.8,stepHeight:.60};
 const stick=$('stick'),thumb=stick.firstElementChild;

 function inputLabels(){
  const raceMode=mode==='race';
  $('flightMode').textContent=raceMode?t('modeRace'):t('modeTour',{loc:walking?t('locWalk'):t('locFly'),cam:cameraMode?t('camThird'):t('camFirst')});
  $('flightHint').textContent=raceMode?t('hintRace'):walking?t('hintWalk'):t('hintFly');
  const b=document.querySelector('[data-action="locomotion"]');if(b){b.disabled=raceMode;b.setAttribute('aria-pressed',String(walking));b.title=walking?t('switchFlyTitle'):t('switchWalkTitle')}
  if($('locomotionLabel'))$('locomotionLabel').textContent=walking?t('locFly'):t('locWalk');
  const interact=document.querySelector('[data-action="interact"]');if(interact)interact.disabled=raceMode;
  const boost=document.querySelector('[data-action="boost"]');if(boost)boost.disabled=!raceMode;
  const pad=$('touchkeys').querySelectorAll('button');pad[0].textContent=walking?t('touchJump'):t('touchUp');pad[1].textContent=walking?t('touchCrouch'):t('touchDown');
  pad[2].dataset.key=raceMode?'ShiftLeft':'KeyR';pad[2].textContent=raceMode?t('touchBoost'):t('touchFast');
 }
 let idleTimer=0,previousYaw=NaN,previousPitch=NaN,lastRevision=-1,lastCameraMode=-1,previousTime=-1;
 let currentRatio=1,lastW=0,lastH=0,lastRange=0,monitorTime=0,monitorFrames=0,adaptive=1;
 let nextFrame=0,spareMs=0,frameCPU=8;
 function config(){const w=canvas.clientWidth||innerWidth,h=canvas.clientHeight||innerHeight;
  const ratio=Math.min(devicePixelRatio,settings.quality==='high'?1.65:1.15)*(settings.quality==='low'?.67:settings.quality==='high'?1:adaptive);
  const resized=w!==lastW||h!==lastH||ratio!==currentRatio;
  if(resized){renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();lastW=w;lastH=h;currentRatio=ratio}
  const range=intro>=0?Math.max(settings.distance,2200):settings.distance;
  if(!submerged&&(lastRange!==range)){scene.fog.near=range*.47;scene.fog.far=range*1.02;lastRange=range}
  world.update(pos.x,pos.z,range,pos.y,cam,mode,settings.quality==='high'?1.55:settings.quality==='low'?.52:adaptive*1.18,spareMs);
  return resized;
 }
 function orient(v){yaw=Math.atan2(-v.x,-v.z);pitch=Math.asin(clamp(v.y,-1,1))}
 function vector(){return dir.set(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))}
 function setCamera(){vector();steve.visible=mode==='race';
  walker.group.visible=mode==='tour'&&cameraMode===1&&intro<0;
  if(walker.group.visible){walker.group.position.copy(pos);walker.group.position.y-=eyeHeight;walker.group.rotation.y=yaw;walker.pose(stride,pitch,crouching)}
  steve.position.copy(pos);steve.rotation.order='YXZ';steve.rotation.set(pitch,yaw,mode==='race'?(keys.has('KeyA')?.15:keys.has('KeyD')?-.15:0):0,'YXZ');steve.userData.animate?.(elapsed,rs?.boosting);
  if((cameraMode===0&&mode!=='race')||intro>=0){cam.position.copy(pos);cam.rotation.set(pitch,yaw,0,'YXZ')}
  else{desiredCamera.copy(pos).addScaledVector(dir,mode==='race'?-8:-7);desiredCamera.y+=3;if(mode==='race')desiredCamera.y=Math.max(desiredCamera.y,world.heightAt(desiredCamera.x,desiredCamera.z)+1.8);
   else{
    for(let n=1;n<=20;n++){probe.lerpVectors(pos,desiredCamera,n/20);probe.y-=.12;
     if(!world.bodyClear(probe,{radius:.11,height:.22})){desiredCamera.lerpVectors(pos,desiredCamera,(n-1)/20);break}}
   }
   cam.position.copy(desiredCamera);cam.lookAt(focus.copy(pos).addScaledVector(dir,18))}
  if(daylight)daylight.sky.position.copy(cam.position);cam.updateMatrixWorld();
 }
 function begin(m){stop();walking=false;crouching=false;grounded=false;vy=0;eyeHeight=1.62;lastSpace=-1000;environmentError=false;mode=m;running=true;paused=false;last=performance.now();lastArea='';uiTime=0;elapsed=0;danger=false;lastBoundarySound=-100;
  $('flightMode').textContent=m==='race'?t('modeRace'):t('modeTour',{loc:t('locFly'),cam:t('camFirst')});
  editorObjects.visible=m!=='race';
  $('raceHud').hidden=m!=='race';$('waypoint').hidden=m!=='race';$('flightHint').textContent=m==='race'?t('hintRace'):t('hintFly');
  document.querySelector('[data-action="camera"]').disabled=m==='race';$('cross').hidden=m==='race';$('game').hidden=false;inputLabels();
 }
 async function startTour(point){
  begin('tour');cameraMode=0;
  if(point){await teleport(point)}
  else{intro=-1;pos.set(...data.spawn);pitch=-.26;yaw=0;lastArea='';$('skip').hidden=true;$('mist').style.opacity='0'}
  startLoop();
 }
 function endIntro(){intro=-1;$('skip').hidden=true;$('mist').style.opacity='0';pos.set(...data.spawn);pitch=-.26;yaw=0;lastArea='';}
 async function teleport(p,lookAt){
  const token=++arrival;
  intro=-1;walking=false;eyeHeight=1.62;vy=0;grounded=false;
  await world.prepareBody(p.x,p.z);if(token!==arrival)return;
  pos.set(p.x+.5,p.y,p.z+.5);
  if(lookAt&&Math.hypot(lookAt.x-p.x,lookAt.y-p.y,lookAt.z-p.z)>1){
   orient(focus.set(lookAt.x+.5,lookAt.y,lookAt.z+.5).sub(pos).normalize());
  }else{pitch=-.22}
  inputLabels();lastArea=p.id||'';if(p.id)onArea(p);region(p.name||t('previewSpot'));
  $('skip').hidden=true;$('mist').style.opacity='0';setCamera();config();drawUI();previousYaw=NaN;wake();
 }
 async function startRace(id){await prepareRaceTextures(T);begin('race');intro=-1;routeID=id;miniRoute=race.routes.find(r=>r.id===id);
  orient(race.start(id,pos).direction);rs=race.state;region(miniRoute.name);startLoop();
 }
 function region(name){$('miniPlace').textContent=name;$('area').textContent=name;$('area').classList.remove('arrived');void $('area').offsetWidth;$('area').classList.add('arrived')}
 function checkRegion(){if(!data.landmarks.length)return;const near=data.landmarks.reduce((a,b)=>((b.x-pos.x)**2+(b.z-pos.z)**2<(a.x-pos.x)**2+(a.z-pos.z)**2?b:a));
  if(Math.hypot(near.x-pos.x,near.z-pos.z)<125&&near.id!==lastArea){lastArea=near.id;region(near.name);onArea(near)}}
 function drawMap(){
  const w=mini.width,h=mini.height;ctx.fillStyle='#59685b';ctx.fillRect(0,0,w,h);
  const mb=data.map||world.bounds;
  const span=Math.max(120,Math.min(mb.maxX-mb.minX,mb.maxZ-mb.minZ));
  const scale=clamp(155/span,.36,1.35);
  const point=(x,z)=>[(x-pos.x)*scale+w/2,(z-pos.z)*scale+h/2];
  if(img.complete&&img.naturalWidth)ctx.drawImage(img,...point(mb.minX,mb.minZ),(mb.maxX-mb.minX)*scale,(mb.maxZ-mb.minZ)*scale);
  if(mode==='race'&&miniRoute){ctx.strokeStyle='#ffdb85';ctx.lineWidth=2;ctx.beginPath();(miniRoute.path||miniRoute.stops).forEach((p,i)=>ctx[i?'lineTo':'moveTo'](...point(p.x,p.z)));ctx.stroke()}
  for(const p of data.landmarks){const [x,y]=point(p.x,p.z);if(x<0||y<0||x>w||y>h)continue;ctx.fillStyle='#e4f4cb';ctx.fillRect(x-2,y-2,4,4);ctx.strokeStyle='#3c6855';ctx.strokeRect(x-2,y-2,4,4)}
  ctx.save();ctx.translate(w/2,h/2);ctx.rotate(-yaw);ctx.beginPath();ctx.moveTo(0,-8);ctx.lineTo(5,5);ctx.lineTo(0,3);ctx.lineTo(-5,5);ctx.closePath();ctx.fillStyle='#ffcadc';ctx.fill();ctx.strokeStyle='#5b3044';ctx.lineWidth=2;ctx.stroke();ctx.restore();
  ctx.font='bold 12px monospace';ctx.strokeStyle='#203025';ctx.fillStyle='white';ctx.strokeText('N',6,15);ctx.fillText('N',6,15);
 }
 function drawUI(){$('perfHud').hidden=!settings.stats;drawMap();$('coordinates').textContent='XYZ  '+[pos.x,pos.y,pos.z].map(Math.round).join('  /  ');
  if(mode==='race'&&rs){$('timer').textContent=formatTime(rs.time);$('gateCount').textContent=rs.nextIndex+' / '+rs.count;$('score').textContent=rs.score+' / '+rs.charges;$('raceProgress').style.width=(100*rs.progress)+'%';
  const target=$('waypoint'),local=ahead.copy(rs.target).applyMatrix4(cam.matrixWorldInverse);
  const behind=local.z>=0,p=projection.copy(rs.target).project(cam);
  const off=behind||Math.abs(p.x)>.78||Math.abs(p.y)>.65;
  target.style.left=clamp(behind?(local.x<0?8:92):(p.x*.5+.5)*100,12,88)+'%';
  target.style.top=clamp(behind?50:(.5-p.y*.5)*100-5,27,74)+'%';
  const direction=behind?(local.x<0?t('behindLeft'):t('behindRight')):off?['→','↘','↓','↙','←','↖','↑','↗'][(Math.round(Math.atan2(-p.y,p.x)*4/Math.PI)+8)%8]:'◇';
  const dy=rs.target.y-pos.y,height=Math.abs(dy)>12?'　'+(dy>0?'↑':'↓')+Math.round(Math.abs(dy))+t('unitBlocks'):'';
  target.textContent=direction+' '+(rs.isFinish?t('finishPrefix'):'')+rs.name+'  '+Math.round(rs.distance)+' m'+height}
 }
 function move(dt,clockDt=dt){
  const isRace=mode==='race',axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
  const lift=axis('Space','KeyC');
  const f=clamp(axis('KeyW','KeyS')-stickY,-1,1),s=clamp(axis('KeyD','KeyA')+stickX,-1,1);
  const turn=axis('ArrowLeft','ArrowRight')-(isRace?s:0);yaw+=turn*dt*1.52;
  pitch=clamp(pitch+axis('ArrowUp','ArrowDown')*dt*1.14,-1.32,1.32);
  vector();prev.copy(pos);side.set(Math.cos(yaw),0,-Math.sin(yaw));
  if(isRace){const speed=(45+f*15)*(rs?.speedMultiplier||1);pos.addScaledVector(dir,speed*dt);pos.y+=lift*dt*24}
  else{
   const sprint=keys.has('KeyR');
   const shift=keys.has('ShiftLeft')||keys.has('ShiftRight');
   const wantCrouch=walking&&(shift||keys.has('KeyC'));
   feet.copy(pos);feet.y-=eyeHeight;
   if(wantCrouch)crouching=true;
   else if(!walking||!crouching||world.bodyClear(feet,{height:1.8,radius:.3}))crouching=false;
   bodyOptions.height=crouching?1.5:1.8;bodyOptions.stepHeight=walking?.6:0;
   eyeHeight=crouching?1.27:1.62;
   const norm=Math.max(1,Math.hypot(f,s)),speed=walking?(crouching?1.35:sprint?5.62:4.32):(sprint?68:13.5);
   delta.set(-Math.sin(yaw)*f+Math.cos(yaw)*s,0,-Math.cos(yaw)*f-Math.sin(yaw)*s).multiplyScalar(speed*dt/norm);
   if(walking){
    if(keys.has('Space')&&grounded&&!jumpHeld){vy=8.2;grounded=false}
    jumpHeld=keys.has('Space');vy=Math.max(-65,vy-29*dt);delta.y=vy*dt;
   }else{delta.y=(Number(keys.has('Space'))-Number(shift||keys.has('KeyC')))*dt*speed}
   const moved=world.moveBody(feet,delta,bodyOptions);
   if(moved.ready){grounded=moved.grounded;if(moved.hitY)vy=0;pos.copy(feet);pos.y+=eyeHeight}
   else{vy=0;grounded=false}
   if(!walking&&moved.ready)stride+=Math.min(9*dt,pos.distanceTo(prev)*1.5);
   if(walking&&grounded){const traveled=Math.hypot(pos.x-prev.x,pos.z-prev.z);stepDistance+=traveled;stride+=traveled*2.2;
    if(stepDistance>1.75){stepDistance%=1.75;sound('stone'+(1+(footfall++%3)))}}
  }
  pos.y=Math.min(420,pos.y);
  const wall=world.boundaryDistance(pos.x,pos.z);if(wall<3){pos.x=prev.x;pos.z=prev.z}
  const near=wall<30;$('danger').style.opacity=near?String(clamp(1-wall/40,.3,1)):'0';$('boundary').style.display=near?'block':'none';if(near&&!danger&&elapsed-lastBoundarySound>7){sound('boundary');lastBoundarySound=elapsed}danger=near;
  if(isRace){rs=race.update(clockDt,pos,{boost:forcedBoost||keys.has('ShiftLeft')||keys.has('ShiftRight')});forcedBoost=false;if(rs.respawnDirection)orient(rs.respawnDirection);if(rs.finished){pause(true);onFinish(rs,routeID)}}
 }
 function stamp(){
  const tri=isEn()?(renderer.info.render.triangles/1000).toFixed(1):(renderer.info.render.triangles/10000).toFixed(1);
  return t('perfStamp',{tri,calls:renderer.info.render.calls});
 }
 function renderSettings(){
  const changed=daylight?.set(settings.time,elapsed);document.getElementById('timeValue').textContent=timeText(settings.time);
  if(submerged){scene.fog.color.setHex(0x1f4f7c);scene.fog.near=3;scene.fog.far=44}
  if(running){setCamera();config();renderer.render(scene,cam);lastRevision=world.revision;drawUI()}
  return changed;
 }
 function updateMinecraftDetails(raw){
  const sprinting=mode==='tour'&&keys.has('KeyR')&&(keys.has('KeyW')||keys.has('KeyS')||keys.has('KeyA')||keys.has('KeyD')||Math.hypot(stickX,stickY)>.15);
  const targetFov=mode==='race'&&rs?.boosting?78:sprinting?73:66;
  let fovChanged=false;
  if(Math.abs(currentFov-targetFov)>.05){
   currentFov+=(targetFov-currentFov)*Math.min(1,raw*9.5);
   cam.fov=currentFov;cam.updateProjectionMatrix();fovChanged=true;
  }
  const inWater=mode==='tour'&&intro<0&&world.isFluid(cam.position.x,cam.position.y,cam.position.z);
  if(inWater!==submerged){
   submerged=inWater;
   if($('underwater'))$('underwater').style.opacity=inWater?'1':'0';
   if(inWater){scene.fog.color.setHex(0x1f4f7c);scene.fog.near=3;scene.fog.far=44}
   else{scene.fog.color.copy(scene.background);lastRange=0}
   fovChanged=true;
  }
  const now=performance.now();
  if(mode==='tour'&&intro<0&&now-lastDoorCheck>85){
   lastDoorCheck=now;
   const target=world.aimDoor(pos,dir,5);
   if(target){
    const b=target.box;
    doorOutline.position.set((b[0]+b[3])/2,(b[1]+b[4])/2,(b[2]+b[5])/2);
    doorOutline.scale.set(b[3]-b[0]+.012,b[4]-b[1]+.012,b[5]-b[2]+.012);
    doorOutline.visible=true;
    if($('doorHint')){$('doorHint').hidden=false;$('doorHint').textContent=target.open?t('doorClose'):t('doorOpen')}
   }else{
    doorOutline.visible=false;
    if($('doorHint'))$('doorHint').hidden=true;
   }
  }else if(mode!=='tour'&&doorOutline.visible){
   doorOutline.visible=false;if($('doorHint'))$('doorHint').hidden=true;
  }
  return fovChanged;
 }
 function tick(now){
  if(!running||paused||document.hidden)return;
  const period=settings.fpsLimit?1000/settings.fpsLimit:0;
  if(period&&now+.6<nextFrame){frame=requestAnimationFrame(tick);return}
  nextFrame=period?(nextFrame>0&&now-nextFrame<period?nextFrame+period:now+period):0;
  const cpuStart=performance.now();
  const raw=Math.max(0,(now-last)/1000);last=now;elapsed+=raw;
  const idle=mode==='tour'&&intro<0&&(!walking||grounded)&&!keys.size&&!stickX&&!stickY;
  const changedView=previousYaw!==yaw||previousPitch!==pitch||lastCameraMode!==cameraMode||previousTime!==settings.time;
  if(!idle&&raw<.45){monitorTime+=raw;monitorFrames++;if(monitorTime>1.5){
   const fps=monitorFrames/monitorTime;$('perfHud').textContent=t('perfActive',{fps:Math.round(fps),ms:(1000/fps).toFixed(1),stamp:stamp()});
   const target=settings.fpsLimit||60;
   spareMs=fps>=target*.92?clamp(1000/target-frameCPU-3,0,8):0;
   if(fps<target*.72)adaptive=Math.max(.5,adaptive-.10);else if(fps>target*.92)adaptive=Math.min(1,adaptive+.025);monitorFrames=monitorTime=0}}
  if(!idle){const activeDt=Math.min(raw,.25),steps=Math.max(1,Math.ceil(activeDt/.035));for(let i=0;i<steps&&!paused;i++)move(activeDt/steps,raw/steps)}
  const changedDay=daylight?.set(settings.time,elapsed,idle);$('timeValue').textContent=timeText(settings.time);
  world.setTime(elapsed);
  if(submerged){scene.fog.color.setHex(0x1f4f7c);scene.fog.near=3;scene.fog.far=44}
  if(!idle||changedView)setCamera();
  const detailChanged=updateMinecraftDetails(raw);
  const resized=config();
  if(!idle||changedView||changedDay||detailChanged||resized||lastRevision!==world.revision){renderer.render(scene,cam);lastRevision=world.revision}
  previousYaw=yaw;previousPitch=pitch;lastCameraMode=cameraMode;previousTime=settings.time;
  if(elapsed>uiTime){if(intro<0)checkRegion();drawUI();uiTime=elapsed+(idle?.5:.12)}
  if(idle)$('perfHud').textContent=t('perfIdle',{stamp:stamp()});
  frameCPU=.92*frameCPU+.08*(performance.now()-cpuStart);
  if(paused)return;
  if(idle&&!world.transitioning)idleTimer=setTimeout(()=>{idleTimer=0;frame=requestAnimationFrame(tick)},155);
  else frame=requestAnimationFrame(tick);
 }
 function wake(){if(!running||paused)return;if(idleTimer){clearTimeout(idleTimer);idleTimer=0;last=performance.now();frame=requestAnimationFrame(tick)}}
 function startLoop(){nextFrame=0;spareMs=0;monitorFrames=monitorTime=0;previousYaw=NaN;lastRevision=-1;last=performance.now();setCamera();config();drawUI();renderer.render(scene,cam);requestAnimationFrame(()=>{if(running)streamEnvironment()});frame=requestAnimationFrame(tick);canvas.focus({preventScroll:true})}
 function pause(value){if(paused===value)return;nextFrame=0;paused=value;if(value&&document.pointerLockElement===canvas)document.exitPointerLock();keys.clear();stickX=stickY=0;stickTouch=null;lookTouch=null;lastLook=null;if(thumb)thumb.style.transform='';last=performance.now();clearTimeout(idleTimer);idleTimer=0;cancelAnimationFrame(frame);if(!value&&running){previousYaw=NaN;canvas.focus({preventScroll:true});frame=requestAnimationFrame(tick)}}
 function stop(){clearTimeout(clearWarningTimer);$('raceWarning').hidden=true;$('raceWarning').classList.remove('flash');$('raceWarning').textContent='';doorOutline.visible=false;if($('doorHint'))$('doorHint').hidden=true;submerged=false;if($('underwater'))$('underwater').style.opacity='0';arrival++;running=false;forcedBoost=false;clearTimeout(idleTimer);idleTimer=0;cancelAnimationFrame(frame);race.stop();mode='';intro=-1;rs=null;miniRoute=null;keys.clear();$('game').hidden=true;$('waypoint').hidden=true;$('skip').hidden=true;$('mist').style.opacity='0';$('danger').style.opacity='0';$('boundary').style.display='none'}
 function changeCamera(){if(mode!=='tour')return;cameraMode=1-cameraMode;wake();inputLabels();notify($('flightMode').textContent)}
 function changeLocomotion(){if(mode!=='tour'||intro>=0)return;
  walking=!walking;vy=0;grounded=false;jumpHeld=keys.has('Space');previousYaw=NaN;
  if(!walking){pos.y+=1.62-eyeHeight;eyeHeight=1.62;crouching=false}
  world.prepareBody(pos.x,pos.z).catch(()=>notify(t('errChunkNotReady')));inputLabels();wake();
  notify(walking?t('switchedWalk'):t('switchedFly'));
 }
 function interact(){if(mode!=='tour'||intro>=0)return;feet.copy(pos);feet.y-=eyeHeight;
  const changed=world.toggleDoor(pos,vector(),5,feet);
  if(changed){sound(changed==='closed'?'close1':'open1');previousYaw=NaN;wake()}
  else notify(t('errAimDoor'));
 }
 function look(dx,dy){if(paused||intro>=0)return;const k=.0024*settings.sensitivity;wake();yaw-=dx*k;pitch=clamp(pitch-dy*k,-1.32,1.32)}
 canvas.addEventListener('contextmenu',e=>{e.preventDefault();if(!paused)interact()});
 canvas.addEventListener('pointerdown',e=>{if(!running||paused||e.button!==0)return;if(e.pointerType==='touch')$('game').classList.add('touch-active');canvas.focus();wake();
  if(document.pointerLockElement===canvas||lookTouch!==null)return;
  dragStart={x:e.clientX,y:e.clientY};lastLook={x:e.clientX,y:e.clientY};lookTouch=e.pointerId;canvas.setPointerCapture(e.pointerId)});
 canvas.addEventListener('pointermove',e=>{if(e.pointerId===lookTouch&&document.pointerLockElement!==canvas){
  const dx=lastLook?e.clientX-lastLook.x:e.movementX,dy=lastLook?e.clientY-lastLook.y:e.movementY;
  lastLook={x:e.clientX,y:e.clientY};look(dx,dy)}});
 const endLook=e=>{if(e.pointerId===lookTouch){lookTouch=null;lastLook=null}};
 canvas.addEventListener('pointerup',e=>{if(e.pointerType==='mouse'&&dragStart&&Math.hypot(e.clientX-dragStart.x,e.clientY-dragStart.y)<4){try{canvas.requestPointerLock?.()?.catch(()=>{})}catch{}}dragStart=null;endLook(e)});
 canvas.addEventListener('pointercancel',endLook);
 document.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas)look(e.movementX,e.movementY)});
 canvas.addEventListener('lostpointercapture',()=>{lookTouch=null;lastLook=null});
 function moveStick(e){
  const rect=stick.getBoundingClientRect(),travel=Math.max(1,(rect.width-thumb.offsetWidth)/2-3);
  const dx=e.clientX-rect.left-rect.width/2,dy=e.clientY-rect.top-rect.height/2;
  const divisor=Math.max(travel,Math.hypot(dx,dy));stickX=dx/divisor;stickY=dy/divisor;
  thumb.style.transform='translate('+stickX*travel+'px,'+stickY*travel+'px)';wake();
 }
 const resetStick=e=>{if(e.pointerId===stickTouch){stickTouch=null;stickX=stickY=0;thumb.style.transform=''}};
 stick.onpointerdown=e=>{if(stickTouch!==null)return;e.preventDefault();stickTouch=e.pointerId;stick.setPointerCapture(e.pointerId);moveStick(e)};
 stick.onpointermove=e=>{if(e.pointerId===stickTouch)moveStick(e)};
 stick.onpointerup=resetStick;stick.onpointercancel=resetStick;stick.onlostpointercapture=resetStick;
 document.querySelectorAll('[data-key]').forEach(b=>{
  const release=()=>keys.delete(b.dataset.key);
  b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(b.dataset.key);wake()};
  b.onpointerup=release;b.onpointercancel=release;b.onlostpointercapture=release;
 });
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();stop();onError(t('errWebGL'))});

 // Live 3D studio markers (beacons for landmarks, rings for checkpoints/finish, spheres for gunpowder)
 const editorObjects=new T.Group();scene.add(editorObjects);
 function previewPoints(points){
  while(editorObjects.children.length){
   const o=editorObjects.children[0];editorObjects.remove(o);
   o.geometry?.dispose();o.material?.dispose();
  }
  const routePts=[];
  const palette={start:0x7ce063,checkpoint:0x5ce0f5,powder:0xffd552,finish:0xff7ea5,place:0x8be068};
  for(const p of points||[]){
   const col=palette[p.type]||0x92da58;
   if(p.type==='place'){
    const beam=new T.Mesh(new T.CylinderGeometry(.35,.35,28,8),new T.MeshBasicMaterial({color:col,transparent:true,opacity:.55}));
    beam.position.set(p.x+.5,p.y+10,p.z+.5);editorObjects.add(beam);
    const pin=new T.Mesh(new T.OctahedronGeometry(1.4),new T.MeshBasicMaterial({color:0xffffff,wireframe:true}));
    pin.position.set(p.x+.5,p.y+1,p.z+.5);editorObjects.add(pin);
   }else{
    const r=Math.max(1.2,Number(p.radius)||6);
    const ring=new T.Mesh(new T.SphereGeometry(r,14,10),new T.MeshBasicMaterial({color:col,wireframe:true,transparent:true,opacity:.65}));
    ring.position.set(p.x+.5,p.y,p.z+.5);editorObjects.add(ring);
    const core=new T.Mesh(new T.OctahedronGeometry(p.type==='powder'?1.2:2.2),new T.MeshBasicMaterial({color:col}));
    core.position.set(p.x+.5,p.y,p.z+.5);editorObjects.add(core);
    routePts.push(new T.Vector3(p.x+.5,p.y,p.z+.5));
   }
  }
  if(routePts.length>1){
   editorObjects.add(new T.Line(new T.BufferGeometry().setFromPoints(routePts),new T.LineBasicMaterial({color:0xffd552})));
  }
  previousYaw=NaN;wake();
 }
 return {world,race,previewPoints,refreshLabels:()=>{inputLabels();drawUI()},renderSettings,startTour,changeLocomotion,interact,boost:()=>{if(mode==='race')forcedBoost=true},startRace,teleport,pause,stop,changeCamera,skip:()=>{if(intro>=0)endIntro()},get intro(){return intro>=0},get mode(){return mode},get position(){return pos},get route(){return routeID},get state(){return rs},key:(code,down)=>{if(!paused){if(code==='Space'&&down&&!keys.has(code)&&mode==='tour'&&intro<0){const now=performance.now();if(now-lastSpace<280){changeLocomotion();lastSpace=-1000}else lastSpace=now}down?keys.add(code):keys.delete(code);wake()}}};
}
