/* 像素黑猫 · 视频字幕 / 弹幕落脚点
 *
 * 网页里能读到的动态文字，不只是静态排版：播放器的字幕层和弹幕层也会成为平台。
 *  - DOM 字幕 / 弹幕：逐帧读取可见文字的布局矩形，猫可以跟着横向飞过的弹幕一起移动。
 *  - HTML5 <video> 的原生 TextTrack / WebVTT 字幕：读取当前显示中的 cue，按播放器位置估算落脚线。
 *  - 烧录在视频像素里的硬字幕、Canvas / WebGL 自绘且不暴露 DOM 的弹幕无法读取，不使用截屏或 OCR。
 *
 * 普通网页没有播放器时，每轮发现只查询少量选择器并立即返回，不改变原来的扫描节流策略。
 */
(() => {
  const PC = window.PixelCat;
  if (!PC) return;

  const KNOWN = [
    '.ytp-caption-segment', '[class*="caption-window" i]', '[class*="caption-visual" i]',
    '[class*="subtitle" i]', '[class*="caption" i]', '[class*="danmu" i]', '[class*="danmaku" i]',
    '.bili-dm', '.b-dm', '[class*="barrage" i]', '[class*="bullet-chat" i]', '[class*="bullet-screen" i]',
    '[class*="niconico-comment" i]', '[data-danmaku]', '[data-danmu]'
  ].join(',');
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TITLE', 'TEMPLATE', 'VIDEO', 'AUDIO', 'SOURCE', 'TRACK', 'OPTION', 'OPTGROUP', 'SELECT', 'TEXTAREA', 'INPUT', 'BR']);
  const candidates = new Map(); // Element -> { id, kind }
  const managed = new Map();     // Element -> 引用计数；避免通用扫描把动态层的旧快照留成幽灵平台
  const pooled = new Map();      // id -> 平台对象（对象复用，供物理层携带）
  let serial = 0, lastDiscover = -1e9, discoveredOnce = false;

  const nowMs = () => performance.now();
  const keep = (el) => {
    if ((managed.get(el) || 0) === 0) managed.set(el, 1); else managed.set(el, managed.get(el) + 1);
  };
  const drop = (el) => {
    const n = (managed.get(el) || 0) - 1;
    if (n > 0) managed.set(el, n); else managed.delete(el);
  };
  const isManaged = (el) => !!(el && managed.has(el));

  function directText(el) {
    let text = '';
    for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) text += n.nodeValue;
    return text.replace(/\s+/g, ' ').trim();
  }

  function style(el) {
    const win = el.ownerDocument && el.ownerDocument.defaultView;
    return win ? win.getComputedStyle(el) : null;
  }

  function visible(el) {
    const cs = style(el);
    if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || parseFloat(cs.opacity) < 0.05) return false;
    if (typeof el.checkVisibility === 'function') {
      try {
        if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
      } catch { /* 老版 Chromium 没有新参数，退回上面的计算样式检查。 */ }
    }
    return true;
  }

  function overlay(el, container) {
    for (let cur = el, depth = 0; cur && cur !== container && depth < 9; cur = cur.parentElement, depth++) {
      const cs = style(cur);
      if (!cs) break;
      if (/^(absolute|fixed|sticky)$/.test(cs.position)) return true;
      // CSS 动画 / 位移动画通常走 transform 或独立 translate 属性。
      if ((cs.transform && cs.transform !== 'none') || (cs.animationName && cs.animationName !== 'none')) return true;
    }
    return false;
  }

  function kindOf(el) {
    const sig = [el.id || '', typeof el.className === 'string' ? el.className : '', el.getAttribute('data-kind') || ''].join(' ').toLowerCase();
    if (/danmu|danmaku|bili-dm|b-dm|barrage|bullet-chat|bullet-screen|niconico-comment|data-danm/.test(sig)) return 'danmaku';
    const cs = style(el);
    if (cs && ((cs.animationName && cs.animationName !== 'none' && /dan|barrage|bullet/i.test(cs.animationName)) || /translate3d/.test(cs.transform) && /dan/i.test(sig))) return 'danmaku';
    return 'subtitle';
  }

  function addCandidate(el) {
    if (candidates.has(el)) return;
    if (SKIP.has(el.tagName) || !directText(el)) return;
    const id = 'media:' + (++serial);
    candidates.set(el, { id, kind: kindOf(el) });
    // 把文字元素和它的近层包装也交给动态管理器，静态文字/盒子扫描会跳过它们的旧位置。
    let cur = el;
    for (let i = 0; cur && cur.nodeType === 1 && i < 3; i++, cur = cur.parentElement) keep(cur);
  }

  function removeCandidate(el) {
    if (!candidates.has(el)) return;
    candidates.delete(el);
    let cur = el;
    for (let i = 0; cur && cur.nodeType === 1 && i < 3; i++, cur = cur.parentElement) drop(cur);
  }

  function getVideos() {
    const docs = [document];
    const seen = new Set(docs);
    const videos = [];
    for (let i = 0; i < docs.length && i < 12; i++) {
      const doc = docs[i];
      let vids;
      try { vids = doc.querySelectorAll('video'); } catch { continue; }
      for (let j = 0; j < vids.length; j++) {
        if (typeof vids[j].getBoundingClientRect === 'function') videos.push(vids[j]);
      }
      // 同源 iframe 里单独放一个 <video> 的播放器也支持；跨域 iframe 受浏览器隔离。
      let frames;
      try { frames = doc.querySelectorAll('iframe'); } catch { continue; }
      for (let j = 0; j < frames.length && docs.length < 12; j++) {
        try {
          const cd = frames[j].contentDocument;
          if (cd && !seen.has(cd)) { seen.add(cd); docs.push(cd); }
        } catch { /* 跨域 */ }
      }
    }
    return videos;
  }

  function discover() {
    const videos = [];
    const rectOf = new Map();
    for (const v of getVideos()) {
      if (!v.isConnected) continue;
      const r = v.getBoundingClientRect();
      if (r.width < 120 || r.height < 60) continue;
      videos.push(v);
      rectOf.set(v, r);
    }

    // 只检查播放器附近的 DOM，而不是每 180ms 遍历整张页面。
    const pools = new Set();
    for (const v of videos) {
      let cur = v.parentElement, best = null, steps = 0;
      while (cur && cur !== document.body && steps++ < 8) {
        const r = cur.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) break;
        if (r.width > r.height * 2.8 + 80) break; // 已经爬到整页列/根容器，别把正文全算成弹幕。
        best = cur;
        cur = cur.parentElement;
      }
      if (best) pools.add(best);
      pools.add(v.parentElement && v.parentElement !== document.body ? v.parentElement : v);
    }
    try { document.querySelectorAll(KNOWN).forEach((el) => pools.add(el)); } catch { /* 忽略不支持的选择器 */ }

    for (const pool of pools) {
      if (!pool || !pool.isConnected) continue;
      const nodes = pool.querySelectorAll('*');
      const limit = Math.min(nodes.length, 3500);
      for (let i = 0; i < limit; i++) {
        const el = nodes[i];
        if (candidates.has(el) || SKIP.has(el.tagName)) continue;
        if (!directText(el) || directText(el).length > 220) continue;
        if (!visible(el) || !overlay(el, pool.parentElement)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 8 || r.height < 6) continue;
        let inside = false;
        for (const v of videos) {
          const vr = rectOf.get(v);
          const margin = Math.max(8, vr.height * 0.035);
          if (r.right > vr.left + 1 && r.left < vr.right - 1 && r.top >= vr.top - 2 && r.bottom <= vr.bottom + margin) { inside = true; break; }
        }
        if (inside) addCandidate(el);
      }
    }

    // 清掉已经卸载/隐藏的旧节点；重新出现时会获得新的 id，猫也会自然掉回新的可见平台。
    for (const el of [...candidates.keys()]) {
      if (!el.isConnected || !visible(el)) removeCandidate(el);
    }
    lastDiscover = nowMs();
    discoveredOnce = true;
  }

  function rectOf(el, sx, sy) {
    if (!el.isConnected || !visible(el)) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 6 || r.height < 5) return null;
    const left = Math.max(sx, r.left + sx), right = Math.min(sx + innerWidth, r.right + sx);
    const top = r.top + sy, bottom = r.bottom + sy;
    if (right - left < 8 || bottom < sy - 80 || top > sy + innerHeight + 220) return null;
    return { x1: left, x2: right, y: top };
  }

  // 原生 HTML5 TextTrack / WebVTT：Chromium 的原生字幕渲染在 UA shadow 里，拿不到文字节点的矩形。
  // 这里直接读正在显示的 cue 文本，在 <video> 的可视区域内估算行顶边；精确的 DOM 字幕仍优先走上面的逐帧测量。
  function nativeGeometry(sx, sy) {
    const out = [];
    const vids = getVideos();
    for (let vi = 0; vi < vids.length; vi++) {
      const v = vids[vi];
      if (!v.isConnected) continue;
      const vr = v.getBoundingClientRect();
      if (vr.width < 120 || vr.height < 60) continue;
      const font = Math.max(14, Math.min(52, vr.height * 0.05));
      const lineHeight = font * 1.28;
      let tracks;
      try { tracks = v.textTracks; } catch { continue; }
      if (!tracks || !tracks.length) continue;
      for (let ti = 0; ti < tracks.length; ti++) {
        const tr = tracks[ti];
        if (tr.mode !== 'showing') continue;
        let cues;
        // 以完整 cue 列表按视频时间筛选；某些播放器在暂停帧里不会及时刷新 activeCues。
        try { cues = tr.cues || tr.activeCues; } catch { continue; }
        if (!cues) continue;
        for (let ci = 0; ci < cues.length; ci++) {
          const cue = cues[ci];
          if (!cue) continue;
          try {
            if (cue.startTime != null && (v.currentTime + 0.02 < cue.startTime || v.currentTime - 0.02 > cue.endTime)) continue;
          } catch { continue; }
          let raw = '';
          try { raw = typeof cue.getCueAsHTML === 'function' ? cue.getCueAsHTML().textContent : String(cue.text || ''); }
          catch { try { raw = String(cue.text || ''); } catch { continue; } }
          const lines = raw.replace(/<[^>]*>/g, ' ').replace(/\u00a0/g, ' ').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          if (!lines.length) continue;
          const blockH = lines.length * lineHeight;
          const firstTop = vr.bottom - Math.max(18, vr.height * 0.075) - blockH;
          for (let li = 0; li < lines.length; li++) {
            let units = 0;
            for (const ch of lines[li]) units += ch.charCodeAt(0) > 0x2e7f ? 1 : (ch === ' ' ? 0.36 : 0.58);
            const width = Math.min(vr.width * 0.92, Math.max(font * 1.8, units * font));
            const center = vr.left + vr.width / 2;
            const top = firstTop + li * lineHeight;
            out.push({ key: 'cue:' + vi + ':' + ti + ':' + cue.startTime + ':' + li, kind: 'subtitle', x1: center - width / 2 + sx, x2: center + width / 2 + sx, y: top + sy });
          }
        }
      }
    }
    return out;
  }

  function clearDynamic() {
    const list = PC.state.platforms;
    let w = 0;
    for (let r = 0; r < list.length; r++) if (!list[r].dynamic) list[w++] = list[r];
    list.length = w;
  }

  function sync(forceDiscover) {
    if (!PC.state.playing) return;
    const now = nowMs();
    if (forceDiscover || !discoveredOnce || now - lastDiscover >= 180) discover();
    const sx = window.scrollX, sy = window.scrollY;
    const geo = new Map();
    let hidden = 0;
    for (const [el, meta] of candidates) {
      if (!el.isConnected) { removeCandidate(el); continue; }
      const g = rectOf(el, sx, sy);
      if (!g) { hidden++; continue; } // 暂时不可见（例如暂停时淡出）但保留节点，回来时无需重新发现。
      geo.set(meta.id, Object.assign(g, { kind: meta.kind }));
    }
    for (const g of nativeGeometry(sx, sy)) geo.set(g.key, g);

    const list = PC.state.platforms;
    clearDynamic();
    const live = new Set();
    for (const [id, g] of geo) {
      live.add(id);
      let p = pooled.get(id);
      if (!p) { p = { id, dynamic: true, kind: g.kind }; pooled.set(id, p); }
      p.x1 = g.x1; p.x2 = g.x2; p.y = g.y;
      p.dx = p._x == null ? 0 : g.x1 - p._x;
      p.dy = p._y == null ? 0 : g.y - p._y;
      p._x = g.x1; p._y = g.y;
      if (g.kind) p.kind = g.kind;
      list.push(p);
    }
    for (const id of [...pooled.keys()]) if (!live.has(id)) pooled.delete(id);
    PC.media.stats = { candidates: candidates.size, active: geo.size, hidden, subtitles: [...geo.values()].filter((g) => g.kind !== 'danmaku').length, danmaku: [...geo.values()].filter((g) => g.kind === 'danmaku').length };
  }

  PC.media = {
    isManaged,
    // 完整扫描开始前先认识正在播放的弹幕/字幕层，让通用文字扫描跳开它们，避免旧位置残留。
    prepareScan() { sync(true); },
    sync(now, force) { sync(!!force); },
    stats: { candidates: 0, active: 0, hidden: 0, subtitles: 0, danmaku: 0 },
    // 给测试/排障用的只读描述，不暴露 DOM 节点。
    snapshot() { return PC.state.platforms.filter((p) => p.dynamic).map((p) => ({ id: p.id, kind: p.kind, x1: p.x1, x2: p.x2, y: p.y })); }
  };
})();
