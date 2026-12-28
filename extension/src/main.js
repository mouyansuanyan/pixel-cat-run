/* 像素黑猫 · 启动与模式切换
 * 三种状态：关闭（只有右下角按钮，不碰键盘）/ 玩猫中 / 隐藏（猫不可见，按键不接管）
 */
(() => {
  const PC = window.PixelCat;
  let raf = 0;
  let last = 0;

  function frame(t) {
    if (!PC.state.playing || document.hidden) {
      raf = 0;
      return;
    }
    const dt = Math.min((t - last) / 1000 || 0, 0.05);
    last = t;
    if (!PC.state.hidden) {
      PC.step(dt);
      PC.draw(PC.ui.ctx);
    }
    raf = requestAnimationFrame(frame);
  }

  function clearKeys() {
    PC.emit('mode:reset');
    const k = PC.state.keys;
    k.left = k.right = k.down = false;
  }

  PC.setPlaying = (v) => {
    const st = PC.state;
    if (v === st.playing) return;
    st.playing = v;
    st.hidden = false;
    clearKeys();
    if (v) {
      PC.ui.resize();
      PC.scan();
      PC.respawn();
      // 图片、视频、Canvas 或封闭组件里没有可识别的文字行，给第一次尝试的人一个明确解释。
      if (PC.state.platforms.length - 1 < 3) {
        PC.ui.toast('这里的落脚点有点少～换个文字更多的普通文章页试试', 5200);
      }
      PC.ui.showHint();
      last = performance.now();
      if (!raf) raf = requestAnimationFrame(frame);
      PC.scheduleScan(800);
    } else {
      PC.pauseScan();
      PC.ui.ctx.clearRect(0, 0, innerWidth, innerHeight);
    }
    PC.ui.sync();
  };

  PC.togglePlay = () => PC.setPlaying(!PC.state.playing);

  PC.setHidden = (v) => {
    const st = PC.state;
    if (!st.playing || v === st.hidden) return;
    st.hidden = v;
    clearKeys();
    PC.ui.ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!v) {
      PC.scan();
      PC.respawn();
      PC.scheduleScan(800);
    } else PC.pauseScan();
    PC.ui.sync();
  };

  PC.toggleHidden = () => PC.setHidden(!PC.state.hidden);

  // ---------------- 启动 ----------------
  PC.ui.init();
  PC.license.init(() => {
    PC.features.init();
    PC.ui.sync();
  });

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || !msg.type) return;
      if (msg.type === 'toggle-play') PC.togglePlay();
      if (msg.type === 'toggle-hide') {
        if (!PC.state.playing) PC.setPlaying(true);
        else PC.toggleHidden();
      }
      if (msg.type === 'cat-update-available') PC.ui.checkUpdateNotice();
    });
  }

  window.addEventListener('resize', () => {
    PC.ui.resize();
    if (PC.state.playing) PC.scheduleScan(150);
  });
  const layoutChanged = () => {
    if (PC.state.playing) PC.scheduleScan(350);
  };
  // 捕获阶段可收到内部滚动容器（overflow:auto / 聊天记录 / 表格）的 scroll；它们不冒泡到 window。
  document.addEventListener('scroll', layoutChanged, { capture: true, passive: true });
  window.addEventListener('scroll', layoutChanged, { passive: true });
  window.addEventListener('load', () => { if (PC.state.playing) PC.scheduleScan(250); });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { if (PC.state.playing) PC.scheduleScan(250); }).catch(() => {});
  }
  // 切到别的标签页/最小化时停掉动画帧和扫描定时器；回来先补扫一次再继续。
  document.addEventListener('visibilitychange', () => {
    if (!PC.state.playing) {
      if (!document.hidden) { PC.ui.showOnboarding(); PC.ui.checkUpdateNotice(); }
      return;
    }
    if (document.hidden) {
      PC.pauseScan();
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      return;
    }
    if (!PC.state.hidden) PC.scheduleScan(250);
    last = performance.now();
    if (!raf) raf = requestAnimationFrame(frame);
  });
  if (document.body) {
    new MutationObserver(() => {
      if (PC.state.playing) PC.scheduleScan(600);
    }).observe(document.body, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ['style', 'class', 'hidden']
    });
  }
})();
