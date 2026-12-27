/* 像素黑猫 · 功能注册表
 * 免费功能直接可用；付费功能（tier: 'pro'）需要 PC.license.isPro() 为真才会 setup。
 * 加新功能 = 在这里 register 一条，核心引擎不用改。
 */
(() => {
  const PC = window.PixelCat;

  const registry = {
    list: [],
    active: {},

    register(feature) {
      this.list.push(feature);
    },

    on(id) {
      return !!this.active[id];
    },

    setup(f) {
      if (this.active[f.id]) return;
      if (f.tier === 'pro' && !PC.license.isPro()) return;
      try {
        const off = f.setup ? f.setup(PC) : null;
        this.active[f.id] = { feature: f, off: [].concat(off || []).filter(Boolean) };
      } catch (err) {
        console.error('[PixelCat] 功能启动失败:', f.id, err);
      }
    },

    teardown(id) {
      const a = this.active[id];
      if (!a) return;
      a.off.forEach((fn) => {
        try {
          fn();
        } catch (err) {
          console.error('[PixelCat] 功能卸载失败:', id, err);
        }
      });
      delete this.active[id];
    },

    init() {
      this.list.forEach((f) => this.setup(f));
    },

    // 授权变化时重挂付费功能
    refresh() {
      this.list.forEach((f) => {
        if (f.tier !== 'pro') return;
        this.teardown(f.id);
        this.setup(f);
      });
    }
  };
  PC.features = registry;
  PC.on('license:change', () => registry.refresh());

  // ---------------- 免费功能 ----------------
  registry.register({ id: 'platforms:text', tier: 'free', name: '文字行当平台' });
  registry.register({ id: 'platforms:border', tier: 'free', name: '边框线当平台' });
  registry.register({ id: 'double-jump', tier: 'free', name: '二段跳' });
  registry.register({ id: 'dash', tier: 'free', name: '冲刺（Shift / K）' });
  registry.register({ id: 'dust', tier: 'free', name: '落地尘土' });

  // ---------------- 付费功能（示例，改成你的收费点） ----------------
  registry.register({
    id: 'rainbow-trail',
    tier: 'pro',
    name: '彩虹拖尾',
    setup() {
      const colors = ['#ff5d5d', '#ffb03b', '#ffe45c', '#5fe08a', '#5cc8ff', '#b58cff'];
      const LIFE = 0.6;
      let drop = 0;
      return [
        PC.on('tick', (dt) => {
          const { cat, trail } = PC.state;
          if (PC.reducedMotion && PC.reducedMotion()) {
            trail.length = 0;
            return;
          }
          const s = PC.sprites.size();
          // 颜色跟着每个拖尾粒子走，粒子过期后彩虹顺序也不会跳色。
          trail.push({ x: cat.x + s.w / 2, y: cat.y + s.h * 0.55, life: LIFE, color: colors[drop++ % colors.length] });
          for (const t of trail) t.life -= dt;
          PC.state.trail = trail.filter((t) => t.life > 0).slice(-80);
        }),
        PC.on('draw:behind', (ctx) => {
          const sx = window.scrollX;
          const sy = window.scrollY;
          PC.state.trail.forEach((t) => {
            ctx.globalAlpha = Math.max(0, t.life / LIFE);
            ctx.fillStyle = t.color;
            ctx.fillRect(Math.round(t.x - sx - 4), Math.round(t.y - sy - 4), 8, 8);
          });
          ctx.globalAlpha = 1;
        }),
        () => {
          PC.state.trail = [];
          drop = 0;
        }
      ];
    }
  });

  registry.register({
    id: 'skins',
    tier: 'pro',
    name: '更多皮肤（按 T 切换）',
    setup() {
  PC.sprites.define('orange', {
    body: '#e8833a', shade: '#b45c1f', rim: '#ffc88a', belly: '#fbe3c2', bellyShade: '#e6c39a',
    eye: '#7bd389', eyeShade: '#3da968', pupil: '#17171c', white: '#ffffff', nose: '#d9627a', earInner: '#ffb3a0',
    whisker: '#fff3e0', paw: '#fbe3c2', tailTip: '#fbe3c2', tuft: '#ffd4a2', muzzle: '#fbe3c2', outline: 'rgba(93,49,27,.92)'
  });
  PC.sprites.define('white', {
    body: '#f1f0f7', shade: '#b8b8d0', rim: '#ffffff', belly: '#ffffff', bellyShade: '#dcdce8',
    eye: '#54adff', eyeShade: '#2677d1', pupil: '#17171c', white: '#ffffff', nose: '#ff8fa3', earInner: '#ffb3c1',
    whisker: '#8e8ea0', paw: '#ffffff', tailTip: '#c7c7dd', tuft: '#d9d9ee', muzzle: null, outline: 'rgba(29,27,45,.92)'
  });
  PC.sprites.define('tuxedo', {
    body: '#1d1d2b', shade: '#0f0f18', rim: '#73739a', belly: '#f4f4f6', bellyShade: '#cfcfd8',
    eye: '#8be36b', eyeShade: '#45b65a', pupil: '#14141a', white: '#ffffff', nose: '#ff8fa3', earInner: '#b85c74',
    whisker: '#d8d8e2', paw: '#f4f4f6', tailTip: '#f4f4f6', tuft: '#f4f4f6', muzzle: '#f4f4f6', outline: 'rgba(255,244,226,.94)'
  });
      if(globalThis.chrome?.storage?.local)chrome.storage.local.get('preferredCat').then(({preferredCat})=>{if(PC.license.isPro() && ['black','white','orange','tuxedo'].includes(preferredCat))PC.sprites.use(preferredCat)});
      const order = [
        ['black', '黑猫'],
        ['orange', '橘猫'],
        ['white', '白猫'],
        ['tuxedo', '奶牛猫']
      ];
      return [
        PC.ui.onKey((e) => {
          if (e.code !== 'KeyT' || e.repeat) return false;
          const i = order.findIndex((o) => o[0] === PC.sprites.name());
          const next = order[(i + 1) % order.length];
          PC.sprites.use(next[0]);
          PC.ui.toast('皮肤：' + next[1]);
          return true;
        }),
        () => PC.sprites.use('black')
      ];
    }
  });
})();
