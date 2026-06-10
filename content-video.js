/**
 * 通用视频页面内容提取脚本
 * 支持任意视频网站，通过多种策略提取视频信息和字幕
 * 通过 chrome.scripting.executeScript 按需注入
 */

(function () {
  'use strict';

  /**
   * 获取视频基本信息（通用方法）
   */
  function getVideoInfo() {
    const url = window.location.href;
    const host = window.location.hostname;

    // 标题：多种策略提取
    let title = '';
    const titleSelectors = [
      // B站
      'h1.video-title', '.video-info-container .video-title',
      // YouTube
      'h1.ytd-watch-metadata yt-formatted-string', '#info-contents h1',
      // 通用
      'h1', 'meta[property="og:title"]',
      'meta[name="title"]', 'title'
    ];
    for (const sel of titleSelectors) {
      const el = document.querySelector(sel);
      if (el) {
        const text = el.getAttribute('content') || el.textContent?.trim();
        if (text && text.length > 2 && text.length < 300) {
          title = text;
          break;
        }
      }
    }
    // 清理标题中的网站后缀
    title = title.replace(/[-_|]\s*(哔哩哔哩|bilibili|YouTube|优酷|youku|爱奇艺|iqiyi|腾讯视频|搜狐视频|芒果TV|西瓜视频|抖音)\s*$/i, '').trim();

    // 作者/频道
    let author = '';
    const authorSelectors = [
      // B站
      '.up-info .username', '.up-name',
      // YouTube
      'ytd-channel-name a', '#owner-name a',
      // 通用
      'meta[name="author"]', 'meta[property="og:article:author"]',
      '[class*="author"] [class*="name"]', '[class*="uploader"] [class*="name"]'
    ];
    for (const sel of authorSelectors) {
      const el = document.querySelector(sel);
      if (el) {
        const text = el.getAttribute('content') || el.textContent?.trim();
        if (text && text.length > 0 && text.length < 100) {
          author = text;
          break;
        }
      }
    }

    // 描述/简介
    let desc = '';
    const descSelectors = [
      // B站
      '.desc-info-text', '.basic-desc-info .desc-info-text',
      // YouTube
      '#description-inner', '#description',
      // 通用
      'meta[property="og:description"]', 'meta[name="description"]',
      '[class*="desc"] [class*="text"]', '[class*="description"]'
    ];
    for (const sel of descSelectors) {
      const el = document.querySelector(sel);
      if (el) {
        const text = el.getAttribute('content') || el.textContent?.trim();
        if (text && text.length > 5) {
          desc = text.substring(0, 2000);
          break;
        }
      }
    }

    // 时长
    let duration = '';
    const durationSelectors = [
      '.bpx-player-ctrl-time-duration',
      'span.ytp-time-duration',
      'meta[itemprop="duration"]',
      '[class*="duration"]'
    ];
    for (const sel of durationSelectors) {
      const el = document.querySelector(sel);
      if (el) {
        duration = el.getAttribute('content') || el.textContent?.trim() || '';
        if (duration) break;
      }
    }

    return { title, author, desc, duration, url, host };
  }

  /**
   * 获取B站字幕
   */
  async function getBilibiliSubtitle() {
    try {
      // 方法1: 页面初始状态
      const initialState = window.__INITIAL_STATE__;
      if (initialState?.videoData?.subtitle?.list?.length > 0) {
        const subtitleUrl = initialState.videoData.subtitle.list[0].subtitle_url;
        const fullUrl = subtitleUrl.startsWith('http') ? subtitleUrl : 'https:' + subtitleUrl;
        const resp = await fetch(fullUrl, { credentials: 'include' });
        const data = await resp.json();
        return data.body.map(item => item.content).join('\n');
      }

      // 方法2: B站API
      const aid = initialState?.videoData?.aid;
      const cid = initialState?.videoData?.cid;
      if (aid && cid) {
        const apiUrl = `https://api.bilibili.com/x/player/v2?aid=${aid}&cid=${cid}`;
        const resp = await fetch(apiUrl, { credentials: 'include' });
        const data = await resp.json();
        if (data?.data?.subtitle?.subtitles?.length > 0) {
          const subUrl = data.data.subtitle.subtitles[0].subtitle_url;
          const fullUrl = subUrl.startsWith('http') ? subUrl : 'https:' + subUrl;
          const subResp = await fetch(fullUrl);
          const subData = await subResp.json();
          return subData.body.map(item => item.content).join('\n');
        }
      }
    } catch (e) {
      console.warn('B站字幕获取失败:', e);
    }
    return null;
  }

  /**
   * 获取YouTube字幕
   */
  async function getYouTubeSubtitle() {
    try {
      const scriptElements = document.querySelectorAll('script');
      for (const script of scriptElements) {
        const text = script.textContent || '';
        if (!text.includes('captionTracks')) continue;

        // 增强版正则：匹配 captionTracks JSON 数组（处理嵌套对象/字符串）
        const match = text.match(/"captionTracks":\s*(\[[^\]]*\])/);
        if (!match) continue;

        let tracks;
        try {
          tracks = JSON.parse(match[1]);
        } catch {
          // 正则提取的片段可能不完整，尝试更大范围匹配
          const extended = text.match(/"captionTracks":\s*(\[[\s\S]*?\]\s*\])/);
          if (!extended) continue;
          try {
            tracks = JSON.parse(extended[1]);
          } catch {
            continue;
          }
        }

        if (!Array.isArray(tracks) || tracks.length === 0) continue;

        // 优先中文，其次英文
        const zhTrack = tracks.find(t => t.languageCode?.startsWith('zh'))
          || tracks[0];

        if (zhTrack?.baseUrl) {
          const resp = await fetch(zhTrack.baseUrl, { credentials: 'include' });
          const xml = await resp.text();
          const parser = new DOMParser();
          const doc = parser.parseFromString(xml, 'text/xml');
          const texts = doc.querySelectorAll('text');
          return Array.from(texts).map(t => t.textContent?.trim()).filter(Boolean).join('\n');
        }
      }
    } catch (e) {
      console.warn('YouTube字幕获取失败:', e);
    }
    return null;
  }

  /**
   * 通用字幕提取：从页面DOM中寻找可用的字幕/文稿内容
   */
  function getGenericSubtitle() {
    // 策略1: 查找字幕/文稿相关的DOM元素
    const transcriptSelectors = [
      // YouTube文稿
      'ytd-transcript-segment-renderer .segment-text',
      '#transcript .cue',
      // 通用
      '[class*="transcript"] [class*="text"]',
      '[class*="subtitle"] [class*="content"]',
      '[class*="caption"] [class*="text"]',
      '.video-transcript .transcript-text',
    ];

    for (const sel of transcriptSelectors) {
      const elements = document.querySelectorAll(sel);
      if (elements.length > 0) {
        const text = Array.from(elements).map(el => el.textContent?.trim()).filter(Boolean).join('\n');
        if (text.length > 20) return text;
      }
    }

    return null;
  }

  /**
   * 获取完整内容（视频信息 + 字幕）
   */
  async function getFullContent() {
    const videoInfo = getVideoInfo();
    const host = videoInfo.host;

    let subtitle = '';
    let subtitleSource = 'none';

    // 根据网站选择字幕提取策略
    if (host.includes('bilibili.com')) {
      const bilibiliSub = await getBilibiliSubtitle();
      if (bilibiliSub) {
        subtitle = bilibiliSub;
        subtitleSource = 'bilibili_subtitle';
      }
    } else if (host.includes('youtube.com') || host.includes('youtu.be')) {
      const ytSub = await getYouTubeSubtitle();
      if (ytSub) {
        subtitle = ytSub;
        subtitleSource = 'youtube_subtitle';
      }
    }

    // 如果特定网站没拿到字幕，尝试通用方法
    if (!subtitle) {
      const genericSub = getGenericSubtitle();
      if (genericSub) {
        subtitle = genericSub;
        subtitleSource = 'generic_transcript';
      }
    }

    // 如果仍无字幕，尝试从页面meta/结构化数据中提取更多描述信息
    if (!subtitle && videoInfo.desc) {
      subtitleSource = 'page_description';
    }

    return {
      success: true,
      data: {
        videoInfo,
        subtitle,
        subtitleSource,
        subtitleError: subtitle ? '' : '未找到字幕/文稿，将仅基于视频标题和简介进行总结'
      }
    };
  }

  // 执行并返回结果（chrome.scripting.executeScript 的 func 方式）
  return getFullContent();
})();
