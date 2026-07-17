(() => {
  const KEYS = {
    apiKey: "anthropic_api_key",
    provider: "provider",
    model: "model",
    customEndpoint: "custom_endpoint",
  };

  const PROVIDERS = {
    anthropic: {
      label: "Anthropic Claude",
      format: "anthropic",
      endpoint: "https://api.anthropic.com/v1/messages",
      models: [
        "claude-haiku-4-5-20251001",
        "claude-sonnet-4-6",
        "claude-opus-4-7",
      ],
      default: "claude-haiku-4-5-20251001",
    },
    openai: {
      label: "OpenAI",
      format: "openai",
      endpoint: "https://api.openai.com/v1/chat/completions",
      models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1"],
      default: "gpt-4o-mini",
    },
    gemini: {
      label: "Google Gemini",
      format: "gemini",
      endpoint: null,
      models: ["gemini-2.0-flash", "gemini-1.5-flash", "gemini-1.5-pro"],
      default: "gemini-2.0-flash",
    },
    qwen: {
      label: "Alibaba Qwen",
      format: "openai",
      endpoint: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions",
      models: [
        "qwen-plus",
        "qwen-max",
        "qwen-turbo",
        "qwen-vl-plus",
        "qwen-vl-max",
      ],
      default: "qwen-plus",
    },
    kimi: {
      label: "Moonshot Kimi",
      format: "openai",
      endpoint: "https://api.moonshot.ai/v1/chat/completions",
      models: [
        "kimi-latest",
        "moonshot-v1-8k",
        "moonshot-v1-32k",
        "moonshot-v1-128k",
        "moonshot-v1-128k-vision-preview",
      ],
      default: "kimi-latest",
    },
    sumopod: {
      label: "Sumopod",
      format: "openai",
      endpoint: "https://ai.sumopod.com/v1/chat/completions",
      models: [
        "qwen3.6-flash",
        "qwen3.6-plus",
        "gpt-4o-mini",
        "gpt-4o",
        "gpt-4.1-nano",
        "gpt-4.1-mini",
        "gpt-4.1",
        "gpt-5-nano",
        "gpt-5-mini",
        "gpt-5",
        "gpt-5.1",
        "gpt-5.2",
        "claude-haiku-4-5",
        "claude-sonnet-4-6",
        "claude-opus-4-6",
        "gemini/gemini-2.5-flash-lite",
        "gemini/gemini-2.5-flash",
        "gemini/gemini-2.5-pro",
        "gemini/gemini-2.0-flash-lite",
        "gemini/gemini-2.0-flash",
        "gemini/gemini-3-flash-preview",
        "gemini/gemini-3-pro-preview",
        "gemini/gemini-3.1-flash-lite-preview",
        "gemini/gemini-3.1-pro-preview",
        "deepseek-v3-2",
        "deepseek-v4-flash",
        "deepseek-v4-pro",
        "kimi-k2-5-260127",
        "kimi-k2.6",
        "glm-4-7",
        "glm-5",
        "glm-5-turbo",
        "glm-5.1",
        "mimo-v2-flash",
        "mimo-v2-omni",
        "mimo-v2-pro",
        "mimo-v2.5",
        "mimo-v2.5-pro",
        "MiniMax-M2.7-highspeed",
        "seed-2-0-mini",
        "seed-2-0-lite",
        "seed-2-0-pro",
        "seed-2-0-code",
        "nvidia/nemotron-3-nano-30b",
        "openai/gpt-oss-20b",
        "qwen/qwen3-30b-a3b-instruct-2507",
        "zai/glm-4.7-fp8",
      ],
      default: "qwen3.6-flash",
    },
    custom: {
      label: "Custom (OpenAI-compatible)",
      format: "openai",
      endpoint: null,
      userEndpoint: true,
      models: [],
      default: "",
    },
  };

  const PROVIDER_ORDER = ["anthropic", "openai", "gemini", "qwen", "kimi", "sumopod", "custom"];

  function supportsVision(provider, model) {
    if (!provider || !model) return false;
    const m = String(model).toLowerCase();

    if (provider === "anthropic") return true;
    if (provider === "gemini") return true;
    if (provider === "custom") return true;

    if (m.includes("claude")) return true;
    if (m.includes("gemini")) return true;

    if (m.includes("gpt-4o") || m.includes("gpt-4.1") || m.includes("gpt-5") || m.includes("gpt-4-turbo")) return true;

    if (m.includes("vl") || m.includes("vision") || m.includes("omni")) return true;
    if (/qwen3(?:\.\d|-)/.test(m)) return true;

    return false;
  }

  function detectProvider(key) {
    if (!key) return null;
    const k = key.trim();
    if (k.startsWith("sk-ant-")) return "anthropic";
    if (/^AIza[0-9A-Za-z_\-]{20,}$/.test(k)) return "gemini";
    if (k.startsWith("sk-")) return "openai";
    return null;
  }

  async function getConfig() {
    const data = await chrome.storage.local.get([KEYS.apiKey, KEYS.provider, KEYS.model, KEYS.customEndpoint]);
    const apiKey = (data[KEYS.apiKey] || "").trim();
    const provider = data[KEYS.provider] || detectProvider(apiKey);
    const cfg = PROVIDERS[provider];
    const model = data[KEYS.model] || (cfg ? cfg.default : "");
    const customEndpoint = (data[KEYS.customEndpoint] || "").trim();
    return { apiKey, provider, model, customEndpoint };
  }

  async function saveConfig({ apiKey, provider, model, customEndpoint }) {
    const update = {};
    if (apiKey !== undefined) update[KEYS.apiKey] = apiKey;
    if (provider !== undefined) update[KEYS.provider] = provider;
    if (model !== undefined) update[KEYS.model] = model;
    if (customEndpoint !== undefined) update[KEYS.customEndpoint] = customEndpoint;
    await chrome.storage.local.set(update);
  }

  function resolveEndpoint(cfg, customEndpoint) {
    if (!cfg.userEndpoint) return cfg.endpoint;
    if (!customEndpoint) return null;
    let url = customEndpoint.trim();
    if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    if (/\/chat\/completions\/?$/i.test(url)) return url.replace(/\/+$/, "");
    return url.replace(/\/+$/, "") + "/chat/completions";
  }

  function normalizeContent(content) {
    if (typeof content === "string") return [{ type: "text", text: content }];
    return content;
  }

  async function parseError(res) {
    let detail = "";
    try {
      const data = await res.json();
      detail = data?.error?.message || data?.message || "";
    } catch (_e) {}
    return new Error(detail || `Request failed (${res.status})`);
  }

  async function callAnthropic(apiKey, model, system, parts, endpoint, maxTokens) {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: "user", content: parts }],
      }),
    });
    if (!res.ok) throw await parseError(res);
    const data = await res.json();
    const blocks = Array.isArray(data?.content) ? data.content : [];
    const text = blocks
      .filter((b) => b && b.type === "text" && typeof b.text === "string")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (!text) {
      const reason = data?.stop_reason || "unknown";
      throw new Error(`Empty response (stop_reason: ${reason}). Try a different model or raise max tokens.`);
    }
    return text;
  }

  function extractOpenAIText(message) {
    if (!message) return "";
    let content = message.content;
    if (Array.isArray(content)) {
      content = content
        .map((p) => {
          if (typeof p === "string") return p;
          if (p && typeof p === "object") return p.text || p.content || "";
          return "";
        })
        .filter(Boolean)
        .join("");
    }
    if (!content && typeof message.reasoning_content === "string") content = message.reasoning_content;
    if (!content && typeof message.reasoning === "string") content = message.reasoning;
    return typeof content === "string" ? content.trim() : "";
  }

  async function callOpenAICompatible(apiKey, model, system, parts, endpoint, maxTokens) {
    const userContent = parts.map((p) => {
      if (p.type === "text") return { type: "text", text: p.text };
      if (p.type === "image") {
        const url = `data:${p.source.media_type};base64,${p.source.data}`;
        return { type: "image_url", image_url: { url } };
      }
      return p;
    });
    const onlyText = userContent.length === 1 && userContent[0].type === "text";
    const userPayload = onlyText ? userContent[0].text : userContent;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: system },
          { role: "user", content: userPayload },
        ],
      }),
    });
    if (!res.ok) throw await parseError(res);
    const data = await res.json();
    const choice = data?.choices?.[0];
    const text = extractOpenAIText(choice?.message);
    if (!text) {
      const reason = choice?.finish_reason || data?.error?.message || "unknown";
      throw new Error(`Empty response (finish_reason: ${reason}). Try a different model, simpler prompt, or raise max tokens.`);
    }
    return text;
  }

  async function callGemini(apiKey, model, system, parts, maxTokens) {
    const geminiParts = parts.map((p) => {
      if (p.type === "text") return { text: p.text };
      if (p.type === "image") return { inline_data: { mime_type: p.source.media_type, data: p.source.data } };
      return p;
    });
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: geminiParts }],
        generationConfig: { maxOutputTokens: maxTokens },
      }),
    });
    if (!res.ok) throw await parseError(res);
    const data = await res.json();
    const candidate = data?.candidates?.[0];
    const text = (candidate?.content?.parts || []).map((p) => p?.text).filter(Boolean).join("\n").trim();
    if (!text) {
      const reason = candidate?.finishReason || data?.promptFeedback?.blockReason || "unknown";
      throw new Error(`Empty response (finishReason: ${reason}). Try a different model or simpler prompt.`);
    }
    return text;
  }

  async function callLLM(systemPrompt, content, options = {}) {
    const { apiKey, provider, model, customEndpoint } = await getConfig();
    if (!apiKey) throw new Error("Add your API key in the Noia Reader popup first.");
    if (!provider) throw new Error("Pick a provider in the Noia Reader settings.");
    const cfg = PROVIDERS[provider];
    if (!cfg) throw new Error(`Unsupported provider: ${provider}`);
    if (!model) throw new Error("No model selected.");

    const endpoint = resolveEndpoint(cfg, customEndpoint);
    if (cfg.format !== "gemini" && !endpoint) throw new Error("Set the base URL for your custom provider.");

    const parts = normalizeContent(content);
    const maxTokens = options.maxTokens || 1024;
    if (cfg.format === "anthropic") return callAnthropic(apiKey, model, systemPrompt, parts, endpoint, maxTokens);
    if (cfg.format === "openai") return callOpenAICompatible(apiKey, model, systemPrompt, parts, endpoint, maxTokens);
    if (cfg.format === "gemini") return callGemini(apiKey, model, systemPrompt, parts, maxTokens);
    throw new Error(`Unsupported format: ${cfg.format}`);
  }

  const PROVIDER_MODELS = Object.fromEntries(PROVIDER_ORDER.map((id) => [id, PROVIDERS[id].models]));
  const DEFAULT_MODEL = Object.fromEntries(PROVIDER_ORDER.map((id) => [id, PROVIDERS[id].default]));
  const PROVIDER_LABEL = Object.fromEntries(PROVIDER_ORDER.map((id) => [id, PROVIDERS[id].label]));

  const api = {
    KEYS,
    PROVIDERS,
    PROVIDER_ORDER,
    PROVIDER_MODELS,
    DEFAULT_MODEL,
    PROVIDER_LABEL,
    detectProvider,
    supportsVision,
    getConfig,
    saveConfig,
    callLLM,
  };

  if (typeof window !== "undefined") window.NoiaLLM = api;
  if (typeof self !== "undefined") self.NoiaLLM = api;
})();
