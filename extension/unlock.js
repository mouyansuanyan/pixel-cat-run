(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const store = chrome.storage.local;
  const SKINS = ['black', 'orange', 'white', 'tuxedo'];
  const REPO = 'https://github.com/mouyansuanyan/pixel-cat-run';
  let toastTimer = 0;
  const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
  function say(text) {
    $('status').textContent = text;
    const el = $('toast');
    if (el) {
      el.textContent = text;
      el.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
    }
  }

  function syncSkinStage(name) {
    document.querySelectorAll('#skinStage .skin-item').forEach((el) => {
      const on = el.dataset.skin === name;
      el.classList.toggle('active', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  async function draw() {
    const data = await store.get({ preferredCat: 'black', scores: [], player: '黑猫' });
    const skin = SKINS.includes(data.preferredCat) ? data.preferredCat : 'black';
    $('skin').value = skin;
    syncSkinStage(skin);
    const rows = Array.isArray(data.scores) ? data.scores : [];
    $('list').innerHTML = rows.slice(0, 10).map((r) =>
      `<li><span class="who">${escapeHTML(r?.name || '黑猫')}</span><span class="ms">${(Number(r?.ms) / 1000).toFixed(2)} 秒</span></li>`).join('')
      || '<li class="empty">暂无成绩 · 回到网页按 F 开始小鱼干挑战</li>';
    if ($('playerName').value !== (data.player || '黑猫')) $('playerName').value = data.player || '黑猫';
    const ver = 'v' + (chrome.runtime.getManifest?.().version || '2.14.0');
    $('ver').textContent = ver;
    $('footVer').textContent = ver;
  }

  async function drawPrefs() {
    const prefs = await store.get({ soundEnabled: false, reduceMotion: false });
    $('soundToggle').checked = !!prefs.soundEnabled;
    $('calmToggle').checked = !!prefs.reduceMotion;
  }

  $('refresh').onclick = async () => {
    await Promise.all([draw(), drawPrefs()]);
    say('状态已刷新，全部玩法都会直接开放');
  };
  $('soundToggle').addEventListener('change', async (e) => {
    const on = e.target.checked;
    await store.set({ soundEnabled: on });
    say(on ? '游戏音效已开启，新网页和下一次按键生效（游戏里按 M 也能切换）' : '游戏音效已关闭');
  });
  $('calmToggle').addEventListener('change', async (e) => {
    const on = e.target.checked;
    await store.set({ reduceMotion: on });
    say(on ? '已减少动态：收起拖尾、残影、粒子和尾巴摆动，移动照常' : '已恢复完整动态效果');
  });
  $('skin').addEventListener('change', (e) => syncSkinStage(e.target.value));
  document.querySelectorAll('#skinStage .skin-item').forEach((el) => {
    el.addEventListener('click', () => {
      $('skin').value = el.dataset.skin;
      syncSkinStage(el.dataset.skin);
    });
  });
  $('saveSkin').onclick = async () => {
    const skin = SKINS.includes($('skin').value) ? $('skin').value : 'black';
    await store.set({ preferredCat: skin });
    syncSkinStage(skin);
    say('皮肤已保存，新打开的网页生效');
  };
  $('saveName').onclick = async () => {
    const name = ($('playerName').value || '').trim().slice(0, 10) || '黑猫';
    await store.set({ player: name });
    say('下局昵称已保存：' + name);
  };
  $('clearScores').onclick = async () => {
    await store.remove('scores');
    await draw();
    say('本机小鱼干成绩已清空');
  };
  $('starBtn').href = REPO;
  $('repoBtn').href = REPO;

  Promise.all([draw(), drawPrefs()]).catch(() => say('暂时无法读取设置，请点「刷新状态」重试'));
  store.onChanged?.addListener(() => { Promise.all([draw(), drawPrefs()]).catch(() => {}); });
})();
