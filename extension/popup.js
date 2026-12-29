(() => {
  'use strict';
  const REPO = 'https://github.com/mouyansuanyan/pixel-cat-run';
  const $ = (id) => document.getElementById(id);

  async function openPassport() {
    await chrome.tabs.create({ url: chrome.runtime.getURL('unlock.html') });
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
  $('starBtn').addEventListener('click', async () => {
    await chrome.tabs.create({ url: REPO });
    window.close();
  });
})();
