import {axolotlModel,powderModel,material} from './vanilla-models.js';
export {createSteve,prepareRaceTextures} from './vanilla-models.js';
import {courses as COURSES} from './course-data.js';
import {t} from './i18n.js';
export const routeNames = COURSES.map(({id,name}) => [id,name]);

const TAU = Math.PI * 2;
const GATE_RADIUS = 17;
const FINISH_RADIUS = 16;
// Bake the colored boxes of each voxel model into one indexed geometry.
// All axolotls of a ring then use a single instanced draw.
function boxModel(T, boxes) {
  const base = new T.BoxGeometry(1, 1, 1);
  const bp = base.attributes.position, bn = base.attributes.normal;
  const positions = [], normals = [], colors = [], indices = [];
  const color = new T.Color();
  for (const [x, y, z, w, h, d, hex] of boxes) {
    const offset = positions.length / 3;
    color.set(hex);
    for (let i = 0; i < bp.count; i++) {
      positions.push(x + bp.getX(i) * w, y + bp.getY(i) * h, z + bp.getZ(i) * d);
      normals.push(bn.getX(i), bn.getY(i), bn.getZ(i));
      colors.push(color.r, color.g, color.b);
    }
    for (const i of base.index.array) indices.push(offset + i);
  }
  base.dispose();
  const mesh = new T.BufferGeometry();
  mesh.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  mesh.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  mesh.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  mesh.setIndex(indices);
  mesh.computeBoundingSphere();
  return mesh;
}

const keyFor = id => 'anvilAtlas.' + (location.pathname || 'world') + '.race.v1.' + id;
function readBest(id) {
  try { const n = Number(localStorage.getItem(keyFor(id))); return n > 0 ? n : null; }
  catch { return null; }
}

export function buildCourses(T, definitions=COURSES) {
  return definitions.map(def => {
    const stops=[], legs=[];
    let samples=[],length=0;
    const direction=(a,b)=>b.clone().sub(a).normalize();
    const tangents=[];
    const positions=def.points.map(p=>new T.Vector3(p.x,p.y,p.z));
    for (let i=0;i<def.points.length;i++) {
      const point=def.points[i], position=positions[i];
      if(i)length+=position.distanceTo(positions[i-1]);
      if(point.type==='powder'){samples.push({position,radius:point.radius});continue;}
      if(stops.length){
        legs.push({length,pickups:samples.map(s=>s.position),radii:samples.map(s=>s.radius)});
        length=0;samples=[];
      }
      const before=i?direction(positions[i-1],position):null;
      const after=i+1<positions.length?direction(position,positions[i+1]):null;
      const tangent=(before||after).clone();
      if(before&&after)tangent.add(after);
      tangents.push(tangent.lengthSq()>1e-6?tangent.normalize():after.clone());
      stops.push({name:point.name||({start:t('startLabel'),finish:t('finishLabel'),checkpoint:t('checkpointLabel',{n:stops.length})})[point.type],position,radius:point.radius});
    }
    const lengths=legs.map(l=>l.length);
    return {...def,stops,legs,tangents,lengths,count:legs.length,length:Math.round(lengths.reduce((a,b)=>a+b,0))};
  });
}

function makeGate(T, geometry, mat, active) {
  const root = new T.Group();
  const haloMaterial = new T.MeshBasicMaterial({
    color: active ? '#ffdf92' : '#f9b8cb', transparent: true, opacity: active ? .93 : .48,
  });
  const halo = new T.Mesh(new T.TorusGeometry(GATE_RADIUS, active ? .28 : .20, 5, 64), haloMaterial);
  root.add(halo);
  const herd = new T.InstancedMesh(geometry, mat, 10);
  herd.instanceMatrix.setUsage(T.DynamicDrawUsage);
  herd.frustumCulled = false;
  root.add(herd);
  const dummy = new T.Object3D();
  const animate = t => {
    for (let j = 0; j < herd.count; j++) {
      const angle = TAU * j / herd.count + t * .21;
      dummy.position.set(Math.cos(angle)*GATE_RADIUS, Math.sin(angle)*GATE_RADIUS, 0);
      dummy.rotation.set(.26 * Math.sin(t * 3 + j), -.46, angle, 'ZYX');
      dummy.scale.setScalar(.40);
      dummy.updateMatrix();
      herd.setMatrixAt(j, dummy.matrix);
    }
    herd.instanceMatrix.needsUpdate = true;
  };
  return { root, animate };
}

function makeFinish(T, mat) {
  const root = new T.Group();
  // A crown 3.5 m under the navigation target gives the pilot a generous landing pad.
  const skin = axolotlModel(T, true);
  const head = new T.Mesh(skin.geometry, skin.material);
  head.scale.set(4.8,3.8,5.0);
  head.position.y = -3.5 - 2.55 * 3.8;
  root.add(head);
  const pad = [];
  for (const x of [-12, 12]) {
    for (const z of [-9, 9]) {
      pad.push([x, -3.3, z - 1.5 * Math.sign(z), .52, .2, 3.5, '#fff0bd'],
        [x - 1.5 * Math.sign(x), -3.3, z, 3.5, .2, .52, '#fff0bd']);
    }
  }
  // A checkered pennant at the back is readable on the approach.
  pad.push([-12,1.2,10,.48,9.2,.48,'#fbe2bf']);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 5; col++) {
      pad.push([-11.3+col*1.23,5.1-row*1.23,10,1.24,1.24,.3,
        (row+col)%2 ? '#4d4755' : '#fff4de']);
    }
  }
  root.add(new T.Mesh(boxModel(T, pad), mat));
  return root;
}



// One instanced draw for the entire trail. A bounded ring buffer feeds birth
// positions and velocities; the GPU advances the same eight frames as vanilla.
function createRocketTrail(T) {
  const capacity = 48, frequency = 28;
  const geometry = new T.InstancedBufferGeometry();
  const quad = new T.PlaneGeometry(1,1);
  geometry.setIndex(quad.index);
  geometry.setAttribute('position',quad.attributes.position);
  geometry.setAttribute('uv',quad.attributes.uv);
  function attribute(name,size) {
    const a = new T.InstancedBufferAttribute(new Float32Array(capacity*size),size);
    geometry.setAttribute(name,a.setUsage(T.DynamicDrawUsage));
    return a;
  }
  const start = attribute('sparkStart',3), drift = attribute('sparkDrift',3);
  const age = attribute('sparkAge',4);
  const uniforms = {sparkMap:material(T,'firework-sparks').userData.mapUniform,clock:{value:0}};
  const mesh = new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false,
    vertexShader:`
      attribute vec3 sparkStart, sparkDrift;
      attribute vec4 sparkAge;
      uniform float clock;
      varying vec2 frameUv;
      varying float opacity;
      void main() {
        float seconds = clock - sparkAge.x;
        float life = seconds / max(sparkAge.y, .001);
        if (life < 0. || life >= 1. || sparkAge.y == 0.) {
          gl_Position = vec4(2.,2.,2.,1.);
          return;
        }
        // Sample each eight-pixel frame at texel centers, including its edges.
        float frame = min(7., floor(life * 8.));
        frameUv = vec2((frame * 8. + .5 + 7. * uv.x)/64., (.5 + 7. * uv.y)/8.);
        opacity = (1. - smoothstep(.63,1.,life)) * sparkAge.w;
        vec3 world = sparkStart + sparkDrift * seconds;
        world.y -= 2.4 * seconds * seconds;
        vec4 center = modelViewMatrix * vec4(world,1.);
        center.xy += position.xy * sparkAge.z;
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader:`
      uniform sampler2D sparkMap;
      varying vec2 frameUv;
      varying float opacity;
      void main() {
        vec4 spark = texture2D(sparkMap,frameUv);
        float alpha = spark.a * opacity;
        if (alpha < .06) discard;
        gl_FragColor = vec4(spark.rgb,alpha);
        #include <colorspace_fragment>
      }
    `,
  }));
  geometry.instanceCount = 0;
  mesh.frustumCulled = false;
  mesh.visible = false;
  const direction = new T.Vector3(), point = new T.Vector3();
  const period = 1 / frequency;
  let cursor = 0, carry = 0, latestDeath = 0;
  function reset() {
    cursor = 0; carry = 0; latestDeath = 0; geometry.instanceCount = 0;
    mesh.visible = false;
  }
  function update(dt,now,from,to,boosting) {
    uniforms.clock.value = now;
    if (boosting) {
      // A delayed frame emits only the latest slice of the trail.
      const duration = Math.min(.16,dt);
      direction.subVectors(to,from).normalize();
      let emitted = false;
      for (let delay = period-carry; delay <= duration; delay += period) {
        const t = duration ? delay / duration : 1;
        const alive = .47 + Math.random() * .38;
        const birth = now - duration + delay;
        point.lerpVectors(from,to,t).addScaledVector(direction,-1.05);
        const x = point.x - .36 * direction.z;
        const z = point.z + .36 * direction.x;
        start.setXYZ(cursor,x,point.y+.05,z);
        drift.setXYZ(cursor,-direction.x*4+(Math.random()-.5)*2.3,
          -direction.y*4+Math.random()*.85,-direction.z*4+(Math.random()-.5)*2.3);
        age.setXYZW(cursor,birth,alive,.36+Math.random()*.34,.83+Math.random()*.17);
        latestDeath = Math.max(latestDeath,birth+alive);
        geometry.instanceCount = Math.min(capacity,geometry.instanceCount+1);
        cursor = (cursor+1)%capacity; emitted = true;
      }
      if (emitted) start.needsUpdate = drift.needsUpdate = age.needsUpdate = true;
      carry = (carry + duration) % period;
    } else carry = 0;
    mesh.visible = latestDeath > now;
  }
  return {mesh,update,reset};
}

export function createRace({THREE:T, scene, landmarks, heightAt, notify = () => {}}) {
  const courses = buildCourses(T);
  const root = new T.Group();
  root.visible = false;
  scene.add(root);
  const mat = new T.MeshLambertMaterial({vertexColors: true});
  const critter = axolotlModel(T);
  const currentGate = makeGate(T, critter.geometry, critter.material, true);
  const previewGate = makeGate(T, critter.geometry, critter.material, false);
  const finish = makeFinish(T, mat);
  const powder = powderModel(T);
  const capacity=Math.max(1,...courses.flatMap(course=>course.legs.map(leg=>leg.pickups.length)));
  const powders = new T.InstancedMesh(powder.geometry, powder.material, capacity);
  const outlines = new T.InstancedMesh(powder.geometry, powder.outline, capacity);
  outlines.instanceMatrix = powders.instanceMatrix;
  outlines.renderOrder = 5;
  outlines.frustumCulled = false;
  powders.frustumCulled = false;
  powders.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const trail = createRocketTrail(T);
  root.add(currentGate.root, previewGate.root, finish, powders, outlines, trail.mesh);
  const scratch = new T.Object3D();
  const normal = new T.Vector3(), heading = new T.Vector3(), offset = new T.Vector3();
  const segment = new T.Vector3(), nearest = new T.Vector3(), sample = new T.Vector3();
  const prev = new T.Vector3(), look = new T.Vector3();
  const items = Array.from({length:capacity}, () => ({ p: new T.Vector3(), taken:false }));
  let course = null, index = 1, elapsed = 0, score = 0, charges = 0, collected = 0;
  let boostLeft = 0, buttonDown = false, finished = false, newRecord = false, best = null;
  let nextNotice = -1, distanceDone = 0;
  let itemCount = 0;

  function placeGate(gate, i) {
    gate.root.visible = i < course.stops.length - 1;
    if (!gate.root.visible) return;
    const here = course.stops[i].position;
    gate.root.position.copy(here);
    gate.root.scale.setScalar(course.stops[i].radius/GATE_RADIUS);
    look.copy(here).add(course.tangents[i]);
    gate.root.lookAt(look);
  }
  function presentLeg() {
    heading.copy(course.tangents[index-1]);
    normal.copy(course.tangents[index]);
    const path=course.legs[index-1].pickups;
    itemCount=path.length;
    for (let i=0;i<itemCount;i++){
      items[i].p.copy(path[i]);
      items[i].radius=course.legs[index-1].radii[i];
      items[i].taken=false;
    }
    placeGate(currentGate, index);
    placeGate(previewGate, index+1);
    finish.visible = index >= course.stops.length - 2;
    updateVisuals();
  }
  function updateVisuals() {
    if (currentGate.root.visible) currentGate.animate(elapsed);
    if (previewGate.root.visible) previewGate.animate(elapsed);
    let n = 0;
    for (let i = 0; i < itemCount; i++) {
      if (items[i].taken) continue;
      scratch.position.copy(items[i].p);
      scratch.position.y += .65*Math.sin(elapsed*2.6+i*1.3);
      scratch.updateMatrix();
      powders.setMatrixAt(n++, scratch.matrix);
    }
    powders.count = outlines.count = n;
    powders.instanceMatrix.needsUpdate = true;
  }
  function start(id, position) {
    const selected = courses.find(c => c.id === id) || courses[0];
    if (!selected) throw new Error(t('errCourseData'));
    course = selected;
    index = 1; elapsed = score = charges = collected = boostLeft = distanceDone = 0;
    nextNotice = -1; buttonDown = finished = newRecord = false;
    trail.reset();
    best = readBest(id);
    root.visible = true;
    position.copy(course.stops[0].position);
    prev.copy(position);
    const last = course.stops.length - 1;
    finish.scale.setScalar(course.stops[last].radius/FINISH_RADIUS);
    finish.position.copy(course.stops[last].position);
    look.subVectors(finish.position, course.stops[last-1].position);
    finish.rotation.y = Math.atan2(look.x,look.z);
    presentLeg();
    return { direction: heading.clone() };
  }
  function snapshot(position, respawnDirection) {
    const target = course?.stops[index];
    const distance = target ? position.distanceTo(target.position) : 0;
    const legLength = course?.lengths[index-1] || 1;
    const legRun = Math.min(legLength,Math.max(0,legLength-distance));
    return {
      active: Boolean(course && !finished), finished, time:elapsed, score, charges,
      collected, boosting:boostLeft > 0, speedMultiplier:boostLeft > 0 ? 1.72 : 1,
      nextIndex:index, count:course?.count || 0, target:target?.position,
      name:target?.name || '', progress:finished ? 1 : Math.min(.999,(distanceDone + legRun)/(course?.length || 1)),
      distance, respawnDirection, newRecord, best,
      isFinish: Boolean(course && index === course.count),
    };
  }
  function warn(text,effect='click',central=false) {
    if (elapsed >= nextNotice) {
      notify(text,effect,central);
      nextNotice = elapsed + 3.5;
    }
  }
  function complete() {
    finished = true;
    newRecord = !best || elapsed < best;
    if (newRecord) {
      best = elapsed;
      try { localStorage.setItem(keyFor(course.id), String(best)); } catch {}
    }
    powders.count = outlines.count = 0;
    trail.reset();
    boostLeft = 0;
    notify(t('raceFinished'),'checkpoint');
  }
  function closestOnMotion(point, lengthSq) {
    const t = lengthSq > 0 ? Math.min(1,Math.max(0,offset.subVectors(point,prev).dot(segment)/lengthSq)) : 0;
    return nearest.copy(prev).addScaledVector(segment,t);
  }
  function update(dt, position, {boost = false} = {}) {
    if (!course || finished) return snapshot(position);
    elapsed += Math.max(0,dt);
    boostLeft = Math.max(0,boostLeft-dt);
    if (boost && !buttonDown && !boostLeft) {
      if (charges > 0) {
        charges--; boostLeft = 2.6; notify(t('raceBoost'),'boost');
      } else {
        notify(t('raceNeedPowder'),'emptyBoost');
      }
    }
    buttonDown = boost;
    const from = course.stops[index-1].position, to = course.stops[index].position;
    segment.subVectors(position, prev);
    const lengthSq = segment.lengthSq();
    const steps = Math.max(1,Math.ceil(Math.sqrt(lengthSq) / 1.5));
    for (let i = 1; i <= steps; i++) {
      sample.copy(prev).addScaledVector(segment,i/steps);
      if (sample.y <= heightAt(sample.x,sample.z) + 1.2) {
        position.copy(from); prev.copy(position);
        elapsed += 3; boostLeft = 0;
        trail.reset();
        notify(t('raceCrash'),'crash',true);
        return snapshot(position,heading.clone());
      }
    }
    for (let i = 0; i < itemCount; i++) {
      const item = items[i];
      if (item.taken || closestOnMotion(item.p,lengthSq).distanceToSquared(item.p) > item.radius * item.radius) continue;
      item.taken = true; collected++; score += 100;
      if (collected % 3 === 0) {
        charges++; notify(t('racePickupCharged'),'pickup');
      } else notify(t('racePickup'),'pickup');
    }
    if (index === course.count) {
      closestOnMotion(to,lengthSq);
      const radius=course.stops[index].radius;
      if (nearest.distanceToSquared(to)<=radius*radius) {
        complete();
      } else if (nearest.distanceTo(to) < 36) {
        warn(t('raceNearFinish'));
      }
    } else {
      const d0 = offset.subVectors(prev,to).dot(normal);
      const d1 = offset.subVectors(position,to).dot(normal);
      if (d0 !== d1 && ((d0 < 0 && d1 >= 0) || (d0 > 0 && d1 <= 0))) {
        nearest.copy(prev).addScaledVector(segment,d0/(d0-d1));
        const radial = nearest.distanceTo(to);
        if (radial <= course.stops[index].radius) {
          distanceDone += course.lengths[index-1];
          notify(t('raceGatePassed',{i:index,n:course.count-1,name:course.stops[index].name}),'checkpoint');
          index++; presentLeg();
        } else if (radial < 170) {
          warn(t('raceMissed'),'miss',true);
        }
      } else if (d1 > course.stops[index].radius && position.distanceTo(to) > 50) {
        warn(t('raceMissed'),'miss',true);
      }
    }
    if (!finished) {
      updateVisuals();
      trail.update(dt,elapsed,prev,position,boostLeft>0);
    }
    prev.copy(position);
    return snapshot(position);
  }
  function stop() {
    root.visible = false;
    trail.reset();
    course = null; finished = false; newRecord = false; boostLeft = 0;
  }
  return {
    routes:courses.map(({id,name,subtitle,color,count,length,stops,legs}) => ({
      path:[stops[0].position,...legs.flatMap((leg,i)=>[...leg.pickups,stops[i+1].position])],
      id,name,subtitle,color,count,length,stops:stops.map(p => ({name:p.name,x:p.position.x,y:p.position.y,z:p.position.z})),
    })),
    start, update, stop,
    get active() { return Boolean(course && !finished); },
    get state() { return snapshot(prev); },
  };
}
