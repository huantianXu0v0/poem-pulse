<p align="center">
<a href="./README.md"><img src="https://img.shields.io/badge/%E4%B8%AD%E6%96%87-CN-16a34a?style=flat-square&labelColor=111827" alt="中文"></a>
<a href="./README-en.md"><img src="https://img.shields.io/badge/English-EN-64748b?style=flat-square&labelColor=111827" alt="English"></a>
</p>

<h1 align="center">Poempulse · 口述背古诗</h1>

<p align="center">
<img src="https://img.shields.io/badge/React-18-61dafb?style=flat-square&labelColor=111827" alt="React 18">
<img src="https://img.shields.io/badge/TypeScript-3178c6?style=flat-square" alt="TypeScript">
<img src="https://img.shields.io/badge/Vite-5-646cff?style=flat-square&labelColor=111827" alt="Vite 5">
<img src="https://img.shields.io/badge/React%20Router-6%20HashRouter-ca4245?style=flat-square&labelColor=111827" alt="React Router 6 (HashRouter)">
<img src="https://img.shields.io/badge/%E9%98%BF%E9%87%8C%E4%BA%91%20SSECP-%E4%B8%AD%E6%96%87%E8%83%8C%E8%AF%B5%E8%AF%84%E6%B5%8B-f59e0b?style=flat-square&labelColor=111827" alt="阿里云 SSECP 中文背诵评测">
<img src="https://img.shields.io/badge/Web%20Speech%20API-7c3aed?style=flat-square" alt="Web Speech API">
<img src="https://img.shields.io/badge/Vitest-6da3ce?style=flat-square" alt="Vitest">
</p>

<p align="center">
<a href="https://sequence-jawed-emit.ngrok-free.dev"><img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E4%BD%93%E9%AA%8C-ngrok--free.dev-2563eb?style=flat-square&labelColor=111827" alt="在线体验"></a>
</p>

<p align="center">在线地址：<a href="https://sequence-jawed-emit.ngrok-free.dev">https://sequence-jawed-emit.ngrok-free.dev</a></p>

<table align="center" style="border: none; border-collapse: collapse;">
  <tr>
    <td align="center" style="border: none;"><img src="docs/screenshots/mobile-home.jpg" alt="Poempulse 移动端首页" width="200"></td>
    <td align="center" style="border: none;"><img src="docs/screenshots/mobile-library.jpg" alt="Poempulse 移动端诗库" width="200"></td>
    <td align="center" style="border: none;"><img src="docs/screenshots/web-home.png" alt="Poempulse Web 端网页版" width="480"></td>
  </tr>
  <tr>
    <td colspan="2" align="center" style="border: none;"><b>移动端</b></td>
    <td align="center" style="border: none;"><b>Web 端</b></td>
  </tr>
</table>

## 项目背景

低龄儿童背书时，真实的学习过程往往是个黑盒：读得是否连贯、哪里卡壳、有没有跳过或反复提示，家长很难看见；而单纯靠反复跟读、死记硬背，背诵效率也不高。Poempulse 想解决的是"过程看不见、效果说不清"这两个问题：

- **科学记忆法**：用情景插画配合诗文，图文结合、多重刺激记忆点；更多记忆策略（如间隔重复、复习曲线、多感官强化等）将在后续版本实现。
- **过程可视化**：逐字识别孩子的朗读，把"读到哪、哪里读错、用了什么提示、是否跳过"实时呈现在界面上。
- **行为与结果量化**：记录读错、提示、跳过等行为标记，并给出综合分与语音语调、完整度、流利度等分项评分，让学习行为可追溯、结果可衡量。

## 如何启动

需要 Node.js 18+。

1. 安装依赖：

   ```bash
   npm install
   ```

2. 配置 SSECP：复制 `.env.example` 为 `.env.local`，填写 `SSECP_APP_ID` 和 `SSECP_APP_SECRET`。

3. 启动开发环境：

   ```bash
   npm run dev
   ```

   打开终端显示的地址，默认是 `http://localhost:5173`。


> 生产构建使用 `npm run build`。SSECP 授权接口在本地由 Vite 服务端插件提供，正式部署时需要把同样的签名逻辑部署到自己的服务端。

## 背书识别流程

### 1. 开始与逐字识别

- 首页选诗 → 预览页 → 进入整篇背诵 → 点“开始”。
- 点“开始”后稍等一下：页面显示“正在准备麦克风，请稍等”，看到底部变成“正在听你背诵”后再开口；准备期间还不会收音。
- 授权麦克风后，SSECP 实时识别当前句：读到的字逐个填入字框，未确认的位置留空，不提前显示正确原文。
- 每个字连续稳定识别后才填入并保留，避免引擎结果的短时波动造成闪烁或回退。

### 2. 怎么算读对、怎么进入下一句

- 当前句**所有参考字都确认识别**才算通过。
- 通过后自动进入下一句；整首通过后自动结束录音并生成结果。
- 低分只会在字框上显示黄色小点，作为发音提醒；低分不阻断通过，也不算漏读或读错。

### 3. 怎么算背错、当前句不通过

- 当前句还有字未确认时，满足任一条件就触发一次错误反馈：
  - 继续说话 2 秒，没有新的字被确认；
  - 说完后停顿 2 秒，仍未读全。
- 反馈是让对应字框轻微抖动、标红约 0.6 秒后恢复；不弹窗、不关闭麦克风、不自动进入下一句。
- 孩子可以在同一段录音里继续重试。错误事实会保留：即使后来重读正确，这一句也会记为“曾读错”，本次不计入独立掌握。
- 如果孩子完全不停顿，在 2 秒内自己改对，SSECP 的最终结果不会保留那次错读（接口只返回参考字评分，不返回语音转写）。

### 4. 提示

- 点“给我提示”会暂停录音，按钮旁出现“首字 / 画面 / 语音”三个小图标；选完后选择框保持显示，可以继续切换。
- 首字：中央文案变成“首字提示：x”（x 加粗）；
- 画面：中央文案变成“画面提示：xxx”；
- 语音：中央显示一个小喇叭按钮，点击后播放语音提示。
- 同一句三种提示都点过之后，如果 4.5 秒后还没有进入下一句，中央会出现“显示完整句子”文字链接；点击后在同一位置显示完整诗句。
- 点“继续”会收起提示并从当前句重新开始收音。

### 5. 静音、跳过和结束

- 6 秒没有声音：只在页内显示温柔文案，继续收音。
- 10 秒还没有声音：自动暂停本段录音、释放麦克风并保留进度；点“继续”后从当前句开头接着背。
- “跳过这一句”：结束当前录音段，点“继续”后进入下一句；该句会保留跳过标记。
- 整首通过或跳过完成后生成结果：保留原来的综合分，并显示 SSECP 的语音语调 / 完整度 / 流利度分项。
- 结果页逐句保留“曾读错 / 用过提示 / 跳过”标记；本次有这些标记时不计入“已掌握”，同时写入练习记录。
