/* 像素黑猫 · 早期按键门卫
 * 这段脚本在 document_start 就注册到 window 的捕获阶段，比视频网站的播放器快捷键更早。
 * 是否接管由 ui.js 提供：只有猫真的显示在屏幕上时才拦住游戏按键；
 * 未开猫、猫已隐藏、正在输入或带 Ctrl/Alt/Meta 的组合键，一律原样交还网页。
 */
(() => {
  'use strict';

  const GAME_KEYS = new Set([
    'KeyA', 'KeyD', 'KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
    'Space', 'ShiftLeft', 'ShiftRight', 'KeyK', 'KeyR', 'KeyM', 'KeyG', 'KeyH',
    'KeyF', 'KeyT', 'Escape'
  ]);

  // ui.js 在同一个隔离世界里补齐这三个回调；网页自己的脚本碰不到它们。
  const guard = globalThis.__pixelCatKeyGuard = {
    shouldCapture: null,
    onDown: null,
    onUp: null
  };

  // 记下由游戏接管的按键。即使按 H 隐藏、按 Esc 退出后状态马上变了，
  // 对应的 keyup 也仍然收干净，不会等松手才去触发播放器快捷键。
  const held = new Set();

  window.addEventListener('keydown', (e) => {
    if (!GAME_KEYS.has(e.code)) return;
    if (!held.has(e.code)) {
      if (typeof guard.shouldCapture !== 'function' || !guard.shouldCapture(e)) return;
      held.add(e.code);
    }
    // 先挡住：浏览器对原生 <video> 的默认动作（空格/方向键），以及网站挂在
    // window/document/播放器元素上的快捷键监听。比这里更晚注册的监听器都收不到这次事件。
    e.preventDefault();
    e.stopImmediatePropagation();
    if (typeof guard.onDown === 'function') guard.onDown(e);
  }, true);

  window.addEventListener('keyup', (e) => {
    if (!held.delete(e.code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (typeof guard.onUp === 'function') guard.onUp(e);
  }, true);

  window.addEventListener('blur', () => held.clear(), true);
})();
