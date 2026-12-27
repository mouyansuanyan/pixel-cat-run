/* 像素黑猫 · 核心引擎
 * 只负责：配置、事件总线、状态、平台扫描、物理、渲染调度。
 * 不含美术和特效，美术在 sprite.js，特效在 effects.js，业务功能在 features.js。
 */
(() => {
  const PC = (window.PixelCat = window.PixelCat || {});

  PC.config = {
    scale: 2,          // 像素放大倍数（想改猫的大小改这里）
    gravity: 1900,     // px/s²
    speed: 270,        // px/s
    jump: 660,         // 一段跳初速度
    doubleJump: 560,   // 二段跳初速度
    dashSpeed: 940,    // 冲刺速度
    dashTime: 0.15,    // 冲刺持续时间
    dashCooldown: 0.45,// 冲刺冷却
    halfWidth: 11,     // 碰撞半宽
    walkRate: 11,      // 步频（弧度/秒）
    maxPlatforms: 4000
  };

  // ---------- 极简事件总线 ----------
  const handlers = {};
  PC.on = (ev, fn) => {
    (handlers[ev] = handlers[ev] || []).push(fn);
    return () => {
      handlers[ev] = (handlers[ev] || []).filter((f) => f !== fn);
    };
  };
  PC.emit = (ev, data) => {
    (handlers[ev] || []).forEach((fn) => {
      try {
        fn(data);
      } catch (err) {
        console.error('[PixelCat]', ev, err);
      }
    });
  };

  // ---------- 全局状态 ----------
  PC.state = {
    playing: false,      // 是否处于「玩猫模式」
    hidden: false,       // 猫是否被临时隐藏
    showPlatforms: false,
    platforms: [],
    keys: { left: false, right: false, down: false },
    cat: {
      x: 0, y: 0, vx: 0, vy: 0, onGround: false, jumps: 0, facing: 1, anim: 0, drop: 0, coyote: 0,
      dash: 0, dashCd: 0, dashDir: 1, airDash: 0, support: null
    },
    trail: []
  };
  let jumpBuffer = 0;
  let dashBuffer = 0;
  let scanTimer = 0;
  let scanCost = 0;
  let steadyScans = 0;
  const watchedFrameDocs = new WeakSet();

  const feetOffset = () => {
    const s = PC.sprites.size();
    return s.h - s.foot;
  };

  PC.queueJump = () => {
    jumpBuffer = 0.13;
  };

  PC.queueDash = () => {
    dashBuffer = 0.12;
  };

  PC.respawn = () => {
    const { cat, platforms } = PC.state;
    const sx = window.scrollX;
    const sy = window.scrollY;
    const size = PC.sprites.size();
    let best = null;
    let bestScore = Infinity;
    for (const p of platforms) {
      if (p.floor) continue;
      if (p.y < sy + 20 || p.y > sy + innerHeight - 10) continue;
      if (p.x2 - p.x1 < 40) continue;
      const score =
        Math.abs((p.x1 + p.x2) / 2 - (sx + innerWidth / 2)) + Math.abs(p.y - (sy + innerHeight * 0.55));
      if (score < bestScore) {
        bestScore = score;
        best = p;
      }
    }
    if (best) {
      cat.x = (best.x1 + best.x2) / 2 - size.w / 2;
      cat.y = best.y - feetOffset();
    } else {
      cat.x = sx + innerWidth / 2 - size.w / 2;
      cat.y = sy + innerHeight * 0.3;
    }
    cat.vx = cat.vy = 0;
    cat.onGround = false;
    cat.jumps = 0;
    cat.anim = 0;
    cat.dash = 0;
    cat.dashCd = cat.airDash = cat.drop = cat.coyote = 0;
    cat.support = null;
    jumpBuffer = dashBuffer = 0;
    PC.fx?.clear();
    PC.state.trail.length = 0;
  };

  // ---------- 平台扫描 ----------
  // 除了文字行和边框，还识别同源 iframe、开放 Shadow DOM、图片/视频/画布，以及
  // 有可见背景色、渐变或阴影的按钮、卡片和图标盒子。猫不必只踩在带 border 的盒子上。
  function docSize() {
    const de = document.documentElement;
    const b = document.body;
    return {
      w: Math.max(de.scrollWidth, b ? b.scrollWidth : 0, innerWidth),
      h: Math.max(de.scrollHeight, b ? b.scrollHeight : 0, innerHeight)
    };
  }

  function borderVisible(cs, side) {
    const w = parseFloat(cs['border' + side + 'Width']) || 0;
    if (w <= 0) return false;
    const st = cs['border' + side + 'Style'];
    if (st === 'none' || st === 'hidden') return false;
    const col = cs['border' + side + 'Color'];
    return !/transparent/.test(col) && !/rgba\(0, 0, 0, 0\)/.test(col);
  }

  PC.scan = () => {
    const t0 = performance.now();
    const out = [];
    const body = document.body;
    if (!body) return;
    // 字幕 / 弹幕是逐帧移动的文字：先让媒体识别模块接管它们，普通 DOM 扫描不再记录它们的旧位置。
    if (PC.media) PC.media.prepareScan();
    const { cat } = PC.state;
    const host = PC.ui && PC.ui.host;
    const sx = window.scrollX;
    const sy = window.scrollY;
    const minY = Math.min(sy, cat.y) - 1400;
    const maxY = Math.max(sy + innerHeight, cat.y) + 1400;
    const seen = new Set();
    const push = (x1, x2, y) => {
      if (x2 - x1 < 8) return;
      const key = Math.round(y) + '|' + Math.round(x1) + '|' + Math.round(x2);
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ x1, x2, y });
    };

    const styleCache = new Map();
    const styleOf = (el) => {
      let cs = styleCache.get(el);
      if (!cs) {
        cs = (el.ownerDocument.defaultView || window).getComputedStyle(el);
        styleCache.set(el, cs);
      }
      return cs;
    };
    const hiddenStyle = (cs) => cs.display === 'none' || cs.visibility === 'hidden' ||
      cs.visibility === 'collapse' || cs.contentVisibility === 'hidden' || parseFloat(cs.opacity) < 0.01;
    // opacity 不会像 visibility 那样继承；沿普通父链与开放影子宿主向上检查，避免把整块透明内容当成平台。
    const invisible = (el) => {
      for (let cur = el; cur;) {
        if (hiddenStyle(styleOf(cur))) return true;
        if (cur.parentElement) cur = cur.parentElement;
        else {
          const root = cur.getRootNode && cur.getRootNode();
          cur = root && root.host ? root.host : null;
        }
      }
      return false;
    };
    const paintsBox = (cs) => {
      const bg = cs.backgroundColor || '';
      // 兼容 rgb(...) / rgba(...) 以及新版 color(...) / color(srgb ... / alpha) 计算值。
      const alpha = bg.match(/^rgba\([^)]*,\s*([\d.]+)\s*\)$/i) || bg.match(/\/\s*([\d.]+)\s*\)$/);
      const painted = bg !== '' && bg !== 'transparent' && (!alpha || parseFloat(alpha[1]) >= 0.02);
      return painted || (cs.backgroundImage && cs.backgroundImage !== 'none') ||
        (cs.boxShadow && cs.boxShadow !== 'none');
    };
    const MEDIA = new Set(['IMG', 'VIDEO', 'CANVAS', 'SVG', 'IFRAME', 'FRAME', 'EMBED', 'OBJECT']);
    const watchFrame = (doc) => {
      if (watchedFrameDocs.has(doc)) return;
      watchedFrameDocs.add(doc);
      const changed = () => { if (PC.state.playing) PC.scheduleScan(350); };
      doc.addEventListener('scroll', changed, { capture: true, passive: true });
      doc.addEventListener('transitionend', changed, { capture: true, passive: true });
      doc.addEventListener('animationend', changed, { capture: true, passive: true });
      try {
        const MO = doc.defaultView.MutationObserver;
        new MO(changed).observe(doc.documentElement, {
          subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class', 'hidden']
        });
      } catch { /* 已卸载或不可观察的 iframe，忽略即可 */ }
    };

    // 从 body 开始收集开放 shadowRoot 与同源 iframe 的文档。closed shadowRoot / 跨域文档受浏览器安全模型限制。
    // 更高的元素预算覆盖长网页靠后的内容和大型单页应用；平台仍只保留视口附近上下 1400px 的条目。
    const roots = [{ node: body, ox: 0, oy: 0, doc: document }];
    const seenDocs = new WeakSet([document]);
    let elementBudget = 30000;
    const textOn = PC.features.on('platforms:text');
    const borderOn = PC.features.on('platforms:border');
    for (let ri = 0; ri < roots.length && out.length < PC.config.maxPlatforms; ri++) {
      const { node: root, ox, oy, doc } = roots[ri];
      const range = doc.createRange();

      // 1) 文字：每一行文字的顶边（Range 直接对影子树里的文字节点取布局矩形）
      if (textOn) {
        const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
          acceptNode(n) {
            const p = n.parentElement;
            if (!p || (host && host.contains(p)) || (PC.media && PC.media.isManaged(p))) return NodeFilter.FILTER_REJECT;
            const tag = p.tagName;
            if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TITLE') {
              return NodeFilter.FILTER_REJECT;
            }
            return n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
          }
        });
        let node;
        while ((node = walker.nextNode()) && out.length < PC.config.maxPlatforms) {
          if (invisible(node.parentElement)) continue;
          range.selectNodeContents(node);
          const rects = range.getClientRects();
          for (let i = 0; i < rects.length; i++) {
            const r = rects[i];
            if (r.width < 8 || r.height < 5) continue;
            const top = oy + r.top, bottom = oy + r.bottom;
            if (bottom + sy < minY || top + sy > maxY) continue;
            push(ox + r.left + sx, ox + r.right + sx, top + sy);
          }
        }
      }

      // 2) 边框 / 有可见涂装的盒子 / 媒体与嵌入式盒子；同时继续发现影子根和同源 iframe。
      // ShadowRoot 没有 getElementsByTagName，用 querySelectorAll 统一遍历普通节点和影子树。
      const els = root.querySelectorAll('*');
      const limit = Math.min(els.length, elementBudget);
      elementBudget -= limit;
      for (let i = 0; i < limit; i++) {
        const el = els[i];
        if (el.shadowRoot && roots.length < 256) roots.push({ node: el.shadowRoot, ox, oy, doc });
        if (host && host.contains(el)) continue;
        if (PC.media && PC.media.isManaged(el)) continue;
        const tag = (el.tagName || el.localName || '').toUpperCase();
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'BR') continue;
        const r = el.getBoundingClientRect();
        if (tag === 'IFRAME' || tag === 'FRAME') {
          try {
            const cd = el.contentDocument;
            if (cd && cd.body && !seenDocs.has(cd)) {
              seenDocs.add(cd);
              roots.push({ node: cd.body, ox: ox + r.left + el.clientLeft, oy: oy + r.top + el.clientTop, doc: cd });
              watchFrame(cd);
            }
          } catch { /* 跨域 iframe 内部不可读；它自身仍会作为媒体盒子识别 */ }
        }
        if (!borderOn || out.length >= PC.config.maxPlatforms) continue;
        if (r.width < 8 || r.height < 1) continue;
        const top = oy + r.top, bottom = oy + r.bottom;
        if (bottom + sy < minY || top + sy > maxY) continue;
        const cs = styleOf(el);
        if (invisible(el)) continue;
        const px1 = ox + r.left + sx, px2 = ox + r.right + sx, py1 = top + sy, py2 = bottom + sy;
        if (tag === 'HR') {
          push(px1, px2, py1);
          continue;
        }
        if (borderVisible(cs, 'Top')) push(px1, px2, py1);
        if (borderVisible(cs, 'Bottom')) push(px1, px2, py2);
        // 无边框但肉眼可见的按钮、卡片、彩色标签、图标盒子和图片/媒体，也给出上下沿平台。
        if (MEDIA.has(tag) || paintsBox(cs)) {
          push(px1, px2, py1);
          push(px1, px2, py2);
        }
      }
      if (elementBudget <= 0) break;
    }

    // 3) 文档底部兜底
    const d = docSize();
    out.push({ x1: 0, x2: d.w, y: d.h, floor: true });

    // 和上一次的平台几何比较：页面完全静止时逐步降频，有位移/增删时立刻恢复灵敏。
    // 动态字幕/弹幕不在退避比较里；它们的运动由 PC.media 每帧负责。
    const prev = PC.state.platforms.filter((p) => !p.dynamic);
    let same = prev.length === out.length;
    if (same) {
      for (let i = 0; i < out.length; i++) {
        const a = prev[i];
        const b = out[i];
        if (Math.round(a.x1) !== Math.round(b.x1) || Math.round(a.x2) !== Math.round(b.x2) ||
            Math.round(a.y) !== Math.round(b.y) || !!a.floor !== !!b.floor) {
          same = false;
          break;
        }
      }
    }

    PC.state.platforms = out;
    if (PC.media) PC.media.sync(performance.now());
    PC.emit('scanned', PC.state.platforms);
    scanCost = performance.now() - t0;
    return same;
  };

  // 每轮间隔：轻页面 0.8→1.6→3.2→4s；扫描较重的页面从 1.5s 或 3s 起步，上限更高。
  function nextScanDelay() {
    const base = scanCost > 60 ? 3000 : scanCost > 30 ? 1500 : 800;
    const cap = scanCost > 60 ? 10000 : scanCost > 30 ? 6000 : 4000;
    return Math.min(cap, Math.round(base * Math.pow(2, Math.min(steadyScans, 4))));
  }

  function scheduleNextScan(delay) {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => {
      scanTimer = 0;
      // 后台标签页不扫描。回到前台后由 main.js 的 visibilitychange 恢复。
      if (!PC.state.playing || PC.state.hidden || document.hidden) return;
      const same = PC.scan();
      steadyScans = same === false ? 0 : steadyScans + 1;
      scheduleNextScan(nextScanDelay());
    }, delay);
  }

  // 手动触发的重扫（刚开猫、滚动、窗口改变、DOM 变化）：重置退避，尽快响应。
  PC.scheduleScan = (delay) => {
    if (!PC.state.playing || PC.state.hidden || document.hidden) return;
    steadyScans = 0;
    scheduleNextScan(delay);
  };

  PC.pauseScan = () => {
    clearTimeout(scanTimer);
    scanTimer = 0;
  };

  // ---------- 物理 ----------
  PC.step = (dt) => {
    const { cat, keys, platforms } = PC.state;
    const cfg = PC.config;
    const size = PC.sprites.size();
    const foot = feetOffset();
    const d = docSize();
    const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (dir && cat.dash <= 0) cat.facing = dir;
    let cx = cat.x + size.w / 2;

    // ---------- 会动的字幕 / 弹幕：刷新几何，并让站在上面的猫被同一块平台带着走 ----------
    if (PC.media) {
      PC.media.sync(performance.now());
      if (cat.onGround && cat.support) {
        const support = platforms.find((p) => p.dynamic && p.id === cat.support);
        if (!support || cx + cfg.halfWidth < support.x1 || cx - cfg.halfWidth > support.x2) {
          // 字幕换句、弹幕飞出屏幕或被站点隐藏：脚下的路消失，猫自然落下。
          cat.onGround = false;
          cat.support = null;
        } else {
          if (support.dx) cat.x = Math.max(0, Math.min(d.w - size.w, cat.x + support.dx));
          if (support.dy) cat.y += support.dy;
          cx = cat.x + size.w / 2;
        }
      }
    }

    // ---------- 冲刺 ----------
    cat.dashCd -= dt;
    if (dashBuffer > 0 && cat.dashCd <= 0 && cat.dash <= 0 && PC.features.on('dash')) {
      if (cat.onGround || cat.airDash < 1) {
        dashBuffer = 0;
        cat.dash = cfg.dashTime;
        cat.dashCd = cfg.dashCooldown;
        cat.dashDir = dir || cat.facing;
        cat.facing = cat.dashDir;
        cat.vy = 0;
        if (!cat.onGround) cat.airDash++;
        PC.emit('fx:dash', { x: cx, y: cat.y + foot - size.h * 0.5, dir: cat.dashDir, air: !cat.onGround });
      }
    }
    dashBuffer -= dt;

    const dashing = cat.dash > 0;
    if (dashing) {
      const span = Math.min(dt, cat.dash);
      const k = (cat.dash - span / 2) / cfg.dashTime;
      cat.dash = Math.max(0, cat.dash - dt);
      const rate = dt > 0 ? span / dt : 1;
      cat.vx = cat.dashDir * cfg.dashSpeed * (0.45 + 0.55 * k) * rate + dir * cfg.speed * (1 - rate);
      cat.vy = 0;
    } else {
      cat.vx = dir * cfg.speed;
    }

    const maxJumps = PC.features.on('double-jump') ? 2 : 1;
    if (jumpBuffer > 0) {
      if (cat.onGround || cat.coyote > 0) {
        cat.dash = 0;
        cat.vy = -cfg.jump;
        cat.onGround = false;
        cat.coyote = 0;
        cat.jumps = 1;
        jumpBuffer = 0;
        PC.emit('fx:jump', { x: cx, y: cat.y + foot, double: false });
      } else if (cat.jumps < maxJumps) {
        cat.dash = 0;
        cat.vy = -cfg.doubleJump;
        cat.jumps = maxJumps;
        jumpBuffer = 0;
        PC.emit('fx:jump', { x: cx, y: cat.y + foot, double: true });
      }
    }
    jumpBuffer -= dt;

    if (keys.down && cat.onGround && cat.dash <= 0) {
      cat.drop = 0.22;
      cat.onGround = false;
      cat.support = null;
      cat.y += 3;
    }
    cat.drop -= dt;

    if (cat.dash <= 0) cat.vy = Math.min(cat.vy + cfg.gravity * dt, 1500);
    const prevFeet = cat.y + foot;
    cat.x = Math.max(0, Math.min(d.w - size.w, cat.x + cat.vx * dt));
    cx = cat.x + size.w / 2;
    cat.y += cat.vy * dt;
    const feet = cat.y + foot;

    let landed = false;
    let landedOn = null;
    if (cat.vy >= 0) {
      let best = null;
      for (const p of platforms) {
        if (p.y < prevFeet - 3 || p.y > feet) continue;
        if (cat.drop > 0 && !p.floor) continue;
        if (cx + cfg.halfWidth < p.x1 || cx - cfg.halfWidth > p.x2) continue;
        if (!best || p.y < best.y) best = p;
      }
      if (best) {
        const impact = cat.vy;
        cat.y = best.y - foot;
        cat.vy = 0;
        landed = true;
        landedOn = best;
        if (impact > 240) {
          PC.emit('fx:land', { x: cx, y: best.y, speed: impact, power: Math.min(1, impact / 1300) });
        }
      }
    }
    if (landed) {
      cat.onGround = true;
      cat.support = landedOn && landedOn.dynamic ? landedOn.id : null;
      cat.jumps = 0;
      cat.airDash = 0;
      cat.coyote = 0.09;
    } else {
      cat.onGround = false;
      cat.support = null;
      cat.coyote -= dt;
    }

    if (cat.y > d.h + 300) PC.respawn();

    // 步频 + 脚步事件
    if (cat.dash > 0) {
      cat.anim = 0;
    } else if (dir && cat.onGround) {
      const before = Math.floor(cat.anim / Math.PI);
      cat.anim += dt * cfg.walkRate;
      if (Math.floor(cat.anim / Math.PI) !== before) {
        PC.emit('fx:step', { x: cx, y: cat.y + foot });
      }
    } else {
      cat.anim = 0;
    }

    PC.emit('tick', dt);
  };

  // ---------- 渲染调度 ----------
  PC.draw = (ctx) => {
    const st = PC.state;
    const cat = st.cat;
    const sx = window.scrollX;
    const sy = window.scrollY;
    ctx.clearRect(0, 0, innerWidth, innerHeight);

    if (st.showPlatforms) {
      ctx.fillStyle = 'rgba(255,90,120,.55)';
      for (const p of st.platforms) {
        const y = p.y - sy;
        if (y < -4 || y > innerHeight + 4) continue;
        ctx.fillRect(p.x1 - sx, y - 1, p.x2 - p.x1, 2);
      }
    }

    PC.emit('draw:behind', ctx);

    const img = PC.sprites.render(PC.sprites.pose(cat, performance.now() / 1000));
    const px = Math.round(cat.x - sx);
    const py = Math.round(cat.y - sy);
    if (cat.onGround) {
      // 只有落地时才有的一小片软阴影，让猫和文字台阶有真实的接触感。
      ctx.save();
      ctx.globalAlpha = 0.11;
      ctx.fillStyle = '#191428';
      ctx.beginPath();
      ctx.ellipse(px + img.width / 2, py + img.height - PC.sprites.size().foot + 1, img.width * 0.28, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (cat.facing < 0) {
      // 朝左时水平翻转同一张像素画，而不是永远正面站桩。
      ctx.save();
      ctx.translate(px + img.width, py);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    } else {
      ctx.drawImage(img, px, py);
    }

    PC.emit('cat:render', {
      img,
      dx: cat.x,
      dy: cat.y,
      w: img.width,
      h: img.height,
      air: !cat.onGround,
      speed: Math.abs(cat.vx) + Math.abs(cat.vy) * 0.5,
      facing: cat.facing,
      dash: cat.dash > 0
    });
    PC.emit('draw:front', ctx);
  };
})();
