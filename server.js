const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;

loadEnv();

const mockPlan = {
  source: "mock",
  tasks: [
    {
      id: "reply_friend",
      title: "回朋友消息",
      bucket: "now",
      minutes: 2,
      energy: "低精力",
      reason: "耗时短，先清掉能立刻降低挂念感。",
      reminder: "现在打开聊天框，只回最重要的那一句。",
      status: "todo"
    },
    {
      id: "clear_desk",
      title: "收拾桌子",
      bucket: "now",
      minutes: 5,
      energy: "低精力",
      reason: "不用出门，能快速恢复一点秩序感。",
      reminder: "只收桌面可见物，不展开大整理。",
      status: "todo"
    },
    {
      id: "return_package",
      title: "退快递",
      bucket: "errand",
      minutes: 10,
      energy: "中精力",
      reason: "和购买生活用品路线相近，适合一起完成。",
      reminder: "出门前把快递放在门口。",
      status: "todo"
    },
    {
      id: "buy_toothpaste",
      title: "买牙膏",
      bucket: "errand",
      minutes: 5,
      energy: "低精力",
      reason: "和退快递同路线，顺手补齐日用品。",
      reminder: "路过便利店时只买牙膏。",
      status: "todo"
    },
    {
      id: "buy_trash_bags",
      title: "顺手买垃圾袋",
      bucket: "errand",
      minutes: 3,
      energy: "低精力",
      reason: "和买牙膏同地点，加入出门连消最划算。",
      reminder: "结账前看一眼清单：牙膏、垃圾袋。",
      status: "todo"
    },
    {
      id: "laundry",
      title: "洗衣服",
      bucket: "night",
      minutes: 20,
      energy: "中精力",
      reason: "需要等洗衣流程，适合晚上回家后启动。",
      reminder: "先把衣服丢进洗衣机，等待不算工作。",
      status: "todo"
    },
    {
      id: "sort_photos",
      title: "整理照片",
      bucket: "night",
      minutes: 30,
      energy: "高精力",
      reason: "需要持续判断，放在晚上但不强求做完。",
      reminder: "只整理最近 30 张，不打开旧相册。",
      status: "todo"
    },
    {
      id: "weekend_place",
      title: "找周末去处",
      bucket: "weekend",
      minutes: 15,
      energy: "中精力",
      reason: "不影响今天生活流，放到周末计划区。",
      reminder: "收藏 2 个候选地点就停。",
      status: "todo"
    }
  ],
  combos: [
    {
      title: "出门连消 x3",
      taskIds: ["return_package", "buy_toothpaste", "buy_trash_bags"],
      minutes: 18,
      description: "退快递、买牙膏、顺手买垃圾袋可以一次出门完成。"
    }
  ],
  summary: "演示 fallback：已按时间、地点和精力生成稳定任务棋盘。"
};

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") {
      return sendJson(res, 204, {});
    }

    if (req.method === "POST" && req.url === "/api/plan-tasks") {
      const body = await readJson(req);
      const input = String(body.input || "").trim();
      if (!input) {
        return sendJson(res, 400, { error: "请输入生活小事。" });
      }

      const plan = await planWithGemini(input);
      return sendJson(res, 200, plan);
    }

    if (req.method === "GET") {
      return serveStatic(req, res);
    }

    sendJson(res, 405, { error: "Method not allowed" });
  } catch (error) {
    console.error(error);
    sendJson(res, 500, withFallback(`服务出错：${error.message}`));
  }
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`端口 ${PORT} 已被占用，请使用 PORT=其他端口 npm start。`);
  } else if (error.code === "EACCES" || error.code === "EPERM") {
    console.error(`无法监听 127.0.0.1:${PORT}，请检查本机权限或换一个端口。`);
  } else {
    console.error(error);
  }
  process.exit(1);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Gemini Agent demo: http://127.0.0.1:${PORT}/`);
});

function loadEnv() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const equalIndex = trimmed.indexOf("=");
    if (equalIndex === -1) continue;
    const key = trimmed.slice(0, equalIndex).trim();
    const value = trimmed.slice(equalIndex + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !process.env[key]) process.env[key] = value;
  }
}

async function planWithGemini(input) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes("把你的")) {
    return withFallback("未配置 GEMINI_API_KEY，已使用稳定 mock。");
  }

  const prompt = [
    "你是一个生活小事编排 Agent。请把用户倒出来的杂事拆解为今天可执行的任务棋盘。",
    "必须返回 JSON，不要返回 Markdown。",
    "bucket 只能是 now, errand, night, weekend。",
    "energy 只能是 低精力, 中精力, 高精力。",
    "任务要短、可点击、可完成。",
    "必须主动计算连消组合：只要有 2 个以上同地点、同时间段、同场景或同精力的小任务，就返回至少 1 个 combos。",
    "combo.taskIds 必须精确引用 tasks 里的 id；如果用户提到快递、购买、出门、便利店、取件、倒垃圾、扔垃圾、下楼，优先生成出门连消。",
    "倒垃圾、扔垃圾、取快递、退快递、买东西这类需要离开房间/下楼/外出的任务，即使带有晚上、睡前等时间词，也可以加入出门顺手做和出门连消。",
    "只有任务少于 2 个，或完全没有可一起完成的任务时，combos 才可以为空。",
    "",
    `用户输入：${input}`
  ].join("\n");

  const errors = [];
  for (const model of modelCandidates()) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const result = await generateWithGeminiModel({ apiKey, model, prompt });
      if (result.ok) {
        const parsed = safeJson(result.text);
        if (!parsed) {
          errors.push(`${model}: 返回内容不是有效 JSON`);
          break;
        }
        const normalized = normalizePlan(parsed);
        if (!normalized.tasks.length) {
          errors.push(`${model}: 没有返回可用任务`);
          break;
        }
        return {
          ...normalized,
          source: "gemini",
          model,
          fallbackReason: ""
        };
      }
      errors.push(result.status === "timeout"
        ? `${model}: 请求超时`
        : `${model}: HTTP ${result.status}`);
      if (!shouldRetryStatus(result.status)) break;
      await wait(450 * attempt);
    }
  }
  return withFallback(`Gemini 请求失败，已尝试备用模型：${errors.slice(0, 4).join("；")}`);
}

function modelCandidates() {
  const preferred = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  return [...new Set([
    preferred,
    "gemini-2.0-flash",
    "gemini-2.0-flash-lite",
    "gemini-flash-lite-latest"
  ])];
}

async function generateWithGeminiModel({ apiKey, model, prompt }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(process.env.GEMINI_TIMEOUT_MS || 15000));
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: "你输出给前端的内容必须是可解析 JSON。不要解释，不要代码块。" }]
        },
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }]
          }
        ],
        generationConfig: {
          temperature: 0.35,
          responseMimeType: "application/json",
          responseSchema: planSchema()
        }
      })
    });

    if (!response.ok) {
      return { ok: false, status: response.status, text: (await response.text()).slice(0, 180) };
    }

    const data = await response.json();
    return {
      ok: true,
      status: response.status,
      text: data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || ""
    };
  } catch (error) {
    return {
      ok: false,
      status: error.name === "AbortError" ? "timeout" : "network",
      text: error.message
    };
  } finally {
    clearTimeout(timeout);
  }
}

function shouldRetryStatus(status) {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function planSchema() {
  return {
    type: "object",
    properties: {
      tasks: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            bucket: { type: "string" },
            minutes: { type: "integer" },
            energy: { type: "string" },
            reason: { type: "string" },
            reminder: { type: "string" },
            status: { type: "string" }
          },
          required: ["id", "title", "bucket", "minutes", "energy", "reason", "reminder", "status"]
        }
      },
      combos: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            taskIds: { type: "array", items: { type: "string" } },
            minutes: { type: "integer" },
            description: { type: "string" }
          },
          required: ["title", "taskIds", "minutes", "description"]
        }
      },
      summary: { type: "string" }
    },
    required: ["tasks", "combos", "summary"]
  };
}

function normalizePlan(plan) {
  const allowedBuckets = new Set(["now", "errand", "night", "weekend"]);
  const allowedEnergy = new Set(["低精力", "中精力", "高精力"]);
  const usedIds = new Set();
  const refToId = new Map();
  const tasks = Array.isArray(plan.tasks) ? plan.tasks : [];
  const normalizedTasks = tasks.slice(0, 12).map((task, index) => {
    const rawId = String(task.id || "").trim();
    const rawTitle = String(task.title || "未命名任务").trim();
    let id = slug(rawId || rawTitle, `task_${index + 1}`);
    while (usedIds.has(id)) id = `${id}_${index + 1}`;
    usedIds.add(id);
    addTaskRef(refToId, rawId, id);
    addTaskRef(refToId, rawTitle, id);
    addTaskRef(refToId, slug(rawId), id);
    addTaskRef(refToId, slug(rawTitle), id);
    const normalizedTask = {
      id,
      title: rawTitle.slice(0, 20),
      bucket: allowedBuckets.has(task.bucket) ? task.bucket : "now",
      minutes: clampInt(task.minutes, 1, 120, 10),
      energy: allowedEnergy.has(task.energy) ? task.energy : "低精力",
      reason: String(task.reason || "Agent 判断这是一个可执行的小行动。").slice(0, 80),
      reminder: String(task.reminder || "现在只做第一步。").slice(0, 80),
      status: "todo"
    };
    if (isErrandCompatibleTask(normalizedTask)) {
      normalizedTask.bucket = "errand";
    }
    addTaskRef(refToId, normalizedTask.title, id);
    return normalizedTask;
  });

  const taskIds = new Set(normalizedTasks.map((task) => task.id));
  const combos = Array.isArray(plan.combos) ? plan.combos : [];
  const normalizedCombos = combos.slice(0, 3).map((combo, index) => ({
    title: String(combo.title || `连消组合 x${index + 1}`).slice(0, 24),
    taskIds: uniqueTaskIds(Array.isArray(combo.taskIds)
      ? combo.taskIds.map((id) => resolveComboTaskId(id, taskIds, refToId, normalizedTasks)).filter(Boolean).slice(0, 5)
      : []),
    minutes: clampInt(combo.minutes, 1, 240, 20),
    description: String(combo.description || "这些任务可以顺手一起完成。").slice(0, 100)
  })).filter((combo) => combo.taskIds.length >= 2);
  const stableCombos = enhanceErrandCombos(
    normalizedCombos.length ? normalizedCombos : buildFallbackCombos(normalizedTasks),
    normalizedTasks
  );

  return {
    tasks: normalizedTasks,
    combos: stableCombos,
    summary: String(plan.summary || "Agent 已生成今日行动队列。").slice(0, 120)
  };
}

function addTaskRef(refToId, ref, id) {
  const normalized = normalizeRef(ref);
  if (normalized && !refToId.has(normalized)) {
    refToId.set(normalized, id);
  }
}

function resolveComboTaskId(ref, taskIds, refToId, tasks) {
  const value = String(ref || "").trim();
  if (!value) return "";
  if (taskIds.has(value)) return value;
  const direct = refToId.get(normalizeRef(value));
  if (direct) return direct;
  const looseMatch = tasks.find((task) => {
    const taskTitle = normalizeRef(task.title);
    const comboRef = normalizeRef(value);
    return taskTitle && comboRef && (taskTitle.includes(comboRef) || comboRef.includes(taskTitle));
  });
  return looseMatch?.id || "";
}

function uniqueTaskIds(ids) {
  return [...new Set(ids)];
}

function enhanceErrandCombos(combos, tasks) {
  const errandTasks = tasks
    .filter(isErrandCompatibleTask)
    .sort((a, b) => {
      if (a.bucket !== b.bucket) return a.bucket === "errand" ? -1 : 1;
      return energyRank(a.energy) - energyRank(b.energy) || a.minutes - b.minutes;
    });

  if (errandTasks.length < 2) return combos;

  const enhancedCombos = combos.map((combo) => ({ ...combo, taskIds: [...combo.taskIds] }));
  const comboIndex = enhancedCombos.findIndex((combo) => {
    const comboText = normalizeRef(`${combo.title}${combo.description}`);
    const hasErrandTask = combo.taskIds.some((id) => {
      const task = tasks.find((item) => item.id === id);
      return task && isErrandCompatibleTask(task);
    });
    return hasErrandTask || /出门|外出|采购|取件|快递|便利店|下楼/.test(comboText);
  });

  if (comboIndex === -1) {
    return [{
      title: `出门连消 x${Math.min(errandTasks.length, 5)}`,
      taskIds: errandTasks.slice(0, 5).map((task) => task.id),
      minutes: errandTasks.slice(0, 5).reduce((sum, task) => sum + task.minutes, 0),
      description: "这些事都需要离开房间或顺路下楼，适合一次出门完成。"
    }, ...enhancedCombos].slice(0, 3);
  }

  const combo = enhancedCombos[comboIndex];
  const mergedIds = uniqueTaskIds([
    ...combo.taskIds,
    ...errandTasks.map((task) => task.id)
  ]).slice(0, 5);
  const comboTasks = mergedIds
    .map((id) => tasks.find((task) => task.id === id))
    .filter(Boolean);
  combo.taskIds = mergedIds;
  combo.title = combo.title && /连消/.test(combo.title) ? combo.title : `出门连消 x${comboTasks.length}`;
  combo.minutes = comboTasks.reduce((sum, task) => sum + task.minutes, 0);
  combo.description = "这些事都需要离开房间或顺路下楼，适合一次出门完成。";
  return enhancedCombos;
}

function isErrandCompatibleTask(task) {
  const text = normalizeRef(`${task.title}${task.reason}${task.reminder}`);
  return task.bucket === "errand" || /出门|外出|下楼|门口|楼下|快递|包裹|取件|退货|退快递|寄件|便利店|超市|采购|买|购买|垃圾|倒垃圾|扔垃圾|丢垃圾/.test(text);
}

function buildFallbackCombos(tasks) {
  const candidates = [
    {
      bucket: "errand",
      titlePrefix: "出门连消",
      description: "这些事适合一次出门顺手完成。"
    },
    {
      bucket: "now",
      titlePrefix: "低精力连消",
      description: "这些小事都很轻，可以连续清掉。"
    },
    {
      bucket: "night",
      titlePrefix: "晚上连消",
      description: "这些事适合放在晚上一段时间里一起处理。"
    },
    {
      bucket: "weekend",
      titlePrefix: "周末连消",
      description: "这些事可以合并成一个周末小安排。"
    }
  ];

  for (const candidate of candidates) {
    const group = tasks
      .filter((task) => task.bucket === candidate.bucket)
      .sort((a, b) => energyRank(a.energy) - energyRank(b.energy) || a.minutes - b.minutes)
      .slice(0, 3);
    if (group.length >= 2) {
      return [{
        title: `${candidate.titlePrefix} x${group.length}`,
        taskIds: group.map((task) => task.id),
        minutes: group.reduce((sum, task) => sum + task.minutes, 0),
        description: candidate.description
      }];
    }
  }

  const lowEnergy = tasks
    .filter((task) => task.energy === "低精力")
    .sort((a, b) => a.minutes - b.minutes)
    .slice(0, 3);
  if (lowEnergy.length >= 2) {
    return [{
      title: `低精力连消 x${lowEnergy.length}`,
      taskIds: lowEnergy.map((task) => task.id),
      minutes: lowEnergy.reduce((sum, task) => sum + task.minutes, 0),
      description: "这些任务耗能低，适合连续清掉。"
    }];
  }

  return [];
}

function energyRank(energy) {
  return { "低精力": 0, "中精力": 1, "高精力": 2 }[energy] ?? 3;
}

function withFallback(reason) {
  return {
    ...mockPlan,
    fallbackReason: reason
  };
}

function normalizeRef(value) {
  return String(value || "").toLowerCase().replace(/[\s"'`“”‘’、，。,.!！?？:：;；（）()[\]{}<>《》|/\\_-]+/g, "");
}

function slug(value, fallback = "") {
  const ascii = String(value).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (ascii) return ascii.slice(0, 40);
  return fallback;
}

function clampInt(value, min, max, fallback) {
  const num = Number.parseInt(value, 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error("请求内容过大"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("请求 JSON 无效"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(data));
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  const filePath = path.normalize(path.join(ROOT, urlPath === "/" ? "index.html" : urlPath));
  const relativePath = path.relative(ROOT, filePath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return sendJson(res, 403, { error: "Forbidden" });
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    return sendJson(res, 404, { error: "Not found" });
  }
  const ext = path.extname(filePath);
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8"
  };
  res.writeHead(200, {
    "Content-Type": types[ext] || "application/octet-stream",
    "Cache-Control": "no-store"
  });
  fs.createReadStream(filePath).pipe(res);
}
