/**
 * 今日头条内容发布页面脚本
 * 支持两种发布类型：
 * - 文章：https://mp.toutiao.com/profile_v4/graphic/publish
 * - 微头条：https://mp.toutiao.com/profile_v4/weitoutiao/publish
 */

(function () {
  'use strict';

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'fillContent') {
      fillContent(request.data).then(sendResponse);
      return true;
    }
    if (request.action === 'checkPublishPage') {
      checkPublishPage().then(sendResponse);
      return true;
    }
  });

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * 检查当前是否在发布页面
   */
  async function checkPublishPage() {
    const url = window.location.href;
    const isArticlePage = url.includes('mp.toutiao.com/profile_v4/graphic/publish');
    const isWeitoutiaoPage = url.includes('mp.toutiao.com/profile_v4/weitoutiao/publish');
    return { success: true, data: { isPublishPage: isArticlePage || isWeitoutiaoPage, pageType: isWeitoutiaoPage ? 'weitoutiao' : 'article' } };
  }

  /**
   * 判断当前页面类型
   */
  function getPageType() {
    if (window.location.href.includes('weitoutiao')) return 'weitoutiao';
    return 'article';
  }

  /**
   * 自动填充内容到头条发布页（文章 / 微头条）
   */
  async function fillContent(data) {
    const pageType = getPageType();

    if (pageType === 'weitoutiao') {
      return await fillWeitoutiao(data);
    } else {
      return await fillArticle(data);
    }
  }

  // ============================================================
  //  文章（图文）发布
  // ============================================================

  /**
   * 填充文章（图文）发布页
   */
  async function fillArticle(data) {
    const steps = { title: false, body: false, cover: false, preview: false, confirm: false };
    const errors = [];

    try {
      const { title, content } = data;

      await waitForEditor({ checkTitle: true });
      await sleep(2000);

      // 1. 填充标题
      try {
        steps.title = await fillTitle(title);
        if (!steps.title) errors.push('标题填充失败');
      } catch (e) { errors.push('标题填充异常: ' + e.message); }

      // 2. 填充正文
      try {
        steps.body = await fillBody(content);
        if (!steps.body) errors.push('正文填充失败');
      } catch (e) { errors.push('正文填充异常: ' + e.message); }

      // 3. 选择"无封面"
      try {
        steps.cover = await selectNoCover();
        if (!steps.cover) errors.push('封面选择失败');
      } catch (e) { errors.push('封面选择异常: ' + e.message); }

      // 4. 点击"预览并发布"
      if (steps.title && steps.body) {
        await sleep(500);
        try {
          steps.preview = await clickPreviewAndPublish();
          if (!steps.preview) errors.push('预览并发布按钮点击失败');
        } catch (e) { errors.push('预览发布异常: ' + e.message); }
      }

      // 5. 点击确认弹窗的"发布"
      if (steps.preview) {
        await sleep(1500);
        try {
          steps.confirm = await clickConfirmPublish();
          if (!steps.confirm) errors.push('确认发布按钮点击失败');
        } catch (e) { errors.push('确认发布异常: ' + e.message); }
      }

      return {
        success: true,
        data: {
          titleFilled: steps.title,
          contentFilled: steps.body,
          coverSelected: steps.cover,
          previewClicked: steps.preview,
          finalPublishClicked: steps.confirm,
          pageType: 'article',
          warnings: errors.length > 0 ? errors : undefined
        }
      };
    } catch (e) {
      return { success: false, error: '填充文章失败: ' + e.message };
    }
  }

  // ============================================================
  //  微头条发布
  // ============================================================

  /**
   * 填充微头条发布页
   * 微头条格式：标题 + 换行 + 正文 合为一个内容体，无需封面
   */
  async function fillWeitoutiao(data) {
    const errors = [];

    try {
      const { title, content } = data;

      // 微头条没有独立标题栏，将标题和正文合并
      const mergedContent = title + '\n\n' + content;

      // 等待页面加载
      await waitForEditor({ checkTitle: false });
      await sleep(2000);

      let bodyFilled = false;
      let publishClicked = false;

      // 1. 填充微头条正文
      try {
        bodyFilled = await fillWeitoutiaoBody(mergedContent);
        if (!bodyFilled) errors.push('微头条正文填充失败');
      } catch (e) { errors.push('微头条正文填充异常: ' + e.message); }

      // 2. 点击发布
      if (bodyFilled) {
        await sleep(500);
        try {
          publishClicked = await clickWeitoutiaoPublish();
          if (!publishClicked) errors.push('发布按钮点击失败');
        } catch (e) { errors.push('发布按钮点击异常: ' + e.message); }
      }

      return {
        success: true,
        data: {
          bodyFilled,
          publishClicked,
          pageType: 'weitoutiao',
          warnings: errors.length > 0 ? errors : undefined
        }
      };
    } catch (e) {
      return { success: false, error: '填充微头条失败: ' + e.message };
    }
  }

  /**
   * 等待编辑器加载
   * @param {{ checkTitle?: boolean }} opts  - checkTitle: 是否额外等待标题 textarea
   */
  function waitForEditor({ checkTitle } = {}) {
    const TIMEOUT = 20000;
    const INTERVAL = 500;

    return new Promise((resolve) => {
      const check = () => {
        const hasEditor = document.querySelector('.ProseMirror')
          || document.querySelector('[contenteditable="true"]')
          || document.querySelector('.ql-editor')
          || document.querySelector('textarea');

        if (hasEditor) { resolve(); return; }

        if (checkTitle) {
          const hasTitle = document.querySelector('textarea[placeholder*="标题"]')
            || document.querySelector('textarea[placeholder*="文章标题"]');
          if (hasTitle) { resolve(); return; }
        }

        setTimeout(check, INTERVAL);
      };
      setTimeout(resolve, TIMEOUT);
      check();
    });
  }

  /**
   * 填充微头条正文（合并标题+内容到编辑区）
   */
  async function fillWeitoutiaoBody(mergedContent) {
    // 使用统一的富文本编辑器填充链路（微头条编辑器较小，降低高度阈值）
    if (await fillRichEditor(textToHtml(mergedContent), 50)) {
      return true;
    }

    // 额外方式：尝试 textarea
    const textareas = document.querySelectorAll('textarea');
    for (const ta of textareas) {
      if (ta.offsetParent !== null && !ta.readOnly && ta.offsetHeight > 100) {
        fillTextarea(ta, mergedContent);
        await sleep(300);
        if (ta.value && ta.value.trim().length > 0) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * 点击微头条发布按钮
   */
  async function clickWeitoutiaoPublish() {
    // 常见微头条发布按钮选择器
    const btnSelectors = [
      '.publish-btn',
      '.byte-btn-primary',
      'button.publish-btn',
      '[class*="publish"] button',
    ];

    for (const selector of btnSelectors) {
      try {
        const btn = await waitForElement(selector, 8000);
        if (btn && !btn.disabled && btn.offsetParent !== null) {
          const text = btn.textContent?.trim();
          if (text === '发布' || text === '确认发布' || text === '发表') {
            btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
            await sleep(500);
            btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            await sleep(50);
            btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
            await sleep(50);
            btn.click();
            await sleep(800);
            return true;
          }
        }
      } catch (e) { /* continue */ }
    }

    // 降级：查找所有按钮，找文本为"发布"的
    const buttons = document.querySelectorAll('button, span[role="button"]');
    for (const btn of buttons) {
      const text = btn.textContent?.trim();
      if ((text === '发布' || text === '发表') && btn.offsetParent !== null) {
        btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
        await sleep(300);
        btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        await sleep(50);
        btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        await sleep(50);
        btn.click();
        await sleep(800);
        return true;
      }
    }

    return false;
  }

  // ============================================================
  //  共享工具函数
  // ============================================================

  /**
   * 填充标题
   * 头条发布页标题是 textarea，placeholder="请输入文章标题（2～30个字）"
   */
  async function fillTitle(title) {
    // 精确匹配头条标题 textarea
    const titleSelectors = [
      'textarea[placeholder*="请输入文章标题"]',
      'textarea[placeholder*="标题"]',
      '.publish-editor-title textarea',
      '.assistant-title textarea',
      '.title-wrapper textarea',
    ];

    for (const selector of titleSelectors) {
      const el = document.querySelector(selector);
      if (el) {
        fillTextarea(el, title);
        await sleep(300);
        if (el.value && el.value.trim().length > 0) {
          return true;
        }
      }
    }

    // 降级：遍历所有 textarea 查找标题
    const allTextareas = document.querySelectorAll('textarea');
    for (const ta of allTextareas) {
      const placeholder = ta.placeholder || '';
      if (placeholder.includes('标题') || placeholder.includes('title')) {
        fillTextarea(ta, title);
        await sleep(300);
        if (ta.value && ta.value.trim().length > 0) {
          return true;
        }
      }
    }

    // 再降级：查找第一个可见的小 textarea（标题框通常行数少）
    for (const ta of allTextareas) {
      if (ta.offsetParent !== null && !ta.readOnly && ta.offsetHeight < 100) {
        fillTextarea(ta, title);
        await sleep(300);
        if (ta.value && ta.value.trim().length > 0) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * 填充 textarea（兼容 React/Vue 框架的值绑定）
   */
  function fillTextarea(el, value) {
    el.focus();
    // 使用原生 setter 触发框架的响应式更新
    try {
      const nativeSetter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype, 'value'
      )?.set;
      if (nativeSetter) {
        nativeSetter.call(el, value);
      } else {
        el.value = value;
      }
    } catch {
      // 原生 setter 不可用时降级为直接赋值
      el.value = value;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  /**
   * 将纯文本按行转为 HTML 段落
   * "行1\n行2" → "<p>行1</p><p>行2</p>"
   */
  function textToHtml(text) {
    return text
      .split('\n')
      .filter(line => line.trim())
      .map(line => `<p>${line}</p>`)
      .join('');
  }

  /**
   * 填充正文内容（文章编辑器）
   */
  async function fillBody(content) {
    // 使用统一的富文本编辑器填充链路
    if (await fillRichEditor(textToHtml(content))) {
      return true;
    }

    // 额外方式：Quill 编辑器
    const quillEditor = document.querySelector('.ql-editor');
    if (quillEditor) {
      quillEditor.focus();
      quillEditor.innerHTML = content.replace(/\n/g, '<br>');
      quillEditor.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(200);
      if (quillEditor.textContent.trim().length > 0) return true;
    }

    return false;
  }

  /**
   * 选择"无封面"
   *
   * 头条文章发布页使用 Garfish 微前端架构，封面区域由字节跳动
   * 内部组件库渲染（非标准 <input type="radio">），且异步加载。
   *
   * 应对策略：
   * 1. 只找包含"无封面"文本的可点击元素，不假定是 radio
   * 2. 主动等待封面区域渲染完毕（轮询 + 超时）
   * 3. 对找到的元素发送完整事件序列（mousedown → mouseup → click → change）
   * 4. 多层级回溯：自身 → 父级 → 祖父级，逐层尝试点击
   */
  async function selectNoCover() {
    // ── 等待封面区域出现（Garfish 微前端可能延迟加载）──
    const coverEl = await waitForNoCoverElement(15000);
    if (!coverEl) {
      // 15 秒超时仍找不到"无封面"文本 — 可能页面已默认无封面或不需要封面
      console.log('[selectNoCover] 未找到封面选项，假定默认无需封面');
      return true;
    }

    // ── 尝试点击（自身 + 向上 5 层父级）──
    const events = [
      { type: 'mousedown', init: { bubbles: true, cancelable: true } },
      { type: 'mouseup',   init: { bubbles: true, cancelable: true } },
      { type: 'click',     init: { bubbles: true, cancelable: true } },
    ];

    let target = coverEl;
    for (let depth = 0; depth <= 5 && target && target !== document.body; depth++) {
      // 在当前层级找最近的可交互容器
      const candidate = target.closest?.(
        'label, button, [role="radio"], [role="button"], ' +
        '.byte-radio, .byte-tag, .radio-item, .cover-option, ' +
        '[class*="radio"], [class*="option"], [class*="tab"], [class*="item"]'
      ) || target;

      // 发送完整鼠标事件链
      for (const evt of events) {
        candidate.dispatchEvent(new MouseEvent(evt.type, evt.init));
        await sleep(40);
      }

      // 同时发送 change / input（兼容 Vue / React / 自研组件）
      candidate.dispatchEvent(new Event('change', { bubbles: true }));
      candidate.dispatchEvent(new Event('input',  { bubbles: true }));

      await sleep(400);

      // 验证是否选中成功
      if (isNoCoverSelected(coverEl)) {
        console.log(`[selectNoCover] 选中成功（depth=${depth}）`);
        return true;
      }

      // 页面跳转 = 成功
      if (document.hidden) return true;

      // 从 candidate 的父级继续向上爬，而非原始 coverEl
      target = candidate.parentElement;
    }

    // 所有策略都失败 — 但不阻塞后续流程，封面默认可能是"无封面"
    console.log('[selectNoCover] 所有策略均失败，假定默认无封面');
    return true;
  }

  /**
   * 等待页面中出现包含"无封面"文本的元素
   * 通过轮询 DOM 等待 Garfish 子应用渲染完毕
   */
  function waitForNoCoverElement(timeoutMs = 15000) {
    return new Promise((resolve) => {
      const deadline = Date.now() + timeoutMs;
      const poll = () => {
        // 查找所有包含"无封面"的元素（精确匹配文本节点）
        const candidates = findNoCoverElements();
        if (candidates.length > 0) {
          resolve(candidates[0]);
          return;
        }
        if (Date.now() > deadline) {
          resolve(null);
          return;
        }
        setTimeout(poll, 300);
      };
      poll();
    });
  }

  /**
   * 查找 DOM 中文本精确为"无封面"的元素
   * 返回去重后的最内层匹配元素列表
   */
  function findNoCoverElements() {
    const results = [];
    const allVisible = document.querySelectorAll(
      'span, label, div, button, p, li, a, [role="radio"], [role="tab"], ' +
      '.byte-radio, .byte-tag, .byte-tab, .byte-option'
    );

    for (const el of allVisible) {
      if (getDirectText(el) === '无封面') {
        results.push(el);
      }
    }

    // 去重：如果 a 是 b 的祖先，只保留更内层的 b
    return results.filter((el, idx, arr) =>
      !arr.some((other, otherIdx) => idx !== otherIdx && other.contains(el) && other !== el)
    );
  }

  /**
   * 获取元素的直接文本（不含子元素文本）
   * 只取当前节点的直接 textNode 内容
   */
  function getDirectText(el) {
    let text = '';
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent;
      }
    }
    return text.trim();
  }

  /**
   * 检查"无封面"是否已被选中
   * 通过检查元素本身及其祖先是否有选中态标记
   */
  function isNoCoverSelected(coverEl) {
    let node = coverEl;
    for (let i = 0; i < 6 && node && node !== document.body; i++) {
      const cls = node.className || '';
      const attr = (node.getAttribute('class') || '') + ' ' + (node.getAttribute('aria-checked') || '');
      if (/active|selected|checked|current|is-active|is-selected|is-checked|--active|--selected/i.test(cls + ' ' + attr)) {
        return true;
      }
      // 检查是否有特定属性
      if (node.getAttribute('aria-checked') === 'true') return true;
      if (node.hasAttribute('checked')) return true;

      node = node.parentElement;
    }
    return false;
  }

  /**
   * 点击"预览并发布"按钮
   * 头条发布页按钮结构：
   *   .publish-footer-content .publish-btn （确认选择器来自CSS hover规则）
   *   .byte-btn.publish-content
   *   button.byte-btn-primary
   */
  async function clickPreviewAndPublish() {
    // 先等待发布按钮出现（可能在底部固定栏，需要内容填完后才渲染）
    const btn = await waitForElement(
      '.publish-footer-content .publish-btn, .byte-btn.publish-content, button.publish-btn',
      10000
    );

    if (btn) {
      btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await sleep(500);

      for (let i = 0; i < 10; i++) {
        if (!btn.disabled && !btn.classList.contains('byte-btn-disabled')) {
          break;
        }
        await sleep(500);
      }

      // 模拟真实点击
      btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      await sleep(50);
      btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      await sleep(50);
      btn.click();
      await sleep(800);
      return true;
    }

    // 降级：通过文本查找"预览并发布"按钮
    const clickables = document.querySelectorAll('button, a[role="button"], span[role="button"], .byte-btn');
    for (const el of clickables) {
      const text = el.textContent?.trim();
      if (text === '预览并发布' || text === '预览并提交') {
        if (el.offsetParent !== null) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          await sleep(300);
          el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
          await sleep(50);
          el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
          await sleep(50);
          el.click();
          await sleep(800);
          return true;
        }
      }
    }

    return false;
  }

  /**
   * 点击确认发布按钮
   * 点击"预览并发布"后页面切换为内联确认状态（非弹窗），
   * 按钮在 .publish-footer-content 中，文本为"确认发布"
   */
  async function clickConfirmPublish() {
    // ── 等待确认发布按钮出现（页面从编辑态切换为确认态需要时间）──
    const btn = await waitForConfirmButton(15000);
    if (!btn) {
      console.log('[clickConfirmPublish] 超时未找到确认发布按钮');
      return false;
    }

    btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await sleep(500);

    // 等待按钮变为可点击（去除 disabled 状态）
    for (let i = 0; i < 10; i++) {
      if (!btn.disabled && !btn.classList.contains('byte-btn-disabled')) break;
      await sleep(500);
    }

    btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await sleep(50);
    btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await sleep(50);
    btn.click();
    await sleep(800);

    if (document.hidden) return true;
    return true;
  }

  /**
   * 轮询等待确认发布按钮出现
   */
  function waitForConfirmButton(timeoutMs = 15000) {
    const selectors = [
      // 实际 DOM：.publish-footer-content 中的主按钮
      '.publish-footer-content .byte-btn-primary',
      '.publish-btn-last',
      '.publish-footer-content .publish-btn-last',
      // 兜底：弹窗模式
      '.byte-modal .byte-btn-primary',
      '.byte-dialog .byte-btn-primary',
    ];

    return new Promise((resolve) => {
      const deadline = Date.now() + timeoutMs;
      const poll = () => {
        for (const sel of selectors) {
          const btn = document.querySelector(sel);
          if (btn) {
            const text = btn.textContent?.trim() || '';
            if (text === '确认发布' || text === '发布' || text === '确定' || text === '确认') {
              resolve(btn);
              return;
            }
          }
        }
        // 降级：遍历所有按钮找"确认发布"
        for (const b of document.querySelectorAll('button, .byte-btn')) {
          if (b.textContent?.trim() === '确认发布') {
            resolve(b);
            return;
          }
        }
        if (Date.now() > deadline) { resolve(null); return; }
        setTimeout(poll, 500);
      };
      poll();
    });
  }

  /**
   * 等待指定选择器的元素出现
   */
  function waitForElement(selectors, timeout = 10000) {
    return new Promise((resolve) => {
      const check = () => {
        const el = document.querySelector(selectors);
        if (el) {
          resolve(el);
          return;
        }
        setTimeout(check, 500);
      };
      setTimeout(() => resolve(null), timeout);
      check();
    });
  }

  /**
   * 填充富文本编辑器（ProseMirror → contenteditable 统一链路）
   * 返回 true 表示至少一种编辑器填充成功
   */
  async function fillRichEditor(htmlContent, minHeight = 100) {
    // 方式1：ProseMirror 编辑器（头条实际使用的编辑器）
    const proseMirror = document.querySelector('.ProseMirror');
    if (proseMirror) {
      proseMirror.focus();
      await sleep(100);
      proseMirror.innerHTML = '';
      await sleep(50);
      proseMirror.innerHTML = htmlContent;
      proseMirror.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(200);
      if (proseMirror.textContent.trim().length > 0) {
        return true;
      }
    }

    // 方式2：通用 contenteditable 元素
    const editors = document.querySelectorAll('[contenteditable="true"]');
    for (const editor of editors) {
      if (editor.offsetHeight < minHeight) continue;
      if (editor.tagName === 'TEXTAREA') continue;

      editor.focus();
      await sleep(100);
      editor.innerHTML = '';
      await sleep(50);
      editor.innerHTML = htmlContent;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(200);

      if (editor.textContent.trim().length > 0) {
        return true;
      }
    }

    return false;
  }

  // 通知 background 头条发布页已就绪
  chrome.runtime.sendMessage({ action: 'toutiaoPageReady', url: window.location.href });
})();
