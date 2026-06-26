# 任务消消乐 Gemini Agent 第一版

这是一个独立文件夹版本：前端保留剪纸棋盘 Demo，后端接 Gemini API 生成真实任务编排。

## 运行

1. 复制环境变量文件：

```bash
cp .env.example .env
```

2. 打开 `.env`，填入你的 Google AI Studio API Key：

```bash
GEMINI_API_KEY=你的真实key
```

3. 启动：

```bash
npm start
```

4. 打开：

```text
http://127.0.0.1:3000/
```

## 稳定策略

- 有 `GEMINI_API_KEY`：后端调用 Gemini，返回真实任务棋盘。
- 没有 key 或请求失败：自动回到 mock 棋盘，保证演示不断。
- API Key 只放 `.env`，不要写进 `index.html`。

