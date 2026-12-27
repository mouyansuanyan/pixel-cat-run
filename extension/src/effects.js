/* 像素黑猫 · 特效
 * 落地尘土、起跳尘土、二段跳星星、残影、奔跑速度线。
 * 全部挂在事件总线上，核心引擎只负责发事件。
 */
(() => {
  const PC = window.PixelCat;
  const parts = [];
  const ghosts = [];
  const lines = [];
  let ghostAt = 0;
  let lineAt = 0;
  const calm = () => !!(PC.reducedMotion && PC.reducedMotion());

  function dust(x, y, n, power) {
    if (calm()) return;
    for (let i = 0; i < n; i++) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      parts.push({
        kind: 'dust',
        x: x + (Math.random() - 0.5) * 24,
        y: y - 2 - Math.random() * 4,
        vx: dir * (20 + Math.random() * 95) * power,
        vy: -(8 + Math.random() * 55) * power,
        size: 3 + Math.random() * 3,
        life: 0.28 + Math.random() * 0.25,
        max: 0.53
      });
    }
  }

  function sparkle(x, y, n) {
    if (calm()) return;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + Math.random() * 0.6;
      parts.push({
        kind: 'spark',
        x: x + Math.cos(a) * 8,
        y: y + Math.sin(a) * 8,
        vx: Math.cos(a) * 110,
        vy: Math.sin(a) * 110,
        life: 0.32 + Math.random() * 0.18,
        max: 0.5
      });
    }
  }

  // 冲刺起步：一圈后掠的速度线 + 几点火星
  function dashBurst(x, y, dir) {
    if (calm()) return;
    for (let i = 0; i < 9; i++) {
      lines.push({
        x: x - dir * (4 + Math.random() * 10),
        y: y + (Math.random() - 0.5) * 40,
        len: 16 + Math.random() * 26,
        dir,
        life: 0.2 + Math.random() * 0.12,
        max: 0.32,
        fat: Math.random() < 0.35
      });
    }
    for (let i = 0; i < 6; i++) {
      parts.push({
        kind: 'spark',
        x: x - dir * 6,
        y: y + (Math.random() - 0.5) * 30,
        vx: -dir * (90 + Math.random() * 160),
        vy: (Math.random() - 0.5) * 90,
        life: 0.24 + Math.random() * 0.16,
        max: 0.4
      });
    }
  }

  PC.fx = {
    dust,
    sparkle,
    dashBurst,
    clear() {
      parts.length = 0;
      ghosts.length = 0;
      lines.length = 0;
    }
  };

  PC.on('fx:land', (e) => dust(e.x, e.y, 5 + Math.round((e.power || 0) * 7), 0.8 + (e.power || 0) * 0.8));
  PC.on('fx:jump', (e) => {
    dust(e.x, e.y, e.double ? 3 : 5, 0.8);
    if (e.double) sparkle(e.x, e.y - 18, 6);
  });
  PC.on('fx:step', (e) => dust(e.x, e.y, 2, 0.55));
  PC.on('fx:dash', (e) => {
    dashBurst(e.x, e.y, e.dir);
    if (!e.air) dust(e.x, e.y + 14, 4, 1.1);
  });

  // 冲刺残影：把当前帧染成纯色剪影
  function tint(img, color) {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = color;
    x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  const DASH_TINTS = ['#7fd8ff', '#b9a4ff', '#ffffff'];
  let dashGhostAt = 0;

  PC.on('cat:render', (e) => {
    if (calm()) return;
    const now = performance.now();
    const air = e.air;
    if (e.dash) {
      if (now - dashGhostAt > 22) {
        dashGhostAt = now;
        const color = DASH_TINTS[ghosts.length % DASH_TINTS.length];
        ghosts.push({ img: tint(e.img, color), x: e.dx, y: e.dy, life: 0.34, max: 0.34, alpha: 0.5 });
        if (ghosts.length > 14) ghosts.shift();
      }
      if (now - lineAt > 26) {
        lineAt = now;
        lines.push({
          x: e.facing > 0 ? e.dx - 6 : e.dx + e.w + 6,
          y: e.dy + e.h * (0.12 + Math.random() * 0.76),
          len: 22 + Math.random() * 30,
          dir: e.facing,
          life: 0.2,
          max: 0.2,
          fat: Math.random() < 0.4
        });
      }
      return;
    }
    if (air || e.speed > 150) {
      if (now - ghostAt > (air ? 55 : 95)) {
        ghostAt = now;
        ghosts.push({ img: e.img, x: e.dx, y: e.dy, life: 0.26, max: 0.26 });
        if (ghosts.length > 6) ghosts.shift();
      }
    }
    if (!air && e.speed > 150 && now - lineAt > 80) {
      lineAt = now;
      lines.push({
        x: e.facing > 0 ? e.dx - 8 : e.dx + e.w + 8,
        y: e.dy + e.h * (0.2 + Math.random() * 0.6),
        len: 10 + Math.random() * 14,
        dir: e.facing,
        life: 0.18,
        max: 0.18
      });
    }
  });

  PC.on('tick', (dt) => {
    if (calm()) {
      // 「减少动态效果」开启时，只保留游戏必需的猫移动，关闭拖影、速度线、粒子。
      parts.length = ghosts.length = lines.length = 0;
      return;
    }
    for (const p of parts) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'dust') {
        p.vy += 120 * dt;
        p.vx *= 1 - 2.5 * dt;
      } else {
        p.vx *= 1 - 4 * dt;
        p.vy *= 1 - 4 * dt;
      }
      p.life -= dt;
    }
    for (const g of ghosts) g.life -= dt;
    for (const l of lines) l.life -= dt;
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0) parts.splice(i, 1);
    for (let i = ghosts.length - 1; i >= 0; i--) if (ghosts[i].life <= 0) ghosts.splice(i, 1);
    for (let i = lines.length - 1; i >= 0; i--) if (lines[i].life <= 0) lines.splice(i, 1);
  });

  PC.on('draw:behind', (ctx) => {
    if (calm()) return;
    const sx = window.scrollX;
    const sy = window.scrollY;
    for (const g of ghosts) {
      ctx.globalAlpha = (g.alpha || 0.24) * (g.life / g.max);
      ctx.drawImage(g.img, Math.round(g.x - sx), Math.round(g.y - sy));
    }
    ctx.globalAlpha = 1;
  });

  PC.on('draw:front', (ctx) => {
    if (calm()) return;
    const sx = window.scrollX;
    const sy = window.scrollY;
    for (const l of lines) {
      ctx.globalAlpha = 0.75 * (l.life / l.max);
      ctx.fillStyle = l.fat === undefined ? '#ffffff' : l.fat ? '#947aff' : '#48c4fa';
      const x = Math.round(l.x - sx);
      ctx.fillRect(l.dir > 0 ? x - l.len : x, Math.round(l.y - sy), l.len, l.fat ? 3 : 2);
    }
    for (const p of parts) {
      const k = Math.max(0, p.life / p.max);
      const px = Math.round(p.x - sx);
      const py = Math.round(p.y - sy);
      if (p.kind === 'dust') {
        const size = Math.max(1, Math.round(p.size * k));
        ctx.globalAlpha = 0.3 * k + 0.1;
        ctx.fillStyle = '#15151a';
        ctx.fillRect(px - 1, py - 1, size + 2, size + 2);
        ctx.globalAlpha = 0.85 * k + 0.1;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px, py, size, size);
      } else {
        const arm = p.life > p.max * 0.5 ? 3 : 2;
        ctx.globalAlpha = Math.min(1, k * 1.8);
        ctx.fillStyle = '#ffd84d';
        ctx.fillRect(px - arm, py, arm * 2 + 1, 1);
        ctx.fillRect(px, py - arm, 1, arm * 2 + 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px - 1, py - 1, 3, 3);
      }
    }
    ctx.globalAlpha = 1;
  });
})();
