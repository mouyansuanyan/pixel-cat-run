/* 像素黑猫 · 轻量音效
 * 纯 Web Audio 合成，不加载任何素材，不收集或发送数据。
 * 默认关闭；用户可在护照设置或游戏中按 M 打开，开关保存在本机。
 */
(() => {
  const PC = window.PixelCat;
  const KEY = 'soundEnabled';
  const store = globalThis.chrome?.storage?.local;
  let enabled = false;
  let ctx = null;
  let master = null;
  let lastStep = 0;

  function ensure() {
    if (!enabled) return null;
    try {
      if (!ctx) {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) return null;
        ctx = new AudioCtor();
        master = ctx.createGain();
        master.gain.value = 0.16;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    } catch {
      return null;
    }
  }

  // 一两个短音符的方块波，带一点下滑/上扬，听感像旧掌机。
  function tone(freq, duration, options = {}) {
    const audio = ensure();
    if (!audio) return;
    try {
      const t = audio.currentTime + (options.delay || 0);
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = options.type || 'square';
      osc.frequency.setValueAtTime(freq, t);
      if (options.to) osc.frequency.exponentialRampToValueAtTime(options.to, t + duration);
      const volume = options.volume || 0.22;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(volume, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    } catch {
      // 浏览器不支持/音频设备被占用时，游戏照常运行。
    }
  }

  function play(kind) {
    if (!enabled) return;
    switch (kind) {
      case 'jump':
        tone(410, 0.09, { to: 690, volume: 0.25 });
        break;
      case 'doubleJump':
        tone(570, 0.07, { to: 920, volume: 0.22 });
        tone(920, 0.08, { to: 1180, volume: 0.12, delay: 0.055 });
        break;
      case 'land':
        tone(150, 0.07, { to: 85, type: 'triangle', volume: 0.32 });
        break;
      case 'dash':
        tone(240, 0.13, { to: 880, type: 'sawtooth', volume: 0.16 });
        break;
      case 'step': {
        const now = performance.now();
        if (now - lastStep < 70) return;
        lastStep = now;
        tone(180 + Math.random() * 30, 0.025, { type: 'triangle', volume: 0.07 });
        break;
      }
      case 'eat':
        tone(680, 0.07, { to: 1020, volume: 0.25 });
        tone(1020, 0.1, { to: 1360, volume: 0.18, delay: 0.06 });
        break;
      case 'combo':
        tone(900, 0.075, { to: 1200, volume: 0.2 });
        tone(1200, 0.09, { to: 1580, volume: 0.16, delay: 0.065 });
        break;
      case 'win':
        [660, 880, 1100, 1320].forEach((f, i) => tone(f, 0.12, { volume: 0.19, delay: i * 0.075 }));
        break;
      default:
    }
  }

  PC.on('fx:jump', (e) => play(e.double ? 'doubleJump' : 'jump'));
  PC.on('fx:land', (e) => {
    if ((e.power || 0) > 0.08) play('land');
  });
  PC.on('fx:dash', () => play('dash'));
  PC.on('fx:step', () => play('step'));

  PC.audio = {
    isEnabled: () => enabled,
    play,
    async setEnabled(value, quiet) {
      enabled = !!value;
      if (!enabled && ctx) {
        try { ctx.close(); } catch {}
        ctx = null;
        master = null;
      }
      try { if (store) await store.set({ [KEY]: enabled }); } catch {}
      if (!quiet && PC.ui?.toast) PC.ui.toast(enabled ? '音效已开启 · 再按 M 可关闭' : '音效已关闭');
      return enabled;
    },
    toggle() {
      return this.setEnabled(!enabled);
    }
  };

  if (store) {
    store.get({ [KEY]: false }).then((r) => { enabled = !!r[KEY]; }).catch(() => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[KEY]) return;
      enabled = !!changes[KEY].newValue;
      if (!enabled && ctx) {
        try { ctx.close(); } catch {}
        ctx = null;
        master = null;
      }
    });
  }
})();
