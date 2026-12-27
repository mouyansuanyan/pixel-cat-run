/* 像素黑猫 · 美术（骨骼绑定式像素画）
 * 不再用固定帧表，而是每帧按「姿势参数」把猫画出来：
 * 头、耳朵、眼睛、身体、手臂、腿、尾巴各自是参数化的像素图元，
 * 画完自动上色（亮边 / 暗部）并描边，所以动作是连续的，细节也多。
 *
 * 皮肤 = 一份调色板：PC.sprites.define('名字', { body, shade, rim, belly, ... })
 */
(() => {
  const PC = window.PixelCat;
  const GW = 28;      // 画布宽（像素）
  const GH = 34;      // 画布高
  const GROUND = 33;  // 脚底所在行

  const PALETTES = {};
  let current = 'black';

  // ---------- 像素图元 ----------
  function grid(w, h) {
    const g = [];
    for (let y = 0; y < h; y++) g.push(new Array(w).fill(null));
    return g;
  }
  function put(g, x, y, k) {
    x = Math.round(x);
    y = Math.round(y);
    if (y >= 0 && y < g.length && x >= 0 && x < g[0].length) g[y][x] = k;
  }
  function ellipse(g, cx, cy, rx, ry, k) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1) put(g, x, y, k);
      }
    }
  }
  function disc(g, cx, cy, r, k) {
    ellipse(g, cx, cy, r, r, k);
  }
  function line(g, x0, y0, x1, y1, th, k) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      disc(g, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, th / 2, k);
    }
  }
  function rect(g, x, y, w, h, k) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(g, x + i, y + j, k);
  }
  function tri(g, a, b, c, k) {
    const sign = (p1, p2, p3) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]);
    const minX = Math.floor(Math.min(a[0], b[0], c[0]));
    const maxX = Math.ceil(Math.max(a[0], b[0], c[0]));
    const minY = Math.floor(Math.min(a[1], b[1], c[1]));
    const maxY = Math.ceil(Math.max(a[1], b[1], c[1]));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const p = [x, y];
        const d1 = sign(p, a, b);
        const d2 = sign(p, b, c);
        const d3 = sign(p, c, a);
        const neg = d1 < 0 || d2 < 0 || d3 < 0;
        const pos = d1 > 0 || d2 > 0 || d3 > 0;
        if (!(neg && pos)) put(g, x, y, k);
      }
    }
  }

  // ---------- 姿势 ----------
  function basePose() {
    return {
      hx: 14, hy: 13.5, headRx: 9, headRy: 7, earDyL: 0, earDyR: 0,
      bx: 14, by: 24, bodyRx: 5.5, bodyRy: 5.5,
      armL: 75, armR: 75,                    // 手臂角度：90 垂直向下，负数向上
      legL: { dx: 0, lift: 0 }, legR: { dx: 0, lift: 0 },
      tail: { sway: 0, lift: 0, lag: 0, dir: 1 },
      eye: 'open',                           // open | closed | happy
      lookX: 0, lookY: 0,
      headOnly: false
    };
  }

  function drawRig(p, pal) {
    const g = grid(GW, GH);
    const headMask = grid(GW, GH);
    const whiskers = [];
    const paws = [];
    const feet = [];
    const mark = (x, y) => {
      x = Math.round(x);
      y = Math.round(y);
      if (y >= 0 && y < GH && x >= 0 && x < GW) headMask[y][x] = true;
    };

    const { hx, hy, bx, by } = p;

    if (!p.headOnly) {
      // 尾巴：二次贝塞尔，末端加粗；尾尖有一小撮亮色绒毛。
      const t0 = [bx - 4, by + 3];
      const t1 = [bx - 10, by + 5 + p.tail.lift * 0.5];
      const t2 = [bx - 9 + p.tail.sway - p.tail.lag, by - 5 - p.tail.lift];
      for (let i = 0; i <= 26; i++) {
        const u = i / 26;
        const a = (1 - u) * (1 - u);
        const b = 2 * (1 - u) * u;
        const c = u * u;
        disc(g, a * t0[0] + b * t1[0] + c * t2[0], a * t0[1] + b * t1[1] + c * t2[1], u > 0.82 ? 1.38 : 1.25, u > 0.82 ? 't' : 'b');
      }
      disc(g, t2[0], t2[1], 1.7, 't');

      // 腿和脚
      const hipY = by + p.bodyRy - 1.5;
      [[-1, p.legL], [1, p.legR]].forEach(([side, leg]) => {
        const hipX = bx + side * 2.8;
        const footX = Math.round(hipX + leg.dx + side * 0.4);
        const footY = GROUND - 1 - leg.lift;
        line(g, hipX, hipY, footX, footY - 1, 3, 'b');
        rect(g, footX - 2, footY, 5, 2, 'b');
        feet.push([footX, footY, side]);
      });

      // 身体 + 肚皮
      ellipse(g, bx, by, p.bodyRx, p.bodyRy, 'b');
      ellipse(g, bx, by + 0.8, p.bodyRx * 0.56, p.bodyRy * 0.7, 'B');

      // 手臂
      const shY = by - 2.5;
      const armLen = 6;
      [[-1, p.armL], [1, p.armR]].forEach(([side, ang]) => {
        const th = (ang * Math.PI) / 180;
        const sx = bx + side * (p.bodyRx - 0.5);
        const ex = sx + side * Math.cos(th) * armLen;
        const ey = shY + Math.sin(th) * armLen;
        line(g, sx, shY, ex, ey, 2.2, 'b');
        disc(g, ex, ey, 1.5, 'b');
        paws.push([ex, ey]);
      });
    }

    // 耳朵
    [[-1, p.earDyL], [1, p.earDyR]].forEach(([side, dy]) => {
      const apex = [hx + side * 7, hy - 10 + dy];
      const b1 = [hx + side * 9, hy - 3];
      const b2 = [hx + side * 3, hy - 6];
      tri(g, apex, b1, b2, 'b');
      const cx = (apex[0] + b1[0] + b2[0]) / 3;
      const cy = (apex[1] + b1[1] + b2[1]) / 3;
      const shrink = (pt, k) => [cx + (pt[0] - cx) * k, cy + (pt[1] - cy) * k];
      tri(g, shrink(apex, 0.5), shrink(b1, 0.55), shrink(b2, 0.55), 'i');
      for (let y = Math.floor(Math.min(apex[1], b1[1], b2[1])); y <= Math.ceil(Math.max(apex[1], b1[1], b2[1])); y++) {
        for (let x = Math.floor(Math.min(apex[0], b1[0], b2[0])); x <= Math.ceil(Math.max(apex[0], b1[0], b2[0])); x++) {
          if (g[y] && g[y][x] === 'b') mark(x, y);
        }
      }
    });

    // 脸颊毛
    [[-1], [1]].forEach(([side]) => {
      tri(g, [hx + side * (p.headRx - 0.5), hy + 1], [hx + side * (p.headRx + 1.6), hy + 3], [hx + side * (p.headRx - 1), hy + 4.5], 'b');
    });

    // 头
    ellipse(g, hx, hy, p.headRx, p.headRy, 'b');
    for (let y = Math.floor(hy - p.headRy); y <= Math.ceil(hy + p.headRy); y++) {
      for (let x = Math.floor(hx - p.headRx - 2); x <= Math.ceil(hx + p.headRx + 2); x++) {
        if (g[y] && g[y][x] === 'b') mark(x, y);
      }
    }

    // 下巴投在身体上的阴影
    for (let y = 1; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        if (g[y][x] === 'b' && !headMask[y][x] && headMask[y - 1][x]) g[y][x] = 's';
      }
    }

    // 自动明暗：左上受光，右下背光
    const filled = (x, y) => y >= 0 && y < GH && x >= 0 && x < GW && g[y][x] !== null;
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        if (g[y][x] !== 'b') continue;
        if (!filled(x, y - 1) || !filled(x - 1, y)) g[y][x] = 'r';
        else if (!filled(x, y + 1) || !filled(x + 1, y)) g[y][x] = 's';
      }
    }
    // 肚皮下缘压暗
    for (let y = 0; y < GH - 1; y++) {
      for (let x = 0; x < GW; x++) {
        if (g[y][x] === 'B' && g[y + 1][x] !== 'B') g[y][x] = 'S';
      }
    }

    // 爪子、脚趾
    paws.forEach(([x, y]) => disc(g, x, y, 1.1, 'f'));
    feet.forEach(([x, y, side]) => {
      put(g, x + side * 2, y + 1, 'f');
      put(g, x + side * 1, y + 1, 'f');
    });

    // 嘴套（部分皮肤有）
    if (pal.muzzle) ellipse(g, hx, hy + 3.6, 3.2, 2.2, 'm');

    if(!p.headOnly && current==='orange') {
      for(const dx of [-3,0,3]) rect(g,Math.round(hx)+dx-1,Math.round(hy)-6,2,dx?2:3,'s');
    }
    if(!p.headOnly && current==='tuxedo') {
      ellipse(g,hx,hy+2,1.6,2.6,'B');
      feet.forEach(([x,y])=>rect(g,x-2,y,5,2,'f'));
    }
    // 眼睛
    const ey = hy - 0.5;
    [-1, 1].forEach((side) => {
      const ex = hx + side * 4.5;
      if (p.eye === 'closed') {
        rect(g, Math.round(ex) - 1, Math.round(ey), 3, 1, 'r');
      } else if (p.eye === 'happy') {
        put(g, ex - 1, ey + 0.6, 'r');
        put(g, ex, ey - 0.4, 'r');
        put(g, ex + 1, ey + 0.6, 'r');
      } else {
        ellipse(g, ex, ey, 2.05, 2.65, 'e');
        // 下半圈压一点暖色，眼睛像琥珀玻璃一样有层次。
        for (let gy = Math.floor(ey - 3); gy <= Math.ceil(ey + 3); gy++) {
          for (let gx = Math.floor(ex - 3); gx <= Math.ceil(ex + 3); gx++) {
            if (g[gy] && g[gy][gx] === 'e' && gy > ey + 0.55) {
              if ((gx - ex) * (gx - ex) / 4.2 + (gy - ey) * (gy - ey) / 7.0 <= 1) g[gy][gx] = 'g';
            }
          }
        }
        ellipse(g, ex + p.lookX * 0.5, ey + p.lookY * 0.5, 1.08, 1.9, 'p');
        put(g, ex - 0.7, ey - 1.3, 'w');
        put(g, ex - 1.7, ey + 0.2, 'w');
      }
    });

    // 围巾下的小胸毛：三簇不等长的嫩毛，让上半身不是一块平板。
    if (!p.headOnly) {
      const ty = Math.round(p.hy + p.headRy + 2.2);
      [[-3, 2], [0, 3], [3, 2]].forEach(([dx, len]) => {
        for (let i = 0; i < len; i++) put(g, bx + dx, ty + i, 'u');
      });
    }

    // 项圈和铃铛
    if (!p.headOnly) {
      const cy = Math.round(p.hy + p.headRy + 1);
      rect(g, Math.round(bx) - 4, cy, 9, 1, 'c');
      rect(g, Math.round(bx) - 1, cy + 1, 2, 2, 'o');
      put(g, Math.round(bx) - 1, cy + 1, 'w');
    }

    // 头顶高光
    put(g, hx - 6, hy - 4, 'r');
    put(g, hx - 5, hy - 5, 'r');
    put(g, hx - 4, hy - 5, 'r');

    // 鼻子和嘴
    const nx = Math.round(hx);
    const ny = Math.round(hy + 3);
    put(g, nx - 1, ny, 'n');
    put(g, nx, ny, 'n');
    put(g, nx - 1, ny + 1, 'r');
    put(g, nx, ny + 1, 'r');
    put(g, nx - 2, ny + 2, 'r');
    put(g, nx + 1, ny + 2, 'r');

    // 胡须（不参与描边）
    [-1, 1].forEach((side) => {
      whiskers.push([hx + side * 8, hy + 2, hx + side * 12, hy + 1]);
      whiskers.push([hx + side * 8, hy + 4, hx + side * 12, hy + 5]);
    });

    return { g, whiskers };
  }

  function outlineCells(g) {
    const out = [];
    const h = g.length;
    const w = g[0].length;
    const filled = (x, y) => y >= 0 && y < h && x >= 0 && x < w && g[y][x] !== null;
    for (let y = -1; y <= h; y++) {
      for (let x = -1; x <= w; x++) {
        if (filled(x, y)) continue;
        if (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1)) out.push([x, y]);
      }
    }
    return out;
  }

  const KEY = {
    b: 'body', s: 'shade', r: 'rim', B: 'belly', S: 'bellyShade', e: 'eye', p: 'pupil',
    g: 'eyeShade', t: 'tailTip', u: 'tuft',
    w: 'white', n: 'nose', i: 'earInner', f: 'paw', m: 'muzzle', c: 'collar', o: 'bell'
  };

  function render(p, scale) {
    const s = scale || PC.config.scale;
    const pal = PALETTES[current];
    const { g, whiskers } = drawRig(p, pal);
    const rows = p.headOnly ? Math.min(GH, Math.ceil(p.hy + p.headRy + 3)) : GH;
    const c = document.createElement('canvas');
    c.width = (GW + 2) * s;
    c.height = (rows + 2) * s;
    const ctx = c.getContext('2d');

    ctx.fillStyle = pal.outline;
    outlineCells(g).forEach(([x, y]) => {
      if (y < rows) ctx.fillRect((x + 1) * s, (y + 1) * s, s, s);
    });

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < GW; x++) {
        const k = g[y][x];
        if (!k) continue;
        const col = pal[KEY[k]] || PALETTES.black[KEY[k]];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect((x + 1) * s, (y + 1) * s, s, s);
      }
    }

    ctx.fillStyle = pal.whisker;
    whiskers.forEach(([x0, y0, x1, y1]) => {
      const steps = Math.max(1, Math.ceil(Math.abs(x1 - x0)));
      for (let i = 0; i <= steps; i++) {
        const x = Math.round(x0 + ((x1 - x0) * i) / steps);
        const y = Math.round(y0 + ((y1 - y0) * i) / steps);
        if (y < rows) ctx.fillRect((x + 1) * s, (y + 1) * s, s, s);
      }
    });
    return c;
  }

  // ---------- 由猫的状态算出姿势 ----------
  const rig = {
    nextBlink: 2, blinkUntil: 0,
    nextTwitch: 3, twitchUntil: 0, twitchSide: 1,
    nextGlance: 2, lookX: 0,
    landUntil: 0, landPower: 1
  };
  PC.on('fx:land', (e) => {
    rig.landUntil = performance.now() / 1000 + 0.2;
    rig.landPower = Math.min(1, 0.45 + (e.speed || 0) / 1300);
  });

  function pose(cat, t) {
    const p = basePose();
    const air = !cat.onGround;
    const vy = cat.vy;
    const moving = cat.vx !== 0;
    const f = cat.facing;

    if (t > rig.nextBlink) {
      rig.blinkUntil = t + 0.13;
      rig.nextBlink = t + 2.5 + Math.random() * 3;
    }
    if (t > rig.nextTwitch) {
      rig.twitchUntil = t + 0.16;
      rig.twitchSide = Math.random() < 0.5 ? -1 : 1;
      rig.nextTwitch = t + 3 + Math.random() * 4;
    }
    if (t > rig.nextGlance) {
      rig.lookX = [-1, 0, 1][Math.floor(Math.random() * 3)];
      rig.nextGlance = t + 1.5 + Math.random() * 2.5;
    }

    // 挤压 / 拉伸
    let squash = 0;
    if (air) {
      if (vy < -80) squash = -Math.min(1, -vy / 700);
      else if (vy > 80) squash = Math.min(0.3, vy / 1400);
    }
    let happy = false;
    if (t < rig.landUntil) {
      const k = (rig.landUntil - t) / 0.2;
      squash = Math.max(squash, k * rig.landPower);
      happy = k > 0.35;
    }
    p.bodyRx = 5.5 + squash * 1.4;
    p.bodyRy = 5.5 - squash * 1.4;
    p.headRx = 9 + squash * 0.8;
    p.headRy = 7 - squash * 0.6;
    p.hy = 13.5 + squash * 1.1;
    p.by = p.hy + 10.5;

    if (cat.dash > 0) {
      // 冲刺：整体前倾拉长，四肢后掠，尾巴拉直，耳朵后压
      const k = Math.min(1, cat.dash / (PC.config.dashTime || 0.15));
      p.hx += f * 2.4;
      p.bx += f * 1.2;
      p.hy += 1.2;
      p.by = p.hy + 10.2;
      p.bodyRx = 6.6;
      p.bodyRy = 4.6;
      p.headRx = 8.6;
      p.headRy = 6.6;
      p.armL = f > 0 ? 28 : 152;
      p.armR = f > 0 ? 152 : 28;
      p.legL = { dx: -f * 3, lift: 2 };
      p.legR = { dx: -f * 1, lift: 1 };
      p.tail.lag = f * 4.5;
      p.tail.lift = -1.5;
      p.tail.sway = 0;
      p.earDyL = p.earDyR = 1;
      p.lookX = f;
      p.eye = k > 0.5 ? 'open' : 'happy';
      return p;
    }

    if (!air && moving) {
      // 走路：腿前后摆、手臂反向摆、身体起伏、头微微前倾
      const s = Math.sin(cat.anim);
      const c = Math.cos(cat.anim);
      p.legL = { dx: Math.round(s * 2.3), lift: Math.max(0, Math.round(c * 1.7)) };
      p.legR = { dx: -Math.round(s * 2.3), lift: Math.max(0, Math.round(-c * 1.7)) };
      p.armL = 75 - s * 38;
      p.armR = 75 + s * 38;
      p.hy += Math.abs(s) * 0.7;
      p.hx += f * 0.6;
      p.bx += f * 0.35;
      p.tail.lag = f * 1.6;
      p.tail.sway = Math.sin(cat.anim * 0.5) * 1.3;
      p.lookX = f;
    } else if (!air) {
      // 待机：呼吸、摆尾、偶尔抖耳朵、东张西望
      const b = Math.sin(t * 2.4);
      p.bodyRy += b * 0.22;
      p.hy -= b * 0.28;
      p.by = p.hy + 10.5;
      p.armL = 75 + b * 3;
      p.armR = 75 + b * 3;
      p.tail.sway = Math.sin(t * 2.1) * 1.8;
      p.tail.lift = Math.sin(t * 1.3) * 0.8;
      p.lookX = rig.lookX;
    } else if (vy < -80) {
      // 上升：拉长、举手、收腿
      p.armL = p.armR = -55;
      p.legL = { dx: -1, lift: 3 };
      p.legR = { dx: 1, lift: 3 };
      p.tail.lift = -2;
      p.lookY = -1;
      p.lookX = f;
    } else if (vy > 80) {
      // 下落：耳朵后压、尾巴上扬、腿张开
      p.armL = p.armR = -28;
      p.legL = { dx: -2, lift: 1 };
      p.legR = { dx: 2, lift: 1 };
      p.tail.lift = 3;
      p.earDyL = p.earDyR = 1;
      p.lookY = 1;
      p.lookX = f;
    } else {
      // 最高点
      p.armL = p.armR = -70;
      p.legL = { dx: -1, lift: 2 };
      p.legR = { dx: 1, lift: 2 };
      p.tail.lift = 1;
      p.lookX = f;
    }

    if (t < rig.twitchUntil) {
      if (rig.twitchSide < 0) p.earDyL = 1;
      else p.earDyR = 1;
    }
    if (happy) p.eye = 'happy';
    else if (t < rig.blinkUntil) p.eye = 'closed';
    return p;
  }

  // ---------- 对外接口 ----------
  PC.sprites = {
    GW,
    GH,
    basePose,
    pose,
    render,

    define(name, palette) {
      PALETTES[name] = palette;
    },
    use(name) {
      if (!PALETTES[name]) return;
      current = name;
      PC.emit('skin:change', name);
    },
    name() {
      return current;
    },
    palette() {
      return PALETTES[current];
    },
    size() {
      const s = PC.config.scale;
      return { w: (GW + 2) * s, h: (GH + 2) * s, foot: s };
    },
    headCanvas(scale) {
      const p = basePose();
      p.headOnly = true;
      return render(p, scale || 2);
    },
    // 只画一条尾巴（右下角那个隐秘开关用）
    tailCanvas(scale, sway) {
      const s = scale || 2;
      const pal = PALETTES[current];
      const W = 26;
      const H = 38;
      const g = grid(W, H);
      const k = sway || 0;
      // 尾巴从底边长出来，往上卷成个钩
      const p0 = [10, H + 4];
      const p1 = [8, H - 14];
      const p2 = [20 + k, 16];
      const p3 = [12 + k * 1.6, 5];
      for (let i = 0; i <= 44; i++) {
        const u = i / 44;
        const v = 1 - u;
        const a = v * v * v;
        const b = 3 * v * v * u;
        const c = 3 * v * u * u;
        const d = u * u * u;
        const r = 2.1 + u * 0.5;
        disc(g, a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1], r, 'b');
      }
      disc(g, p3[0], p3[1], 3, 'b');
      // 尾巴尖一撮白毛
      disc(g, p3[0], p3[1], 1.9, 'w');
      const filled = (x, y) => y >= 0 && y < H && x >= 0 && x < W && g[y][x] !== null;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (g[y][x] !== 'b') continue;
          if (!filled(x, y - 1) || !filled(x - 1, y)) g[y][x] = 'r';
          else if (!filled(x, y + 1) || !filled(x + 1, y)) g[y][x] = 's';
        }
      }
      const c = document.createElement('canvas');
      c.width = (W + 2) * s;
      c.height = (H + 2) * s;
      const ctx = c.getContext('2d');
      ctx.fillStyle = pal.outline;
      outlineCells(g).forEach(([x, y]) => ctx.fillRect((x + 1) * s, (y + 1) * s, s, s));
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const key = g[y][x];
          if (!key) continue;
          const col = pal[KEY[key]] || PALETTES.black[KEY[key]];
          if (!col) continue;
          ctx.fillStyle = col;
          ctx.fillRect((x + 1) * s, (y + 1) * s, s, s);
        }
      }
      return c;
    },
    // 纯数据输出（生成图标用，不依赖 canvas）
    rasterize(p) {
      return drawRig(p, PALETTES[current]);
    },
    colorOf(k) {
      return PALETTES[current][KEY[k]] || PALETTES.black[KEY[k]];
    }
  };

  PC.sprites.define('black', {
    body: '#1d1d26',
    shade: '#0f0f16',
    rim: '#737393',
    belly: '#353547',
    bellyShade: '#22222b',
    eye: '#ffd84d',
    eyeShade: '#f2a93b',
    pupil: '#14141a',
    white: '#ffffff',
    nose: '#ff8fa3',
    earInner: '#b85c74',
    whisker: '#d8d8e2',
    paw: '#65657f',
    tailTip: '#e8e4f1',
    tuft: '#5f5f7d',
    muzzle: null,
    collar: '#e5484d',
    bell: '#ffd84d',
    outline: 'rgba(255,244,226,.94)'
  });
  PC.sprites.use('black');
})();
