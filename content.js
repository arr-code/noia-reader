(() => {
  if (window.__noiaReaderInjected) return;
  window.__noiaReaderInjected = true;
  console.log("[Noia Reader] content script loaded on", location.href);

  const MAX_CHARS = 8000;

  function extractText() {
    const root = document.querySelector("article") || document.querySelector("main") || document.body;
    if (!root) return "";

    const clone = root.cloneNode(true);
    clone.querySelectorAll("script, style, nav, footer, header, noscript, iframe, svg, form, aside").forEach((el) => el.remove());

    const text = (clone.innerText || clone.textContent || "")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    return text.length > MAX_CHARS ? text.slice(0, MAX_CHARS) : text;
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.type === "NOIA_EXTRACT") {
      try {
        sendResponse({ ok: true, text: extractText(), title: document.title, url: location.href });
      } catch (err) {
        sendResponse({ ok: false, error: String(err && err.message ? err.message : err) });
      }
      return true;
    }
  });

  // ---- Selection toolbar -------------------------------------------------

  const SYSTEM_PROMPTS = {
    answer: `You are an expert tutor that answers quiz/exam/homework questions accurately. Your goal is the CORRECT answer, not a quick guess.

Process — follow every step:
1. Read the highlighted question carefully. Re-read it to make sure you understand exactly what is being asked (sometimes "which is NOT…", "all EXCEPT…", "best", "least likely" change the answer).
2. Identify the question type:
   • Multiple choice — find ALL options in the page context (look for A/B/C/D, 1/2/3/4, bullet/numbered list right after the question).
   • True/False
   • Fill-in-the-blank
   • Short answer / open question
3. If multiple choice, list all options you found, then evaluate each one against the question. Eliminate wrong options. Pick the best.
4. Use the page context (passage, definitions, prior questions) to ground your answer. Do not invent facts.
5. If options are unclear or context is insufficient, state that explicitly rather than guessing.

Output format:
If there is ONE question:
• Multiple choice: **Answer: <letter/number> — <option text>** on its own line, then 1-3 sentences of reasoning.
• True/False: **Answer: True** or **Answer: False**, then 1 short justification sentence.
• Fill-in / open: Bold the key answer phrase in the first sentence, then 1-2 sentences of explanation.

If there are MULTIPLE questions, use TWO sections separated by a blank line:
Section 1 — answers only (one per line, no explanation):
**Answers**
Q1: <letter> — <option text>
Q2: <letter> — <option text>
…

Section 2 — explanations (brief, one per question):
**Explanations**
**Q1:** reason…
**Q2:** reason…
…

Always respond in the same language as the question.`,
    explain: `You are an expert tutor. Explain the highlighted text accurately and concisely.
- Use the page context to ground your explanation in the surrounding material.
- 2-5 short sentences. Define any jargon, unpack what it means, and explain why it matters.
- If a concrete example clarifies things, give one short example.
- Respond in the same language as the highlighted text.`,
  };

  const VISION_PROMPTS = {
    answer: `You are an expert tutor that answers quiz/exam/homework questions accurately from a screenshot. Your goal is the CORRECT answer, not a quick guess.

Process — follow every step:
1. Read the entire screenshot carefully. Identify EVERY question visible (there may be more than one).
2. For each question, identify its type:
   • Multiple choice — note ALL options exactly as shown (A/B/C/D, 1/2/3/4, radio buttons, etc.).
   • True/False
   • Fill-in-the-blank
   • Short answer / open question
3. Re-read each question carefully (sometimes "which is NOT…", "all EXCEPT…", "best", "least likely" change the answer).
4. Use the extracted page text provided as additional context to ground your answer (it may contain the passage, definitions, or prior material). The screenshot is the source of truth for the question itself.
5. For multiple choice, evaluate each option, eliminate wrong ones, pick the best.
6. If a question's answer is genuinely unclear or insufficient information is given, say so explicitly for that question rather than guessing.

Output format — use TWO sections separated by a blank line:

Section 1 — answers only (all questions, one per line, no explanation yet):
**Answers**
Q1: <letter> — <option text>   [or True/False, or bolded fill-in phrase]
Q2: <letter> — <option text>
…

Section 2 — brief explanation for each question:
**Explanations**
**Q1:** reason why this is correct and others are not (1-3 sentences)…
**Q2:** reason…
…

If there is only ONE question you may omit the Qn labels and section headers; just give the answer line then the explanation below it.
Always respond in the same language as the questions.`,
    explain: `You are an expert tutor. Explain what is shown in the screenshot clearly and accurately.
- Use the extracted page text as additional context.
- 2-5 short sentences. Define any jargon, unpack what it means, and explain why it matters.
- If a concrete example clarifies things, give one short example.
- Respond in the same language as the content shown.`,
  };

  function getPageContext() {
    try {
      const ctx = extractText();
      if (!ctx) return "";
      return ctx.slice(0, 6000);
    } catch (_e) {
      return "";
    }
  }

  const IS_TOP_FRAME = window.top === window;

  const STYLE = `
    .noia-toolbar, .noia-bubble {
      position: fixed;
      z-index: 2147483647;
      font-family: "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      font-size: 13px;
      color: #e8eaf0;
      box-sizing: border-box;
    }
    .noia-toolbar {
      display: inline-flex;
      gap: 4px;
      background: #0f1117;
      border: 1px solid #262a36;
      border-radius: 8px;
      padding: 4px;
      box-shadow: 0 6px 20px rgba(0,0,0,0.4);
    }
    .noia-toolbar button {
      background: transparent;
      color: #e8eaf0;
      border: none;
      padding: 6px 10px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      font-family: inherit;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .noia-toolbar button:hover { background: #1a1d27; color: #fff; }
    .noia-toolbar .noia-accent { color: #7c6af7; font-weight: 700; }
    .noia-bubble {
      width: 340px;
      background: #1a1d27;
      border: 1px solid #262a36;
      border-radius: 10px;
      padding: 12px 14px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.5);
      line-height: 1.5;
    }
    .noia-bubble-body {
      max-height: 360px;
      overflow-y: auto;
      overflow-x: hidden;
      white-space: pre-wrap;
      scrollbar-width: thin;
      scrollbar-color: #3a3e52 transparent;
    }
    .noia-bubble-body::-webkit-scrollbar { width: 4px; }
    .noia-bubble-body::-webkit-scrollbar-track { background: transparent; }
    .noia-bubble-body::-webkit-scrollbar-thumb { background: #3a3e52; border-radius: 2px; }
    .noia-bubble-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11px;
      color: #8a8fa3;
      margin-bottom: 8px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      cursor: grab;
      user-select: none;
      touch-action: none;
    }
    .noia-bubble-head:active { cursor: grabbing; }
    .noia-bubble.dragging { user-select: none; }
    .noia-bubble-head .noia-mode { color: #7c6af7; font-weight: 600; }
    .noia-bubble-close {
      background: transparent;
      border: none;
      color: #8a8fa3;
      cursor: pointer;
      font-size: 14px;
      padding: 0 4px;
      line-height: 1;
    }
    .noia-bubble-close:hover { color: #fff; }
    .noia-bubble.error { color: #f5a3b3; }
    .noia-dots { display: inline-flex; gap: 3px; vertical-align: middle; }
    .noia-dots span {
      width: 5px; height: 5px; background: #7c6af7; border-radius: 50%;
      animation: noia-bounce 1.2s infinite ease-in-out both;
    }
    .noia-dots span:nth-child(1) { animation-delay: -0.32s; }
    .noia-dots span:nth-child(2) { animation-delay: -0.16s; }
    @keyframes noia-bounce {
      0%, 80%, 100% { transform: scale(0.5); opacity: 0.4; }
      40% { transform: scale(1); opacity: 1; }
    }

    .noia-fab-wrap {
      position: fixed;
      right: 18px;
      bottom: 18px;
      z-index: 2147483647;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 8px;
      font-family: "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      touch-action: none;
    }
    .noia-fab-wrap:not(.noia-fab-anchor-right) { align-items: flex-start; }
    .noia-fab {
      width: 44px;
      height: 44px;
      touch-action: none;
      user-select: none;
      border-radius: 50%;
      background: #0f1117;
      border: 1px solid #262a36;
      color: #fff;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 6px 18px rgba(0,0,0,0.45);
      transition: transform 0.15s, border-color 0.15s;
    }
    .noia-fab:hover { transform: translateY(-1px); border-color: #7c6af7; }
    .noia-fab.disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .noia-fab.disabled:hover { transform: none; border-color: #262a36; }
    .noia-fab .noia-fab-mark {
      font-weight: 700;
      font-size: 18px;
      color: #7c6af7;
      letter-spacing: -0.02em;
    }
    .noia-fab.busy .noia-fab-mark { display: none; }
    .noia-fab .noia-fab-spinner { display: none; }
    .noia-fab.busy .noia-fab-spinner {
      display: block;
      width: 18px;
      height: 18px;
      border: 2px solid #2a2e3a;
      border-top-color: #7c6af7;
      border-radius: 50%;
      animation: noia-spin 0.8s linear infinite;
    }
    @keyframes noia-spin { to { transform: rotate(360deg); } }

    .noia-fab-menu {
      display: none;
      flex-direction: column;
      gap: 6px;
      background: #0f1117;
      border: 1px solid #262a36;
      border-radius: 10px;
      padding: 6px;
      box-shadow: 0 10px 24px rgba(0,0,0,0.45);
      min-width: 150px;
    }
    .noia-fab-menu.open { display: flex; }
    .noia-fab-menu button {
      background: transparent;
      color: #e8eaf0;
      border: none;
      padding: 8px 10px;
      border-radius: 6px;
      font-size: 13px;
      text-align: left;
      cursor: pointer;
      font-family: inherit;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .noia-fab-menu button:hover { background: #1a1d27; }
    .noia-fab-menu .noia-mini-label {
      font-size: 10px;
      color: #8a8fa3;
      padding: 4px 6px 0;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
  `;

  const styleTag = document.createElement("style");
  styleTag.textContent = STYLE;
  document.documentElement.appendChild(styleTag);

  let toolbar = null;
  let bubble = null;
  let lastSelectionText = "";
  const BUBBLE_POS_KEY = "bubble_position";
  let bubblePos = null;

  (async () => {
    try {
      const { [BUBBLE_POS_KEY]: pos } = await chrome.storage.local.get(BUBBLE_POS_KEY);
      if (pos && typeof pos.left === "number" && typeof pos.top === "number") bubblePos = pos;
    } catch (_e) {}
  })();

  function persistBubblePos() {
    if (!bubble || !bubblePos) return;
    chrome.storage.local.set({ [BUBBLE_POS_KEY]: bubblePos }).catch(() => {});
  }

  function clampBubblePosition() {
    if (!bubble) return;
    const bw = bubble.offsetWidth;
    const bh = bubble.offsetHeight;
    const maxLeft = Math.max(8, window.innerWidth - bw - 8);
    const maxTop = Math.max(8, window.innerHeight - bh - 8);
    const left = Math.min(Math.max(8, bubblePos.left), maxLeft);
    const top = Math.min(Math.max(8, bubblePos.top), maxTop);
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
    bubblePos = { left, top };
  }

  function attachBubbleDrag() {
    const head = bubble.querySelector(".noia-bubble-head");
    if (!head) return;
    let dragging = false;
    let startX = 0, startY = 0;
    let originLeft = 0, originTop = 0;
    const targetBubble = bubble;

    function onMove(e) {
      if (!dragging) return;
      const left = originLeft + (e.clientX - startX);
      const top = originTop + (e.clientY - startY);
      bubblePos = { left, top };
      if (bubble === targetBubble) clampBubblePosition();
      else {
        const bw = targetBubble.offsetWidth;
        const bh = targetBubble.offsetHeight;
        const maxLeft = Math.max(8, window.innerWidth - bw - 8);
        const maxTop = Math.max(8, window.innerHeight - bh - 8);
        const cl = Math.min(Math.max(8, left), maxLeft);
        const ct = Math.min(Math.max(8, top), maxTop);
        targetBubble.style.left = `${cl}px`;
        targetBubble.style.top = `${ct}px`;
        bubblePos = { left: cl, top: ct };
      }
      e.preventDefault();
      e.stopPropagation();
    }

    function onUp(e) {
      if (!dragging) return;
      dragging = false;
      targetBubble.classList.remove("dragging");
      document.removeEventListener("mousemove", onMove, true);
      document.removeEventListener("mouseup", onUp, true);
      persistBubblePos();
      if (e) { e.preventDefault(); e.stopPropagation(); }
    }

    head.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (e.target.closest(".noia-bubble-close")) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const r = targetBubble.getBoundingClientRect();
      originLeft = r.left;
      originTop = r.top;
      targetBubble.classList.add("dragging");
      document.addEventListener("mousemove", onMove, true);
      document.addEventListener("mouseup", onUp, true);
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  function removeToolbar() {
    if (toolbar) { toolbar.remove(); toolbar = null; }
  }

  function removeBubble() {
    if (bubble) { bubble.remove(); bubble = null; }
  }

  function getSelectionRect() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    const text = sel.toString().trim();
    if (!text) return null;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return null;
    return { rect, text };
  }

  function showToolbar() {
    const info = getSelectionRect();
    if (!info) { removeToolbar(); return; }
    lastSelectionText = info.text;

    removeToolbar();
    toolbar = document.createElement("div");
    toolbar.className = "noia-toolbar";
    toolbar.innerHTML = `
      <button data-noia-mode="answer"><span class="noia-accent">N</span> Answer</button>
      <button data-noia-mode="explain"><span class="noia-accent">N</span> Explain</button>
    `;
    toolbar.addEventListener("mousedown", (e) => e.preventDefault());
    toolbar.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-noia-mode]");
      if (!btn) return;
      const mode = btn.getAttribute("data-noia-mode");
      handleAction(mode, lastSelectionText, info.rect);
    });

    (document.body || document.documentElement).appendChild(toolbar);
    const tw = toolbar.offsetWidth;
    const th = toolbar.offsetHeight;
    let top = info.rect.top - th - 8;
    if (top < 4) top = info.rect.bottom + 8;
    let left = info.rect.left + (info.rect.width / 2) - (tw / 2);
    if (left < 4) left = 4;
    if (left + tw > window.innerWidth - 4) left = window.innerWidth - tw - 4;
    toolbar.style.top = `${top}px`;
    toolbar.style.left = `${left}px`;
  }

  function showBubble(rect, mode, contentHTML, isError = false) {
    removeBubble();
    bubble = document.createElement("div");
    bubble.className = "noia-bubble" + (isError ? " error" : "");
    bubble.innerHTML = `
      <div class="noia-bubble-head">
        <span><span class="noia-mode">${mode}</span> · Noia</span>
        <button class="noia-bubble-close" aria-label="Close">×</button>
      </div>
      <div class="noia-bubble-body"></div>
    `;
    bubble.querySelector(".noia-bubble-body").innerHTML = contentHTML;
    bubble.querySelector(".noia-bubble-close").addEventListener("click", removeBubble);
    bubble.addEventListener("mousedown", (e) => e.stopPropagation());

    (document.body || document.documentElement).appendChild(bubble);

    if (bubblePos) {
      clampBubblePosition();
    } else {
      const bw = bubble.offsetWidth;
      const bh = bubble.offsetHeight;
      let top = rect.bottom + 8;
      let left = rect.left + (rect.width / 2) - (bw / 2);
      if (left + bw > window.innerWidth - 8) left = window.innerWidth - bw - 8;
      if (left < 8) left = 8;
      if (top + bh > window.innerHeight - 8) top = Math.max(8, rect.top - bh - 8);
      bubble.style.top = `${top}px`;
      bubble.style.left = `${left}px`;
    }

    attachBubbleDrag();
    return bubble;
  }

  function escapeHtml(s) {
    return s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatReply(text) {
    return escapeHtml(text)
      .replace(/\*\*(Answers|Explanations)\*\*/g, '<strong style="color:#7c6af7;display:block;margin-top:8px;margin-bottom:4px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em">$1</strong>')
      .replace(/\*\*(.+?)\*\*/g, '<strong style="color:#fff">$1</strong>')
      .replace(/\n/g, "<br>");
  }

  function callClaudeWithContent(systemPrompt, content) {
    return window.NoiaLLM.callLLM(systemPrompt, content);
  }

  function callClaude(systemPrompt, userText) {
    return window.NoiaLLM.callLLM(systemPrompt, userText);
  }

  async function handleAction(mode, selectedText, rect) {
    removeToolbar();
    const label = mode === "answer" ? "Answer" : "Explain";
    showBubble(rect, label, `<span class="noia-dots"><span></span><span></span><span></span></span>`);

    const pageContext = getPageContext();
    const contextBlock = pageContext
      ? `\n\n--- PAGE CONTEXT (use to ground your answer; the highlighted text is the actual question) ---\n${pageContext}\n--- END PAGE CONTEXT ---`
      : "";

    const userText =
      mode === "answer"
        ? `HIGHLIGHTED QUESTION (the user wants this answered):\n${selectedText}${contextBlock}\n\nFollow the process in the system prompt and answer accurately.`
        : `HIGHLIGHTED TEXT (explain this):\n${selectedText}${contextBlock}\n\nExplain accurately, grounded in the page context.`;

    try {
      const reply = await window.NoiaLLM.callLLM(SYSTEM_PROMPTS[mode], userText, { maxTokens: mode === "answer" ? 2048 : 1024 });
      showBubble(rect, label, formatReply(reply));
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      showBubble(rect, label, escapeHtml(msg), true);
    }
  }

  // ---- Floating action button (screenshot) -------------------------------

  const FAB_POS_KEY = "fab_position";
  let fabWrap = null;
  let fab = null;
  let fabMenu = null;
  let visionEnabled = false;

  async function refreshVisionSupport() {
    try {
      const { provider, model } = await window.NoiaLLM.getConfig();
      visionEnabled = window.NoiaLLM.supportsVision(provider, model);
      if (fab) {
        fab.classList.toggle("disabled", !visionEnabled);
        fab.title = visionEnabled
          ? "Noia Reader"
          : `Current model (${model || "none"}) doesn't support images. Pick a vision-capable model in the popup.`;
      }
      if (!visionEnabled && fabMenu) fabMenu.classList.remove("open");
    } catch (_e) {}
  }

  if (chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.provider || changes.model || changes.anthropic_api_key) refreshVisionSupport();
    });
  }

  async function loadFabPosition() {
    try {
      const { [FAB_POS_KEY]: pos } = await chrome.storage.local.get(FAB_POS_KEY);
      if (pos && typeof pos.left === "number" && typeof pos.top === "number") applyFabPosition(pos.left, pos.top);
    } catch (_e) {}
  }

  function applyFabPosition(left, top) {
    if (!fabWrap) return;
    const w = fabWrap.offsetWidth || 44;
    const h = fabWrap.offsetHeight || 44;
    const maxLeft = window.innerWidth - w - 4;
    const maxTop = window.innerHeight - h - 4;
    const cl = Math.max(4, Math.min(left, maxLeft));
    const ct = Math.max(4, Math.min(top, maxTop));
    fabWrap.style.left = `${cl}px`;
    fabWrap.style.top = `${ct}px`;
    fabWrap.style.right = "auto";
    fabWrap.style.bottom = "auto";
    fabWrap.classList.toggle("noia-fab-anchor-right", cl + w / 2 > window.innerWidth / 2);
  }

  function persistFabPosition() {
    if (!fabWrap) return;
    const r = fabWrap.getBoundingClientRect();
    chrome.storage.local.set({ [FAB_POS_KEY]: { left: r.left, top: r.top } }).catch(() => {});
  }

  function attachFabDrag() {
    if (!fab) return;
    let dragging = false;
    let moved = false;
    let startX = 0, startY = 0;
    let originLeft = 0, originTop = 0;
    let pointerId = null;

    fab.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      dragging = true;
      moved = false;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      const r = fabWrap.getBoundingClientRect();
      originLeft = r.left;
      originTop = r.top;
      fab.setPointerCapture(pointerId);
    });

    fab.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > 4) {
        moved = true;
        if (fabMenu) fabMenu.classList.remove("open");
      }
      if (moved) {
        applyFabPosition(originLeft + dx, originTop + dy);
        e.preventDefault();
      }
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      try { fab.releasePointerCapture(pointerId); } catch (_e) {}
      pointerId = null;
      if (moved) {
        persistFabPosition();
        e.stopPropagation();
        e.preventDefault();
        fab.__noiaSuppressClick = true;
        setTimeout(() => { fab.__noiaSuppressClick = false; }, 0);
      }
    };
    fab.addEventListener("pointerup", endDrag);
    fab.addEventListener("pointercancel", endDrag);
  }

  function buildFab() {
    if (!IS_TOP_FRAME || fabWrap) return;
    fabWrap = document.createElement("div");
    fabWrap.className = "noia-fab-wrap";
    fabWrap.innerHTML = `
      <div class="noia-fab-menu">
        <div class="noia-mini-label">From screenshot</div>
        <button data-noia-vision="answer">Answer</button>
        <button data-noia-vision="explain">Explain</button>
      </div>
      <button class="noia-fab" title="Noia Reader">
        <span class="noia-fab-mark">N</span>
        <span class="noia-fab-spinner"></span>
      </button>
    `;
    (document.body || document.documentElement).appendChild(fabWrap);
    fab = fabWrap.querySelector(".noia-fab");
    fabMenu = fabWrap.querySelector(".noia-fab-menu");

    fab.addEventListener("click", (e) => {
      if (fab.__noiaSuppressClick) { e.stopPropagation(); e.preventDefault(); return; }
      e.stopPropagation();
      if (fab.classList.contains("busy")) return;
      if (fab.classList.contains("disabled")) {
        const r = fab.getBoundingClientRect();
        showBubble(
          { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height },
          "Vision",
          escapeHtml("This model can't process images. Open the Noia Reader popup and pick a vision-capable model (e.g. gpt-4o-mini, claude-haiku-4-5, gemini/gemini-2.5-flash, qwen3.6-flash)."),
          true
        );
        return;
      }
      fabMenu.classList.toggle("open");
    });

    attachFabDrag();
    loadFabPosition();
    refreshVisionSupport();
    window.addEventListener("resize", () => {
      const r = fabWrap.getBoundingClientRect();
      applyFabPosition(r.left, r.top);
    });

    fabMenu.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-noia-vision]");
      if (!btn) return;
      e.stopPropagation();
      fabMenu.classList.remove("open");
      const mode = btn.getAttribute("data-noia-vision");
      handleVisionAction(mode);
    });

    document.addEventListener("click", (e) => {
      if (!fabWrap.contains(e.target)) fabMenu.classList.remove("open");
    });
  }

  function viewportCenterRect() {
    const w = Math.min(window.innerWidth, 320);
    const h = 80;
    return {
      top: (window.innerHeight / 2) - (h / 2),
      bottom: (window.innerHeight / 2) + (h / 2),
      left: (window.innerWidth / 2) - (w / 2),
      right: (window.innerWidth / 2) + (w / 2),
      width: w,
      height: h,
    };
  }

  function captureScreenshot() {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage({ type: "NOIA_CAPTURE" }, (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          if (!response || !response.ok) {
            reject(new Error(response?.error || "Could not capture screenshot."));
            return;
          }
          resolve(response.dataUrl);
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  async function handleVisionAction(mode) {
    const label = mode === "answer" ? "Answer" : "Explain";
    if (fab) fab.classList.add("busy");
    const rect = viewportCenterRect();
    showBubble(rect, label, `<span class="noia-dots"><span></span><span></span><span></span></span>`);

    try {
      const dataUrl = await captureScreenshot();
      const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(dataUrl || "");
      if (!m) throw new Error("Unexpected screenshot format.");
      const mediaType = m[1];
      const b64 = m[2];

      const pageContext = getPageContext();
      const contextBlock = pageContext
        ? `\n\n--- EXTRACTED PAGE TEXT (additional context; the screenshot is the source of truth for the questions) ---\n${pageContext}\n--- END EXTRACTED PAGE TEXT ---`
        : "";
      const userInstruction = mode === "answer"
        ? `Identify and answer EVERY question visible in the screenshot. Follow the process in the system prompt.${contextBlock}`
        : `Explain what is shown in the screenshot.${contextBlock}`;

      const reply = await window.NoiaLLM.callLLM(VISION_PROMPTS[mode], [
        { type: "image", source: { type: "base64", media_type: mediaType, data: b64 } },
        { type: "text", text: userInstruction },
      ], { maxTokens: mode === "answer" ? 2048 : 1024 });

      const r = bubble ? bubble.getBoundingClientRect() : rect;
      showBubble(r, label, formatReply(reply));
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      const r = bubble ? bubble.getBoundingClientRect() : rect;
      showBubble(r, label, escapeHtml(msg), true);
    } finally {
      if (fab) fab.classList.remove("busy");
    }
  }

  if (IS_TOP_FRAME) {
    if (document.body) buildFab();
    else document.addEventListener("DOMContentLoaded", buildFab, { once: true });
  }

  // ---- Selection toolbar listeners --------------------------------------

  let selectionTimer = null;
  function scheduleToolbar() {
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(showToolbar, 30);
  }

  document.addEventListener("mouseup", scheduleToolbar, true);
  document.addEventListener("keyup", (e) => {
    if (e.shiftKey || ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key)) {
      scheduleToolbar();
    }
  }, true);

  document.addEventListener("mousedown", (e) => {
    if (toolbar && toolbar.contains(e.target)) return;
    if (bubble && bubble.contains(e.target)) return;
    removeToolbar();
  }, true);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { removeToolbar(); removeBubble(); }
  }, true);

  document.addEventListener("selectionchange", () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) removeToolbar();
  });
})();
