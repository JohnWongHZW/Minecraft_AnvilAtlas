// The hosted game streams assets. Local file pages need blob URLs for modules and workers.
(() => {
  function failed(error) {
    const toast = document.getElementById('toast');
    const isZh = (navigator.language || '').toLowerCase().startsWith('zh');
    toast.textContent = isZh
      ? '游戏载入失败，请确认整个资源文件夹已解压。'
      : 'Failed to load world. Make sure the full exported folder is extracted.';
    toast.classList.add('on');
    console.error(error);
  }
  if (location.protocol === 'file:') {
    const script = document.createElement('script');
    script.src = 'offline.js';
    script.onload = () => import(globalThis.anvilAtlasFile('app.js')).catch(failed);
    script.onerror = failed;
    document.body.append(script);
  } else {
    import('./app.js').catch(failed);
  }
})();
