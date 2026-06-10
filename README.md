# 视频总结助手 - Edge浏览器插件

从任意视频网站提取字幕/信息 → AI总结为自媒体风格文章 → 一键发布到今日头条。

## 功能特性

- **通用视频支持**：支持B站、YouTube及任意视频网站，自动检测并提取字幕和视频信息
- **智能字幕提取**：多策略降级提取（网站专用接口 → 通用DOM解析 → 视频描述兜底）
- **AI总结生成**：调用大模型（DeepSeek/OpenAI/智谱GLM等）将视频内容总结为自媒体风格文章
- **一键发布头条**：自动打开今日头条内容发布页，填充标题、正文，选择无封面并点击发布
- **多模型支持**：支持任何兼容OpenAI格式的API服务
- **自定义提示词**：可自定义AI总结的风格和格式

## 安装方法

### 方式一：开发者模式加载（推荐）

1. 打开Edge浏览器，地址栏输入 `edge://extensions/`
2. 开启右上角的「开发人员模式」
3. 点击「加载解压缩的扩展」
4. 选择本项目的文件夹 `d:\bilibili-plugins`
5. 插件安装完成，浏览器右上角会出现插件图标

### 方式二：打包安装

1. 在 `edge://extensions/` 页面点击「打包扩展」
2. 选择项目文件夹，生成 `.crx` 文件
3. 拖拽安装

## 使用步骤

### 第一步：配置API

1. 点击插件图标，切换到「设置」标签
2. 选择API服务商（DeepSeek / OpenAI / 智谱GLM / 自定义）
3. 输入对应的API Key
4. 点击「保存设置」

> 推荐使用 DeepSeek，性价比高，中文总结效果好。注册地址：https://platform.deepseek.com

### 第二步：获取视频内容

1. 在Edge中打开任意视频页面（B站、YouTube等均可）
2. 点击插件图标
3. 点击「📥 获取视频字幕」按钮
4. 等待视频信息和字幕提取完成

> B站视频优先通过页面状态和API提取CC字幕；YouTube视频提取字幕轨道；其他网站尝试通用DOM解析。如果没有字幕，AI会根据视频标题和简介进行总结。

### 第三步：AI总结

1. 内容获取成功后，点击「🤖 AI总结」按钮
2. 等待AI生成自媒体风格文章（通常需要5-15秒）
3. 查看总结结果，可点击「📋 复制」手动使用

### 第四步：发布到头条

1. 确认总结结果满意后，点击「📤 发布到头条」按钮
2. 插件会自动打开今日头条内容发布页（`mp.toutiao.com/profile_v4/graphic/publish`）
3. 标题和正文会自动填充，封面自动选择"无封面"
4. 确认内容无误后，插件会自动点击"预览并发布"按钮

> 首次打开头条发布页可能需要登录，请先登录头条号。

## 项目结构

```
bilibili-plugins/
├── manifest.json           # 插件配置文件（Manifest V3）
├── background.js           # 后台服务（消息中转、API调用、动态脚本注入）
├── content-video.js        # 通用视频页面内容脚本（字幕/信息提取）
├── content-toutiao.js      # 头条发布页内容脚本（自动填充+发布）
├── popup.html              # 弹出窗口HTML
├── popup.js                # 弹出窗口逻辑
├── icons/                  # 插件图标
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md               # 本文件
```

## 支持的API服务商

| 服务商 | API地址 | 默认模型 | 说明 |
|--------|---------|---------|------|
| DeepSeek | https://api.deepseek.com/v1/chat/completions | deepseek-chat | 推荐，性价比高 |
| OpenAI | https://api.openai.com/v1/chat/completions | gpt-4o-mini | 需要海外网络 |
| 智谱GLM | https://open.bigmodel.cn/api/paas/v4/chat/completions | glm-4-flash | 国产模型，免费额度 |
| 自定义 | 任意兼容OpenAI格式的地址 | 自定义 | 支持任何OpenAI兼容API |

## 支持的视频网站

| 网站 | 字幕提取方式 | 说明 |
|------|------------|------|
| B站（bilibili.com） | 页面状态 + B站API + DOM解析 | 支持CC字幕，无字幕时用标题简介 |
| YouTube | captionTracks + DOM解析 | 支持多语言字幕轨道 |
| 其他网站 | 通用DOM解析 + 视频描述 | 尝试提取页面中的字幕/转录文本 |

## 常见问题

### Q: 提示"未找到字幕"怎么办？
A: 并非所有视频都有CC字幕。没有字幕时，AI会基于视频标题和简介生成总结，但内容可能不够详细。

### Q: 支持哪些视频网站？
A: 理论上支持任意视频网站。B站和YouTube有专用提取逻辑，其他网站使用通用DOM解析策略尝试提取字幕和视频信息。

### Q: API Key安全吗？
A: API Key仅存储在浏览器本地（chrome.storage.local），不会上传到任何服务器。

### Q: 头条发布页没有自动填充怎么办？
A: 可能是页面还未完全加载，请稍等片刻后刷新页面重试。也可以手动复制总结内容粘贴到发布页。

### Q: 支持Chrome浏览器吗？
A: 本插件基于Chromium开发，理论上也支持Chrome。在 `chrome://extensions/` 中以开发者模式加载即可。

## 技术说明

- 使用 **Manifest V3** 规范开发
- 视频内容提取通过 `chrome.scripting.executeScript` 动态注入，支持任意网站
- 字幕提取支持多策略降级：网站专用接口 → 通用DOM解析 → 视频描述兜底
- 头条填充兼容 ProseMirror 富文本编辑器，支持标题、正文自动填充、无封面选择和自动发布
- 所有API调用在Background Service Worker中完成，避免CORS问题

## 免责声明

本插件仅供学习和研究使用，使用者需遵守相关视频网站和今日头条的服务条款。AI生成的内容仅供参考，请自行审核后再发布。
