(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let pro = false;

  function render() {
    $('tier').textContent = pro ? 'PRO 已解锁' : 'FREE 免费版';
    $('tier').classList.toggle('pro', pro);
    $('headline').textContent = pro ? '网页跑酷 · Pro 全开' : '网页跑酷 · 随时开跑';
    $('lead').textContent = pro
      ? '小鱼干挑战、三款皮肤和彩虹拖尾都已解锁，全都在浏览器里玩。'
      : '在当前网页的文字和边框上跑酷，基础玩法永久免费。';
    $('status').className = 'status' + (pro ? ' pro' : '');
    $('status').textContent = pro
      ? '● PRO 已解锁 · F 小鱼干挑战 · T 换肤 · 右键尾巴看本机纪录'
      : '● FREE 可玩 · 文字和边框跑酷 · 二段跳 / 冲刺 / 下穿 · 音效与减少动态';
  }

  async function refresh() {
    try {
      const state = await chrome.runtime.sendMessage({ type: 'cat-license-status' });
      pro = state?.pro === true;
    } catch {
      pro = false;
    }
    render();
  }

  async function openPassport() {
    await chrome.tabs.create({ url: chrome.runtime.getURL('unlock.html#proTitle') });
    window.close();
  }

  $('playBtn').addEventListener('click', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id != null) await chrome.tabs.sendMessage(tab.id, { type: 'toggle-play' });
    } catch {}
    window.close();
  });
  $('optionsBtn').addEventListener('click', openPassport);
  refresh();
})();
