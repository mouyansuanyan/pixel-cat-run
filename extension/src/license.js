/* 像素黑猫 · 授权状态
 * 本机离线验证，不需要账号。后台给出结论，页面只在状态真正变化时重挂玩法。
 */
(() => {
  const PC = window.PixelCat;
  const store = globalThis.chrome?.storage?.local;

  PC.license = {
    pro: false,
    isPro() { return this.pro; },

    async init(done) {
      if (!store) {
        this.pro = true;
        done();
        return;
      }

      let status = { pro: false, source: 'free' };
      const load = async () => {
        try {
          status = (await chrome.runtime.sendMessage({ type: 'cat-license-status' })) || { pro: false, source: 'free' };
          this.pro = status.pro === true;
          this.status = status;
        } catch {
          this.pro = false;
          this.status = { pro: false, source: 'free' };
          PC.ui.toast('授权读取失败，请刷新网页');
        }
      };
      const refresh = async () => {
        const old = this.pro;
        await load();
        if (old !== this.pro) PC.emit('license:change', this.pro);
      };

      await load();
      done();

      chrome.storage.onChanged.addListener(async (changes) => {
        if (!(changes.pass || changes.device || changes.catDevice || changes.catPass)) return;
        await refresh();
      });

      PC.on('mode:reset', async () => {
        await refresh();
      });
      // 激活成功会广播；也复用一个旧消息名，避免升级时漏掉已打开的页面。
      chrome.runtime.onMessage.addListener((msg) => {
        if (msg?.type === 'cat-cloud-update') refresh();
      });
    }
  };
})();
