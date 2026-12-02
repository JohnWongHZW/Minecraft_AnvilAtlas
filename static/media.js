function mountMedia(el) {
  const DEFAULT_MUSIC = ['sweden', 'dry_hands', 'wet_hands', 'living_mice', 'haggstrom', 'subwoofer_lullaby'];
  const LEGACY_MUSIC = new Set(['meadow', 'lantern']);
  const musicMeta = {
    sweden: { name: 'C418 - Sweden（默认）', hint: 'Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播' },
    dry_hands: { name: 'C418 - Dry Hands（默认）', hint: 'Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播' },
    wet_hands: { name: 'C418 - Wet Hands（默认）', hint: 'Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播' },
    living_mice: { name: 'C418 - Living Mice（默认）', hint: 'Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播' },
    haggstrom: { name: 'C418 - Haggstrom（默认）', hint: 'Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播' },
    subwoofer_lullaby: { name: 'C418 - Subwoofer Lullaby（默认）', hint: 'Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播' },
  };
  const boundaryList = [
    { key: 'boundary', name: '世界边界提示音', hint: '靠近裁剪出的世界边界、屏幕泛红并弹出「前面的区域，以后再来探索吧」时播放' },
  ];
  const raceEffectList = [
    { key: 'pickup', name: '收集火药', hint: '竞速模式拾取空中火药并获得积分时播放' },
    { key: 'checkpoint', name: '通过检查点 / 完赛', hint: '竞速模式依次穿过检查点或抵达终点时播放' },
    { key: 'boost', name: '烟花加速', hint: '集齐 3 份火药后按 Shift 燃放烟花加速时播放' },
    { key: 'emptyBoost', name: '加速能量不足', hint: '尚未集齐 3 份火药却按下 Shift 尝试加速时播放' },
    { key: 'miss', name: '错过检查点', hint: '偏离或飞过当前目标检查点触发警告时播放' },
    { key: 'crash', name: '撞击地形', hint: '竞速模式撞击地面或建筑、退回上一检查点时播放' },
  ];
  const skinList = [
    { key: 'checkpointSkin', name: '检查点贴图', hint: '竞速检查点环绕模型的贴图（64×64 或整数倍正方形 PNG；火药图标与金色描边保持固定不可修改）' },
    { key: 'finishSkin', name: '终点标志贴图', hint: '竞速终点巨型头顶标志的贴图（64×64 或整数倍正方形 PNG）' },
  ];

  let music = [...DEFAULT_MUSIC];
  let slots = {};
  const files = new Map();
  let urls = [];
  let activePlayer = null;

  function fmtSec(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + String(s).padStart(2, '0');
  }

  // Custom Minecraft-style pixel audio player (replaces native white browser <audio> bar)
  function createMcAudio(src) {
    const audio = new Audio(src);
    audio.preload = 'metadata';

    const wrap = document.createElement('div');
    wrap.className = 'mc-audio';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mc-audio-btn';
    btn.textContent = '▶';
    btn.title = '试听音频';
    btn.setAttribute('aria-label', '试听音频');

    const track = document.createElement('div');
    track.className = 'mc-audio-track';
    const fill = document.createElement('div');
    fill.className = 'mc-audio-fill';
    track.append(fill);

    const time = document.createElement('span');
    time.className = 'mc-audio-time';
    time.textContent = '0:00 / --:--';

    const syncUI = () => {
      const dur = audio.duration;
      const cur = audio.currentTime || 0;
      const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
      fill.style.width = pct.toFixed(1) + '%';
      time.textContent = fmtSec(cur) + ' / ' + (dur > 0 ? fmtSec(dur) : '--:--');
      const playing = !audio.paused && !audio.ended;
      btn.textContent = playing ? '❚❚' : '▶';
      btn.classList.toggle('playing', playing);
    };

    audio.addEventListener('loadedmetadata', syncUI);
    audio.addEventListener('timeupdate', syncUI);
    audio.addEventListener('ended', () => { audio.currentTime = 0; syncUI(); });
    audio.addEventListener('pause', syncUI);
    audio.addEventListener('play', syncUI);

    btn.onclick = () => {
      if (audio.paused) {
        if (activePlayer && activePlayer !== audio) activePlayer.pause();
        activePlayer = audio;
        audio.play().catch(() => {});
      } else {
        audio.pause();
      }
    };

    track.onclick = e => {
      if (!audio.duration) return;
      const r = track.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      audio.currentTime = ratio * audio.duration;
      syncUI();
    };

    wrap.append(btn, track, time);
    return wrap;
  }

  function makeMediaRow({ key, value, title, hint, onAssign, isSkin, isMusic }) {
    const row = document.createElement('div');
    row.className = 'media-row';

    const info = document.createElement('div');
    info.className = 'media-info';
    const strong = document.createElement('strong');
    strong.textContent = title;
    const small = document.createElement('small');
    small.textContent = hint;
    info.append(strong, small);

    const prev = document.createElement('div');
    prev.className = 'media-preview';
    if (value) {
      let src = '';
      if (typeof value === 'string') {
        src = '/media/preset/' + value;
      } else if (files.has(value)) {
        src = URL.createObjectURL(files.get(value));
        urls.push(src);
      } else {
        const note = document.createElement('span');
        note.className = 'muted-tag';
        note.textContent = '已引用本地文件（需重新选择）：' + value.file;
        prev.append(note);
      }
      if (src) {
        if (isSkin) {
          const img = document.createElement('img');
          img.src = src;
          img.alt = title;
          prev.append(img);
        } else {
          prev.append(createMcAudio(src));
        }
      }
    } else {
      const muted = document.createElement('span');
      muted.className = 'muted-tag';
      muted.textContent = isSkin ? '未设置（将使用默认占位色）' : '已移除（该环节静音）';
      prev.append(muted);
    }

    const controls = document.createElement('div');
    controls.className = 'media-controls';
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = isSkin ? '.png' : '.wav,.ogg,.mp3,.m4a';
    input.title = isSkin ? '替换为本地 PNG 贴图' : '替换为本地音频文件';
    input.onchange = () => {
      if (!input.files[0]) return;
      const obj = { file: input.files[0].name };
      files.set(obj, input.files[0]);
      onAssign(obj);
      draw();
    };

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = value ? 'mc-btn sm danger' : 'mc-btn sm';
    toggle.textContent = isMusic ? '删除曲目' : (value ? '移除' : '恢复默认');
    toggle.onclick = () => {
      onAssign(value ? null : key);
      draw();
    };

    controls.append(input, toggle);
    if (!isMusic && value && typeof value !== 'string') {
      const restore = document.createElement('button');
      restore.type = 'button';
      restore.className = 'mc-btn sm';
      restore.textContent = '恢复预设';
      restore.onclick = () => { onAssign(key); draw(); };
      controls.append(restore);
    }

    row.append(info, prev, controls);
    return row;
  }

  function draw() {
    if (activePlayer) { activePlayer.pause(); activePlayer = null; }
    urls.forEach(URL.revokeObjectURL);
    urls = [];
    el.replaceChildren();

    // 1. Background music
    const musicGroup = document.createElement('div');
    musicGroup.className = 'media-group';
    musicGroup.innerHTML = '<h4>背景音乐（默认 6 首 · 随机轮播）</h4>';
    if (!music.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-note';
      empty.textContent = '当前未配置背景音乐（游览时静音），可下方追加本地音频或恢复默认曲目。';
      musicGroup.append(empty);
    }
    music.forEach((v, i) => {
      const info = typeof v === 'string' && musicMeta[v]
        ? musicMeta[v]
        : { name: v?.file || '自定义背景音乐', hint: '本地替换曲目 · 观光与竞速过程中随机轮播播放' };
      musicGroup.append(makeMediaRow({
        key: typeof v === 'string' ? v : 'sweden',
        value: v,
        title: info.name,
        hint: info.hint,
        onAssign: x => { if (x) music[i] = x; else music.splice(i, 1); },
        isSkin: false,
        isMusic: true,
      }));
    });
    const addBar = document.createElement('div');
    addBar.className = 'add-music-row';
    const addLabel = document.createElement('span');
    addLabel.textContent = '追加本地背景音乐（可多选 MP3 / OGG / WAV / M4A）：';
    const addInput = document.createElement('input');
    addInput.type = 'file';
    addInput.multiple = true;
    addInput.accept = '.mp3,.ogg,.wav,.m4a';
    addInput.onchange = () => {
      for (const f of addInput.files) {
        const o = { file: f.name };
        files.set(o, f);
        music.push(o);
      }
      draw();
    };
    const resetMusic = document.createElement('button');
    resetMusic.type = 'button';
    resetMusic.className = 'mc-btn sm';
    resetMusic.textContent = '恢复默认 6 首';
    resetMusic.onclick = () => { music = [...DEFAULT_MUSIC]; draw(); };
    addBar.append(addLabel, addInput, resetMusic);
    musicGroup.append(addBar);
    el.append(musicGroup);

    // 2. World boundary alert sound
    const boundaryGroup = document.createElement('div');
    boundaryGroup.className = 'media-group';
    boundaryGroup.innerHTML = '<h4>边界提示音效</h4>';
    for (const item of boundaryList) {
      const val = item.key in slots ? slots[item.key] : item.key;
      const customNote = val && typeof val === 'object' ? `（已替换：${val.file}）` : '';
      boundaryGroup.append(makeMediaRow({
        key: item.key,
        value: val,
        title: item.name + customNote,
        hint: item.hint,
        onAssign: x => { slots[item.key] = x; },
        isSkin: false,
        isMusic: false,
      }));
    }
    el.append(boundaryGroup);

    // 3. Race SFX only
    const raceGroup = document.createElement('div');
    raceGroup.className = 'media-group';
    raceGroup.innerHTML = '<h4>竞速比赛音效</h4>';
    for (const item of raceEffectList) {
      const val = item.key in slots ? slots[item.key] : item.key;
      const customNote = val && typeof val === 'object' ? `（已替换：${val.file}）` : '';
      raceGroup.append(makeMediaRow({
        key: item.key,
        value: val,
        title: item.name + customNote,
        hint: item.hint,
        onAssign: x => { slots[item.key] = x; },
        isSkin: false,
        isMusic: false,
      }));
    }
    el.append(raceGroup);

    // 4. Skins (Checkpoint & Finish ONLY)
    const skinGroup = document.createElement('div');
    skinGroup.className = 'media-group';
    skinGroup.innerHTML = '<h4>检查点与终点贴图</h4>';
    for (const item of skinList) {
      const val = item.key in slots ? slots[item.key] : item.key;
      const customNote = val && typeof val === 'object' ? `（已替换：${val.file}）` : '';
      skinGroup.append(makeMediaRow({
        key: item.key,
        value: val,
        title: item.name + customNote,
        hint: item.hint,
        onAssign: x => { slots[item.key] = x; },
        isSkin: true,
        isMusic: false,
      }));
    }
    el.append(skinGroup);

    const vanillaNote = document.createElement('div');
    vanillaNote.className = 'vanilla-note';
    vanillaNote.textContent = '提示：按钮点击、开关门、行走脚步声等基础互动音效默认使用原版 Minecraft 音效包，无需手动配置；上方可按需试听或替换背景音乐、边界提示、竞速音效及检查点/终点贴图。';
    el.append(vanillaNote);
  }

  draw();
  return {
    serialize: () => ({ music, slots }),
    restore(spec) {
      if (Array.isArray(spec?.music)) {
        const onlyLegacy = spec.music.length > 0 && spec.music.every(v => typeof v === 'string' && LEGACY_MUSIC.has(v));
        music = onlyLegacy ? [...DEFAULT_MUSIC] : spec.music.filter(v => !(typeof v === 'string' && LEGACY_MUSIC.has(v)));
      } else {
        music = [...DEFAULT_MUSIC];
      }
      const allowed = new Set([...boundaryList, ...raceEffectList, ...skinList].map(i => i.key));
      slots = {};
      if (spec?.slots && typeof spec.slots === 'object') {
        for (const [k, v] of Object.entries(spec.slots)) {
          if (allowed.has(k)) slots[k] = v;
        }
      }
      files.clear();
      draw();
    },
    append(formData) {
      formData.set('mediaSpec', JSON.stringify({ music, slots }));
      for (const [k, v] of [...music.map((m, i) => ['music' + i, m]), ...Object.entries(slots)]) {
        if (v && typeof v === 'object') {
          if (!files.has(v)) throw Error('请重新选择本地素材文件：' + v.file);
          formData.append('media_' + k, files.get(v));
        }
      }
    },
  };
}
