/**
 * Popup 页面逻辑
 */
document.addEventListener('DOMContentLoaded', () => {
  // ── 元素引用 ──
  const el = {
    btnFetch:      document.getElementById('btnFetch'),
    btnSummarize:  document.getElementById('btnSummarize'),
    btnReFetch:    document.getElementById('btnReFetch'),
    btnPublish:    document.getElementById('btnPublish'),
    btnCopy:       document.getElementById('btnCopy'),
    btnSaveSettings: document.getElementById('btnSaveSettings'),
    videoCard:     document.getElementById('videoCard'),
    videoInfo:     document.getElementById('videoInfo'),
    publishActions: document.getElementById('publishActions'),
    summaryCard:   document.getElementById('summaryCard'),
    summaryResult: document.getElementById('summaryResult'),
    statusMsg:     document.getElementById('statusMsg'),
    inputApiKey:   document.getElementById('inputApiKey'),
    inputApiUrl:   document.getElementById('inputApiUrl'),
    inputModel:    document.getElementById('inputModel'),
    inputPrompt:   document.getElementById('inputPrompt'),
    providerTags:  document.getElementById('providerTags'),
  };

  // ── 状态 ──
  let currentData = null;
  let summaryData = null;

  // ── 初始化 ──
  loadSettings();
  updateStep(1, 'active');

  // ── Tab 切换 ──
  document.querySelectorAll('.tab-item').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab-item').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
    });
  });

  // ── 服务商预设 ──
  el.providerTags.querySelectorAll('.preset-tag').forEach(tag => {
    tag.addEventListener('click', () => {
      el.providerTags.querySelectorAll('.preset-tag').forEach(t => t.classList.remove('active'));
      tag.classList.add('active');
      if (tag.dataset.url !== 'custom') {
        el.inputApiUrl.value = tag.dataset.url;
        el.inputModel.value = tag.dataset.model;
      }
    });
  });

  // ── 获取字幕 ──
  el.btnFetch.addEventListener('click', async () => {
    el.btnFetch.disabled = true;
    el.btnFetch.textContent = '正在获取...';
    showStatus('正在获取视频信息和字幕...', 'info');

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

      if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://') || tab.url.startsWith('about:')) {
        showStatus('请先打开视频网页！', 'error');
        el.btnFetch.disabled = false;
        el.btnFetch.textContent = '获取视频字幕';
        return;
      }

      const response = await chrome.runtime.sendMessage({ action: 'fetchVideoContent', tabId: tab.id });

      if (response?.success) {
        currentData = response.data;
        updateVideoCard(currentData);
        updateStep(1, 'done');
        updateStep(2, 'active');
        el.btnFetch.style.display = 'none';
        el.publishActions.style.display = 'block';

        if (currentData.subtitle) {
          showStatus(`成功获取字幕（${currentData.subtitleSource}），共 ${currentData.subtitle.length} 字`, 'success');
        } else {
          showStatus(currentData.subtitleError || '该视频没有CC字幕，将仅基于视频标题和简介进行总结', 'warning');
        }
      } else {
        showStatus(response?.error || '获取失败', 'error');
        updateStep(1, 'active');
      }
    } catch (e) {
      showStatus('通信失败，请刷新页面后重试: ' + e.message, 'error');
    } finally {
      el.btnFetch.disabled = false;
      el.btnFetch.textContent = '获取视频字幕';
    }
  });

  // ── 重新获取 ──
  el.btnReFetch.addEventListener('click', () => {
    fullReset();
  });

  // ── AI 总结 ──
  el.btnSummarize.addEventListener('click', async () => {
    if (!currentData) return;

    const settings = await getSettingsFromBg();
    if (!settings.apiKey) {
      showStatus('请先在设置中配置API Key！', 'error');
      return;
    }

    const publishTypeRadio = document.querySelector('input[name="publishType"]:checked');
    const publishType = publishTypeRadio ? publishTypeRadio.value : 'weitoutiao';

    el.btnSummarize.disabled = true;
    el.btnSummarize.textContent = 'AI总结中...';
    const label = publishType === 'weitoutiao' ? '微头条风格' : '文章风格';
    showStatus(`正在调用AI生成${label}文案，请稍候...`, 'info');

    try {
      const response = await chrome.runtime.sendMessage({
        action: 'summarizeContent',
        data: currentData,
        publishType: publishType
      });

      if (response?.success) {
        summaryData = response.data;
        el.summaryResult.textContent = summaryData.rawContent;
        el.summaryCard.style.display = 'block';
        updateStep(2, 'done');
        updateStep(3, 'active');
        showStatus('AI总结完成！', 'success');
      } else {
        showStatus(response?.error || 'AI总结失败', 'error');
      }
    } catch (e) {
      showStatus('总结失败: ' + e.message, 'error');
    } finally {
      el.btnSummarize.disabled = false;
      el.btnSummarize.textContent = 'AI总结';
    }
  });

  // ── 发布到头条 ──
  el.btnPublish.addEventListener('click', async () => {
    if (!summaryData) return;

    el.btnPublish.disabled = true;
    el.btnPublish.textContent = '正在打开头条...';

    const publishTypeRadio = document.querySelector('input[name="publishType"]:checked');
    const publishType = publishTypeRadio ? publishTypeRadio.value : 'weitoutiao';

    const label = publishType === 'weitoutiao' ? '微头条' : '文章';
    showStatus(`正在打开今日头条${label}发布页并自动填充内容...`, 'info');

    try {
      const response = await chrome.runtime.sendMessage({
        action: 'openToutiao',
        data: {
          title: summaryData.title,
          content: summaryData.content,
          publishType: publishType
        }
      });

      if (response?.success) {
        updateStep(3, 'done');
        showStatus('已打开头条发布页，内容正在自动填充中...', 'success');
      } else {
        showStatus(response?.error || '打开头条失败', 'error');
      }
    } catch (e) {
      showStatus('发布失败: ' + e.message, 'error');
    } finally {
      el.btnPublish.disabled = false;
      el.btnPublish.textContent = '发布到头条';
    }
  });

  // ── 复制 ──
  el.btnCopy.addEventListener('click', () => {
    if (!summaryData) return;
    navigator.clipboard.writeText(summaryData.rawContent).then(() => {
      showStatus('已复制到剪贴板！', 'success');
    }).catch(() => {
      showStatus('复制失败，请手动选择文本复制', 'error');
    });
  });

  // ── 保存设置 ──
  el.btnSaveSettings.addEventListener('click', async () => {
    const settings = {
      apiKey: el.inputApiKey.value.trim(),
      apiUrl: el.inputApiUrl.value.trim(),
      model: el.inputModel.value.trim(),
      customPrompt: el.inputPrompt.value.trim()
    };

    if (!settings.apiKey) {
      showSettingsMsg('请填写API Key', 'error');
      return;
    }

    el.btnSaveSettings.disabled = true;
    el.btnSaveSettings.textContent = '保存中...';

    try {
      const response = await chrome.runtime.sendMessage({
        action: 'saveSettings',
        data: settings
      });

      if (response?.success) {
        showSettingsMsg('设置已保存！', 'success');
      } else {
        showSettingsMsg('保存失败: ' + (response?.error || '未知错误'), 'error');
      }
    } catch (e) {
      showSettingsMsg('保存失败: ' + e.message, 'error');
    } finally {
      el.btnSaveSettings.disabled = false;
      el.btnSaveSettings.textContent = '保存设置';
    }
  });

  // ============================================================
  //  辅助函数
  // ============================================================

  function updateVideoCard(data) {
    const info = data.videoInfo;
    const subtitleStatus = data.subtitle
      ? '<span class="subtitle-status found">已获取字幕</span>'
      : '<span class="subtitle-status not-found">无字幕</span>';

    el.videoInfo.innerHTML = [
      `<div><span class="label">标题：</span><span class="value">${escapeHtml(info.title || '未知')}</span></div>`,
      `<div><span class="label">作者：</span><span class="value">${escapeHtml(info.author || '未知')}</span></div>`,
      info.duration ? `<div><span class="label">时长：</span><span class="value">${escapeHtml(info.duration)}</span></div>` : '',
      `<div>${subtitleStatus}</div>`,
    ].join('');
    el.videoCard.style.display = 'block';
  }

  /** 防止 XSS */
  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function updateStep(num, state) {
    const step = document.getElementById(`step${num}`);
    step.className = 'step ' + state;
    if (state === 'done') {
      step.querySelector('.step-dot').textContent = '\u2713';
    }
  }

  function resetSteps() {
    for (let i = 1; i <= 3; i++) {
      const step = document.getElementById(`step${i}`);
      step.className = 'step' + (i === 1 ? ' active' : '');
      step.querySelector('.step-dot').textContent = i;
    }
  }

  /** 完全重置所有状态，回到初始界面 */
  function fullReset() {
    currentData = null;
    summaryData = null;
    el.videoCard.style.display = 'none';
    el.publishActions.style.display = 'none';
    el.summaryCard.style.display = 'none';
    el.btnFetch.style.display = '';
    el.statusMsg.innerHTML = '';
    resetSteps();
  }

  function showStatus(msg, type) {
    const iconMap = { error: '\u274C', success: '\u2705', warning: '\u26A0\uFE0F', info: '\u2139\uFE0F' };
    const icon = iconMap[type] || iconMap.info;
    el.statusMsg.innerHTML = `<div class="status-msg status-${type}">${icon} ${msg}</div>`;
  }

  function showSettingsMsg(msg, type) {
    const icon = type === 'error' ? '\u274C' : '\u2705';
    const container = el.btnSaveSettings.parentElement;
    const existing = container.querySelector('.settings-msg');
    if (existing) existing.remove();
    const div = document.createElement('div');
    div.className = `status-msg status-${type} settings-msg`;
    div.textContent = `${icon} ${msg}`;
    container.appendChild(div);
    setTimeout(() => div.remove(), 3000);
  }

  async function loadSettings() {
    const settings = await getSettingsFromBg();
    el.inputApiKey.value = settings.apiKey || '';
    el.inputApiUrl.value = settings.apiUrl || 'https://api.deepseek.com/v1/chat/completions';
    el.inputModel.value = settings.model || 'deepseek-chat';
    el.inputPrompt.value = settings.customPrompt || '';

    // 更新预设标签高亮
    el.providerTags.querySelectorAll('.preset-tag').forEach(tag => {
      if (tag.dataset.url === settings.apiUrl) {
        el.providerTags.querySelectorAll('.preset-tag').forEach(t => t.classList.remove('active'));
        tag.classList.add('active');
      }
    });
  }

  async function getSettingsFromBg() {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'getSettings' });
      return response || {};
    } catch (e) {
      console.error('[popup] 获取设置失败:', e);
      return {};
    }
  }
});
