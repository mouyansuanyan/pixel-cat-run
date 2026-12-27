(() => {
  'use strict';
  const cfg = globalThis.catConfig || {};
  // 仍是同一个爱发电商品；纯本机授权，不再打开云账号或登录页。
  const BUY_URL = cfg.checkout || 'https://ifdian.net/item/6acb250c015811f2862752540083324c';
  const $ = (id) => document.getElementById(id);
  const say = (t) => { $('status').textContent = t; };
  const store = chrome.storage.local;
  const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);

  // 旧版一对一离线码还要用到同一签发公钥。
  const pub = crypto.subtle.importKey('jwk',
    { kty: 'EC', crv: 'P-256', x: 'MlJDiWBllt-5k7gncujdwOlVxVgI9wZP2EWljqry83g', y: 'DVNuBfXNNNMk27xF4HwXkr8Yd9FSxYh1WqNyPVJRa0Q' },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);

  async function licenseState() {
    try {
      const state = await chrome.runtime.sendMessage({ type: 'cat-license-status' });
      if (state && typeof state.pro === 'boolean') return state;
    } catch {}
    return { pro: false, source: 'free' };
  }

  let currentPro = false;

  async function draw() {
    const { preferredCat, device, scores } = await store.get({ preferredCat: 'black', device: '', scores: [] });
    const state = await licenseState();
    const pro = state.pro === true;
    currentPro = pro;
    $('pro').textContent = state.source === 'pass'
      ? 'Pro 已永久解锁 · 全部专属内容可用 · 纯本机'
      : state.source === 'offline'
        ? 'Pro 已解锁 · 旧版设备离线码 · 全部专属内容可用'
        : '免费版 · 仅基础网页跑酷已开放';
    $('pro').title = pro
      ? '授权在本机离线验证，不过期、不需要登录，也不会上传任何信息。'
      : '免费版包含网页基础跑酷；三款额外皮肤、彩虹拖尾和小鱼干挑战为 Pro 专属，需要本机全权限口令。';
    $('pro').classList.toggle('unlocked', pro);
    $('pro').classList.toggle('free', !pro);
    const rows = Array.isArray(scores) ? scores : [];
    $('list').innerHTML = rows.slice(0, 10).map((r) =>
      `<li><span class="who">${escapeHTML(r?.name || '黑猫')}</span><span class="ms">${(Number(r?.ms) / 1000).toFixed(2)} 秒</span></li>`).join('')
      || '<li class="empty">还没有成绩 · 在网页里按 F 开始小鱼干挑战，纪录就会留在这里</li>';
    if (['black', 'orange', 'white', 'tuxedo'].includes(preferredCat)) $('skin').value = preferredCat;
    $('device').value = device || '';
    syncSkinStage($('skin').value);
    const ver = 'v' + (chrome.runtime.getManifest?.().version || '2.9.0');
    $('ver').textContent = ver;
    $('footVer').textContent = ver;
    return { pro, state };
  }

  async function drawPrefs() {
    const prefs = await store.get({ soundEnabled: false, reduceMotion: false });
    $('soundToggle').checked = !!prefs.soundEnabled;
    $('calmToggle').checked = !!prefs.reduceMotion;
  }

  function syncSkinStage(name) {
    document.querySelectorAll('#skinStage img').forEach((img) => {
      img.classList.toggle('active', img.dataset.skin === name);
    });
  }

  $('buy').href = BUY_URL;
  $('goUnlock').onclick = () => {
    $('passInput').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('passInput').focus();
  };
  $('refresh').onclick = async () => { await Promise.all([draw(), drawPrefs()]); say('状态已刷新'); };
  $('soundToggle').addEventListener('change', async (e) => {
    const on = e.target.checked;
    await store.set({ soundEnabled: on });
    say(on ? '游戏音效已开启，新打开的网页和下一次按键立即生效（游戏里按 M 也能切换）' : '游戏音效已关闭');
  });
  $('calmToggle').addEventListener('change', async (e) => {
    const on = e.target.checked;
    await store.set({ reduceMotion: on });
    say(on ? '已减少动态：收起拖尾、残影、粒子和尾巴摆动，猫的移动照常' : '已恢复完整动态效果');
  });
  $('skin').addEventListener('change', (e) => syncSkinStage(e.target.value));
  $('saveSkin').onclick = async () => {
    const skin = $('skin').value;
    await store.set({ preferredCat: skin });
    if (skin !== 'black' && !currentPro) {
      say('橘猫、白猫、奶牛猫是 Pro 专属皮肤，当前还未解锁。偏好已记住，解锁 Pro 后在新打开的网页生效');
    } else {
      say('皮肤已保存，新打开的网页生效');
    }
  };

  let activating = false;
  async function activatePass(code, fromLink = false) {
    if (activating) return;
    activating = true;
    const btn = $('activatePass');
    btn.disabled = true;
    btn.textContent = '正在本机验证…';
    say('正在验证口令签名，不联网…');
    try {
      const result = await chrome.runtime.sendMessage({ type: 'activate-pass', code });
      if (result?.ok) {
        $('passInput').value = '';
        say(fromLink ? '链接里的全权限口令激活成功：不限设备、不限激活次数，全部玩法永久解锁' : result.message || '激活成功！全部玩法已永久解锁');
        await draw();
      } else {
        say(result?.message || '激活口令无效或输入不完整，请整段复制私信里的 CAT2- 口令');
      }
    } catch {
      say('激活失败，请重新打开此页面后再试');
    } finally {
      activating = false;
      btn.disabled = false;
      btn.textContent = '一键激活全部玩法';
    }
  }
  $('activatePass').onclick = () => activatePass($('passInput').value);

  $('activate').onclick = async () => {
    const code = $('code').value.trim();
    const { device } = await store.get('device');
    if (!device || !/^[-_a-zA-Z0-9]{86}$/.test(code)) { say('旧版设备离线码格式不对'); return; }
    try {
      const sig = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0));
      const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await pub, sig,
        new TextEncoder().encode('cat-pro:' + device));
      if (!ok) { say('旧版设备离线码无效'); return; }
      await store.set({ pass: code });
      say('旧版离线激活成功，刷新网页即可；该权益只绑定本机');
      await draw();
    } catch { say('旧版设备离线码无效'); }
  };

  Promise.all([draw(), drawPrefs()]).catch(() => say('暂时无法读取状态，请点「刷新状态」重试'));
  store.onChanged?.addListener(() => { Promise.all([draw(), drawPrefs()]).catch(() => {}); });

  // 支持从爱发电私信里复制「一键激活链接」：unlock.html?pass=CAT2-...
  try {
    const q = new URLSearchParams(location.search);
    const incoming = q.get('pass') || new URLSearchParams(location.hash.replace(/^#/, '')).get('pass');
    if (incoming) {
      $('passInput').value = incoming;
      activatePass(incoming, true).finally(() => {
        try { history.replaceState(null, '', location.pathname); } catch {}
      });
    }
  } catch {}
})();
