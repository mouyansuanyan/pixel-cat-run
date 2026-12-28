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
  const { catPass, catPassBackup } = await chrome.storage.local.get(['catPass', 'catPassBackup']);
  if (await validPass(catPass)) {
    // 只在首次迁移时补一份本机冗余副本，不改写原口令也不联网。
    if (catPass !== catPassBackup) await chrome.storage.local.set({ catPassBackup: catPass });
    return { pro: true, source: 'pass', account: false };
  }
  // 升级不会清 storage.local；即使主键被旧版本/异常误删，也能用备份秒恢复。
  if (await validPass(catPassBackup)) {
    await chrome.storage.local.set({ catPass: catPassBackup, catPassRecoveredAt: Date.now() });
    return { pro: true, source: 'pass-restored', account: false };
  }
  if (await validLegacy()) return { pro: true, source: 'offline', account: false };
  return { pro: false, source: 'free', account: false };
}

async function activatePass(code) {
  const normalized = String(code || '').trim().replace(/\s+/g, '');
  if (!(await validPass(normalized))) return { ok: false, message: '激活口令无效或输入不完整，请整段复制私信里的 CAT2- 口令' };
  await chrome.storage.local.set({ catPass: normalized, catPassBackup: normalized, catPassAt: Date.now() });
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
  if (msg.type === 'claim-update-notice') {
    claimUpdateNotice().then(reply, () => reply(null));
    return true;
  }
});

// 升级时顺手清掉旧版本遗留的本机开关。
chrome.storage.local.remove(['desktopCat', 'desktopAuto']).catch(() => {});

// ---- 版本更新提醒 ----------------------------------------------------------
// onInstalled(update) 只由浏览器在升级完成时触发。我们只写提醒和角标，
// 绝不清理 catPass / catPassBackup / preferredCat 等用户数据。
const UPDATE_NOTICE_KEY = 'catUpdateNotice';
const ACTIVE_VERSION_KEY = 'catActiveVersion';
let updateClaimQueue = Promise.resolve();
let versionQueue = Promise.resolve();

async function showUpdateBadge() {
  try {
    await chrome.action.setBadgeBackgroundColor({ color: '#ff9f43' });
    await chrome.action.setBadgeText({ text: '新' });
    await chrome.action.setTitle({ title: '像素黑猫跑酷 · 有新版本，点开查看更新提醒' });
  } catch (_) { /* 旧内核不支持 action 徽标时，仅依赖页面提醒 */ }
}

async function clearUpdateBadge() {
  try {
    await chrome.action.setBadgeText({ text: '' });
    await chrome.action.setTitle({ title: '像素黑猫跑酷 · 打开快捷面板' });
  } catch (_) {}
}

async function publishUpdateNotice(previousVersion, current) {
  if (!previousVersion || previousVersion === current) return;
  const id = 'cat-update:' + previousVersion + '->' + current;
  // 持久化版本号用于下一次升级的兜底检查；同一版本已提醒过时不重复、不复位。
  await chrome.storage.local.set({ [ACTIVE_VERSION_KEY]: current });
  const old = await chrome.storage.local.get(UPDATE_NOTICE_KEY);
  if (old?.[UPDATE_NOTICE_KEY]?.id === id) return;
  const notice = { id, from: previousVersion, to: current, at: Date.now(), seen: false };
  await chrome.storage.local.set({ [UPDATE_NOTICE_KEY]: notice });
  await showUpdateBadge();
  // 已经打开且仍有内容脚本的网页可即时收到；下次刷新/新开页面由 claim 流程统一显示一次。
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    if (t.id == null) continue;
    chrome.tabs.sendMessage(t.id, { type: 'cat-update-available' }).catch(() => {});
  }
}

function queueVersionCheck(task) {
  const job = versionQueue.then(task);
  versionQueue = job.catch(() => {});
  return job;
}

chrome.runtime.onInstalled.addListener((details) => {
  queueVersionCheck(async () => {
    await chrome.storage.local.remove(['desktopCat', 'desktopAuto']);
    const current = chrome.runtime.getManifest().version;
    if (details.reason === 'update') {
      await publishUpdateNotice(details.previousVersion, current);
    } else if (details.reason === 'install') {
      await chrome.storage.local.set({ [ACTIVE_VERSION_KEY]: current });
    }
  }).catch(() => {});
});

chrome.runtime.onStartup.addListener(() => { queueVersionCheck(() => checkVersionAndBadge()).catch(() => {}); });

// 兜底：浏览器升级后重启 service worker，即使 onInstalled 未重放，也能从持久化的
// 版本标记发现升级。只比较版本并写提醒，不修改任何授权、皮肤或成绩字段。
async function checkVersionAndBadge() {
  const current = chrome.runtime.getManifest().version;
  const data = await chrome.storage.local.get([ACTIVE_VERSION_KEY, UPDATE_NOTICE_KEY]);
  if (data[ACTIVE_VERSION_KEY] && data[ACTIVE_VERSION_KEY] !== current) {
    await publishUpdateNotice(data[ACTIVE_VERSION_KEY], current);
  } else if (!data[ACTIVE_VERSION_KEY]) {
    // 以后每次启动（以及下一次升级）都保留当前版本标记。
    await chrome.storage.local.set({ [ACTIVE_VERSION_KEY]: current });
  }
  const fresh = await chrome.storage.local.get(UPDATE_NOTICE_KEY);
  if (fresh?.[UPDATE_NOTICE_KEY] && !fresh[UPDATE_NOTICE_KEY].seen) await showUpdateBadge();
}
queueVersionCheck(() => checkVersionAndBadge()).catch(() => {});

function claimUpdateNotice() {
  const job = updateClaimQueue.then(async () => {
    // 浏览器唤醒后台后，先完成版本兜底检查，避免首个页面抢在提醒生成前查询。
    await queueVersionCheck(() => checkVersionAndBadge());
    const data = await chrome.storage.local.get(UPDATE_NOTICE_KEY);
    const notice = data?.[UPDATE_NOTICE_KEY];
    if (!notice || notice.seen) return null;
    const claimed = { ...notice, seen: true, seenAt: Date.now() };
    await chrome.storage.local.set({ [UPDATE_NOTICE_KEY]: claimed });
    await clearUpdateBadge();
    // 把升级后的真实 Pro 结论一并带给横幅：升级不清授权，横幅也能如实说明。
    return { ...claimed, pro: (await licenseStatus()).pro };
  });
  updateClaimQueue = job.catch(() => {});
  return job;
}

function send(tabId, type) {
  chrome.tabs.sendMessage(tabId, { type }).catch(() => {
    // chrome:// 等页面没有注入内容脚本，忽略即可。
  });
}
