/* 像素黑猫 · 后台（纯浏览器版）
 * 点扩展图标 = 打开网页跑酷快捷面板。
 * 不登录、不连接云端、不上传榜单；授权只用本机保存的签名口令离线验证。
 */

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null) return;
  if (command === 'toggle-play') send(tab.id, 'toggle-play');
  if (command === 'toggle-hide') send(tab.id, 'toggle-hide');
});

const publicKey = crypto.subtle.importKey('jwk', {
  kty: 'EC', crv: 'P-256',
  x: 'MlJDiWBllt-5k7gncujdwOlVxVgI9wZP2EWljqry83g',
  y: 'DVNuBfXNNNMk27xF4HwXkr8Yd9FSxYh1WqNyPVJRa0Q'
}, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);

const PASS_PREFIX = 'CAT2-';
const PASS_RE = /^CAT2-([0-9a-f]{32})-([A-Za-z0-9_-]{86})$/;
const PASS_MESSAGE = 'cat-pass:v2:';
const device = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/-/g, '');

function decodeSignature(text) {
  const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function verifySignature(signature, message) {
  try {
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await publicKey,
      decodeSignature(signature), new TextEncoder().encode(message));
  } catch { return false; }
}

// 新口令是一整段「CAT2-随机编号-签名」。任何安装都能离线验证，不记录设备、使用次数或激活时间：
// 一枚口令永久有效，可不限次数激活任意数量的浏览器；这里的密码学验证本身没有“名额”上限。
async function validPass(code) {
  const m = PASS_RE.exec(String(code || '').trim());
  return !!m && verifySignature(m[2], PASS_MESSAGE + m[1]);
}

// 保留老用户的设备绑定离线码，旧权益不会被这次改版作废。
async function validLegacy() {
  const { pass, device: id, catDevice } = await chrome.storage.local.get(['pass', 'device', 'catDevice']);
  const bound = id || catDevice;
  return !!(bound && /^[-_a-zA-Z0-9]{86}$/.test(pass || '') && await verifySignature(pass, 'cat-pro:' + bound));
}

async function licenseStatus() {
  const { catPass } = await chrome.storage.local.get('catPass');
  if (await validPass(catPass)) return { pro: true, source: 'pass', account: false };
  if (await validLegacy()) return { pro: true, source: 'offline', account: false };
  return { pro: false, source: 'free', account: false };
}

async function activatePass(code) {
  const normalized = String(code || '').trim().replace(/\s+/g, '');
  if (!(await validPass(normalized))) return { ok: false, message: '激活口令无效或输入不完整，请整段复制私信里的 CAT2- 口令' };
  await chrome.storage.local.set({ catPass: normalized, catPassAt: Date.now() });
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) if (t.id != null) send(t.id, 'cat-cloud-update');
  return { ok: true, source: 'pass', message: '激活成功！全部玩法已永久解锁：不限设备、不限激活次数，无需登录' };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !msg.type) return;
  if (msg.type === 'open-license') { chrome.runtime.openOptionsPage(); return; }
  if (msg.type === 'get-device-id') {
    (async () => {
      const { device: existing, catDevice } = await chrome.storage.local.get(['device', 'catDevice']);
      if (existing || catDevice) return existing || catDevice;
      await chrome.storage.local.set({ catDevice: device });
      return device;
    })().then(reply, () => reply(''));
    return true;
  }
  if (msg.type === 'activate-pass') {
    activatePass(msg.code).then(reply, () => reply({ ok: false, message: '激活失败，请重试' }));
    return true;
  }
  if (msg.type === 'check-pro') {
    (async () => {
      if (msg.code !== undefined) return (await validPass(msg.code)) || (await verifySignature(String(msg.code || ''), 'cat-pro:' + String(msg.device || '')));
      return (await licenseStatus()).pro;
    })().then(reply, () => reply(false));
    return true;
  }
  if (msg.type === 'cat-license-status') {
    licenseStatus().then(reply, () => reply({ pro: false, source: 'free', account: false }));
    return true;
  }
});

// 升级时顺手清掉旧版本遗留的本机开关。
chrome.storage.local.remove(['desktopCat', 'desktopAuto']).catch(() => {});

function send(tabId, type) {
  chrome.tabs.sendMessage(tabId, { type }).catch(() => {
    // chrome:// 等页面没有注入内容脚本，忽略即可。
  });
}
