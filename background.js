/**
 * Background Service Worker
 * 负责消息中转、数据存储、LLM API调用、脚本注入
 */

// ============================================================
//  常量
// ============================================================
const DEFAULTS = {
  apiUrl: 'https://api.deepseek.com/v1/chat/completions',
  model: 'deepseek-chat',
  temperature: 0.8,
  maxTokens: 3000,
};

// 重试 / 等待参数
const RETRY = {
  fillContentRetries: 3,
  fillContentInterval: 2000,
  toutiaoReadyDelay: 1500,
  pageLoadDelay: 2000,
};

// ============================================================
//  消息路由
// ============================================================
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  switch (request.action) {
    case 'summarizeContent':
      summarizeContent(request.data, request.publishType).then(sendResponse);
      return true;

    case 'saveSettings':
      saveSettings(request.data).then(sendResponse);
      return true;

    case 'getSettings':
      getSettings().then(sendResponse);
      return true;

    case 'openToutiao':
      openToutiaoAndFill(request.data).then(sendResponse);
      return true;

    case 'fetchVideoContent':
      fetchVideoContent(request.tabId).then(sendResponse);
      return true;

    case 'toutiaoPageReady':
      handleToutiaoReady(sender.tab);
      sendResponse({ success: true });
      break;

    default:
      sendResponse({ success: false, error: '未知操作: ' + request.action });
      break;
  }
});

// ============================================================
//  状态
// ============================================================
let pendingFillData = null;

// ============================================================
//  注入内容脚本并获取视频内容
// ============================================================
async function fetchVideoContent(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['content-video.js']
    });

    const data = results?.[0]?.result;
    if (data?.success) {
      return { success: true, data: data.data };
    }
    return { success: false, error: data?.error || '内容提取失败' };
  } catch (e) {
    return { success: false, error: '脚本注入失败: ' + e.message };
  }
}

// ============================================================
//  LLM API 调用
// ============================================================
async function summarizeContent(data, publishType) {
  try {
    const settings = await getSettings();
    const { apiKey, apiUrl, model, customPrompt } = settings;

    if (!apiKey) {
      return { success: false, error: '请先配置API Key' };
    }

    const { videoInfo, subtitle } = data;
    const videoTitle = videoInfo?.title || '未知标题';
    const videoDesc = videoInfo?.desc || '';

    const isWeitoutiao = (publishType === 'weitoutiao');

    const systemPrompt = customPrompt || getSystemPrompt(isWeitoutiao);
    const userPrompt = getUserPrompt(videoTitle, videoDesc, subtitle, isWeitoutiao);

    const finalApiUrl = apiUrl || DEFAULTS.apiUrl;
    const finalModel = model || DEFAULTS.model;

    const response = await fetch(finalApiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: finalModel,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        temperature: DEFAULTS.temperature,
        max_tokens: DEFAULTS.maxTokens
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return {
        success: false,
        error: `API调用失败 (${response.status}): ${errorData.error?.message || response.statusText}`
      };
    }

    const result = await response.json();
    const summaryText = result.choices?.[0]?.message?.content || '';

    if (!summaryText) {
      return { success: false, error: 'AI返回内容为空' };
    }

    // 解析标题和正文
    const lines = summaryText.split('\n').filter(l => l.trim());
    const articleTitle = lines[0].replace(/^#\s*/, '').trim().slice(0, 30);
    const articleContent = lines.slice(1).join('\n').trim();

    return {
      success: true,
      data: {
        title: articleTitle,
        content: articleContent,
        rawContent: summaryText
      }
    };
  } catch (e) {
    return { success: false, error: '总结失败: ' + e.message };
  }
}

// ============================================================
//  提示词
// ============================================================
function getSystemPrompt(isWeitoutiao) {
  if (isWeitoutiao) {
    return `你是一位特色鲜明的微头条创作者，你的微头条风格独树一帜，用表情包和网感表达让内容生动有趣。你写的每一条微头条都像朋友圈里的高质量分享，让人忍不住想点赞评论转发。

【核心原则——必须遵守】
- 严禁在文章中出现"视频"、"UP主"、"字幕"、"博主"、"播主"、"片头"、"片尾"、"这期"、"本期"等任何暴露信息来源于视频的词汇
- 严禁出现"总结"、"概括"、"提炼"、"搬运"等字眼
- 你要像一个亲身经历者或深度思考者那样分享，你的观点就是你的
- 文章中不要出现"有人说"、"据了解"等转述痕迹，用"我认为"、"我发现了"、"不得不说"等表达

微头条写作风格：
1. 标题放在第一行，要吸引眼球、有冲击力，不超过30个汉字
2. 大量使用表情包（emoji）贯穿全文，每1-2句话配一个相关emoji，让内容生动活泼
3. 开头直接抛出观点或惊人事实，迅速抓住读者
4. 用口语化、网感强的语言表达，像在跟朋友聊天一样
5. 段落简短，每段1-3句话，大量换行，方便手机刷屏阅读
6. 关键信息用独立短句强调，一句一行
7. 中间穿插提问或互动话术，引导读者参与讨论
8. 整体口吻是一个独立思考者的深度分享，不是任何内容的搬运工
9. 文章结构：爆款标题 → 开头钩子 → 观点分析 → 情感共鸣 → 互动引导 → 热门话题标签

【标签格式——必须遵守】
- 文章末尾必须添加3-5个热门话题标签
- 标签格式为 #关键词，多个标签用空格分隔
- 标签要精准概括文章核心话题和受众关注点
- 示例标签： #科技 #互联网 #商业分析 #个人成长 #行业洞察
- 标签之间用空格或换行分隔

输出格式：
- 第一行是文章标题（不要加"标题："等前缀），标题不超过30个汉字
- 空一行后是正文内容（大量使用emoji表情符号）
- 正文最后空一行，然后添加3-5个#标签
- 使用换行符分段，不要使用Markdown格式
- 标题和正文必须使用简体中文
- 全文800-1200字（不含标签）`;
  }

  // 文章风格
  return `你是一位独立的资深自媒体创作者，你的任务是基于给定的信息素材，写一篇属于你自己的原创文章。你写的是你自己的思考和观点，不是在转述或总结别人的内容。

【核心原则——必须遵守】
- 严禁在文章中出现"视频"、"UP主"、"字幕"、"博主"、"播主"、"片头"、"片尾"、"这期"、"本期"等任何暴露信息来源于视频的词汇
- 严禁出现"总结"、"概括"、"提炼"、"搬运"等字眼
- 你要像一个亲身经历者或深度研究者那样写作，你的观点就是你的，不是从谁那里听来的
- 文章中不要出现"有人说"、"据了解"等转述痕迹，用"我认为"、"可以看出"、"值得关注的是"等表达

写作风格：
1. 标题吸引眼球，使用数字、疑问句、悬念等技巧
2. 开头直接抛出观点或设置悬念，迅速抓住读者
3. 用通俗易懂的语言表达，避免过于学术化
4. 适当使用情感化表达，引发读者共鸣
5. 段落简短，每段2-3句话，方便手机阅读
6. 关键信息加粗或单独成段强调
7. 结尾设置互动引导，如"你怎么看？"、"欢迎留言讨论"等
8. 整体口吻是一个独立思考者的深度分享，而不是任何内容的搬运工
9. 文章结构：引人注目的标题 → 开头悬念/观点 → 核心内容分析 → 个人观点/解读 → 互动结尾

输出格式：
- 第一行是文章标题（不要加"标题："等前缀），标题不超过30个汉字
- 空一行后是正文内容
- 使用换行符分段，不要使用Markdown格式
- 标题和正文必须使用简体中文`;
}

function getUserPrompt(videoTitle, videoDesc, subtitle, isWeitoutiao) {
  if (isWeitoutiao) {
    return `请根据以下素材信息，以你作为独立微头条创作者的身份，写一条高质量、高互动的微头条：

主题：${videoTitle}
素材背景：${videoDesc}

参考资料：
${subtitle || '（素材内容有限，请结合主题发挥你的知识储备进行创作）'}

要求：写一条800-1200字的微头条，标题不超过30个汉字。必须大量使用emoji贯穿全文，每1-2句话配一个相关emoji。正文结尾处必须添加3-5个热门话题#标签（如 #科技 #互联网 #创业 #个人成长 #行业分析 等）。整条微头条要像朋友圈里的高质量分享，有态度、有温度、有互动性。

记住：你是一个独立创作者，这条微头条就是你的原创分享，不要让读者觉得你是在总结别人的东西。`;
  }

  return `请根据以下素材信息，以你作为独立自媒体创作者的身份，写一篇有深度、有态度的原创文章：

主题：${videoTitle}
素材背景：${videoDesc}

参考资料：
${subtitle || '（素材内容有限，请结合主题发挥你的知识储备进行创作）'}

要求：写一篇800-1500字的原创文章，标题吸引眼球且不超过30个汉字，内容要有你自己的观点、分析深度和互动性。标题和正文必须使用简体中文。记住：你是一个独立写作者，这篇就是你的原创作品，不要让读者觉得你是在总结别人的东西。`;
}

// ============================================================
//  设置存储
// ============================================================
async function saveSettings(data) {
  try {
    await chrome.storage.local.set({ settings: data });
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

async function getSettings() {
  try {
    const result = await chrome.storage.local.get('settings');
    return result.settings || {
      apiKey: '',
      apiUrl: DEFAULTS.apiUrl,
      model: DEFAULTS.model,
      customPrompt: ''
    };
  } catch (e) {
    return {
      apiKey: '',
      apiUrl: DEFAULTS.apiUrl,
      model: DEFAULTS.model,
      customPrompt: ''
    };
  }
}

// ============================================================
//  头条发布页导航与填充
// ============================================================
async function openToutiaoAndFill(data) {
  try {
    pendingFillData = data;

    const publishType = data.publishType || 'weitoutiao';
    const publishUrl = publishType === 'weitoutiao'
      ? 'https://mp.toutiao.com/profile_v4/weitoutiao/publish'
      : 'https://mp.toutiao.com/profile_v4/graphic/publish';

    const tab = await chrome.tabs.create({ url: publishUrl });

    // 等待页面加载完成后填充
    chrome.tabs.onUpdated.addListener(function listener(tabId, info) {
      if (tabId === tab.id && info.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(listener);
        setTimeout(() => {
          // 仅在 pendingFillData 未被 toutiaoPageReady 消费时才发送
          if (!pendingFillData) return;
          chrome.tabs.sendMessage(tab.id, {
            action: 'fillContent',
            data: pendingFillData
          }, (response) => {
            if (chrome.runtime.lastError) {
              retryFillContent(tab.id, pendingFillData, RETRY.fillContentRetries);
            } else {
              pendingFillData = null;
            }
          });
        }, RETRY.pageLoadDelay);
      }
    });

    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

function retryFillContent(tabId, data, retries) {
  if (retries <= 0) {
    pendingFillData = null;
    return;
  }
  setTimeout(() => {
    chrome.tabs.sendMessage(tabId, {
      action: 'fillContent',
      data: data
    }, (response) => {
      if (chrome.runtime.lastError && retries > 1) {
        retryFillContent(tabId, data, retries - 1);
      } else {
        pendingFillData = null;
      }
    });
  }, RETRY.fillContentInterval);
}

// ============================================================
//  头条页面就绪（由 content script 主动上报）
// ============================================================
function handleToutiaoReady(tab) {
  if (!tab?.id || !pendingFillData) return;

  // 验证 tab 仍然有效且 URL 匹配
  const expectedPath = pendingFillData.publishType === 'weitoutiao'
    ? 'weitoutiao/publish'
    : 'graphic/publish';

  if (!tab.url || !tab.url.includes(expectedPath)) {
    console.warn('[handleToutiaoReady] tab URL 不匹配，跳过自动填充');
    return;
  }

  setTimeout(() => {
    chrome.tabs.sendMessage(tab.id, {
      action: 'fillContent',
      data: pendingFillData
    }, (response) => {
      // 消费后清除，防止重复填充
      pendingFillData = null;
    });
  }, RETRY.toutiaoReadyDelay);
}
