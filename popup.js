const CACHE_KEY = "last_summary";
const SYSTEM_PROMPT = `You are Noia Reader, a personal web summarizer.
Summarize the page content into 3-5 clear bullet points.
Be concise and capture only the key ideas.
Respond in the same language as the content.`;

const els = {
  gear: document.getElementById("gear"),
  settings: document.getElementById("settings"),
  apikey: document.getElementById("apikey"),
  provider: document.getElementById("provider"),
  customEndpointField: document.getElementById("customEndpointField"),
  customEndpoint: document.getElementById("customEndpoint"),
  model: document.getElementById("model"),
  customModelField: document.getElementById("customModelField"),
  modelCustom: document.getElementById("modelCustom"),
  save: document.getElementById("save"),
  saveConfirm: document.getElementById("saveConfirm"),
  summarize: document.getElementById("summarize"),
  btnLabel: document.getElementById("btnLabel"),
  output: document.getElementById("output"),
};

function updateCustomEndpointVisibility() {
  const cfg = NoiaLLM.PROVIDERS[els.provider.value];
  if (cfg && cfg.userEndpoint) els.customEndpointField.classList.remove("hidden");
  else els.customEndpointField.classList.add("hidden");
}

function populateProviderSelect(currentProvider) {
  els.provider.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "— choose —";
  els.provider.appendChild(placeholder);
  for (const id of NoiaLLM.PROVIDER_ORDER) {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = NoiaLLM.PROVIDER_LABEL[id];
    els.provider.appendChild(opt);
  }
  els.provider.value = currentProvider || "";
}

const CUSTOM_VALUE = "__custom__";

function populateModelSelect(provider, currentModel) {
  els.model.innerHTML = "";
  if (!provider) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "Enter a valid API key to choose a model";
    els.model.appendChild(opt);
    els.customModelField.classList.add("hidden");
    return;
  }

  const models = NoiaLLM.PROVIDER_MODELS[provider] || [];
  for (const m of models) {
    const opt = document.createElement("option");
    opt.value = m;
    opt.textContent = m;
    els.model.appendChild(opt);
  }
  const customOpt = document.createElement("option");
  customOpt.value = CUSTOM_VALUE;
  customOpt.textContent = "Custom…";
  els.model.appendChild(customOpt);

  if (currentModel && models.includes(currentModel)) {
    els.model.value = currentModel;
    els.customModelField.classList.add("hidden");
  } else if (currentModel) {
    els.model.value = CUSTOM_VALUE;
    els.modelCustom.value = currentModel;
    els.customModelField.classList.remove("hidden");
  } else {
    els.model.value = NoiaLLM.DEFAULT_MODEL[provider] || models[0] || "";
    els.customModelField.classList.add("hidden");
  }
}

async function loadSettings() {
  const { apiKey, provider, model, customEndpoint } = await NoiaLLM.getConfig();
  els.apikey.value = apiKey;
  els.customEndpoint.value = customEndpoint || "";
  populateProviderSelect(provider);
  populateModelSelect(provider, model);
  updateCustomEndpointVisibility();
  if (apiKey && provider) els.settings.classList.add("hidden");
  else els.settings.classList.remove("hidden");
}

els.gear.addEventListener("click", () => {
  els.settings.classList.toggle("hidden");
});

els.provider.addEventListener("change", () => {
  const provider = els.provider.value;
  populateModelSelect(provider, provider ? NoiaLLM.DEFAULT_MODEL[provider] : "");
  updateCustomEndpointVisibility();
});

els.model.addEventListener("change", () => {
  if (els.model.value === CUSTOM_VALUE) {
    els.customModelField.classList.remove("hidden");
    els.modelCustom.focus();
  } else {
    els.customModelField.classList.add("hidden");
  }
});

els.save.addEventListener("click", async () => {
  const apiKey = els.apikey.value.trim();
  if (!apiKey) return;
  const provider = els.provider.value || NoiaLLM.detectProvider(apiKey);
  if (!provider) {
    setOutput("Pick a provider in the settings panel.", "error");
    return;
  }
  let model = els.model.value;
  if (model === CUSTOM_VALUE) model = els.modelCustom.value.trim();
  if (!model) model = NoiaLLM.DEFAULT_MODEL[provider];

  const cfg = NoiaLLM.PROVIDERS[provider];
  const customEndpoint = cfg && cfg.userEndpoint ? els.customEndpoint.value.trim() : "";
  if (cfg && cfg.userEndpoint && !customEndpoint) {
    setOutput("Set the base URL for your custom provider.", "error");
    return;
  }

  await NoiaLLM.saveConfig({ apiKey, provider, model, customEndpoint });
  if (els.output.classList.contains("error")) {
    setOutput("Open any webpage and click Summarize.", "empty");
  }
  els.saveConfirm.classList.add("visible");
  setTimeout(() => {
    els.saveConfirm.classList.remove("visible");
    els.settings.classList.add("hidden");
  }, 900);
});

els.apikey.addEventListener("keydown", (e) => {
  if (e.key === "Enter") els.save.click();
});

async function restoreCachedSummary() {
  const tab = await getActiveTab();
  if (!tab || !tab.url) return;
  const { [CACHE_KEY]: cache } = await chrome.storage.local.get(CACHE_KEY);
  if (cache && cache.url === tab.url && Array.isArray(cache.bullets) && cache.bullets.length) {
    renderBullets(cache.bullets);
  }
}

async function saveCachedSummary(url, bullets) {
  await chrome.storage.local.set({ [CACHE_KEY]: { url, bullets, savedAt: Date.now() } });
}

function setOutput(html, mode = "default") {
  els.output.classList.remove("empty", "error");
  if (mode === "empty") els.output.classList.add("empty");
  if (mode === "error") els.output.classList.add("error");
  els.output.innerHTML = html;
}

function setLoading(isLoading) {
  els.summarize.disabled = isLoading;
  if (isLoading) {
    els.btnLabel.innerHTML =
      'Summarizing <span class="dots"><span></span><span></span><span></span></span>';
  } else {
    els.btnLabel.textContent = "Summarize";
  }
}

function escapeHtml(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseBullets(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const bullets = [];
  for (const line of lines) {
    const m = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (m) bullets.push(m[1].trim());
    else if (bullets.length) bullets[bullets.length - 1] += " " + line;
    else bullets.push(line);
  }
  return bullets.length ? bullets : [text.trim()];
}

function renderBullets(bullets) {
  const items = bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("");
  setOutput(`<ul>${items}</ul>`);
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function extractFromTab(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => {
      const MAX = 8000;
      const root =
        document.querySelector("article") ||
        document.querySelector("main") ||
        document.querySelector("[role=main]") ||
        document.body;
      if (!root) return { text: "", url: location.href };
      const clone = root.cloneNode(true);
      clone.querySelectorAll("script, style, nav, footer, header, noscript, iframe, svg, form, aside").forEach((el) => el.remove());
      let text = (clone.innerText || clone.textContent || "")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (text.length > MAX) text = text.slice(0, MAX);
      return { text, url: location.href };
    },
  });

  if (!results || !results.length) return { ok: false, error: "Could not run extractor." };

  const texts = results
    .map((r) => (r && r.result && r.result.text) ? r.result.text : "")
    .filter((t) => t && t.length > 40);

  if (!texts.length) return { ok: false, error: "No readable text found on this page." };

  texts.sort((a, b) => b.length - a.length);
  let combined = texts[0];
  for (let i = 1; i < texts.length && combined.length < 8000; i++) {
    const remaining = 8000 - combined.length;
    if (remaining <= 0) break;
    combined += "\n\n---\n\n" + texts[i].slice(0, remaining);
  }
  return { ok: true, text: combined.slice(0, 8000) };
}

els.summarize.addEventListener("click", async () => {
  const { apiKey, provider } = await NoiaLLM.getConfig();
  if (!apiKey || !provider) {
    setOutput("Please add your API key first.", "error");
    els.settings.classList.remove("hidden");
    els.apikey.focus();
    return;
  }

  setLoading(true);
  setOutput("Reading page…", "empty");

  try {
    const tab = await getActiveTab();
    if (!tab || !tab.id) throw new Error("No active tab.");
    if (!/^https?:/i.test(tab.url || "")) {
      throw new Error("Noia Reader only works on http(s) pages.");
    }

    const result = await extractFromTab(tab.id);
    if (!result || !result.ok) throw new Error(result?.error || "Could not read page.");
    const pageText = (result.text || "").trim();
    if (!pageText) throw new Error("No readable text found on this page.");

    setOutput("Summarizing…", "empty");
    const summary = await NoiaLLM.callLLM(SYSTEM_PROMPT, `Summarize:\n\n${pageText}`);
    const bullets = parseBullets(summary);
    renderBullets(bullets);
    await saveCachedSummary(tab.url, bullets);
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    setOutput(escapeHtml(msg), "error");
  } finally {
    setLoading(false);
  }
});

loadSettings();
restoreCachedSummary();
