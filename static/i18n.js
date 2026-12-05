/* Studio UI EN/ZH i18n with automatic browser/system language detection and live switching. */
(function () {
  const STORAGE_KEY = 'anvilAtlas.studioLang';

  function detectLang() {
    const urlLang = new URLSearchParams(location.search).get('lang');
    if (urlLang === 'zh' || urlLang === 'en') return urlLang;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'zh' || saved === 'en') return saved;
    } catch {}
    const list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (const item of list) {
      const low = String(item || '').toLowerCase();
      if (low.startsWith('zh')) return 'zh';
      if (low.startsWith('en')) return 'en';
    }
    const serverDefault = document.documentElement.dataset.defaultLang;
    return serverDefault === 'zh' ? 'zh' : 'en';
  }

  let currentLang = detectLang();
  const listeners = new Set();

  const DICT = {
    zh: {
      pageTitle: 'Minecraft_AnvilAtlas · Java 存档转网页实景工坊',
      brandSub: 'JAVA 存档转网页实景 · 可视化裁剪与地图工坊',
      saveJson: '保存项目 JSON',
      loadJson: '载入项目 JSON',
      tutorial: '新手教程',
      langSwitchTitle: '切换界面语言',

      statusInit: '请先在下方「1. 存档与环境」上传 Java 存档并生成俯视图',
      layoutAria: '画布布局切换',
      layoutSplit: '双屏联动',
      layoutMap: '放大俯视图',
      layoutView: '放大 3D 实景',

      modePan: '平移',
      modePanTitle: '拖动平移画布',
      modeRect: '矩形',
      modeRectTitle: '拖动框选矩形边界',
      modeCircle: '圆形',
      modeCircleTitle: '从圆心拖动圆形边界',
      modePoly: '多边形',
      modePolyTitle: '依次点击顶点，点首点或双击闭合',
      modePlace: '传送点',
      modePlaceTitle: '点击地图放置传送点',
      modeRace: '赛道点',
      modeRaceTitle: '点击地图放置赛道点',
      zoomOut: '缩小',
      zoomIn: '放大',
      zoomReset: '复位',

      emptyMapTitle: '尚未加载世界俯视图',
      emptyMapDesc: '在下方「1. 存档与环境」选择 Java 存档 ZIP、世界目录或 .mca 文件，点击「自动生成俯视图」即可开始圈选。',
      coordsDefault: '滚轮缩放 · 切换「平移」可拖动视野',
      closePoly: '闭合多边形',
      clearPoly: '清空选区',
      undo: '撤销',

      viewTitle: '在线实时 3D 预览',
      btnPreview: '转换选区并预览',
      btnSync: '同步到预览',
      btnSyncTitle: '秒级同步点位、赛道与媒体，无需重转地形',
      btnQuickRace: '试飞当前赛道',
      viewerIframeTitle: '转换后的世界 3D 实时预览',
      viewerEmptyTitle: '实时 3D 实景预览区',
      viewerEmptyDesc: '在左侧圈出展示边界并填好客户端 JAR 后，点击上方「转换选区并预览」，即可在此处直接飞行、步行、按 M 测大地图或试飞赛道。',
      viewerFootHtml: '<kbd>WASD</kbd> 移动 · <kbd>F</kbd> 步行/飞行 · <kbd>R</kbd> 加速 · <kbd>E</kbd> 开关门 · <kbd>M</kbd> 大地图 · <kbd>Esc</kbd> 设置',

      tabBarAria: '编辑面板切换',
      tabWorld: '存档与环境',
      tabPlaces: '传送点',
      tabRace: '竞速赛道',
      tabMedia: '声音与贴图',
      tabExport: '导出静态网页',
      tagReq: '必填',
      tagOpt: '可选',

      importTitle: '导入 Minecraft Java 存档',
      webTitleLabel: '网页标题',
      webTitleDefault: '我的世界实景',
      webTitlePlaceholder: '例如：方块校园 · 实景浏览',
      pickZipLabel: '选择存档 ZIP 或 .mca 区域文件',
      pickFolderLabel: '或选择整个 Java 世界文件夹',
      chooseFile: '选择文件',
      chooseFolder: '选择目录',
      noFileSelected: '未选择任何文件',
      filesSelected: '已选 {n} 个文件',
      sizeTipHtml: '<strong>体量建议：</strong>请先备份原存档，并尽量只包含要在线展示的核心区域（推荐 2000×2000 格以内）。存档越大，俯视图扫描和近景模型生成越耗时。',
      btnSurvey: '自动生成俯视图',

      clientTitle: '客户端材质与高度范围',
      clientLabel: '本机 Minecraft Java 客户端 JAR 路径',
      clientPlaceholder: '例如：…/.minecraft/versions/1.21.11/1.21.11.jar',
      clientPickLabel: '已自动检测到本机客户端（点击快捷填入）',
      clientSelectDefault: '— 选择检测到的客户端版本 —',
      clientHint: '用于提取原版方块模型、贴图与原版交互音效（按钮、开关门、脚步声）；支持现代 Java 1.20+ 客户端（推荐 1.21.11）。',
      heightRangeLabel: '转换高度范围（Y 轴：下界含，上界不含，跨度须为 4 的倍数且 ≤ 252 格）',
      heightLowAria: '最低高度',
      heightHighAria: '最高高度',
      heightTo: '至',
      presetOverworld: '标准主世界 (-64~188)',
      presetBuild: '常见建筑 (-20~124)',
      presetFlat: '超平坦 (0~128)',

      placesTitle: '传送点管理',
      placesSub: '如果只需要把存档转成网页自由浏览，可以直接跳过。需要建筑导览时，点击上方「传送点」工具在俯视图点选位置，填写 Y 高度、名称和简介，点「实景测试」立即在右上角 3D 预览窗查看落点。',
      enterPlaceMode: '在俯视图上放传送点',
      placesEmpty: '暂无传送点。如果只需要网页观光展示，可保持为空直接导出。',
      placeCount: '{n} 个传送点',
      defaultPlaceName: '地点 {n}',

      raceTitle: '飞行竞速赛道编排',
      raceSub: '勾选启用并制作至少一条赛道后，导出网页的右下角会自动显示「切换到竞速模式」按钮；不勾选则只导出纯净观光实景。',
      enableRace: '启用飞行竞速模式',
      routeSelectAria: '当前编辑的赛道',
      newRoute: '新建赛道',
      renameRoute: '重命名',
      autoRoute: '智能自动设计赛道',
      testRace: '在预览中试飞',
      delRoute: '删除本条',
      kindLabel: '在俯视图放置的点位类型：',
      kindStartOpt: '起点（首点）',
      kindCheckpointOpt: '检查点（必须穿过）',
      kindPowderOpt: '火药点（积分与加速）',
      kindFinishOpt: '终点（末点）',
      enterRaceMode: '在俯视图上放赛道点',
      raceHint: '列表自上而下就是飞行顺序；自动生成的赛道同样可以逐点修改坐标、判定范围或插入火药点。',
      pointsEmpty: '当前赛道还没有点位。可点击「智能自动设计赛道」一键生成，或点击「在俯视图上放赛道点」手工标点。',
      routeOption: '{name}（{n} 点）',
      raceBadgeCount: '{n} 条',

      mediaTitle: '声音与贴图自定义',
      mediaSub: '仅开放自定义背景音乐、世界边界提示音、竞速比赛音效，以及检查点/终点贴图。按钮点击、开关门、脚步声会自动保留 Minecraft 原汁原味的交互音效；火药及金色描边保持固定。',

      exportTitle: '导出静态网页',
      exportSubHtml: '导出的 <code>index.html</code> 默认直接进入观光实景（无多余大厅首页）。将生成的版本目录整体部署到静态网站或官网子目录即可上线。',
      outputLabel: '输出父目录（每次导出自动新建带时间戳的版本目录）',
      offlineOptHtml: '同时打包离线双击支持（生成 <code>offline.js</code>，本地双击 <code>index.html</code> 即可打开；仅用于网站在线托管时取消勾选可减少约一半体积）',
      btnExport: '导出静态网页',

      guideTitle: 'Minecraft_AnvilAtlas 新手使用教程',
      guideClose: '关闭',
      guide1Title: '第 1 步：上传 Java 存档生成俯视图',
      guide1Html: '在「1. 存档与环境」选择 <strong>Java 世界目录</strong>、<strong>世界 ZIP</strong> 或 <code>region/r.X.Z.mca</code> 文件，点击「自动生成俯视图」。基岩版 <code>.mcworld</code> 可先用 Chunker 转为 Java 存档；<code>.schem</code> / <code>.litematic</code> 蓝图请先放进世界并保存。',
      guide2Title: '第 2 步：左图圈选，右屏实时 3D 预览',
      guide2Html: '用<strong>矩形</strong>、<strong>圆形</strong>或<strong>多边形</strong>圈出展示区域（多边形点首点或双击闭合），框外区块会被裁掉并自动设为空气墙。填好本机 Java 客户端 JAR 路径后点右上「转换选区并预览」，即可直接在右侧窗口 3D 飞行验收。',
      guide3Title: '第 3 步：按需添加传送点与竞速赛道',
      guide3Html: '<strong>这两步均为可选。</strong>切换到「传送点」或「竞速赛道」页签后，在上方左图点选位置，右侧 3D 预览会实时显示标点；可点「实景测试」立即飞过去核对视角，也可点「试飞当前赛道」当场试飞。',
      guide4Title: '第 4 步：自定义音效贴图与增量更新',
      guide4Html: '在「声音与贴图」可用 MC 风格播放器试听并替换背景音乐、边界提示音、竞速音效和检查点/终点贴图（开关门与脚步自动保留 MC 原版音效）。记得点顶部<strong>「保存项目 JSON」</strong>，下次地图更新时载入 JSON 即可零重复劳动重新构建！',
      guideKeysHtml: '<strong>3D 预览常用按键：</strong><span><kbd>WASD</kbd> 移动</span><span><kbd>F</kbd> 步行 / 飞行</span><span><kbd>空格</kbd> / <kbd>Shift</kbd> 升降</span><span><kbd>R</kbd> 疾跑/加速</span><span><kbd>E</kbd> 开关门</span><span><kbd>V</kbd> 切换人称</span><span><kbd>M</kbd> 大地图传送</span><span><kbd>Esc</kbd> 暂停 / 设置</span>',
      guideStart: '明白了，开始制作',

      // Dynamic editor labels & status
      kind_start: '起点',
      kind_checkpoint: '检查点',
      kind_powder: '火药点',
      kind_finish: '终点',
      sumTerrain: '地形预览状态',
      sumReady: '已转换就绪',
      sumNeedBuild: '需先转换选区',
      sumBounds: '裁剪展示范围',
      sumUnset: '未圈选',
      sumDims: '{w} × {d} 格',
      sumLandmarks: '传送点数量',
      sumLandmarkVal: '{n} 个',
      sumMode: '导出玩法模式',
      sumModeRace: '观光实景 + {n} 条竞速赛道',
      sumModeTour: '纯净观光实景',
      areaStat: '选区 {w} × {d} 格（约 {k} 万格）',
      areaWarn: '当前选区较大（{w} × {d} 格），首次转换耗时可能偏长。如只需展示局部建筑，建议缩小选区。',
      coordsReadout: 'X {x}　Z {z}{yPart}',
      coordsY: '　地表 Y ≈ {y}',

      fieldType: '点位类型',
      fieldDisplayName: '显示名称（可选）',
      fieldPlaceName: '地点名称',
      fieldRadius: '判定半径',
      fieldDesc: '建筑简介 / 介绍',
      btnVisit: '实景测试',
      btnMoveUp: '上移',
      btnMoveDown: '下移',
      btnInsertPowder: '后插火药',
      btnRemove: '移除',

      errNeed3Pts: '请至少在俯视图上点击 3 个顶点后再闭合多边形',
      okPolyClosed: '多边形选区已闭合，可点击右上「转换选区并预览」生成 3D 实景',
      errDrawBoundsFirst: '请先使用矩形、圆形或多边形圈选展示区域',
      errOutOfBounds: '该点位于选区边界之外，请在绿色选区内部放置点位',
      okAddedPlace: '已添加传送点（X {x}，Y {y}，Z {z}），右侧 3D 预览已实时显示标点',
      okAddedRacePt: '已添加赛道{kind}（X {x}，Y {y}，Z {z}）',
      okBoundsUpdated: '选区已更新，点击右上「转换选区并预览」即可生成 3D 实景',
      errNeedPreview: '请先点击右上「转换选区并预览」生成 3D 实景',
      okVisited: '已将右侧 3D 视角传送至「{name}」',
      pointFallback: '点位 {n}',

      warnHeader: '赛道友好度检查提示：\n',
      warnStart: '• 首点类型应为「起点」，否则无法导出该赛道。',
      warnFinish: '• 末点类型应为「终点」，且赛道至少包含起点和终点。',
      warnOut: '• 第 {i} 点位于裁剪边界外，导出时会被拒绝，请移回选区内。',
      warnTooClose: '• 第 {a} → {b} 点仅相距 {dist} 格，过于拥挤，建议拉宽或合并。',
      warnTooFar: '• 第 {a} → {b} 点相距 {dist} 格，建议在中间补充火药点引导方向。',
      warnSteep: '• 第 {a} → {b} 点高度差过大（坡度约 {deg}°），爬升/俯冲手感偏陡。',
      warnSharp: '• 第 {i} 点转弯角约 {deg}°，弯道偏急，建议微调位置。',

      defaultCourseName: '赛道 {n}',
      defaultRaceRoute1: '竞速航线 1',
      defaultAutoCourse: '自动赛道 {n}',
      autoCheckpointName: '检查点 {n}',
      promptRename: '输入新的赛道名称',
      errAutoNeedPreview: '请先点击右上「转换选区并预览」，获取精确地表高度后再自动设计赛道',
      errAutoTooNarrow: '当前选区较窄，无法自动布设流畅航线，请手工点击放置赛道点',
      okAutoDesigned: '已自动设计「{name}」（共 {n} 个点），可逐点微调或点击「在预览中试飞」',

      busySurvey: '正在扫描主世界区块并绘制俯视图…',
      surveyMetaHtml: '已扫描 <strong>{regions}</strong> 个区域、<strong>{chunks}</strong> 个区块（跨度 {w}×{d} 格）',
      surveyMetaTipHtml: ' · <span style="color:#ffd885">建议只框选核心区域</span>',
      okSurveyDone: '俯视图已生成，请在左上画布用矩形/圆形/多边形圈出展示范围',
      errNeedPreviewSync: '边界或高度尚未转换，请先点击「转换选区并预览」',
      busySync: '正在将点位、赛道与媒体同步至右侧 3D 预览…',
      okSyncRace: '已同步，正在启动赛道试飞…',
      okSyncDone: '预览已同步（可直接在右侧按 M 测大地图，或点右下角切换竞速模式）',
      errNeed2Pts: '请先为当前赛道添加至少起点和终点',
      errUploadFirst: '请先上传存档并在俯视图上圈选边界',
      errBoundsChanged: '裁剪边界或高度已修改，请先点击「转换选区并预览」',
      busyExportSubmit: '正在提交静态导出任务…',
      busyPreviewSubmit: '正在提交地形转换任务…',
      exportSuccess: '导出成功！入口文件：\n{path}',
      okExportDone: '静态网页已成功导出',
      okPreviewDone: '实景转换完成！可直接在右侧 3D 窗浏览，或在下方切换页签配置传送点与赛道',
      saveFileSuffix: '-项目配置.json',
      errBadJson: '项目 JSON 缺少边界多边形或高度范围',
      okLoadedJson: '已载入项目「{title}」（{places} 个传送点，{courses} 条赛道）。请上传对应存档后转换预览。',
      errLoadJson: '载入项目失败：{msg}',

      // Media panel
      mediaMusicGroup: '背景音乐（默认 6 首 · 随机轮播）',
      mediaMusicEmpty: '当前未配置背景音乐（游览时静音），可下方追加本地音频或恢复默认曲目。',
      mediaCustomMusic: '自定义背景音乐',
      mediaCustomMusicHint: '本地替换曲目 · 观光与竞速过程中随机轮播播放',
      mediaAddMusicLabel: '追加本地背景音乐（可多选 MP3 / OGG / WAV / M4A）：',
      mediaResetMusic: '恢复默认 6 首',
      mediaBoundaryGroup: '边界提示音效',
      mediaRaceGroup: '竞速比赛音效',
      mediaSkinGroup: '检查点与终点贴图',
      mediaVanillaNote: '提示：按钮点击、开关门、行走脚步声等基础互动音效默认使用原版 Minecraft 音效包，无需手动配置；上方可按需试听或替换背景音乐、边界提示、竞速音效及检查点/终点贴图。',
      mediaPlayTitle: '试听音频',
      mediaNeedRepick: '已引用本地文件（需重新选择）：{file}',
      mediaSkinRemoved: '未设置（将使用默认占位色）',
      mediaAudioRemoved: '已移除（该环节静音）',
      mediaPickSkinTitle: '替换为本地 PNG 贴图',
      mediaPickAudioTitle: '替换为本地音频文件',
      mediaDelTrack: '删除曲目',
      mediaRemove: '移除',
      mediaRestoreDefault: '恢复默认',
      mediaRestorePreset: '恢复预设',
      mediaReplacedTag: '（已替换：{file}）',
      mediaErrRepick: '请重新选择本地素材文件：{file}',

      musicHint: 'Minecraft 原版背景音乐 · 观光与竞速过程中随机轮播',
      musicDefaultTag: '（默认）',
      slot_boundary_name: '世界边界提示音',
      slot_boundary_hint: '靠近裁剪出的世界边界、屏幕泛红并弹出边界提示时播放',
      slot_pickup_name: '收集火药',
      slot_pickup_hint: '竞速模式拾取空中火药并获得积分时播放',
      slot_checkpoint_name: '通过检查点 / 完赛',
      slot_checkpoint_hint: '竞速模式依次穿过检查点或抵达终点时播放',
      slot_boost_name: '烟花加速',
      slot_boost_hint: '集齐 3 份火药后按 Shift 燃放烟花加速时播放',
      slot_emptyBoost_name: '加速能量不足',
      slot_emptyBoost_hint: '尚未集齐 3 份火药却按下 Shift 尝试加速时播放',
      slot_miss_name: '错过检查点',
      slot_miss_hint: '偏离或飞过当前目标检查点触发警告时播放',
      slot_crash_name: '撞击地形',
      slot_crash_hint: '竞速模式撞击地面或建筑、退回上一检查点时播放',
      slot_checkpointSkin_name: '检查点贴图',
      slot_checkpointSkin_hint: '竞速检查点环绕模型的贴图（64×64 或整数倍正方形 PNG；火药图标与金色描边保持固定不可修改）',
      slot_finishSkin_name: '终点标志贴图',
      slot_finishSkin_hint: '竞速终点巨型头顶标志的贴图（64×64 或整数倍正方形 PNG）',
    },
    en: {
      pageTitle: 'Minecraft_AnvilAtlas · Java World to Static 3D Web Studio',
      brandSub: 'JAVA WORLD TO WEB 3D · VISUAL CROP & ATLAS STUDIO',
      saveJson: 'Save Project JSON',
      loadJson: 'Load Project JSON',
      tutorial: 'Quick Guide',
      langSwitchTitle: 'Switch UI Language',

      statusInit: 'Upload a Minecraft Java world in "1. World & Build" below to generate the top-down atlas.',
      layoutAria: 'Switch stage layout',
      layoutSplit: 'Split View',
      layoutMap: 'Expand Map',
      layoutView: 'Expand 3D',

      modePan: 'Pan',
      modePanTitle: 'Drag to pan map',
      modeRect: 'Rect',
      modeRectTitle: 'Drag to crop a rectangular region',
      modeCircle: 'Circle',
      modeCircleTitle: 'Drag from center for a circular boundary',
      modePoly: 'Polygon',
      modePolyTitle: 'Click vertices; click start point or double-click to close',
      modePlace: 'Landmark',
      modePlaceTitle: 'Click map to place a teleport landmark',
      modeRace: 'Waypoint',
      modeRaceTitle: 'Click map to place a race course point',
      zoomOut: 'Zoom out',
      zoomIn: 'Zoom in',
      zoomReset: 'Reset',

      emptyMapTitle: 'No Top-Down Atlas Loaded',
      emptyMapDesc: 'Select a Java world ZIP, world folder, or .mca files in "1. World & Build" below, then click "Generate Atlas".',
      coordsDefault: 'Scroll to zoom · Switch to "Pan" to drag view',
      closePoly: 'Close Polygon',
      clearPoly: 'Clear Crop',
      undo: 'Undo',

      viewTitle: 'Live 3D Preview',
      btnPreview: 'Convert & Preview',
      btnSync: 'Sync Preview',
      btnSyncTitle: 'Instantly sync landmarks, courses & media without re-meshing terrain',
      btnQuickRace: 'Test-Fly Course',
      viewerIframeTitle: 'Converted World Live 3D Preview',
      viewerEmptyTitle: 'Live 3D Preview Stage',
      viewerEmptyDesc: 'Draw a crop boundary on the left, set your local Java client JAR, then click "Convert & Preview" to fly, walk, test the M map, or test-fly courses right here.',
      viewerFootHtml: '<kbd>WASD</kbd> Move · <kbd>F</kbd> Walk/Fly · <kbd>R</kbd> Boost · <kbd>E</kbd> Door · <kbd>M</kbd> Map · <kbd>Esc</kbd> Menu',

      tabBarAria: 'Editor panel tabs',
      tabWorld: 'World & Build',
      tabPlaces: 'Landmarks',
      tabRace: 'Elytra Racing',
      tabMedia: 'Audio & Skins',
      tabExport: 'Export Static Web',
      tagReq: 'Required',
      tagOpt: 'Optional',

      importTitle: 'Import Minecraft Java World',
      webTitleLabel: 'Webpage Title',
      webTitleDefault: 'My World Showcase',
      webTitlePlaceholder: 'e.g. Voxel Campus · 3D Tour',
      pickZipLabel: 'Select World ZIP or .mca Region Files',
      pickFolderLabel: 'Or Select a Java World Folder',
      chooseFile: 'Choose File',
      chooseFolder: 'Choose Folder',
      noFileSelected: 'No file selected',
      filesSelected: '{n} files selected',
      sizeTipHtml: '<strong>Size Tip:</strong> Always back up your save first and include only the core area you want to showcase (recommended ≤ 2000×2000 blocks). Larger worlds take longer to scan and mesh.',
      btnSurvey: 'Generate Atlas',

      clientTitle: 'Client Textures & Height Range',
      clientLabel: 'Local Minecraft Java Client JAR Path',
      clientPlaceholder: 'e.g. .../.minecraft/versions/1.21.11/1.21.11.jar',
      clientPickLabel: 'Detected Local Java Clients (Click to Auto-Fill)',
      clientSelectDefault: '— Select a detected client version —',
      clientHint: 'Used to extract vanilla block models, textures, and interaction SFX (clicks, doors, footsteps). Supports Java 1.20+ (1.21.11 recommended).',
      heightRangeLabel: 'Conversion Height Range (Y-axis: min inclusive, max exclusive, span must be a multiple of 4 and ≤ 252)',
      heightLowAria: 'Minimum Y height',
      heightHighAria: 'Maximum Y height',
      heightTo: 'to',
      presetOverworld: 'Overworld (-64~188)',
      presetBuild: 'Typical Build (-20~124)',
      presetFlat: 'Superflat (0~128)',

      placesTitle: 'Landmarks & Teleports',
      placesSub: 'Optional — skip if you only want free exploration. Select the "Landmark" tool above to place pins on the map, edit Y/name/description, and click "Inspect 3D" to jump the preview camera there.',
      enterPlaceMode: 'Place Landmark on Map',
      placesEmpty: 'No landmarks yet. You can leave this empty for a clean free-roam export.',
      placeCount: '{n} Landmarks',
      defaultPlaceName: 'Landmark {n}',

      raceTitle: 'Elytra Race Courses',
      raceSub: 'When enabled with at least one valid course, the exported webpage adds a "Switch to Race Mode" button at the bottom-right; otherwise it exports a pure sightseeing world.',
      enableRace: 'Enable Elytra Race Mode',
      routeSelectAria: 'Active race course',
      newRoute: 'New Course',
      renameRoute: 'Rename',
      autoRoute: 'Auto-Design Course',
      testRace: 'Test-Fly in Preview',
      delRoute: 'Delete Course',
      kindLabel: 'Point type placed on map:',
      kindStartOpt: 'Start (First Point)',
      kindCheckpointOpt: 'Checkpoint (Required Ring)',
      kindPowderOpt: 'Gunpowder (Score & Boost)',
      kindFinishOpt: 'Finish (Last Point)',
      enterRaceMode: 'Place Point on Map',
      raceHint: 'List order from top to bottom is the flight path. Auto-generated routes can also be edited per point or expanded with gunpowder.',
      pointsEmpty: 'No waypoints in this course yet. Click "Auto-Design Course" or "Place Point on Map" to add them.',
      routeOption: '{name} ({n} pts)',
      raceBadgeCount: '{n}',

      mediaTitle: 'Audio & Skin Customization',
      mediaSub: 'Customize background music, world boundary alert, race SFX, and checkpoint/finish skins. UI clicks, doors, and footsteps automatically keep authentic vanilla Minecraft sounds; gunpowder icons stay fixed.',

      exportTitle: 'Export Static Webpage',
      exportSubHtml: 'The exported <code>index.html</code> opens directly into 3D sightseeing (no extra lobby). Upload the generated folder to any static host or website subpath.',
      outputLabel: 'Output Parent Directory (creates a new timestamped folder each export)',
      offlineOptHtml: 'Bundle offline double-click support (generates <code>offline.js</code> so <code>index.html</code> works from local disk; uncheck for web hosting to cut size roughly in half)',
      btnExport: 'Export Static Webpage',

      guideTitle: 'Minecraft_AnvilAtlas Quick Start Guide',
      guideClose: 'Close',
      guide1Title: 'Step 1: Import Java World & Generate Atlas',
      guide1Html: 'In "1. World & Build", pick a <strong>Java world folder</strong>, <strong>world ZIP</strong>, or <code>region/r.X.Z.mca</code> files, then click "Generate Atlas". Convert Bedrock <code>.mcworld</code> with Chunker first, or place <code>.schem</code>/<code>.litematic</code> into a Java world and save.',
      guide2Title: 'Step 2: Crop Boundary & Preview Live in 3D',
      guide2Html: 'Use <strong>Rect</strong>, <strong>Circle</strong>, or <strong>Polygon</strong> (click first vertex or double-click to close) to crop the showcase region. Outside chunks are trimmed and fenced automatically. Pick your Java client JAR and click "Convert & Preview" to inspect in 3D.',
      guide3Title: 'Step 3: Add Landmarks & Race Courses (Optional)',
      guide3Html: '<strong>Both are optional.</strong> Switch to "Landmarks" or "Elytra Racing" and click the left atlas to place pins—the 3D preview shows live markers immediately. Use "Inspect 3D" or "Test-Fly Course" to verify views and flight feel.',
      guide4Title: 'Step 4: Customize Media & Reuse Project JSON',
      guide4Html: 'Preview and swap BGM, boundary alerts, race SFX, and 64×64 PNG skins with the Minecraft-styled player (doors/footsteps stay vanilla). Click <strong>"Save Project JSON"</strong> at the top so future world rebuilds reuse every boundary, landmark, and course.',
      guideKeysHtml: '<strong>3D Preview Controls:</strong><span><kbd>WASD</kbd> Move</span><span><kbd>F</kbd> Walk / Fly</span><span><kbd>Space</kbd> / <kbd>Shift</kbd> Up / Down</span><span><kbd>R</kbd> Sprint / Boost</span><span><kbd>E</kbd> Door</span><span><kbd>V</kbd> Camera</span><span><kbd>M</kbd> World Map</span><span><kbd>Esc</kbd> Pause / Settings</span>',
      guideStart: 'Got It, Let\'s Build',

      // Dynamic editor labels & status
      kind_start: 'Start',
      kind_checkpoint: 'Checkpoint',
      kind_powder: 'Gunpowder',
      kind_finish: 'Finish',
      sumTerrain: '3D Preview Status',
      sumReady: 'Converted & Ready',
      sumNeedBuild: 'Convert Crop First',
      sumBounds: 'Cropped Dimensions',
      sumUnset: 'Not Cropped',
      sumDims: '{w} × {d} blocks',
      sumLandmarks: 'Landmarks',
      sumLandmarkVal: '{n}',
      sumMode: 'Export Mode',
      sumModeRace: 'Sightseeing + {n} Race Course(s)',
      sumModeTour: 'Pure 3D Sightseeing',
      areaStat: 'Crop {w} × {d} blocks (~{k}k blocks)',
      areaWarn: 'Large selection ({w} × {d} blocks) may take longer to convert. Consider cropping to your core build.',
      coordsReadout: 'X {x}  Z {z}{yPart}',
      coordsY: '  Surface Y ≈ {y}',

      fieldType: 'Point Type',
      fieldDisplayName: 'Label (Optional)',
      fieldPlaceName: 'Landmark Name',
      fieldRadius: 'Radius',
      fieldDesc: 'Description',
      btnVisit: 'Inspect 3D',
      btnMoveUp: 'Up',
      btnMoveDown: 'Down',
      btnInsertPowder: '+ Powder',
      btnRemove: 'Remove',

      errNeed3Pts: 'Click at least 3 vertices on the atlas before closing the polygon.',
      okPolyClosed: 'Polygon boundary closed. Click "Convert & Preview" to generate the 3D scene.',
      errDrawBoundsFirst: 'Please draw a rectangle, circle, or polygon boundary first.',
      errOutOfBounds: 'That point is outside the cropped boundary. Place markers inside the green region.',
      okAddedPlace: 'Added landmark (X {x}, Y {y}, Z {z}). Live marker synced to 3D preview.',
      okAddedRacePt: 'Added {kind} waypoint (X {x}, Y {y}, Z {z}).',
      okBoundsUpdated: 'Boundary updated. Click "Convert & Preview" to generate the 3D scene.',
      errNeedPreview: 'Please click "Convert & Preview" first to generate the 3D scene.',
      okVisited: 'Teleported 3D preview camera to "{name}".',
      pointFallback: 'Point {n}',

      warnHeader: 'Course Sanity Hints:\n',
      warnStart: '• The first point must be a "Start" point to export this course.',
      warnFinish: '• The last point must be a "Finish" point (minimum 2 points).',
      warnOut: '• Point #{i} is outside the cropped boundary and will be rejected on export.',
      warnTooClose: '• Points #{a} → #{b} are only {dist} blocks apart (very cramped).',
      warnTooFar: '• Points #{a} → #{b} are {dist} blocks apart; consider adding gunpowder guides.',
      warnSteep: '• Points #{a} → #{b} have a steep ~{deg}° slope.',
      warnSharp: '• Point #{i} has a sharp ~{deg}° turn; consider smoothing.',

      defaultCourseName: 'Course {n}',
      defaultRaceRoute1: 'Race Course 1',
      defaultAutoCourse: 'Auto Course {n}',
      autoCheckpointName: 'Checkpoint {n}',
      promptRename: 'Enter new course name',
      errAutoNeedPreview: 'Please click "Convert & Preview" first so exact terrain heights are available.',
      errAutoTooNarrow: 'Selected region is too narrow for auto-routing. Please place waypoints manually.',
      okAutoDesigned: 'Auto-designed "{name}" ({n} points). Adjust any point or click "Test-Fly in Preview".',

      busySurvey: 'Scanning overworld chunks and rendering top-down atlas...',
      surveyMetaHtml: 'Scanned <strong>{regions}</strong> region(s), <strong>{chunks}</strong> chunks ({w}×{d} blocks)',
      surveyMetaTipHtml: ' · <span style="color:#ffd885">Tip: crop to your core area</span>',
      okSurveyDone: 'Atlas ready! Draw a rectangle, circle, or polygon boundary on the left.',
      errNeedPreviewSync: 'Boundary or height not converted yet. Click "Convert & Preview" first.',
      busySync: 'Syncing landmarks, courses & media to live 3D preview...',
      okSyncRace: 'Synced! Starting course test-flight...',
      okSyncDone: 'Preview synced! Press M in 3D view for map or use bottom-right Race Mode button.',
      errNeed2Pts: 'Add at least a Start and Finish point to the active course first.',
      errUploadFirst: 'Upload a Java world and draw a crop boundary first.',
      errBoundsChanged: 'Boundary or height changed. Click "Convert & Preview" before exporting.',
      busyExportSubmit: 'Submitting static webpage export job...',
      busyPreviewSubmit: 'Submitting terrain conversion job...',
      exportSuccess: 'Export complete! Entry file:\n{path}',
      okExportDone: 'Static webpage exported successfully.',
      okPreviewDone: '3D conversion complete! Explore on the right, or configure landmarks & courses below.',
      saveFileSuffix: '-project.json',
      errBadJson: 'Project JSON is missing polygon bounds or height range.',
      okLoadedJson: 'Loaded project "{title}" ({places} landmarks, {courses} courses). Upload matching world to convert.',
      errLoadJson: 'Failed to load project: {msg}',

      // Media panel
      mediaMusicGroup: 'Background Music (6 Default Tracks · Shuffled)',
      mediaMusicEmpty: 'No background music configured (silent). Add local tracks below or restore defaults.',
      mediaCustomMusic: 'Custom Music Track',
      mediaCustomMusicHint: 'Local track · Shuffled during sightseeing and racing',
      mediaAddMusicLabel: 'Add local music tracks (MP3 / OGG / WAV / M4A):',
      mediaResetMusic: 'Restore 6 Defaults',
      mediaBoundaryGroup: 'World Boundary Alert',
      mediaRaceGroup: 'Race Mode SFX',
      mediaSkinGroup: 'Checkpoint & Finish Skins',
      mediaVanillaNote: 'Note: UI clicks, doors, and footsteps automatically keep authentic Minecraft vanilla SFX. Above you can preview or swap BGM, boundary alert, race SFX, and checkpoint/finish PNG skins.',
      mediaPlayTitle: 'Preview audio',
      mediaNeedRepick: 'Referenced local file (please re-select): {file}',
      mediaSkinRemoved: 'Removed (fallback solid color will be used)',
      mediaAudioRemoved: 'Removed (muted for this event)',
      mediaPickSkinTitle: 'Replace with local PNG skin',
      mediaPickAudioTitle: 'Replace with local audio file',
      mediaDelTrack: 'Delete',
      mediaRemove: 'Mute',
      mediaRestoreDefault: 'Restore',
      mediaRestorePreset: 'Reset Default',
      mediaReplacedTag: ' (Custom: {file})',
      mediaErrRepick: 'Please re-select local media file: {file}',

      musicHint: 'Minecraft vanilla BGM · Shuffled during sightseeing and racing',
      musicDefaultTag: ' (Default)',
      slot_boundary_name: 'World Boundary Alert',
      slot_boundary_hint: 'Played when approaching the cropped world boundary fence',
      slot_pickup_name: 'Gunpowder Pickup',
      slot_pickup_hint: 'Played when collecting aerial gunpowder pickups in race mode',
      slot_checkpoint_name: 'Checkpoint / Finish Clear',
      slot_checkpoint_hint: 'Played when flying through a checkpoint ring or crossing the finish',
      slot_boost_name: 'Firework Boost',
      slot_boost_hint: 'Played when pressing Shift to boost after collecting 3 gunpowder',
      slot_emptyBoost_name: 'Not Enough Charge',
      slot_emptyBoost_hint: 'Played when pressing Shift with fewer than 3 gunpowder collected',
      slot_miss_name: 'Missed Checkpoint',
      slot_miss_hint: 'Played when flying past or missing the active checkpoint ring',
      slot_crash_name: 'Terrain Crash',
      slot_crash_hint: 'Played when hitting terrain/buildings and resetting to last checkpoint',
      slot_checkpointSkin_name: 'Checkpoint Skin',
      slot_checkpointSkin_hint: 'Texture for checkpoint ring critters (64×64 or square multiple PNG; gunpowder icon stays fixed)',
      slot_finishSkin_name: 'Finish Marker Skin',
      slot_finishSkin_hint: 'Texture for the giant finish-line emblem (64×64 or square multiple PNG)',
    },
  };

  function t(key, vars) {
    const dict = DICT[currentLang] || DICT.en;
    let str = dict[key] ?? DICT.en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll('{' + k + '}', String(v));
      }
    }
    return str;
  }

  function applyDom() {
    document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
    document.title = t('pageTitle');
    document.querySelectorAll('[data-i18n]').forEach(el => {
      el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-html]').forEach(el => {
      el.innerHTML = t(el.dataset.i18nHtml);
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      el.title = t(el.dataset.i18nTitle);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      el.placeholder = t(el.dataset.i18nPlaceholder);
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(el => {
      el.setAttribute('aria-label', t(el.dataset.i18nAria));
    });
    document.querySelectorAll('[data-lang-btn]').forEach(btn => {
      const active = btn.dataset.langBtn === currentLang;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function setLang(lang) {
    if (lang !== 'zh' && lang !== 'en') return;
    const prev = currentLang;
    currentLang = lang;
    try { localStorage.setItem(STORAGE_KEY, lang); } catch {}
    applyDom();
    for (const fn of listeners) fn(lang, prev);
  }

  window.StudioI18n = {
    getLang: () => currentLang,
    isEn: () => currentLang === 'en',
    t,
    setLang,
    applyDom,
    onChange: fn => listeners.add(fn),
  };
})();
