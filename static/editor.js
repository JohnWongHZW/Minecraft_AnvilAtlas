const $ = id => document.getElementById(id);
const form = $('project');
const canvas = $('atlas');
const ctx = canvas.getContext('2d');
const media = mountMedia($('media-editor'));
form.onsubmit = e => e.preventDefault();

let config = { title: '我的世界实景', height: [-64, 188], polygon: [], landmarks: [], courses: [], racing: false };
let worldId = '', previewId = '', viewUrl = '', cropKey = '';
let img = null, extent = [], scale = 1, dx = 0, dy = 0, mode = 'rect';
let drag = null, poly = [], hoverCoord = null, courseIndex = 0, heightMap = null;
let selectedRef = null, pendingRaceId = '', undos = [];

const kinds = { start: '起点', checkpoint: '检查点', powder: '火药点', finish: '终点' };
const defaultRadii = { start: 1, checkpoint: 16, powder: 7, finish: 16 };
const colors = { start: '#7ae068', checkpoint: '#5cdcf5', powder: '#ffd75a', finish: '#ff8ea9', place: '#9de67c' };

function course() { return config.courses[courseIndex]; }
function read() {
  config.title = $('title').value.trim() || '我的世界实景';
  config.height = [Number($('low').value), Number($('high').value)];
  config.racing = $('racing').checked;
  return config;
}
function crop() { return JSON.stringify([worldId, config.polygon, read().height]); }
function remember() {
  undos.push(JSON.stringify(read()));
  if (undos.length > 40) undos.shift();
}
function setStatus(msg, state = '') {
  $('status').textContent = msg;
  $('statusDot').className = 'dot' + (state ? ' ' + state : '');
}

// Tab & Dual-Stage layout switcher
function switchTab(tabName) {
  document.querySelectorAll('.mc-tab').forEach(b => {
    const active = b.dataset.tab === tabName;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-pane').forEach(p => {
    p.hidden = p.dataset.pane !== tabName;
  });
  if (tabName === 'export') updateExportSummary();
}
$('tabBar').onclick = e => {
  const btn = e.target.closest('.mc-tab');
  if (btn) switchTab(btn.dataset.tab);
};
document.querySelectorAll('[data-layout]').forEach(btn => {
  if (btn.tagName !== 'BUTTON') return;
  btn.onclick = () => {
    $('dualStage').dataset.layout = btn.dataset.layout;
    document.querySelectorAll('.layout-switch button').forEach(b => b.classList.toggle('active', b === btn));
  };
});

function updateSteps() {
  const hasWorld = !!worldId;
  const hasPreview = !!previewId && cropKey === crop();
  const validCourses = (config.courses || []).filter(c => (c.points || []).length >= 2);
  $('step1').classList.toggle('done', hasWorld && hasPreview);
  $('step3').classList.toggle('done', config.landmarks.length > 0);
  $('step4').classList.toggle('done', config.racing && validCourses.length > 0);
  $('placeBadge').textContent = String(config.landmarks.length);
  $('raceBadge').textContent = config.racing ? `${validCourses.length} 条` : '可选';
  $('syncPreview').disabled = !hasPreview;
  const quickBtn = $('quickTestRace');
  quickBtn.hidden = !(config.racing && validCourses.length > 0);
  quickBtn.disabled = !hasPreview;
  updateExportSummary();
}

function updateExportSummary() {
  const wrap = $('exportSummary');
  if (!wrap) return;
  const hasPreview = !!previewId && cropKey === crop();
  const validCourses = config.racing ? (config.courses || []).filter(c => (c.points || []).length >= 2) : [];
  let dims = '未圈选';
  if (config.polygon.length >= 3) {
    const xs = config.polygon.map(p => p[0]), zs = config.polygon.map(p => p[1]);
    dims = `${Math.max(...xs) - Math.min(...xs)} × ${Math.max(...zs) - Math.min(...zs)} 格`;
  }
  const cards = [
    ['地形预览状态', hasPreview ? '已转换就绪' : '需先转换选区'],
    ['裁剪展示范围', dims],
    ['传送点数量', `${config.landmarks.length} 个`],
    ['导出玩法模式', validCourses.length ? `观光实景 + ${validCourses.length} 条竞速赛道` : '纯净观光实景'],
  ];
  wrap.innerHTML = cards.map(([k, v]) => `<div class="sum-card"><small>${k}</small><strong>${v}</strong></div>`).join('');
}

function apply(c) {
  config = c;
  config.courses ??= [];
  config.landmarks ??= [];
  config.polygon ??= [];
  config.height ??= [-64, 188];
  courseIndex = Math.min(courseIndex, Math.max(0, config.courses.length - 1));
  poly = [];
  selectedRef = null;
  $('racing').checked = !!config.racing;
  $('title').value = config.title || '我的世界实景';
  [$('low').value, $('high').value] = config.height;
  render();
}

function transform() {
  const [a, b, c, d] = extent;
  const k = Math.min(canvas.width / (c - a), canvas.height / (d - b)) * scale;
  return [k, (canvas.width - (c - a) * k) / 2 + dx, (canvas.height - (d - b) * k) / 2 + dy];
}
function xy(p) {
  const [k, l, t] = transform();
  return [(p[0] - extent[0]) * k + l, (p[1] - extent[1]) * k + t];
}
function eventPos(e) {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height];
}
function coord(e) {
  const [x, y] = eventPos(e), [k, l, t] = transform();
  return [Math.round((x - l) / k + extent[0]), Math.round((y - t) / k + extent[1])];
}
function shape(a, b) {
  if (mode === 'rect') return [a, [b[0], a[1]], b, [a[0], b[1]]];
  const rad = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return Array.from({ length: 64 }, (_, i) => [
    Math.round(a[0] + rad * Math.cos(i * Math.PI / 32)),
    Math.round(a[1] + rad * Math.sin(i * Math.PI / 32)),
  ]);
}

function updateAreaMetrics(activePoly = config.polygon) {
  const stat = $('areaStat');
  const warn = $('areaWarn');
  if (!activePoly || activePoly.length < 3) {
    stat.hidden = true;
    warn.hidden = true;
    return;
  }
  const xs = activePoly.map(p => p[0]);
  const zs = activePoly.map(p => p[1]);
  const w = Math.max(...xs) - Math.min(...xs);
  const d = Math.max(...zs) - Math.min(...zs);
  let area2 = 0;
  for (let i = 0; i < activePoly.length; i++) {
    const [x1, z1] = activePoly[i];
    const [x2, z2] = activePoly[(i + 1) % activePoly.length];
    area2 += x1 * z2 - x2 * z1;
  }
  const blocks = Math.round(Math.abs(area2) / 2);
  stat.hidden = false;
  stat.textContent = `选区 ${w} × ${d} 格（约 ${(blocks / 10000).toFixed(1)} 万格）`;
  if (w > 2200 || d > 2200 || blocks > 4000000) {
    warn.hidden = false;
    warn.textContent = `当前选区较大（${w} × ${d} 格），首次转换耗时可能偏长。如只需展示局部建筑，建议缩小选区。`;
  } else {
    warn.hidden = true;
  }
}

function drawPath(points, close, stroke, fill = null) {
  if (!points.length) return;
  ctx.beginPath();
  points.map(xy).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (close) {
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2.5;
  ctx.stroke();
}

function paint() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!img) return;
  const [a, b, c, d] = extent, [k, l, t] = transform();
  ctx.imageSmoothingEnabled = scale < 2.2;
  ctx.drawImage(img, l, t, (c - a) * k, (d - b) * k);

  const activePoly = drag && ['circle', 'rect'].includes(mode) ? shape(drag.start, drag.end) : config.polygon;
  updateAreaMetrics(activePoly);
  drawPath(activePoly, true, '#9df575', 'rgba(130, 232, 92, 0.16)');
  if (activePoly.length <= 24) {
    for (const pt of activePoly) {
      const [vx, vy] = xy(pt);
      ctx.fillStyle = '#d4ffba';
      ctx.fillRect(vx - 3, vy - 3, 6, 6);
    }
  }

  if (poly.length) {
    drawPath(poly, false, '#ffe17a');
    if (hoverCoord) {
      const [lx, ly] = xy(poly.at(-1));
      const [hx, hy] = xy(hoverCoord);
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = '#ffe17a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.restore();
    }
    poly.forEach((pt, idx) => {
      const [vx, vy] = xy(pt);
      ctx.fillStyle = idx === 0 && poly.length >= 3 ? '#7aff7a' : '#ffe17a';
      ctx.fillRect(vx - 4, vy - 4, 8, 8);
    });
  }

  const racePts = config.racing ? (course()?.points || []) : [];
  if (racePts.length > 1) {
    drawPath(racePts.map(p => [p.x, p.z]), false, '#ffd666');
  }

  const drawMarker = (p, idx, isRoute) => {
    const [x, y] = xy([p.x, p.z]);
    const isSel = selectedRef && selectedRef.isRoute === isRoute && selectedRef.index === idx;
    const size = isSel ? 12 : 8;
    ctx.fillStyle = colors[isRoute ? p.type : 'place'] || '#9de67c';
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
    ctx.strokeStyle = isSel ? '#ffffff' : '#101b12';
    ctx.lineWidth = isSel ? 2.5 : 2;
    ctx.strokeRect(x - size / 2, y - size / 2, size, size);

    const label = isRoute ? `${idx + 1}. ${p.name || kinds[p.type]}` : (p.name || `地点 ${idx + 1}`);
    ctx.font = 'bold 13px "Microsoft YaHei", system-ui';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#111912';
    ctx.strokeText(label, x + 8, y + 4);
    ctx.fillStyle = isSel ? '#ffff9e' : '#f4f8ed';
    ctx.fillText(label, x + 8, y + 4);
  };

  config.landmarks.forEach((p, i) => drawMarker(p, i, false));
  racePts.forEach((p, i) => drawMarker(p, i, true));
  $('zoom').textContent = Math.round(scale * 100) + '%';
}

function zoom(factor, center = [canvas.width / 2, canvas.height / 2]) {
  const prev = scale;
  scale = Math.min(14, Math.max(0.5, scale * factor));
  const ratio = scale / prev;
  dx = dx * ratio + (center[0] - canvas.width / 2) * (1 - ratio);
  dy = dy * ratio + (center[1] - canvas.height / 2) * (1 - ratio);
  paint();
}
canvas.onwheel = e => { if (!img) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, eventPos(e)); };
$('plus').onclick = () => zoom(1.38);
$('minus').onclick = () => zoom(1 / 1.38);
$('reset').onclick = () => { scale = 1; dx = dy = 0; paint(); };

function pickMode(m, autoTab = true) {
  mode = m;
  poly = [];
  canvas.style.cursor = m === 'pan' ? 'grab' : 'crosshair';
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
  if (autoTab && m === 'place') switchTab('places');
  if (autoTab && m === 'race') switchTab('race');
  paint();
}
$('modes').onclick = e => {
  const btn = e.target.closest('[data-mode]');
  if (btn) pickMode(btn.dataset.mode, true);
};
$('enterPlaceMode').onclick = () => pickMode('place', false);
$('enterRaceMode').onclick = () => pickMode('race', false);

function altitude(x, z) {
  const h = heightMap;
  if (!h) return Math.max(64, Math.min(120, Math.round((Number($('low').value) + Number($('high').value)) / 2)));
  const i = Math.floor(x) - h.minX, j = Math.floor(z) - h.minZ;
  if (i < 0 || j < 0 || i >= h.width || j >= h.depth) return 64;
  return h.minY + h.data[j * h.width + i] + 2;
}

function maxRoofNear(x, z, r = 6) {
  if (!heightMap) return altitude(x, z);
  let best = altitude(x, z);
  for (let dz = -r; dz <= r; dz += 3) {
    for (let dx2 = -r; dx2 <= r; dx2 += 3) {
      best = Math.max(best, altitude(x + dx2, z + dz));
    }
  }
  return best;
}

function inside(x, z, polygon = config.polygon) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i], [c, d] = polygon[j];
    if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) hit = !hit;
  }
  return hit;
}

function newCourse(name) {
  config.courses.push({
    id: 'route-' + crypto.randomUUID().slice(0, 8),
    name: name || ('赛道 ' + (config.courses.length + 1)),
    points: [],
  });
  courseIndex = config.courses.length - 1;
}

function closePolygon() {
  if (poly.length < 3) return setStatus('请至少在俯视图上点击 3 个顶点后再闭合多边形', 'err');
  remember();
  config.polygon = poly.slice();
  poly = [];
  setStatus('多边形选区已闭合，可点击右上「转换选区并预览」生成 3D 实景', 'ok');
  render();
}

canvas.onpointerdown = e => {
  if (!img) return;
  const p = coord(e);
  if (mode === 'pan' || mode === 'rect' || mode === 'circle') {
    drag = { start: p, end: p, pixel: eventPos(e), dx, dy };
    canvas.setPointerCapture(e.pointerId);
    if (mode === 'pan') canvas.style.cursor = 'grabbing';
    return;
  }
  if (mode === 'poly') {
    if (poly.length >= 3) {
      const [fx, fy] = xy(poly[0]);
      const [ex, ey] = eventPos(e);
      if (Math.hypot(ex - fx, ey - fy) < 15) { closePolygon(); return; }
    }
    poly.push(p);
    paint();
    return;
  }
  if (config.polygon.length < 3) {
    setStatus('请先使用矩形、圆形或多边形圈选展示区域', 'err');
    return;
  }
  if (!inside(p[0], p[1])) {
    setStatus('该点位于选区边界之外，请在绿色选区内部放置点位', 'err');
    return;
  }
  remember();
  const [x, z] = p;
  if (mode === 'place') {
    config.landmarks.push({
      id: 'place-' + crypto.randomUUID().slice(0, 6),
      name: '地点 ' + (config.landmarks.length + 1),
      description: '',
      x,
      y: altitude(x, z),
      z,
    });
    selectedRef = { isRoute: false, index: config.landmarks.length - 1 };
    setStatus(`已添加传送点（X ${x}，Y ${altitude(x, z)}，Z ${z}），右侧 3D 预览已实时显示标点`, 'ok');
  } else {
    config.racing = true;
    $('racing').checked = true;
    if (!course()) newCourse();
    const pts = course().points;
    const type = pts.length === 0 ? 'start' : $('kind').value;
    const y = maxRoofNear(x, z, 8) + 24;
    pts.push({ type, name: '', x, y, z, radius: defaultRadii[type] });
    selectedRef = { isRoute: true, index: pts.length - 1 };
    setStatus(`已添加赛道${kinds[type]}（X ${x}，Y ${y}，Z ${z}）`, 'ok');
  }
  render();
};

canvas.ondblclick = () => { if (mode === 'poly' && poly.length >= 3) closePolygon(); };

canvas.onpointermove = e => {
  if (!img) return;
  const p = coord(e);
  hoverCoord = p;
  const yHint = heightMap ? `　地表 Y ≈ ${altitude(p[0], p[1])}` : '';
  $('coords').textContent = `X ${p[0]}　Z ${p[1]}${yHint}`;
  if (!drag) { if (mode === 'poly' && poly.length) paint(); return; }
  if (mode === 'pan') {
    const q = eventPos(e);
    dx = drag.dx + q[0] - drag.pixel[0];
    dy = drag.dy + q[1] - drag.pixel[1];
  } else {
    drag.end = p;
  }
  paint();
};

canvas.onpointerup = e => {
  if (!drag) return;
  if (mode === 'pan') canvas.style.cursor = 'grab';
  if ((mode === 'rect' || mode === 'circle') && Math.hypot(...coord(e).map((v, i) => v - drag.start[i])) >= 4) {
    remember();
    config.polygon = shape(drag.start, coord(e));
    setStatus('选区已更新，点击右上「转换选区并预览」即可生成 3D 实景', 'ok');
  }
  drag = null;
  render();
};
canvas.onpointercancel = () => { drag = null; paint(); };

$('closepoly').onclick = closePolygon;
$('clearpoly').onclick = () => { remember(); config.polygon = []; poly = []; render(); };
$('undo').onclick = () => {
  if (poly.length) { poly.pop(); paint(); return; }
  if (undos.length) apply(JSON.parse(undos.pop()));
};

document.querySelectorAll('[data-height]').forEach(btn => {
  btn.onclick = () => {
    const [lo, hi] = btn.dataset.height.split(',');
    $('low').value = lo;
    $('high').value = hi;
    read();
    updateSteps();
  };
});

function send(type, extra) {
  if (viewUrl) $('viewer').contentWindow?.postMessage({ type, ...extra }, location.origin);
}

function syncMarkers() {
  const points = [
    ...config.landmarks.map(p => ({ ...p, type: 'place' })),
    ...(config.racing ? (course()?.points || []) : []),
  ];
  send('studio-points', { points });
  paint();
}

function mkBtn(text, fn, cls = 'mc-btn sm') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  b.onclick = fn;
  return b;
}

function makeRow(p, arr, i, isRoute) {
  const r = document.createElement('div');
  const isSel = selectedRef && selectedRef.isRoute === isRoute && selectedRef.index === i;
  r.className = 'row' + (isSel ? ' selected' : '');
  r.onclick = e => {
    if (e.target.closest('button,input,select')) return;
    selectedRef = { isRoute, index: i };
    render();
  };

  const badge = document.createElement('span');
  badge.className = 'row-idx';
  badge.textContent = String(i + 1);
  r.append(badge);

  function field(key, label, opts, extraCls = '') {
    const l = document.createElement('label');
    if (extraCls) l.className = extraCls;
    const s = document.createElement('span');
    s.textContent = label;
    l.append(s);
    const el = document.createElement(opts ? 'select' : 'input');
    if (opts) {
      for (const [k, v] of Object.entries(opts)) el.add(new Option(v, k));
    } else if (['x', 'y', 'z', 'radius'].includes(key)) {
      el.type = 'number';
      el.step = 'any';
    }
    el.value = p[key] ?? '';
    el.onchange = () => {
      remember();
      p[key] = el.type === 'number' ? Number(el.value) : el.value;
      if (isRoute && key === 'type' && defaultRadii[p[key]]) p.radius = defaultRadii[p[key]];
      selectedRef = { isRoute, index: i };
      if (isRoute && key === 'type') render();
      else { syncMarkers(); checkWarnings(); }
    };
    l.append(el);
    r.append(l);
  }

  if (isRoute) {
    field('type', '点位类型', kinds, 'wide-field');
    field('name', '显示名称（可选）', null, 'wide-field');
  } else {
    field('name', '地点名称', null, 'wide-field');
  }
  for (const k of ['x', 'y', 'z']) field(k, k.toUpperCase());
  if (isRoute) field('radius', '判定半径');
  else field('description', '建筑简介 / 介绍', null, 'desc-field');

  const actions = document.createElement('div');
  actions.className = 'row-actions';
  actions.append(mkBtn('实景测试', () => {
    if (!previewId || cropKey !== crop()) return setStatus('请先点击右上「转换选区并预览」生成 3D 实景', 'err');
    const lookAt = isRoute && i + 1 < arr.length ? arr[i + 1] : null;
    send('studio-visit', { point: p, lookAt });
    setStatus(`已将右侧 3D 视角传送至「${p.name || kinds[p.type] || ('点位 ' + (i + 1))}」`, 'ok');
  }));
  if (isRoute && i > 0) {
    actions.append(mkBtn('上移', () => { remember(); [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; selectedRef = { isRoute: true, index: i - 1 }; render(); }));
  }
  if (isRoute && i < arr.length - 1) {
    actions.append(mkBtn('下移', () => { remember(); [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; selectedRef = { isRoute: true, index: i + 1 }; render(); }));
  }
  if (isRoute && i < arr.length - 1) {
    actions.append(mkBtn('后插火药', () => {
      remember();
      const next = arr[i + 1];
      const mx = Math.round((p.x + next.x) / 2);
      const mz = Math.round((p.z + next.z) / 2);
      const my = Math.max(Math.round((p.y + next.y) / 2), maxRoofNear(mx, mz, 6) + 18);
      arr.splice(i + 1, 0, { type: 'powder', name: '', x: mx, y: my, z: mz, radius: 7 });
      selectedRef = { isRoute: true, index: i + 1 };
      render();
    }));
  }
  actions.append(mkBtn('移除', () => { remember(); arr.splice(i, 1); selectedRef = null; render(); }, 'mc-btn sm danger'));
  r.append(actions);
  return r;
}

function checkWarnings() {
  const box = $('warnings');
  const p = course()?.points || [];
  if (!config.racing || !p.length) {
    box.hidden = true;
    box.textContent = '';
    return;
  }
  const lines = [];
  if (p[0].type !== 'start') lines.push('• 首点类型应为「起点」，否则无法导出该赛道。');
  if (p.length < 2 || p.at(-1).type !== 'finish') lines.push('• 末点类型应为「终点」，且赛道至少包含起点和终点。');

  for (let i = 0; i < p.length; i++) {
    if (config.polygon.length >= 3 && !inside(p[i].x, p[i].z)) {
      lines.push(`• 第 ${i + 1} 点位于裁剪边界外，导出时会被拒绝，请移回选区内。`);
    }
    if (i > 0) {
      const dx1 = p[i].x - p[i - 1].x, dy1 = p[i].y - p[i - 1].y, dz1 = p[i].z - p[i - 1].z;
      const dist = Math.hypot(dx1, dy1, dz1);
      const horiz = Math.hypot(dx1, dz1);
      if (dist < 15) lines.push(`• 第 ${i} → ${i + 1} 点仅相距 ${Math.round(dist)} 格，过于拥挤，建议拉宽或合并。`);
      if (dist > 185) lines.push(`• 第 ${i} → ${i + 1} 点相距 ${Math.round(dist)} 格，建议在中间补充火药点引导方向。`);
      const slope = Math.atan2(Math.abs(dy1), Math.max(1, horiz)) * 180 / Math.PI;
      if (slope > 45 && dist > 15) lines.push(`• 第 ${i} → ${i + 1} 点高度差过大（坡度约 ${Math.round(slope)}°），爬升/俯冲手感偏陡。`);
      if (i + 1 < p.length) {
        const dx2 = p[i + 1].x - p[i].x, dy2 = p[i + 1].y - p[i].y, dz2 = p[i + 1].z - p[i].z;
        const n2 = Math.hypot(dx2, dy2, dz2);
        if (dist > 0.1 && n2 > 0.1) {
          const cos = Math.max(-1, Math.min(1, (dx1 * dx2 + dy1 * dy2 + dz1 * dz2) / (dist * n2)));
          const angle = Math.acos(cos) * 180 / Math.PI;
          if (angle > 60) lines.push(`• 第 ${i + 1} 点转弯角约 ${Math.round(angle)}°，弯道偏急，建议微调位置。`);
        }
      }
    }
  }
  box.hidden = lines.length === 0;
  box.textContent = lines.length ? '赛道友好度检查提示：\n' + lines.join('\n') : '';
}

function render() {
  $('placeCount').textContent = config.landmarks.length + ' 个传送点';
  if (config.landmarks.length) {
    $('places').replaceChildren(...config.landmarks.map((p, i) => makeRow(p, config.landmarks, i, false)));
  } else {
    const empty = document.createElement('div');
    empty.className = 'empty-note';
    empty.textContent = '暂无传送点。如果只需要网页观光展示，可保持为空直接导出。';
    $('places').replaceChildren(empty);
  }

  $('racebox').hidden = !config.racing;
  $('route').replaceChildren(...config.courses.map((c, i) => new Option(`${c.name}（${c.points.length} 点）`, i)));
  if (config.courses.length) $('route').value = courseIndex;

  const pts = course()?.points || [];
  if (pts.length) {
    $('points').replaceChildren(...pts.map((q, i) => makeRow(q, pts, i, true)));
  } else {
    const empty = document.createElement('div');
    empty.className = 'empty-note';
    empty.textContent = '当前赛道还没有点位。可点击「智能自动设计赛道」一键生成，或点击「在俯视图上放赛道点」手工标点。';
    $('points').replaceChildren(empty);
  }
  checkWarnings();
  syncMarkers();
  updateSteps();
}

$('newroute').onclick = () => { remember(); newCourse(); pickMode('race', false); render(); };
$('renameroute').onclick = () => {
  if (!course()) return;
  const n = prompt('输入新的赛道名称', course().name);
  if (n && n.trim()) { remember(); course().name = n.trim(); render(); }
};
$('route').onchange = e => { courseIndex = Number(e.target.value); selectedRef = null; render(); };
$('delroute').onclick = () => {
  if (!course()) return;
  remember();
  config.courses.splice(courseIndex, 1);
  courseIndex = Math.max(0, courseIndex - 1);
  selectedRef = null;
  render();
};
$('racing').onchange = () => {
  config.racing = $('racing').checked;
  if (config.racing && !config.courses.length) newCourse('竞速航线 1');
  render();
};

$('autoroute').onclick = () => {
  if (config.polygon.length < 3 || !heightMap || cropKey !== crop()) {
    return setStatus('请先点击右上「转换选区并预览」，获取精确地表高度后再自动设计赛道', 'err');
  }
  const mask = config.polygon;
  const xs = mask.map(p => p[0]), zs = mask.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const w = maxX - minX, h = maxZ - minZ;

  let anchors = config.landmarks
    .filter(p => inside(p.x, p.z))
    .map(p => ({ x: p.x, z: p.z, name: p.name }));

  if (anchors.length >= 4) {
    const cx = anchors.reduce((s, p) => s + p.x, 0) / anchors.length;
    const cz = anchors.reduce((s, p) => s + p.z, 0) / anchors.length;
    anchors.sort((a, b) => Math.atan2(a.z - cz, a.x - cx) - Math.atan2(b.z - cz, b.x - cx));
    const shift = (config.courses.length * 2) % anchors.length;
    anchors = [...anchors.slice(shift), ...anchors.slice(0, shift)];
    const filtered = [];
    for (const a of anchors) {
      if (!filtered.length || Math.hypot(a.x - filtered.at(-1).x, a.z - filtered.at(-1).z) >= 65) filtered.push(a);
      if (filtered.length >= 8) break;
    }
    anchors = filtered;
  }

  if (anchors.length < 3) {
    anchors = [];
    const rings = [0.34, 0.26, 0.18];
    const startPhase = config.courses.length * 0.9;
    for (let j = 0; j < 7; j++) {
      const ang = startPhase + j * (Math.PI * 1.65) / 6;
      for (const rad of rings) {
        const x = Math.round(minX + w * (0.5 + rad * Math.cos(ang)));
        const z = Math.round(minZ + h * (0.5 + rad * Math.sin(ang)));
        if (inside(x, z)) {
          if (!anchors.length || Math.hypot(x - anchors.at(-1).x, z - anchors.at(-1).z) >= 35) {
            anchors.push({ x, z, name: j === 0 ? '起点' : j === 6 ? '终点' : `检查点 ${j}` });
          }
          break;
        }
      }
    }
  }

  if (anchors.length < 3) {
    return setStatus('当前选区较窄，无法自动布设流畅航线，请手工点击放置赛道点', 'err');
  }

  const stops = anchors.map(a => ({ ...a, y: maxRoofNear(a.x, a.z, 10) + 26 }));
  const points = [];
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    const type = i === 0 ? 'start' : i === stops.length - 1 ? 'finish' : 'checkpoint';
    points.push({ type, name: s.name || '', x: s.x, y: s.y, z: s.z, radius: defaultRadii[type] });
    if (i < stops.length - 1) {
      const nxt = stops[i + 1];
      const legDist = Math.hypot(nxt.x - s.x, nxt.z - s.z);
      const numPowder = Math.max(1, Math.min(5, Math.floor(legDist / 55)));
      for (let k = 1; k <= numPowder; k++) {
        const t = k / (numPowder + 1);
        const px = Math.round(s.x + (nxt.x - s.x) * t);
        const pz = Math.round(s.z + (nxt.z - s.z) * t);
        if (!inside(px, pz)) continue;
        const baseY = Math.round(s.y + (nxt.y - s.y) * t);
        const safeY = Math.max(baseY, maxRoofNear(px, pz, 8) + 18);
        points.push({ type: 'powder', name: '', x: px, y: safeY, z: pz, radius: 7 });
      }
    }
  }

  remember();
  if (!course() || course().points.length > 0) {
    newCourse('自动赛道 ' + (config.courses.length + 1));
  } else if (/^竞速航线 \d+$|^赛道 \d+$/.test(course().name)) {
    course().name = '自动赛道 ' + (courseIndex + 1);
  }
  course().points = points;
  setStatus(`已自动设计「${course().name}」（共 ${points.length} 个点），可逐点微调或点击「在预览中试飞」`, 'ok');
  render();
};

const token = form.elements.token.value;
async function requestJson(url, data) {
  const r = await fetch(url, { method: 'POST', body: data });
  if (!r.ok) throw Error(await r.text());
  return r.json();
}
function guarded(fn) {
  return async e => {
    const b = e.currentTarget;
    b.disabled = true;
    try { await fn(); }
    catch (err) { setStatus(err.message, 'err'); $('result').textContent = err.message; }
    finally { b.disabled = false; updateSteps(); }
  };
}

function payloadConfig() {
  const cfg = read();
  const nonEmpty = (cfg.courses || []).filter(c => (c.points || []).length > 0);
  return { ...cfg, courses: nonEmpty, racing: cfg.racing && nonEmpty.length > 0 };
}

$('survey').onclick = guarded(async () => {
  const f = new FormData();
  f.set('token', token);
  const folder = $('folder').files;
  if (folder.length) {
    for (const file of folder) {
      if (/\.mca$|\.mcr$|\/db\/CURRENT$/i.test(file.webkitRelativePath)) f.append('world', file, file.webkitRelativePath);
    }
  } else {
    for (const file of $('world').files) f.append('world', file);
  }
  setStatus('正在扫描主世界区块并绘制俯视图…', 'busy');
  const d = await requestJson('/survey', f);
  worldId = d.worldId;
  previewId = '';
  heightMap = null;
  viewUrl = '';
  cropKey = '';
  $('viewer').removeAttribute('src');
  $('viewerPlaceholder').hidden = false;
  extent = d.bounds;
  img = new Image();
  img.src = d.image;
  await img.decode();
  $('empty').hidden = true;
  scale = 1; dx = 0; dy = 0;
  const meta = $('surveyMeta');
  meta.hidden = false;
  meta.innerHTML = `已扫描 <strong>${d.regions}</strong> 个区域、<strong>${d.chunks}</strong> 个区块（跨度 ${d.width}×${d.depth} 格）`
    + (d.regions > 16 ? ' · <span style="color:#ffd885">建议只框选核心区域</span>' : '');
  paint();
  updateSteps();
  setStatus('俯视图已生成，请在左上画布用矩形/圆形/多边形圈出展示范围', 'ok');
});

$('folder').onchange = () => { $('world').value = ''; };
$('world').onchange = () => { $('folder').value = ''; };

async function syncPreviewToServer(autoRaceId = '') {
  if (!previewId || cropKey !== crop()) throw Error('边界或高度尚未转换，请先点击「转换选区并预览」');
  const f = new FormData();
  f.set('token', token);
  f.set('previewId', previewId);
  f.set('config', JSON.stringify(payloadConfig()));
  media.append(f);
  setStatus('正在将点位、赛道与媒体同步至右侧 3D 预览…', 'busy');
  const d = await requestJson('/preview-sync', f);
  viewUrl = d.url;
  pendingRaceId = autoRaceId;
  $('viewer').src = d.url;
  setStatus(autoRaceId ? '已同步，正在启动赛道试飞…' : '预览已同步（可直接在右侧按 M 测大地图，或点右下角切换竞速模式）', 'ok');
}

const triggerTestRace = guarded(async () => {
  if (!course() || course().points.length < 2) throw Error('请先为当前赛道添加至少起点和终点');
  config.racing = true;
  $('racing').checked = true;
  await syncPreviewToServer(course().id);
});
$('syncPreview').onclick = guarded(() => syncPreviewToServer(''));
$('testrace').onclick = triggerTestRace;
$('quickTestRace').onclick = triggerTestRace;

async function runBuildJob(modeName) {
  if (!worldId || config.polygon.length < 3) throw Error('请先上传存档并在俯视图上圈选边界');
  if (modeName === 'export' && cropKey !== crop()) throw Error('裁剪边界或高度已修改，请先点击「转换选区并预览」');
  const f = new FormData();
  const payload = {
    mode: modeName,
    token,
    worldId,
    previewId,
    config: JSON.stringify(payloadConfig()),
    client: $('client').value.trim(),
    output: $('output').value.trim(),
    offline: $('includeOffline').checked ? '1' : '0',
  };
  for (const [k, v] of Object.entries(payload)) f.set(k, v);
  media.append(f);

  const key = crop();
  setStatus(modeName === 'export' ? '正在提交静态导出任务…' : '正在提交地形转换任务…', 'busy');
  const { task } = await requestJson('/build', f);
  for (;;) {
    await new Promise(r => setTimeout(r, 600));
    const d = await (await fetch('/status/' + task)).json();
    setStatus(d.message, d.done ? (d.error ? 'err' : 'ok') : 'busy');
    if (!d.done) continue;
    if (d.error) throw Error(d.error);
    if (d.output) {
      $('result').textContent = '导出成功！入口文件：\n' + d.output;
      setStatus('静态网页已成功导出', 'ok');
      return;
    }
    previewId = d.previewId;
    viewUrl = d.url;
    cropKey = key;
    const u = d.url.replace('index.html', 'assets/world/');
    const cfg = await (await fetch(u + 'world.json')).json();
    const buf = new Uint8Array(await (await fetch(u + 'heights.bin.gz')).arrayBuffer());
    const data = buf[0] === 31
      ? new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
      : buf;
    heightMap = { ...cfg, width: cfg.maxX - cfg.minX, depth: cfg.maxZ - cfg.minZ, data };
    $('viewerPlaceholder').hidden = true;
    $('viewer').src = d.url;
    updateSteps();
    setStatus('实景转换完成！可直接在右侧 3D 窗浏览，或在下方切换页签配置传送点与赛道', 'ok');
    return;
  }
}

$('preview').onclick = guarded(() => runBuildJob('preview'));
$('export').onclick = guarded(() => runBuildJob('export'));

window.addEventListener('message', e => {
  if (e.origin === location.origin && e.source === $('viewer').contentWindow && e.data?.type === 'studio-ready') {
    syncMarkers();
    if (pendingRaceId) {
      const id = pendingRaceId;
      pendingRaceId = '';
      send('studio-race', { id });
    }
  }
});

$('save').onclick = () => {
  const a = document.createElement('a');
  a.download = (read().title || 'world-project') + '-项目配置.json';
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, config: read(), media: media.serialize() }, null, 2)], { type: 'application/json' }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 500);
};

$('load').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const project = JSON.parse(await file.text());
    if (!Array.isArray(project.config?.polygon) || !Array.isArray(project.config?.height)) {
      throw Error('项目 JSON 缺少边界多边形或高度范围');
    }
    apply(project.config);
    media.restore(project.media);
    setStatus(`已载入项目「${config.title}」（${config.landmarks.length} 个传送点，${config.courses.length} 条赛道）。请上传对应存档后转换预览。`, 'ok');
  } catch (err) {
    setStatus('载入项目失败：' + err.message, 'err');
  } finally {
    e.target.value = '';
  }
};

fetch('/clients').then(r => r.json()).then(({ clients }) => {
  if (!clients || !clients.length) return;
  const sel = $('clientSelect');
  sel.replaceChildren(new Option('— 选择检测到的客户端版本 —', ''), ...clients.map(c => new Option(c.name, c.path)));
  $('clientPickWrap').hidden = false;
  sel.onchange = () => { if (sel.value) $('client').value = sel.value; };
}).catch(() => {});

$('tutorial').onclick = () => $('guide').showModal();
$('dismiss').onclick = () => $('guide').close();
$('dismissTop').onclick = () => $('guide').close();
$('title').onchange = () => read();
$('low').onchange = () => { read(); updateSteps(); };
$('high').onchange = () => { read(); updateSteps(); };

render();
