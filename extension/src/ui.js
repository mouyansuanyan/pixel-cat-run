/* 像素黑猫 · 界面
 * 右下角的「玩猫」按钮、提示条、画布，以及键盘输入。
 * 只有处于玩猫模式且猫没被隐藏时才接管按键，平时完全不碰键盘。
 */
(() => {
  const PC = window.PixelCat;
  const motionMedia = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let calmSetting = false;
  PC.reducedMotion = () => calmSetting || !!(motionMedia && motionMedia.matches);
  let syncCalm = () => {};
  const prefStore = globalThis.chrome?.storage?.local;
  if (prefStore) {
    prefStore.get({ reduceMotion: false }).then((r) => { calmSetting = !!r.reduceMotion; syncCalm(); }).catch(() => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.reduceMotion) { calmSetting = !!changes.reduceMotion.newValue; syncCalm(); }
    });
  }

  const host = document.createElement('div');
  host.id = '__pixel_cat_host';
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'open' });

  const canvas = document.createElement('canvas');
  canvas.style.cssText =
    'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;image-rendering:pixelated;';
  const ctx = canvas.getContext('2d');

  // 右下角只露一条猫尾巴，不玩的时候几乎看不见，鼠标移上去才完全显形
  const button = document.createElement('button');
  button.id = 'pc-tail';
  button.type = 'button';
  button.setAttribute('aria-label', '开始 / 停止玩猫');
  button.style.cssText = [
    'position:fixed', 'right:0', 'bottom:0', 'width:56px', 'height:80px', 'padding:0', 'margin:0',
    'border:0', 'background:transparent', 'cursor:pointer', 'pointer-events:auto',
    'opacity:.32', 'transition:opacity .25s, transform .25s', 'overflow:hidden'
  ].join(';');
  const tailBox = document.createElement('span');
  tailBox.style.cssText = 'display:block;width:56px;height:80px;';
  button.appendChild(tailBox);

  button.style.cssText += ';width:30px;height:40px;right:6px;';
  tailBox.style.cssText = 'display:block;width:28px;height:40px;pointer-events:none;transform-origin:50% 100%;';
  function drawTail() {
    tailBox.replaceChildren(PC.sprites.tailCanvas(1, 1));
  }
  function startTail() {
    const style = document.createElement('style');
    style.textContent = `@keyframes flick {from{transform:rotate(-9deg)}to{transform:rotate(8deg)}}
      @media (prefers-reduced-motion:no-preference){span{animation:flick 1.8s ease-in-out infinite alternate}}
      .calm span{animation:none!important}
      button:hover,button:focus-visible{opacity:1!important;transform:none!important}`;
    shadow.appendChild(style);
  }
  syncCalm = () => button.classList.toggle('calm', PC.reducedMotion());
  syncCalm();
  if (motionMedia?.addEventListener) motionMedia.addEventListener('change', syncCalm);
  button.addEventListener('click', () => {
    if (PC.state.playing && PC.state.hidden) PC.setHidden(false);
    else if (PC.togglePlay) PC.togglePlay();
    button.blur();
  });

  const hint = document.createElement('div');
  hint.id = 'pc-hint';
  hint.textContent = 'A/D 走 · W 跳(可二段) · Shift 冲刺 · S 下穿 · R 重生 · G 平台 · H 隐藏 · Esc 退出 · M 音效 · 右键尾巴看榜 · 字幕/弹幕可踩 ｜ PRO专属：F 小鱼干挑战 · T 换肤';
  hint.style.cssText = [
    'position:fixed', 'left:16px', 'bottom:16px', 'padding:8px 14px',
    'font:600 12px/1.55 ui-monospace,SFMono-Regular,Consolas,"Microsoft YaHei",monospace',
    'color:#fff7e8', 'background:rgba(25,23,34,.9)', 'border:1px solid rgba(255,226,139,.6)',
    'border-radius:12px', 'box-shadow:0 6px 20px rgba(0,0,0,.24)', 'transition:opacity .45s', 'pointer-events:none',
    'white-space:normal', 'width:max-content', 'max-width:calc(100vw - 84px)', 'opacity:0'
  ].join(';');

  const toast = document.createElement('div');
  toast.id = 'pc-toast';
  toast.style.cssText = [
    'position:fixed', 'right:18px', 'bottom:76px', 'padding:7px 12px',
    'font:600 12px/1.4 system-ui,-apple-system,"Microsoft YaHei",sans-serif',
    'color:#241f33', 'background:#ffe28b', 'border:1px solid #241f33', 'border-radius:9px',
    'box-shadow:0 5px 16px rgba(0,0,0,.2)', 'transition:opacity .35s', 'pointer-events:none', 'opacity:0'
  ].join(';');

  // 首次使用的小气泡：只出现一次，不拦截网页点击，引导用户发现右下角的小尾巴。
  const tip = document.createElement('div');
  tip.id = 'pc-onboarding-tip';
  tip.textContent = '喵？点右下角小尾巴，踩文字开跑 →';
  tip.setAttribute('aria-hidden', 'true');
  tip.style.cssText = [
    'position:fixed', 'right:44px', 'bottom:18px', 'padding:7px 11px',
    'font:600 12px/1.45 system-ui,-apple-system,"Microsoft YaHei",sans-serif',
    'color:#292337', 'background:#fff7e3', 'border:1px solid #292337', 'border-radius:11px',
    'box-shadow:2px 3px 0 rgba(25,23,34,.28)', 'pointer-events:none', 'white-space:nowrap',
    'opacity:0', 'transform:translateX(6px)', 'transition:opacity .35s ease,transform .35s ease'
  ].join(';');

  shadow.appendChild(canvas);
  shadow.appendChild(hint);
  shadow.appendChild(toast);
  shadow.appendChild(tip);
  shadow.appendChild(button);

  const keyHandlers = [];
  let hintTimer = 0;
  let toastTimer = 0;
  let tipTimer = 0;
  let tipShown = false;

  PC.ui = {
    host,
    canvas,
    ctx,

    init() {
      document.documentElement.appendChild(host);
      drawTail();
      startTail();
      PC.on('skin:change', drawTail);
      this.resize();
      this.showOnboarding();
    },

    resize() {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(innerWidth * dpr);
      canvas.height = Math.round(innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    },

    // 额外按键（付费功能用），返回 true 表示已处理
    onKey(fn) {
      keyHandlers.push(fn);
      return () => {
        const i = keyHandlers.indexOf(fn);
        if (i >= 0) keyHandlers.splice(i, 1);
      };
    },

    showHint() {
      hint.style.opacity = '1';
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => (hint.style.opacity = '0'), 7000);
    },

    showOnboarding() {
      if (tipShown || PC.state.playing || document.hidden) return;
      const show = () => {
        if (tipShown || PC.state.playing || document.hidden) return;
        tipShown = true;
        tip.style.opacity = '1';
        tip.style.transform = 'translateX(0)';
        clearTimeout(tipTimer);
        tipTimer = setTimeout(() => {
          tip.style.opacity = '0';
          tip.style.transform = 'translateX(6px)';
        }, 10000);
      };
      const store = globalThis.chrome?.storage?.local;
      if (!store) { show(); return; }
      store.get('catOnboarded').then(({ catOnboarded }) => {
        // 后台打开的标签页先不展示，也不记成已看过；等它切到前台时再由 main.js 调用这里。
        if (catOnboarded || document.hidden || PC.state.playing) return;
        show();
        // 展示过一次就记住，即使气泡自动淡出也不反复打扰。
        if (tipShown) store.set({ catOnboarded: true }).catch(() => {});
      }).catch(() => {});
    },

    toast(text, duration = 1600) {
      toast.textContent = text;
      toast.style.opacity = '1';
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => (toast.style.opacity = '0'), duration);
    },

    sync() {
      const { playing, hidden } = PC.state;
      button.title = !playing
        ? '开始玩猫（Alt+Shift+C）'
        : hidden
          ? '猫已隐藏，点此唤回（Alt+Shift+H）'
          : '停止玩猫（Alt+Shift+C）';
      // 玩猫时尾巴缩下去，只留个尖
      button.style.transform = playing ? 'translateY(22px)' : 'translateY(9px)';
      button.style.opacity = playing ? '.24' : '.48';
      button.setAttribute('aria-label', button.title);
      if (playing) {
        tip.style.opacity = '0';
        tip.style.transform = 'translateX(6px)';
        clearTimeout(tipTimer);
      }
      if (hidden || !playing) hint.style.opacity = toast.style.opacity = '0';
    }
  };

  // ---------------- 键盘 ----------------
  function isTyping(t) {
    if (!t) return false;
    if (t.isContentEditable) return true;
    const tag = t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }
  // 只在猫实际显示且不在输入时接管游戏键；隐藏时仅 H 仍然可用，其他键还给网页。
  function shouldCaptureKey(e) {
    if (!PC.state.playing) return false;
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (e.isComposing || e.composedPath().some(isTyping)) return false;
    if (PC.state.hidden) return e.type === 'keydown' && e.code === 'KeyH';
    return true;
  }

  function onKeyDown(e) {
    if (PC.state.hidden) {
      // 隐藏时只认 H 键唤回
      if (e.code === 'KeyH' && !e.repeat && PC.setHidden) PC.setHidden(false);
      return;
    }
    for (const fn of keyHandlers) {
      if (fn(e)) return;
    }
    const keys = PC.state.keys;
    switch (e.code) {
      case 'KeyA':
      case 'ArrowLeft':
        keys.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        keys.right = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        keys.down = true;
        break;
      case 'KeyW':
      case 'ArrowUp':
      case 'Space':
        if (!e.repeat) PC.queueJump();
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
      case 'KeyK':
        if (!e.repeat) PC.queueDash();
        break;
      case 'KeyR':
        if (!e.repeat) PC.respawn();
        break;
      case 'KeyM':
        if (!e.repeat && PC.audio) PC.audio.toggle();
        break;
      case 'KeyG':
        if (!e.repeat) PC.state.showPlatforms = !PC.state.showPlatforms;
        break;
      case 'KeyH':
        if (!e.repeat && PC.setHidden) PC.setHidden(true);
        break;
      case 'Escape':
        if (PC.setPlaying) PC.setPlaying(false);
        break;
      default:
    }
  }

  function onKeyUp(e) {
    const keys = PC.state.keys;
    switch (e.code) {
      case 'KeyA':
      case 'ArrowLeft':
        keys.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        keys.right = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        keys.down = false;
        break;
      default:
    }
  }

  // keyguard.js 在 document_start 注册的捕获监听器负责 preventDefault +
  // stopImmediatePropagation；这样游戏按键不会同时暂停/快进/静音/全屏视频。
  // 若早期门卫因旧浏览器未注入，保留同样的捕获监听作为降级路径。
  const keyGuard = globalThis.__pixelCatKeyGuard;
  if (keyGuard) {
    keyGuard.shouldCapture = shouldCaptureKey;
    keyGuard.onDown = onKeyDown;
    keyGuard.onUp = onKeyUp;
  } else {
    window.addEventListener('keydown', (e) => { if (shouldCaptureKey(e)) { e.preventDefault(); e.stopImmediatePropagation(); onKeyDown(e); } }, true);
    window.addEventListener('keyup', (e) => { if (shouldCaptureKey(e)) { e.preventDefault(); e.stopImmediatePropagation(); onKeyUp(e); } }, true);
  }

  window.addEventListener('blur', () => {
    const keys = PC.state.keys;
    keys.left = keys.right = keys.down = false;
  });
})();
