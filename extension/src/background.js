/* 像素黑猫跑酷 · 后台
 * 全部功能免费开放：没有支付、激活码、付费授权检查或联网验证。
 * 这里只负责：工具栏/快捷键开关、打开护照，以及每个新版本的一次性更新提醒。
 */
'use strict';

function send(tabId, type, extra = {}) {
  if (!tabId) return;
  return chrome.tabs.sendMessage(tabId, { type, ...extra }).catch(() => {
    // chrome:// 等页面没有内容脚本，忽略。
  });
}

chrome.action.onClicked.addListener((tab) => {
  if (tab?.id) send(tab.id, 'toggle-play');
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  if (command === 'toggle-play') send(tab.id, 'toggle-play');
  if (command === 'toggle-hide') send(tab.id, 'toggle-hide');
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === 'open-passport') {
    chrome.runtime.openOptionsPage();
    reply({ ok: true });
    return;
  }
  if (msg?.type === 'claim-update-notice') {
    claimUpdateNotice().then(reply, () => reply(null));
    return true;
  }
});

// ---- 版本更新提醒 ----------------------------------------------------------
// onInstalled(update) 由浏览器在升级完成时触发；只写提醒和角标，绝不清理用户数据。
const UPDATE_NOTICE_KEY = 'catUpdateNotice';
const ACTIVE_VERSION_KEY = 'catActiveVersion';
let updateClaimQueue = Promise.resolve();
let versionQueue = Promise.resolve();

async function showUpdateBadge() {
  try {
    await chrome.action.setBadgeBackgroundColor({ color: '#ff9f43' });
    await chrome.action.setBadgeText({ text: '新' });
    await chrome.action.setTitle({ title: '像素黑猫跑酷 · 有新版本，点开查看更新提醒' });
  } catch (_) { /* 旧内核不支持徽标时，仅依赖页面提醒。 */ }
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
  await chrome.storage.local.set({ [ACTIVE_VERSION_KEY]: current });
  const old = await chrome.storage.local.get(UPDATE_NOTICE_KEY);
  if (old?.[UPDATE_NOTICE_KEY]?.id === id) return;
  await chrome.storage.local.set({
    [UPDATE_NOTICE_KEY]: { id, from: previousVersion, to: current, at: Date.now(), seen: false }
  });
  await showUpdateBadge();
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    if (t.id != null) chrome.tabs.sendMessage(t.id, { type: 'cat-update-available' }).catch(() => {});
  }
}

function queueVersionCheck(task) {
  const job = versionQueue.then(task);
  versionQueue = job.catch(() => {});
  return job;
}

chrome.runtime.onInstalled.addListener((details) => {
  queueVersionCheck(async () => {
    // 清理更早版本桌宠遗留的开关；不碰皮肤、音效、成绩或任何用户文件。
    await chrome.storage.local.remove(['desktopCat', 'desktopAuto']);
    const current = chrome.runtime.getManifest().version;
    if (details.reason === 'update') {
      await publishUpdateNotice(details.previousVersion, current);
    } else if (details.reason === 'install') {
      await chrome.storage.local.set({ [ACTIVE_VERSION_KEY]: current });
    }
  }).catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  queueVersionCheck(() => checkVersionAndBadge()).catch(() => {});
});

async function checkVersionAndBadge() {
  const current = chrome.runtime.getManifest().version;
  const data = await chrome.storage.local.get([ACTIVE_VERSION_KEY, UPDATE_NOTICE_KEY]);
  if (data[ACTIVE_VERSION_KEY] && data[ACTIVE_VERSION_KEY] !== current) {
    await publishUpdateNotice(data[ACTIVE_VERSION_KEY], current);
  } else if (!data[ACTIVE_VERSION_KEY]) {
    await chrome.storage.local.set({ [ACTIVE_VERSION_KEY]: current });
  }
  const fresh = await chrome.storage.local.get(UPDATE_NOTICE_KEY);
  if (fresh?.[UPDATE_NOTICE_KEY] && !fresh[UPDATE_NOTICE_KEY].seen) await showUpdateBadge();
}
queueVersionCheck(() => checkVersionAndBadge()).catch(() => {});

function claimUpdateNotice() {
  const job = updateClaimQueue.then(async () => {
    await queueVersionCheck(() => checkVersionAndBadge());
    const data = await chrome.storage.local.get(UPDATE_NOTICE_KEY);
    const notice = data?.[UPDATE_NOTICE_KEY];
    if (!notice || notice.seen) return null;
    const claimed = { ...notice, seen: true, seenAt: Date.now() };
    await chrome.storage.local.set({ [UPDATE_NOTICE_KEY]: claimed });
    await clearUpdateBadge();
    return claimed;
  });
  updateClaimQueue = job.catch(() => {});
  return job;
}
