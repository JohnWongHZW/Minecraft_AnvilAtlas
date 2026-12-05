function mountMedia(el) {
  const I18N = window.StudioI18n;
  const t = (k, vars) => I18N.t(k, vars);

  const DEFAULT_MUSIC = ['sweden', 'dry_hands', 'wet_hands', 'living_mice', 'haggstrom', 'subwoofer_lullaby'];
  const LEGACY_MUSIC = new Set(['meadow', 'lantern']);
  const MUSIC_TITLES = {
    sweden: 'C418 - Sweden',
    dry_hands: 'C418 - Dry Hands',
    wet_hands: 'C418 - Wet Hands',
    living_mice: 'C418 - Living Mice',
    haggstrom: 'C418 - Haggstrom',
    subwoofer_lullaby: 'C418 - Subwoofer Lullaby',
  };
  const boundaryKeys = ['boundary'];
  const raceEffectKeys = ['pickup', 'checkpoint', 'boost', 'emptyBoost', 'miss', 'crash'];
  const skinKeys = ['checkpointSkin', 'finishSkin'];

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
    btn.title = t('mediaPlayTitle');
    btn.setAttribute('aria-label', t('mediaPlayTitle'));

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
        note.textContent = t('mediaNeedRepick', { file: value.file });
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
      muted.textContent = isSkin ? t('mediaSkinRemoved') : t('mediaAudioRemoved');
      prev.append(muted);
    }

    const controls = document.createElement('div');
    controls.className = 'media-controls';
    const fileLabel = document.createElement('label');
    fileLabel.className = 'mc-file' + (value && typeof value === 'object' ? ' has-file' : '');
    fileLabel.title = isSkin ? t('mediaPickSkinTitle') : t('mediaPickAudioTitle');
    const fileBtn = document.createElement('span');
    fileBtn.className = 'mc-file-btn';
    fileBtn.textContent = t('chooseFile');
    const fileName = document.createElement('span');
    fileName.className = 'mc-file-name';
    fileName.textContent = value && typeof value === 'object' ? value.file : t('noFileSelected');
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = isSkin ? '.png' : '.wav,.ogg,.mp3,.m4a';
    input.onchange = () => {
      if (!input.files[0]) return;
      const obj = { file: input.files[0].name };
      files.set(obj, input.files[0]);
      onAssign(obj);
      draw();
    };
    fileLabel.append(fileBtn, fileName, input);

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = value ? 'mc-btn sm danger' : 'mc-btn sm';
    toggle.textContent = isMusic ? t('mediaDelTrack') : (value ? t('mediaRemove') : t('mediaRestoreDefault'));
    toggle.onclick = () => {
      onAssign(value ? null : key);
      draw();
    };

    controls.append(fileLabel, toggle);
    if (!isMusic && value && typeof value !== 'string') {
      const restore = document.createElement('button');
      restore.type = 'button';
      restore.className = 'mc-btn sm';
      restore.textContent = t('mediaRestorePreset');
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
    const hMusic = document.createElement('h4');
    hMusic.textContent = t('mediaMusicGroup');
    musicGroup.append(hMusic);
    if (!music.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-note';
      empty.textContent = t('mediaMusicEmpty');
      musicGroup.append(empty);
    }
    music.forEach((v, i) => {
      const known = typeof v === 'string' && MUSIC_TITLES[v];
      const title = known ? (MUSIC_TITLES[v] + t('musicDefaultTag')) : (v?.file || t('mediaCustomMusic'));
      const hint = known ? t('musicHint') : t('mediaCustomMusicHint');
      musicGroup.append(makeMediaRow({
        key: typeof v === 'string' ? v : 'sweden',
        value: v,
        title,
        hint,
        onAssign: x => { if (x) music[i] = x; else music.splice(i, 1); },
        isSkin: false,
        isMusic: true,
      }));
    });
    const addBar = document.createElement('div');
    addBar.className = 'add-music-row';
    const addLabel = document.createElement('span');
    addLabel.textContent = t('mediaAddMusicLabel');
    const addWrap = document.createElement('label');
    addWrap.className = 'mc-file';
    const addBtn = document.createElement('span');
    addBtn.className = 'mc-file-btn';
    addBtn.textContent = t('chooseFile');
    const addName = document.createElement('span');
    addName.className = 'mc-file-name';
    addName.textContent = t('noFileSelected');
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
    addWrap.append(addBtn, addName, addInput);
    const resetMusic = document.createElement('button');
    resetMusic.type = 'button';
    resetMusic.className = 'mc-btn sm';
    resetMusic.textContent = t('mediaResetMusic');
    resetMusic.onclick = () => { music = [...DEFAULT_MUSIC]; draw(); };
    addBar.append(addLabel, addWrap, resetMusic);
    musicGroup.append(addBar);
    el.append(musicGroup);

    const buildSlotGroup = (titleKey, keys, isSkin) => {
      const grp = document.createElement('div');
      grp.className = 'media-group';
      const h = document.createElement('h4');
      h.textContent = t(titleKey);
      grp.append(h);
      for (const key of keys) {
        const val = key in slots ? slots[key] : key;
        const customNote = val && typeof val === 'object' ? t('mediaReplacedTag', { file: val.file }) : '';
        grp.append(makeMediaRow({
          key,
          value: val,
          title: t(`slot_${key}_name`) + customNote,
          hint: t(`slot_${key}_hint`),
          onAssign: x => { slots[key] = x; },
          isSkin,
          isMusic: false,
        }));
      }
      el.append(grp);
    };

    buildSlotGroup('mediaBoundaryGroup', boundaryKeys, false);
    buildSlotGroup('mediaRaceGroup', raceEffectKeys, false);
    buildSlotGroup('mediaSkinGroup', skinKeys, true);

    const vanillaNote = document.createElement('div');
    vanillaNote.className = 'vanilla-note';
    vanillaNote.textContent = t('mediaVanillaNote');
    el.append(vanillaNote);
  }

  I18N.onChange(() => draw());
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
      const allowed = new Set([...boundaryKeys, ...raceEffectKeys, ...skinKeys]);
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
          if (!files.has(v)) throw Error(t('mediaErrRepick', { file: v.file }));
          formData.append('media_' + k, files.get(v));
        }
      }
    },
  };
}
