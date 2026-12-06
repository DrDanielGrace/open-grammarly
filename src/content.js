(() => {
  if (window.__ogActive) return;
  window.__ogActive = true;

  const PANEL_ID = "__og_panel";
  let activeEl = null;
  let debounce = null;

  function getText(el) {
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") return el.value;
    return el.innerText || "";
  }

  function setText(el, text) {
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      el.value = text;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      el.innerText = text;
    }
  }

  function applyIssue(el, text, issue) {
    const before = text.slice(0, issue.offset);
    const after = text.slice(issue.offset + issue.length);
    const fix = issue.suggestions[0] ?? "";
    return before + fix + after;
  }

  function panel() {
    let p = document.getElementById(PANEL_ID);
    if (p) return p;
    p = document.createElement("div");
    p.id = PANEL_ID;
    p.innerHTML = `<div class="og-head">Open Grammarly <span class="og-count"></span><button class="og-x" title="Close">×</button></div><div class="og-list"></div>`;
    document.documentElement.appendChild(p);
    p.querySelector(".og-x").onclick = () => p.classList.remove("og-show");
    return p;
  }

  function render(el, text, issues, engine, error) {
    const p = panel();
    const list = p.querySelector(".og-list");
    p.querySelector(".og-head").firstChild.textContent = `Open Grammarly · ${engine || "?"} `;
    p.querySelector(".og-count").textContent = issues.length ? `${issues.length}` : "";
    list.innerHTML = "";
    if (!issues.length) {
      list.innerHTML = `<div class="og-ok">Looks good.</div>`;
    }
    if (engine === "fallback") {
      const note = document.createElement("div");
      note.className = "og-err";
      note.textContent = error
        ? `Basic checks only — full grammar failed to start: ${error.slice(0, 160)}`
        : "Basic checks only — full grammar failed to start.";
      list.appendChild(note);
    }
    // Apply back-to-front so offsets stay valid
    const desc = [...issues].sort((a, b) => b.offset - a.offset);
    for (const issue of desc) {
      const row = document.createElement("div");
      row.className = "og-row";
      const preview = text.substr(issue.offset, issue.length);
      row.innerHTML = `<div class="og-msg"></div><div class="og-prev"></div>`;
      row.querySelector(".og-msg").textContent = issue.message;
      row.querySelector(".og-prev").textContent = `“${preview}” → “${issue.suggestions[0] ?? ""}”`;
      if (issue.suggestions[0] != null) {
        const btn = document.createElement("button");
        btn.className = "og-fix";
        btn.textContent = "Fix";
        btn.onclick = () => {
          setText(el, applyIssue(el, getText(el), issue));
          schedule(el, 100);
        };
        row.appendChild(btn);
      }
      list.appendChild(row);
    }
    p.classList.add("og-show");
  }

  function schedule(el, ms = 400) {
    clearTimeout(debounce);
    debounce = setTimeout(async () => {
      const text = getText(el).slice(0, 20000);
      if (!text.trim()) return;
      try {
        const res = await chrome.runtime.sendMessage({ type: "OG_CHECK", text });
        if (res && res.ok) render(el, text, res.issues, res.engine, res.error);
      } catch {
        // worker unavailable (e.g. page not permitting messaging); fail silent
      }
    }, ms);
  }

  function watch(el) {
    if (el.__ogWatched) return;
    el.__ogWatched = true;
    el.addEventListener("focus", () => { activeEl = el; schedule(el, 150); });
    el.addEventListener("input", () => { activeEl = el; schedule(el); });
  }

  function scan() {
    document.querySelectorAll("textarea, input[type=text], input:not([type]), [contenteditable=true]")
      .forEach(watch);
  }

  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
