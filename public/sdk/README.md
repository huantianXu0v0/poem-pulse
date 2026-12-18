# SSECP JS SDK

将阿里云智能科教内容生成平台（SSECP）控制台里**口语评测项目的 JavaScript SDK** 下载后，把 `engine.js` 放到这个目录下：

```text
public/sdk/engine.js
```

构建后它会通过 `/sdk/engine.js` 被前端引用。请勿把 `AppSecret` 放到这个目录或任何前端文件里；`AppSecret` 只应写入项目根目录的 `.env.local`。
