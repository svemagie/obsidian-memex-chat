var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => MemexChatPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian6 = require("obsidian");

// src/ChatView.ts
var import_obsidian = require("obsidian");
var VIEW_TYPE_MEMEX_CHAT = "memex-chat-view";
var ChatView = class extends import_obsidian.ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.threads = [];
    this.activeThreadId = null;
    this.pendingContext = [];
    this.explicitContext = [];
    this.isLoading = false;
    // Mention autocomplete state
    this.mentionSelectedIdx = 0;
    this.mentionMatches = [];
    // Active prompt extension buttons (file paths)
    this.activeExtensions = /* @__PURE__ */ new Set();
    // ─── Sidebar History ──────────────────────────────────────────────────────
    this.historyExpanded = false;
    this.historyThreads = [];
    this.plugin = plugin;
    this.renderComponent = new import_obsidian.Component();
  }
  getViewType() {
    return VIEW_TYPE_MEMEX_CHAT;
  }
  getDisplayText() {
    return "Memex Chat";
  }
  getIcon() {
    return "message-circle";
  }
  async onOpen() {
    this.renderComponent.load();
    this.loadThreads();
    this.buildUI();
    if (!this.activeThreadId && this.threads.length === 0) {
      this.newThread();
    } else if (!this.activeThreadId && this.threads.length > 0) {
      this.switchThread(this.threads[0].id);
    }
  }
  async onClose() {
    this.renderComponent.unload();
    this.saveThreads();
  }
  // ─── UI Construction ─────────────────────────────────────────────────────
  buildUI() {
    const root = this.containerEl.children[1];
    root.empty();
    root.addClass("vc-root");
    const header = root.createDiv("vc-header");
    header.createEl("span", { text: "Memex Chat", cls: "vc-header-title" });
    const modeBtns = header.createDiv("vc-header-modes");
    for (const pb of this.plugin.settings.promptButtons) {
      const modeBtn = modeBtns.createEl("button", { text: pb.label, cls: "vc-mode-btn" });
      modeBtn.onclick = () => {
        if (this.activeExtensions.has(pb.filePath)) {
          this.activeExtensions.delete(pb.filePath);
          modeBtn.removeClass("vc-mode-btn--active");
        } else {
          this.activeExtensions.add(pb.filePath);
          modeBtn.addClass("vc-mode-btn--active");
        }
        this.updateModeHint();
      };
    }
    const headerActions = header.createDiv("vc-header-actions");
    const newThreadBtn = headerActions.createEl("button", { cls: "vc-icon-btn", title: "Neuer Thread" });
    newThreadBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none"><path d="M12 5v14M5 12h14" stroke-width="2" stroke-linecap="round"/></svg>`;
    newThreadBtn.onclick = () => this.newThread();
    const rebuildBtn = headerActions.createEl("button", { cls: "vc-icon-btn", title: "Index neu aufbauen" });
    rebuildBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" fill="none"><path d="M4 4v5h5M20 20v-5h-5" stroke-width="2" stroke-linecap="round"/><path d="M4.07 9a8 8 0 0 1 14.72-1.65M19.93 15a8 8 0 0 1-14.72 1.65" stroke-width="2" stroke-linecap="round"/></svg>`;
    rebuildBtn.onclick = async () => {
      rebuildBtn.disabled = true;
      this.setStatus("Indiziere Vault\u2026");
      await this.plugin.rebuildIndex();
      const ready = this.plugin.activeSearch.isIndexed();
      this.setStatus(ready ? "\u2713 Index bereit" : "");
      setTimeout(() => this.setStatus(""), 2e3);
      rebuildBtn.disabled = false;
    };
    const main = root.createDiv("vc-main");
    const sidebar = main.createDiv("vc-sidebar");
    sidebar.createEl("div", { text: "Threads", cls: "vc-sidebar-title" });
    this.threadListEl = sidebar.createDiv("vc-thread-list");
    const chatArea = main.createDiv("vc-chat-area");
    this.statusEl = chatArea.createDiv("vc-status");
    this.messagesEl = chatArea.createDiv("vc-messages");
    this.contextPreviewEl = chatArea.createDiv("vc-context-preview");
    this.contextPreviewEl.style.display = "none";
    const inputArea = chatArea.createDiv("vc-input-area");
    this.modeHintEl = inputArea.createDiv("vc-mode-hint");
    this.modeHintEl.style.display = "none";
    const inputWrapper = inputArea.createDiv("vc-input-wrapper");
    this.mentionDropdownEl = root.createDiv("vc-mention-dropdown");
    this.mentionDropdownEl.style.display = "none";
    this.inputEl = inputWrapper.createEl("textarea", {
      cls: "vc-input",
      attr: { placeholder: "Frage stellen\u2026 (@ f\xFCr Notiz)" }
    });
    this.inputEl.rows = 3;
    const inputActions = inputArea.createDiv("vc-input-actions");
    const contextBtn = inputActions.createEl("button", { cls: "vc-ctx-btn", title: "Kontext manuell ausw\xE4hlen" });
    contextBtn.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" fill="none"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" stroke-width="2"/><path d="M14 2v6h6M8 13h8M8 17h5" stroke-width="2" stroke-linecap="round"/></svg> Kontext`;
    contextBtn.onclick = () => this.openContextPicker();
    this.sendBtn = inputActions.createEl("button", { cls: "vc-send-btn" });
    this.sendBtn.setText("Senden");
    this.sendBtn.onclick = () => this.handleSend();
    this.registerDomEvent(this.inputEl, "keydown", (e) => {
      if (this.mentionDropdownEl.style.display !== "none") {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          this.moveMentionSelection(1);
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          this.moveMentionSelection(-1);
          return;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          this.confirmMentionSelection();
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          this.hideMentionDropdown();
          return;
        }
      }
      if (e.key === "Enter") {
        const isCmdEnter = e.metaKey || e.ctrlKey;
        const sendOnEnter = this.plugin.settings.sendOnEnter;
        if (isCmdEnter || sendOnEnter && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          this.handleSend();
        }
      }
    });
    this.registerDomEvent(this.inputEl, "input", () => this.handleInputChange());
    this.renderThreadList();
  }
  // ─── Thread Management ────────────────────────────────────────────────────
  newThread() {
    const thread = {
      id: Date.now().toString(),
      title: "Neuer Chat",
      messages: [],
      created: Date.now(),
      updated: Date.now()
    };
    this.threads.unshift(thread);
    this.switchThread(thread.id);
    this.saveThreads();
  }
  switchThread(id) {
    this.saveThreads();
    this.activeThreadId = id;
    this.renderThreadList();
    this.renderMessages();
    this.clearContextPreview();
  }
  get activeThread() {
    return this.threads.find((t) => t.id === this.activeThreadId);
  }
  deleteThread(id) {
    this.threads = this.threads.filter((t) => t.id !== id);
    if (this.activeThreadId === id) {
      if (this.threads.length > 0)
        this.switchThread(this.threads[0].id);
      else
        this.newThread();
    }
    this.saveThreads();
    this.renderThreadList();
  }
  // ─── Send & Context ──────────────────────────────────────────────────────
  async handleSend() {
    const query = this.inputEl.value.trim();
    if (!query || this.isLoading)
      return;
    if (!this.plugin.settings.apiKey && !this.plugin.settings.useSubscriptionBilling) {
      this.setStatus("\u26A0 Bitte API Key in den Einstellungen eingeben (oder Claude Abo aktivieren)");
      return;
    }
    const mentions = [];
    const seenPaths = /* @__PURE__ */ new Set();
    for (const file of this.app.vault.getMarkdownFiles()) {
      if (query.includes(`@${file.basename}`) && !seenPaths.has(file.path)) {
        mentions.push(file);
        seenPaths.add(file.path);
      }
    }
    if (this.activeExtensions.size === 0) {
      if (this.plugin.settings.autoRetrieveContext && this.plugin.settings.showContextPreview) {
        if (this.pendingContext.length === 0 && this.explicitContext.length === 0) {
          await this.fetchAndShowContext(query, mentions);
          return;
        }
      }
    } else {
      this.pendingContext = [];
      this.explicitContext = [];
    }
    const dateFiles = [];
    for (const pb of this.plugin.settings.promptButtons) {
      if (pb.searchMode === "date" && this.activeExtensions.has(pb.filePath)) {
        const { start, end, label } = this.parseDateRange(query);
        const found = this.findFilesByDate(start, end, pb.searchFolders ?? []);
        dateFiles.push(...found);
        this.setStatus(`${found.length} Texte aus ${label} gefunden`);
      }
    }
    await this.sendMessage(query, [...mentions, ...dateFiles]);
  }
  async fetchAndShowContext(query, mentions) {
    this.setStatus("Suche relevante Notizen\u2026");
    this.isLoading = true;
    try {
      const engine = this.plugin.activeSearch;
      if (!engine.isIndexed()) {
        this.setStatus(this.plugin.settings.useEmbeddings ? "Lade Embedding-Modell\u2026" : "Indiziere Vault\u2026");
        this.attachEmbedProgress();
        await engine.buildIndex();
        this.detachEmbedProgress();
      }
      this.pendingContext = await engine.search(query, this.plugin.settings.maxContextNotes);
      this.explicitContext = mentions;
      this.renderContextPreview();
      this.setStatus("Kontext bereit \u2014 Senden best\xE4tigen oder anpassen");
    } catch (e) {
      this.detachEmbedProgress();
      this.setStatus("Fehler bei Kontextsuche: " + e.message);
    }
    this.isLoading = false;
  }
  /** Wire up EmbedSearch progress callbacks to the status bar */
  attachEmbedProgress() {
    const es = this.plugin.embedSearch;
    if (!es)
      return;
    es.onModelStatus = (s) => this.setStatus(s);
    es.onProgress = (done, total, speed) => {
      const speedStr = speed > 0 ? ` \u2022 ${speed.toFixed(1)} N/s` : "";
      const eta = speed > 0 && done < total ? ` \u2022 ~${Math.ceil((total - done) / speed)}s` : "";
      this.setStatus(`Embedding ${done}/${total}${speedStr}${eta}`);
    };
  }
  detachEmbedProgress() {
    const es = this.plugin.embedSearch;
    if (!es)
      return;
    es.onModelStatus = void 0;
    es.onProgress = void 0;
  }
  async sendMessage(query, additionalFiles = []) {
    this.isLoading = true;
    this.sendBtn.disabled = true;
    const thread = this.activeThread;
    if (!thread)
      return;
    const contextFiles = [
      ...this.explicitContext,
      ...this.pendingContext.map((r) => r.file),
      ...additionalFiles
    ].filter((f, i, arr) => arr.findIndex((x) => x.path === f.path) === i);
    const contextNotes = contextFiles.map((f) => f.path);
    let mpContext = "";
    if (this.plugin.settings.useMempalace && query.trim()) {
      this.setStatus("MemPalace wird abgefragt\u2026");
      mpContext = await this.queryMempalace(query);
    }
    let contextText = "";
    if (contextFiles.length > 0) {
      this.setStatus(`Lade ${contextFiles.length} Notizen\u2026`);
      const contents = await Promise.all(
        contextFiles.map(async (f) => {
          const content = await this.plugin.search.getContent(f, this.plugin.settings.maxCharsPerNote);
          return `=== [[${f.basename}]] ===
${content}`;
        })
      );
      contextText = "\n\n---\nKontext aus dem Vault:\n\n" + contents.join("\n\n");
    }
    if (mpContext)
      contextText = mpContext + contextText;
    const userMsg = {
      role: "user",
      content: query,
      timestamp: Date.now(),
      contextNotes
    };
    thread.messages.push(userMsg);
    thread.updated = Date.now();
    if (thread.messages.length === 1) {
      thread.title = query.slice(0, 50) + (query.length > 50 ? "\u2026" : "");
    }
    this.inputEl.value = "";
    this.pendingContext = [];
    this.explicitContext = [];
    this.clearContextPreview();
    this.modeHintEl.style.display = "none";
    this.renderMessages();
    this.renderThreadList();
    const assistantMsg = {
      role: "assistant",
      content: "",
      timestamp: Date.now(),
      isStreaming: true
    };
    thread.messages.push(assistantMsg);
    this.renderMessages();
    const claudeMessages = thread.messages.slice(0, -1).slice(-10).map((m) => ({
      role: m.role,
      content: m.content
    }));
    claudeMessages.push({
      role: "user",
      content: query + contextText
    });
    this.setStatus("Claude denkt\u2026");
    let systemPrompt = this.plugin.settings.systemPrompt;
    const ctxPath = this.plugin.settings.systemContextFile;
    if (ctxPath) {
      const ctxFile = this.app.metadataCache.getFirstLinkpathDest(ctxPath, "") ?? this.app.vault.getAbstractFileByPath(ctxPath + ".md") ?? this.app.vault.getAbstractFileByPath(ctxPath);
      if (ctxFile instanceof import_obsidian.TFile) {
        systemPrompt += "\n\n---\n" + await this.app.vault.cachedRead(ctxFile);
      }
    }
    for (const filePath of this.activeExtensions) {
      const file = this.app.metadataCache.getFirstLinkpathDest(filePath, "") ?? this.app.vault.getAbstractFileByPath(filePath + ".md") ?? this.app.vault.getAbstractFileByPath(filePath);
      if (file instanceof import_obsidian.TFile) {
        const ext = await this.app.vault.cachedRead(file);
        systemPrompt += "\n\n---\n" + ext;
      }
    }
    try {
      const stream = this.plugin.claude.streamChat(claudeMessages, {
        apiKey: this.plugin.settings.apiKey,
        model: this.plugin.settings.model,
        maxTokens: this.plugin.settings.maxTokens,
        systemPrompt,
        useSubscriptionBilling: this.plugin.settings.useSubscriptionBilling,
        claudeCLIPath: this.plugin.settings.claudeCLIPath
      });
      for await (const chunk of stream) {
        if (chunk.type === "text" && chunk.text) {
          assistantMsg.content += chunk.text;
          this.updateLastMessage(assistantMsg.content);
        } else if (chunk.type === "error") {
          assistantMsg.content = `\u274C Fehler: ${chunk.error}`;
          this.updateLastMessage(assistantMsg.content);
          break;
        }
      }
      assistantMsg.isStreaming = false;
      assistantMsg.contextNotes = contextNotes;
      this.setStatus("");
      this.renderMessages();
      this.saveThreads();
      if (this.plugin.settings.saveThreadsToVault) {
        await this.saveThreadToVault(thread);
      }
    } catch (e) {
      assistantMsg.content = `\u274C Fehler: ${e.message}`;
      assistantMsg.isStreaming = false;
      this.renderMessages();
      this.setStatus("");
    }
    this.isLoading = false;
    this.sendBtn.disabled = false;
    this.scrollToBottom();
  }
  // ─── Context Preview ──────────────────────────────────────────────────────
  renderContextPreview() {
    this.contextPreviewEl.empty();
    this.contextPreviewEl.style.display = "block";
    const header = this.contextPreviewEl.createDiv("vc-ctx-header");
    header.createEl("span", { text: `\u{1F4CE} Kontext (${this.pendingContext.length} Notizen)`, cls: "vc-ctx-title" });
    const actions = header.createDiv("vc-ctx-actions");
    const confirmBtn = actions.createEl("button", { cls: "vc-send-btn vc-send-btn--sm", text: "\u2713 Senden" });
    confirmBtn.onclick = () => this.sendMessage(this.inputEl.value.trim());
    const clearBtn = actions.createEl("button", { cls: "vc-ctx-btn", text: "\u2717 Ohne Kontext" });
    clearBtn.onclick = () => {
      this.pendingContext = [];
      this.explicitContext = [];
      this.clearContextPreview();
      this.sendMessage(this.inputEl.value.trim());
    };
    const list = this.contextPreviewEl.createDiv("vc-ctx-list");
    for (const result of this.pendingContext) {
      const item = list.createDiv("vc-ctx-item");
      const score = Math.round(result.score * 100);
      const itemHeader = item.createDiv("vc-ctx-item-header");
      const titleEl = itemHeader.createEl("span", { text: result.title, cls: "vc-ctx-item-title" });
      titleEl.onclick = () => this.app.workspace.openLinkText(result.file.path, "", "tab");
      itemHeader.createEl("span", { text: `${score}%`, cls: "vc-ctx-score" });
      const removeBtn = itemHeader.createEl("button", { cls: "vc-icon-btn vc-ctx-remove", title: "Entfernen" });
      removeBtn.innerHTML = `\u2715`;
      removeBtn.onclick = () => {
        this.pendingContext = this.pendingContext.filter((r) => r.file.path !== result.file.path);
        this.renderContextPreview();
      };
      const excerpt = item.createDiv("vc-ctx-excerpt");
      excerpt.setText(result.excerpt.slice(0, 120) + "\u2026");
    }
  }
  clearContextPreview() {
    this.contextPreviewEl.style.display = "none";
    this.contextPreviewEl.empty();
    this.pendingContext = [];
    this.explicitContext = [];
    this.setStatus("");
  }
  updateModeHint() {
    const hints = [];
    for (const pb of this.plugin.settings.promptButtons) {
      if (this.activeExtensions.has(pb.filePath) && pb.helpText) {
        hints.push(pb.helpText);
      }
    }
    if (hints.length > 0) {
      this.modeHintEl.empty();
      for (const hint of hints) {
        const div = this.modeHintEl.createDiv("vc-mode-hint-text");
        div.textContent = hint;
      }
      this.modeHintEl.style.display = "block";
      this.inputEl.placeholder = "";
    } else {
      this.modeHintEl.style.display = "none";
      this.inputEl.placeholder = "Frage stellen\u2026 (@ f\xFCr Notiz)";
    }
  }
  async openContextPicker() {
    const lastUserMsg = [...this.activeThread?.messages ?? []].reverse().find((m) => m.role === "user")?.content ?? "";
    const query = this.inputEl.value.trim() || lastUserMsg;
    this.setStatus("Suche Notizen\u2026");
    try {
      const engine = this.plugin.activeSearch;
      if (!engine.isIndexed()) {
        this.attachEmbedProgress();
        await engine.buildIndex();
        this.detachEmbedProgress();
      }
      const results = await engine.search(query, this.plugin.settings.maxContextNotes);
      this.pendingContext = results;
      this.renderContextPreview();
      this.setStatus("");
    } catch (e) {
      this.detachEmbedProgress();
      this.setStatus("Fehler: " + e.message);
    }
  }
  // ─── Rendering ────────────────────────────────────────────────────────────
  renderThreadList() {
    this.threadListEl.empty();
    for (const thread of this.threads) {
      const item = this.threadListEl.createDiv("vc-thread-item" + (thread.id === this.activeThreadId ? " vc-thread-item--active" : ""));
      const titleEl = item.createEl("span", { text: thread.title, cls: "vc-thread-title" });
      titleEl.onclick = () => this.switchThread(thread.id);
      titleEl.ondblclick = (e) => {
        e.stopPropagation();
        this.startRenameThread(thread, titleEl);
      };
      const del = item.createEl("button", { cls: "vc-icon-btn vc-thread-del", title: "L\xF6schen" });
      del.innerHTML = "\u2715";
      del.onclick = (e) => {
        e.stopPropagation();
        this.deleteThread(thread.id);
      };
    }
    this.renderHistorySection();
  }
  startRenameThread(thread, titleEl) {
    const input = document.createElement("input");
    input.className = "vc-thread-rename";
    input.value = thread.title;
    titleEl.replaceWith(input);
    input.select();
    const finish = () => {
      const newTitle = input.value.trim() || thread.title;
      thread.title = newTitle;
      this.saveThreads();
      this.renderThreadList();
    };
    input.addEventListener("blur", finish);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      }
      if (e.key === "Escape") {
        input.value = thread.title;
        input.blur();
      }
    });
    input.focus();
  }
  renderMessages() {
    this.messagesEl.empty();
    const thread = this.activeThread;
    if (!thread || thread.messages.length === 0) {
      const empty = this.messagesEl.createDiv("vc-empty");
      empty.createEl("div", { text: "\u{1F4AC}", cls: "vc-empty-icon" });
      empty.createEl("div", { text: "Stell eine Frage \u2014 ich suche passende Notizen aus deinem Vault.", cls: "vc-empty-text" });
      empty.createEl("div", { text: "Tipp: Nutze @Notizname um eine Notiz direkt einzubinden.", cls: "vc-empty-hint" });
      return;
    }
    for (const msg of thread.messages) {
      this.renderMessage(msg);
    }
    this.scrollToBottom();
  }
  renderMessage(msg) {
    const msgEl = this.messagesEl.createDiv(`vc-msg vc-msg--${msg.role}`);
    const bubble = msgEl.createDiv("vc-bubble");
    if (msg.role === "user") {
      bubble.setText(msg.content);
    } else {
      const mdEl = bubble.createDiv("vc-md");
      if (msg.isStreaming) {
        mdEl.setText(msg.content);
        mdEl.createEl("span", { cls: "vc-cursor", text: "\u2588" });
      } else {
        import_obsidian.MarkdownRenderer.render(this.app, msg.content, mdEl, "", this.renderComponent);
        mdEl.querySelectorAll("a.internal-link").forEach((a) => {
          const href = a.getAttribute("href") ?? a.textContent ?? "";
          const exists = !!this.app.metadataCache.getFirstLinkpathDest(href, "");
          if (!exists) {
            a.classList.add("is-unresolved");
            const similar = this.plugin.search.findSimilarByName(href, 2, 0.45);
            if (similar.length > 0) {
              const hint = a.parentElement.createEl("span", { cls: "vc-link-hint" });
              hint.createEl("span", { text: " \u2192 \xC4hnliche Notiz: ", cls: "vc-link-hint-label" });
              similar.forEach((r, i) => {
                if (i > 0)
                  hint.appendText(", ");
                const link = hint.createEl("a", { text: r.title, cls: "internal-link vc-link-hint-target" });
                link.addEventListener("click", (e) => {
                  e.preventDefault();
                  this.app.workspace.openLinkText(r.file.path, "", false);
                });
              });
              a.insertAdjacentElement("afterend", hint);
            }
          }
          a.addEventListener("click", (e) => {
            e.preventDefault();
            this.app.workspace.openLinkText(href, "", "tab");
          });
        });
      }
    }
    if (!msg.isStreaming && msg.contextNotes && msg.contextNotes.length > 0) {
      const sources = msgEl.createDiv("vc-sources");
      sources.createEl("span", { text: "Quellen: ", cls: "vc-sources-label" });
      for (const notePath of msg.contextNotes) {
        const file = this.app.vault.getAbstractFileByPath(notePath);
        const name = file instanceof import_obsidian.TFile ? file.basename : notePath.split("/").pop() ?? notePath;
        const link = sources.createEl("span", { text: `[[${name}]]`, cls: "vc-source-link" });
        link.onclick = () => this.app.workspace.openLinkText(notePath, "", "tab");
      }
    }
    if (!msg.isStreaming && msg.role === "assistant") {
      const actions = msgEl.createDiv("vc-msg-actions");
      const copyBtn = actions.createEl("button", { cls: "vc-msg-action-btn", title: "Antwort kopieren" });
      copyBtn.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" stroke="currentColor" fill="none"><rect x="9" y="9" width="13" height="13" rx="2" stroke-width="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke-width="2"/></svg> Kopieren`;
      copyBtn.onclick = async () => {
        await navigator.clipboard.writeText(msg.content);
        copyBtn.textContent = "\u2713 Kopiert";
        setTimeout(() => {
          copyBtn.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" stroke="currentColor" fill="none"><rect x="9" y="9" width="13" height="13" rx="2" stroke-width="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke-width="2"/></svg> Kopieren`;
        }, 2e3);
      };
      const saveBtn = actions.createEl("button", { cls: "vc-msg-action-btn", title: "Als neue Notiz speichern" });
      saveBtn.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" stroke="currentColor" fill="none"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" stroke-width="2"/><polyline points="17 21 17 13 7 13 7 21" stroke-width="2"/><polyline points="7 3 7 8 15 8" stroke-width="2"/></svg> Als Notiz`;
      saveBtn.onclick = async () => {
        await this.saveResponseAsNote(msg.content);
      };
    }
  }
  async saveResponseAsNote(content) {
    const date = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const firstLine = content.split("\n").find((l) => l.trim()) ?? "Claude Antwort";
    const title = firstLine.replace(/^#+\s*/, "").replace(/[\\/:*?"<>|]/g, " ").slice(0, 60).trim();
    const noteContent = `---
created: ${date}
tags: [chat, claude]
---

${content}`;
    try {
      const folder = this.app.fileManager.getNewFileParent("");
      const folderPath = folder.path === "/" ? "" : folder.path + "/";
      const fileName = `${folderPath}${date} ${title}.md`;
      const existing = this.app.vault.getAbstractFileByPath(fileName);
      const file = existing instanceof import_obsidian.TFile ? await this.app.vault.modify(existing, noteContent).then(() => existing) : await this.app.vault.create(fileName, noteContent);
      this.app.workspace.openLinkText(file.path, "", "tab");
    } catch (e) {
      this.setStatus("\u26A0 Fehler beim Speichern: " + e.message);
    }
  }
  updateLastMessage(content) {
    const messages = this.messagesEl.querySelectorAll(".vc-msg--assistant");
    const last = messages[messages.length - 1];
    if (!last)
      return;
    const mdEl = last.querySelector(".vc-md");
    if (mdEl) {
      mdEl.textContent = content;
      const cursor = mdEl.querySelector(".vc-cursor");
      if (!cursor)
        mdEl.createEl("span", { cls: "vc-cursor", text: "\u2588" });
    }
    this.scrollToBottom();
  }
  scrollToBottom() {
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }
  setStatus(text) {
    this.statusEl.setText(text);
    this.statusEl.style.display = text ? "block" : "none";
  }
  /** Pre-fill the input textarea (used from plugin commands) */
  setInputValue(value) {
    this.inputEl.value = value;
  }
  /** Add files as explicit context (used from plugin commands) */
  setExplicitContext(files) {
    this.explicitContext = files;
  }
  handleInputChange() {
    this.inputEl.style.height = "auto";
    this.inputEl.style.height = Math.min(this.inputEl.scrollHeight, 200) + "px";
    const cursor = this.inputEl.selectionStart ?? 0;
    const textBefore = this.inputEl.value.slice(0, cursor);
    const match = textBefore.match(/@([^@\n[\]]{2,})$/);
    if (match) {
      this.updateMentionDropdown(match[1]);
    } else {
      this.hideMentionDropdown();
    }
  }
  updateMentionDropdown(query) {
    const lower = query.toLowerCase();
    this.mentionMatches = this.app.vault.getMarkdownFiles().map((f) => f.basename).filter((name) => name.toLowerCase().includes(lower)).slice(0, 8);
    if (this.mentionMatches.length === 0) {
      this.hideMentionDropdown();
      return;
    }
    this.mentionSelectedIdx = 0;
    this.renderMentionDropdown();
    const rect = this.inputEl.getBoundingClientRect();
    const el = this.mentionDropdownEl;
    el.style.position = "fixed";
    el.style.left = rect.left + "px";
    el.style.width = rect.width + "px";
    el.style.top = "auto";
    el.style.bottom = window.innerHeight - rect.top + 4 + "px";
    el.style.display = "block";
  }
  renderMentionDropdown() {
    this.mentionDropdownEl.empty();
    this.mentionMatches.forEach((name, i) => {
      const item = this.mentionDropdownEl.createDiv(
        i === this.mentionSelectedIdx ? "vc-mention-item vc-mention-item--active" : "vc-mention-item"
      );
      item.setText(name);
      item.addEventListener("mousedown", (e) => {
        e.preventDefault();
        this.insertMention(name);
      });
    });
  }
  moveMentionSelection(dir) {
    this.mentionSelectedIdx = (this.mentionSelectedIdx + dir + this.mentionMatches.length) % this.mentionMatches.length;
    this.renderMentionDropdown();
  }
  confirmMentionSelection() {
    const name = this.mentionMatches[this.mentionSelectedIdx];
    if (name)
      this.insertMention(name);
  }
  insertMention(basename) {
    const cursor = this.inputEl.selectionStart ?? 0;
    const text = this.inputEl.value;
    const textBefore = text.slice(0, cursor);
    const match = textBefore.match(/@([^@\n]{2,})$/);
    if (!match)
      return;
    const start = cursor - match[0].length;
    const replacement = `@${basename}`;
    this.inputEl.value = text.slice(0, start) + replacement + text.slice(cursor);
    const newCursor = start + replacement.length;
    this.inputEl.setSelectionRange(newCursor, newCursor);
    this.hideMentionDropdown();
  }
  hideMentionDropdown() {
    this.mentionDropdownEl.style.display = "none";
    this.mentionDropdownEl.empty();
    this.mentionMatches = [];
    this.mentionSelectedIdx = 0;
  }
  // ─── Date-based context search ────────────────────────────────────────────
  parseDateRange(query) {
    const now = /* @__PURE__ */ new Date();
    const lower = query.toLowerCase();
    if (/letzt[eaem]n?\s+monat|vorig[eaem]n?\s+monat/.test(lower)) {
      const start2 = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end2 = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
      return { start: start2, end: end2, label: start2.toLocaleDateString("de-DE", { month: "long", year: "numeric" }) };
    }
    const MONTHS = {
      januar: 0,
      februar: 1,
      "m\xE4rz": 2,
      april: 3,
      mai: 4,
      juni: 5,
      juli: 6,
      august: 7,
      september: 8,
      oktober: 9,
      november: 10,
      dezember: 11
    };
    for (const [name, idx] of Object.entries(MONTHS)) {
      if (lower.includes(name)) {
        const yearMatch = lower.match(/\b(20\d{2})\b/);
        const year = yearMatch ? parseInt(yearMatch[1]) : now.getFullYear();
        const start2 = new Date(year, idx, 1);
        const end2 = new Date(year, idx + 1, 0, 23, 59, 59);
        return { start: start2, end: end2, label: start2.toLocaleDateString("de-DE", { month: "long", year: "numeric" }) };
      }
    }
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    return { start, end, label: start.toLocaleDateString("de-DE", { month: "long", year: "numeric" }) };
  }
  getFileDate(file) {
    const m = file.basename.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m)
      return new Date(+m[1], +m[2] - 1, +m[3]);
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
    if (fm) {
      const raw = fm["created"] ?? fm["date"] ?? fm["datum"];
      if (raw) {
        const d = new Date(raw);
        if (!isNaN(d.getTime()))
          return d;
      }
    }
    return new Date(file.stat.ctime);
  }
  findFilesByDate(start, end, folders) {
    const s = start.getTime();
    const e = end.getTime();
    return this.app.vault.getMarkdownFiles().filter((file) => {
      if (folders.length > 0 && !folders.some((f) => file.path.startsWith(f.endsWith("/") ? f : f + "/")))
        return false;
      const t = this.getFileDate(file).getTime();
      return t >= s && t <= e;
    });
  }
  // ─── Persistence ─────────────────────────────────────────────────────────
  loadThreads() {
    this.threads = this.plugin.data.threads ?? [];
  }
  saveThreads() {
    this.plugin.data.threads = this.threads;
    this.plugin.saveData(this.plugin.data);
  }
  async saveThreadToVault(thread) {
    try {
      const folder = this.plugin.settings.threadsFolder;
      await this.app.vault.createFolder(folder).catch(() => {
      });
      const d = new Date(thread.created);
      const ts = d.getFullYear().toString() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0") + String(d.getHours()).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0") + String(d.getSeconds()).padStart(2, "0");
      const date = d.toISOString().slice(0, 10);
      const safeName = thread.title.replace(/[\\/:*?"<>|]/g, " ").slice(0, 60);
      const fileName = `${folder}/${ts} ${safeName}.md`;
      let content = `---
created: ${date}
id: ${thread.id}
tags: [chat]
---

# ${thread.title}

`;
      for (const msg of thread.messages) {
        const role = msg.role === "user" ? "**Du**" : "**Claude**";
        content += `${role}: ${msg.content}

`;
        if (msg.contextNotes && msg.contextNotes.length > 0) {
          const names = msg.contextNotes.map((p) => `[[${p.split("/").pop()?.replace(".md", "") ?? p}]]`);
          content += `> Kontext: ${names.join(", ")}

`;
        }
      }
      const existing = this.app.vault.getAbstractFileByPath(fileName);
      if (existing instanceof import_obsidian.TFile) {
        await this.app.vault.modify(existing, content);
      } else {
        await this.app.vault.create(fileName, content);
      }
    } catch {
    }
  }
  /** Parse a vault chat file back into a Thread object */
  async parseThreadFromVault(file) {
    try {
      const raw = await this.app.vault.cachedRead(file);
      let id;
      const fmMatch = raw.match(/^---\n([\s\S]*?)\n---/);
      if (fmMatch) {
        const idMatch = fmMatch[1].match(/^id:\s*(.+)$/m);
        if (idMatch)
          id = idMatch[1].trim();
      }
      const titleMatch = raw.match(/^# (.+)$/m);
      const title = titleMatch ? titleMatch[1].trim() : file.basename;
      const messages = [];
      const body = fmMatch ? raw.slice(fmMatch[0].length) : raw;
      const lines = body.split("\n");
      let currentRole = null;
      let currentContent = [];
      const flush = () => {
        if (currentRole && currentContent.length > 0) {
          messages.push({
            role: currentRole,
            content: currentContent.join("\n").trim(),
            timestamp: file.stat.ctime
          });
        }
        currentContent = [];
        currentRole = null;
      };
      for (const line of lines) {
        if (line.startsWith("**Du**: ")) {
          flush();
          currentRole = "user";
          currentContent.push(line.slice("**Du**: ".length));
        } else if (line.startsWith("**Claude**: ")) {
          flush();
          currentRole = "assistant";
          currentContent.push(line.slice("**Claude**: ".length));
        } else if (currentRole) {
          if (line.startsWith("> Kontext:"))
            continue;
          currentContent.push(line);
        }
      }
      flush();
      return {
        id: id ?? file.stat.ctime.toString(),
        title,
        messages,
        created: file.stat.ctime,
        updated: file.stat.mtime
      };
    } catch {
      return null;
    }
  }
  /** Load saved vault files not already in this.threads */
  async loadHistoryFromVault() {
    const folder = this.plugin.settings.threadsFolder;
    const loadedIds = new Set(this.threads.map((t) => t.id));
    const results = [];
    const files = this.app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(folder + "/")).sort((a, b) => b.stat.mtime - a.stat.mtime);
    for (const file of files) {
      const thread = await this.parseThreadFromVault(file);
      if (thread && !loadedIds.has(thread.id)) {
        results.push(thread);
        loadedIds.add(thread.id);
      }
    }
    return results;
  }
  async renderHistorySection() {
    const existing = this.threadListEl.parentElement?.querySelector(".vc-history-section");
    if (existing)
      existing.remove();
    if (!this.plugin.settings.saveThreadsToVault)
      return;
    const sidebar = this.threadListEl.parentElement;
    const section = sidebar.createDiv("vc-history-section");
    const toggle = section.createDiv("vc-history-toggle");
    toggle.createEl("span", { text: this.historyExpanded ? "\u25BE" : "\u25B8", cls: "vc-history-arrow" });
    toggle.createEl("span", { text: "Verlauf", cls: "vc-history-label" });
    const listEl = section.createDiv("vc-history-list");
    listEl.style.display = this.historyExpanded ? "block" : "none";
    toggle.onclick = async () => {
      this.historyExpanded = !this.historyExpanded;
      toggle.empty();
      toggle.createEl("span", { text: this.historyExpanded ? "\u25BE" : "\u25B8", cls: "vc-history-arrow" });
      toggle.createEl("span", { text: "Verlauf", cls: "vc-history-label" });
      listEl.style.display = this.historyExpanded ? "block" : "none";
      if (this.historyExpanded && this.historyThreads.length === 0) {
        listEl.setText("Lade\u2026");
        this.historyThreads = await this.loadHistoryFromVault();
        this.renderHistoryList(listEl);
      }
    };
    if (this.historyExpanded) {
      if (this.historyThreads.length === 0) {
        this.historyThreads = await this.loadHistoryFromVault();
      }
      this.renderHistoryList(listEl);
    }
  }
  /** Query the MemPalace CLI and return formatted context, or "" on error/timeout/not-installed. */
  async queryMempalace(query) {
    return new Promise((resolve) => {
      const { execFile } = require("child_process");
      const { existsSync } = require("fs");
      if (!existsSync("/usr/local/bin/mempalace")) {
        resolve("");
        return;
      }
      execFile(
        "/usr/local/bin/mempalace",
        ["search", query, "--results", String(this.plugin.settings.mempalaceResults ?? 3)],
        { timeout: 1e4 },
        (err, stdout) => {
          if (err || !stdout?.trim()) {
            resolve("");
            return;
          }
          resolve("\n\n---\nMemPalace (Wissens-Archiv):\n\n" + stdout.trim());
        }
      );
    });
  }
  renderHistoryList(listEl) {
    listEl.empty();
    if (this.historyThreads.length === 0) {
      listEl.createEl("div", { text: "Keine gespeicherten Chats", cls: "vc-history-empty" });
      return;
    }
    for (const thread of this.historyThreads) {
      const item = listEl.createDiv("vc-history-item");
      item.createEl("span", { text: thread.title, cls: "vc-thread-title" });
      item.onclick = () => {
        this.threads.unshift(thread);
        this.historyThreads = this.historyThreads.filter((t) => t.id !== thread.id);
        this.switchThread(thread.id);
        this.renderHistoryList(listEl);
      };
    }
  }
};

// src/VaultSearch.ts
var VaultSearch = class {
  // tokens from priority properties count 5x
  constructor(app) {
    this.docVectors = /* @__PURE__ */ new Map();
    // path -> term -> tfidf
    this.idf = /* @__PURE__ */ new Map();
    this.docContents = /* @__PURE__ */ new Map();
    this.indexed = false;
    this.indexing = false;
    /** Frontmatter properties whose values are boosted during indexing */
    this.priorityProperties = ["collection", "related", "up", "tags"];
    this.propertyBoost = 5;
    this.app = app;
  }
  /** Tokenize text: lowercase, split on non-word chars, keep umlauts */
  tokenize(text) {
    return text.toLowerCase().replace(/[^\wäöüßÄÖÜ\s]/g, " ").split(/\s+/).filter((t) => t.length > 2);
  }
  /** Strip YAML frontmatter and Obsidian-specific markup */
  cleanContent(raw) {
    let content = raw;
    if (content.startsWith("---")) {
      const end = content.indexOf("\n---", 3);
      if (end > 0)
        content = content.slice(end + 4);
    }
    content = content.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => alias || target);
    content = content.replace(/!\[.*?\]\(.*?\)/g, "");
    content = content.replace(/\[([^\]]+)\]\(.*?\)/g, "$1");
    content = content.replace(/>\s*\[!\w+\][+-]?\s*/g, "");
    content = content.replace(/^#{1,6}\s+/gm, "");
    return content;
  }
  /** Build or rebuild the TF-IDF index */
  async buildIndex() {
    if (this.indexing)
      return;
    this.indexing = true;
    this.indexed = false;
    this.docVectors.clear();
    this.idf.clear();
    this.docContents.clear();
    try {
      const files = this.app.vault.getMarkdownFiles();
      const total = files.length;
      const df = /* @__PURE__ */ new Map();
      const tfs = /* @__PURE__ */ new Map();
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (this.onProgress && i % 100 === 0)
          this.onProgress(i, total);
        try {
          const raw = await this.app.vault.cachedRead(file);
          const clean = this.cleanContent(raw);
          this.docContents.set(file.path, clean);
          const tokens = this.tokenize(clean + " " + file.basename);
          const tf = /* @__PURE__ */ new Map();
          for (const t of tokens) {
            tf.set(t, (tf.get(t) ?? 0) + 1);
          }
          const fm = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
          for (const prop of this.priorityProperties) {
            const val = fm[prop];
            if (!val)
              continue;
            const text = Array.isArray(val) ? val.join(" ") : String(val);
            for (const t of this.tokenize(text)) {
              tf.set(t, (tf.get(t) ?? 0) + this.propertyBoost);
            }
          }
          const maxTf = Math.max(...tf.values(), 1);
          const normalizedTf = /* @__PURE__ */ new Map();
          for (const [t, count] of tf) {
            normalizedTf.set(t, count / maxTf);
          }
          tfs.set(file.path, normalizedTf);
          for (const t of tf.keys()) {
            df.set(t, (df.get(t) ?? 0) + 1);
          }
        } catch {
        }
      }
      const N = files.length;
      for (const [term, docCount] of df) {
        this.idf.set(term, Math.log(N / docCount + 1));
      }
      for (const [path, tf] of tfs) {
        const vec = /* @__PURE__ */ new Map();
        let norm = 0;
        for (const [term, tfVal] of tf) {
          const idfVal = this.idf.get(term) ?? 0;
          const tfidf = tfVal * idfVal;
          vec.set(term, tfidf);
          norm += tfidf * tfidf;
        }
        norm = Math.sqrt(norm);
        if (norm > 0) {
          for (const [term, val] of vec) {
            vec.set(term, val / norm);
          }
        }
        this.docVectors.set(path, vec);
      }
      this.indexed = true;
      if (this.onProgress)
        this.onProgress(total, total);
    } finally {
      this.indexing = false;
    }
  }
  isIndexed() {
    return this.indexed;
  }
  /** Find notes with similar names (no index required). Uses substring + word-overlap scoring. */
  findSimilarByName(query, topK = 2, minScore = 0.45) {
    const normalize = (s) => s.toLowerCase().replace(/[^\wäöüß\s]/gi, " ").trim();
    const words = (s) => new Set(s.split(/\s+/).filter((w) => w.length > 1));
    const q = normalize(query);
    const qWords = words(q);
    const scored = [];
    for (const file of this.app.vault.getMarkdownFiles()) {
      const name = normalize(file.basename);
      const nameWords = words(name);
      let score = 0;
      if (name.includes(q) || q.includes(name))
        score = 0.9;
      const intersection = [...qWords].filter((w) => nameWords.has(w)).length;
      const union = (/* @__PURE__ */ new Set([...qWords, ...nameWords])).size;
      if (union > 0)
        score = Math.max(score, intersection / union);
      if (score >= minScore)
        scored.push([file, score]);
    }
    scored.sort((a, b) => b[1] - a[1]);
    return scored.slice(0, topK).map(([file, score]) => ({
      file,
      score,
      excerpt: "",
      title: file.basename
    }));
  }
  /** Search for the top-K most similar notes to the query */
  async search(query, topK = 8) {
    if (!this.indexed)
      await this.buildIndex();
    const tokens = this.tokenize(query);
    const qtf = /* @__PURE__ */ new Map();
    for (const t of tokens)
      qtf.set(t, (qtf.get(t) ?? 0) + 1);
    const qMax = Math.max(...qtf.values(), 1);
    const qvec = /* @__PURE__ */ new Map();
    let qnorm = 0;
    for (const [t, count] of qtf) {
      const tfidf = count / qMax * (this.idf.get(t) ?? 0);
      qvec.set(t, tfidf);
      qnorm += tfidf * tfidf;
    }
    qnorm = Math.sqrt(qnorm);
    if (qnorm > 0)
      for (const [t, v] of qvec)
        qvec.set(t, v / qnorm);
    const scores = [];
    for (const [path, vec] of this.docVectors) {
      let score = 0;
      for (const [t, qv] of qvec) {
        const dv = vec.get(t) ?? 0;
        score += qv * dv;
      }
      if (score > 0.01)
        scores.push([path, score]);
    }
    scores.sort((a, b) => b[1] - a[1]);
    const top = scores.slice(0, topK);
    const files = this.app.vault.getMarkdownFiles();
    const fileMap = new Map(files.map((f) => [f.path, f]));
    return top.map(([path, score]) => {
      const file = fileMap.get(path);
      if (!file)
        return null;
      const content = this.docContents.get(path) ?? "";
      const excerpt = this.buildExcerpt(content, query, 300);
      return { file, score, excerpt, title: file.basename };
    }).filter(Boolean);
  }
  /** Get note content for context injection */
  async getContent(file, maxChars = 3e3) {
    try {
      const raw = await this.app.vault.cachedRead(file);
      return this.cleanContent(raw).slice(0, maxChars);
    } catch {
      return "";
    }
  }
  buildExcerpt(content, query, maxLen) {
    const queryWords = query.toLowerCase().split(/\s+/);
    const lower = content.toLowerCase();
    let bestPos = 0;
    let bestScore = 0;
    for (let i = 0; i < content.length - maxLen; i += 50) {
      const window2 = lower.slice(i, i + maxLen);
      const score = queryWords.filter((w) => window2.includes(w)).length;
      if (score > bestScore) {
        bestScore = score;
        bestPos = i;
      }
    }
    let excerpt = content.slice(bestPos, bestPos + maxLen).trim();
    if (bestPos > 0)
      excerpt = "\u2026" + excerpt;
    if (bestPos + maxLen < content.length)
      excerpt += "\u2026";
    return excerpt;
  }
};

// src/EmbedSearch.ts
var import_obsidian2 = require("obsidian");
var DAEMON = "http://127.0.0.1:47811";
var REQUEST_TIMEOUT_MS = 2e4;
var READY_WAIT_MS = 12e4;
var EmbedSearch = class {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  constructor(app, _modelId) {
    this.excludeFolders = [];
    // vault folder prefixes to skip
    this.contextProperties = [];
    // frontmatter keys whose links get a score boost
    this.indexed = false;
    this.building = null;
    this.app = app;
  }
  isIndexed() {
    return this.indexed;
  }
  /** Folder prefixes, NFC like the daemon paths, without trailing slash. */
  get excludes() {
    return this.excludeFolders.filter(Boolean).map((ex) => ex.normalize("NFC").replace(/\/+$/, ""));
  }
  /** requestUrl cannot be aborted; the race only stops waiting, and the timer is always cleared. */
  async request(url, init, ms) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("MemexRagIndexer antwortet nicht")), ms);
    });
    try {
      return await Promise.race([
        (0, import_obsidian2.requestUrl)({
          url,
          method: init.method ?? "GET",
          contentType: init.body ? "application/json" : void 0,
          body: init.body ? JSON.stringify(init.body) : void 0,
          throw: false
        }),
        timeout
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  async post(path, body) {
    let res;
    try {
      res = await this.request(DAEMON + path, { method: "POST", body }, REQUEST_TIMEOUT_MS);
    } catch (e) {
      this.lost();
      throw e;
    }
    if (res.status === 503)
      this.lost();
    let json = null;
    try {
      json = res.json;
    } catch {
      json = null;
    }
    return { status: res.status, json };
  }
  /** The daemon went away: report not-indexed (callers show "Index wird aufgebaut") and reconnect in the background. */
  lost() {
    if (!this.indexed)
      return;
    this.indexed = false;
    this.buildIndex().then(() => this.onReady?.()).catch((e) => console.warn("[Memex] MemexRagIndexer weiter nicht bereit:", e));
  }
  async health() {
    try {
      const res = await this.request(DAEMON + "/health", {}, 5e3);
      if (res.status !== 200)
        return null;
      return res.json;
    } catch {
      return null;
    }
  }
  /** Waits until the daemon is reachable and its index is loaded. Throws if it never is. */
  buildIndex() {
    if (!this.building)
      this.building = this.waitReady().finally(() => {
        this.building = null;
      });
    return this.building;
  }
  async waitReady() {
    {
      const start = Date.now();
      for (; ; ) {
        const h = await this.health();
        if (h?.ready) {
          this.indexed = true;
          this.onModelStatus?.(`MemexRagIndexer bereit (${h.files} Notizen)`);
          this.onProgress?.(h.files, h.files, 0);
          return;
        }
        if (Date.now() - start > READY_WAIT_MS) {
          throw new Error(h ? "MemexRagIndexer l\xE4dt noch seinen Index" : "MemexRagIndexer nicht erreichbar");
        }
        this.onModelStatus?.(h ? "Warte auf MemexRagIndexer (Index l\xE4dt)\u2026" : "Warte auf MemexRagIndexer\u2026");
        await new Promise((r) => setTimeout(r, 3e3));
      }
    }
  }
  /** The daemon watches the vault itself; nothing to do here. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  reembedFile(_file) {
  }
  /** Daemon paths are NFC; the vault may hold the same name in NFD. */
  toFile(path) {
    for (const p of [path, path.normalize("NFD")]) {
      const f = this.app.vault.getAbstractFileByPath(p);
      if (f instanceof import_obsidian2.TFile)
        return f;
    }
    return null;
  }
  /** Find notes similar to a given file, from the daemon's stored vectors (no embedding). */
  async searchSimilarToFile(file, topK = 10) {
    if (!this.indexed)
      return [];
    let hits;
    try {
      const { status, json } = await this.post("/similar", {
        filePath: file.path.normalize("NFC"),
        topK: topK * 4,
        exclude: this.excludes
      });
      if (status !== 200 || !json)
        return [];
      hits = json.results;
    } catch (e) {
      console.warn("[Memex] \xC4hnliche Notizen nicht verf\xFCgbar:", e);
      return [];
    }
    const linkedPaths = /* @__PURE__ */ new Set();
    if (this.contextProperties.length > 0) {
      const meta = this.app.metadataCache.getFileCache(file);
      const links = meta?.frontmatterLinks ?? [];
      for (const link of links) {
        if (this.contextProperties.includes(link.key.split(".")[0])) {
          const resolved = this.app.metadataCache.getFirstLinkpathDest(link.link, file.path);
          if (resolved)
            linkedPaths.add(resolved.path);
        }
      }
    }
    const fileMeta = this.app.metadataCache.getFileCache(file);
    const fileTags = new Set((fileMeta?.tags ?? []).map((t) => t.tag.toLowerCase()));
    const scored = [];
    for (const h of hits) {
      const f = this.toFile(h.filePath);
      if (!f || f.path === file.path)
        continue;
      let s = h.score;
      if (s < 0.15)
        continue;
      if (linkedPaths.has(f.path))
        s = Math.min(1, s + 0.15);
      if (fileTags.size > 0) {
        const otherTags = (this.app.metadataCache.getFileCache(f)?.tags ?? []).map((t) => t.tag.toLowerCase());
        let sharedTags = 0;
        for (const tag of otherTags) {
          if (fileTags.has(tag))
            sharedTags++;
          if (sharedTags >= 3)
            break;
        }
        if (sharedTags > 0)
          s = Math.min(1, s + sharedTags * 0.05);
      }
      scored.push({ file: f, score: s });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK).map(({ file: f, score }) => ({
      file: f,
      score,
      excerpt: "",
      title: f.basename,
      linked: linkedPaths.has(f.path)
    }));
  }
  async search(query, topK = 8) {
    if (!this.indexed)
      return [];
    try {
      const { status, json } = await this.post("/notes", { query, topK: topK * 2, exclude: this.excludes });
      if (status !== 200 || !json)
        return [];
      const out = [];
      for (const h of json.results) {
        if (h.score <= 0.2)
          continue;
        const f = this.toFile(h.filePath);
        if (f)
          out.push({ file: f, score: h.score, excerpt: "", title: f.basename });
        if (out.length >= topK)
          break;
      }
      return out;
    } catch (e) {
      console.warn("[Memex] Semantische Suche nicht verf\xFCgbar:", e);
      return [];
    }
  }
};

// src/HybridSearch.ts
var RRF_K = 60;
var HybridSearch = class {
  constructor(tfidf, embed) {
    this.tfidf = tfidf;
    this.embed = embed;
  }
  isIndexed() {
    return this.embed.isIndexed();
  }
  /** Waits for the embedding side (the daemon) again, e.g. after it restarted. */
  async buildIndex() {
    if (!this.tfidf.isIndexed())
      await this.tfidf.buildIndex();
    await this.embed.buildIndex();
  }
  async search(query, topK = 8) {
    const fetchK = topK * 3;
    const [tfidfResults, embedResults] = await Promise.all([
      this.tfidf.search(query, fetchK),
      this.embed.search(query, fetchK)
    ]);
    const tfidfRank = /* @__PURE__ */ new Map();
    tfidfResults.forEach((r, i) => tfidfRank.set(r.file.path, i));
    const embedRank = /* @__PURE__ */ new Map();
    embedResults.forEach((r, i) => embedRank.set(r.file.path, i));
    const tfidfMap = new Map(tfidfResults.map((r) => [r.file.path, r]));
    const embedMap = new Map(embedResults.map((r) => [r.file.path, r]));
    const allPaths = /* @__PURE__ */ new Set([
      ...tfidfResults.map((r) => r.file.path),
      ...embedResults.map((r) => r.file.path)
    ]);
    const scored = [];
    for (const path of allPaths) {
      const tr = tfidfRank.has(path) ? 1 / (RRF_K + tfidfRank.get(path) + 1) : 0;
      const er = embedRank.has(path) ? 1 / (RRF_K + embedRank.get(path) + 1) : 0;
      scored.push([path, tr + er]);
    }
    scored.sort((a, b) => b[1] - a[1]);
    return scored.slice(0, topK).map(([path, score]) => {
      const t = tfidfMap.get(path);
      const e = embedMap.get(path);
      const base = t ?? e;
      return {
        file: base.file,
        score,
        excerpt: t?.excerpt ?? "",
        title: base.title,
        linked: t?.linked ?? e?.linked
      };
    });
  }
};

// src/ClaudeClient.ts
var import_obsidian3 = require("obsidian");
var https = __toESM(require("https"));
var import_child_process = require("child_process");
var ClaudeClient = class {
  constructor() {
    this.baseUrl = "https://api.anthropic.com/v1/messages";
  }
  headers(apiKey) {
    return {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    };
  }
  /**
   * Stream via claude CLI using OAuth keychain billing.
   * Both ANTHROPIC_API_KEY and ANTHROPIC_AUTH_TOKEN are deleted from env so the CLI
   * falls back to the keychain OAuth token → subscription billing.
   */
  async *streamChatCLI(messages, options) {
    if (messages.length === 0) {
      yield { type: "done" };
      return;
    }
    const history = messages.slice(0, -1);
    const lastMessage = messages[messages.length - 1];
    let prompt = "";
    if (history.length > 0) {
      prompt += "Bisheriges Gespr\xE4ch:\n";
      for (const m of history) {
        prompt += `${m.role === "user" ? "User" : "Assistant"}: ${m.content}
`;
      }
      prompt += "\n";
    }
    prompt += lastMessage.content;
    const cliPath = options.claudeCLIPath ?? "/usr/local/bin/claude";
    const args = [
      "--print",
      "--model",
      options.model,
      "--output-format",
      "text",
      "--setting-sources",
      "",
      "--tools",
      "",
      "--system-prompt",
      options.systemPrompt
    ];
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_AUTH_TOKEN;
    const queue = [];
    let done = false;
    let wakeup = null;
    const push = (c) => {
      queue.push(c);
      wakeup?.();
      wakeup = null;
    };
    const finish = () => {
      done = true;
      wakeup?.();
      wakeup = null;
    };
    const child = (0, import_child_process.spawn)(cliPath, args, { env, stdio: ["pipe", "pipe", "pipe"] });
    child.stdout.on("data", (chunk) => {
      push({ type: "text", text: chunk.toString() });
    });
    child.stderr.on("data", () => {
    });
    child.on("error", (err) => {
      push({ type: "error", error: `claude CLI error: ${err.message}` });
      finish();
    });
    child.on("close", (code) => {
      if (code !== 0 && code !== null && queue.every((c) => c.type !== "text")) {
        push({ type: "error", error: `claude CLI exited with code ${code}` });
      }
      finish();
    });
    child.stdin.write(prompt);
    child.stdin.end();
    while (true) {
      while (queue.length)
        yield queue.shift();
      if (done)
        break;
      await new Promise((r) => {
        wakeup = r;
      });
    }
    while (queue.length)
      yield queue.shift();
    yield { type: "done" };
  }
  /**
   * Stream a chat completion via Node.js https + SSE, yielding text chunks as they arrive.
   * Uses the Node.js https module (available in Obsidian's Electron renderer via Node integration)
   * to bypass Electron's CORS/CSP restrictions that block fetch and XHR to external APIs.
   */
  async *streamChat(messages, options) {
    if (options.useSubscriptionBilling) {
      yield* this.streamChatCLI(messages, options);
      return;
    }
    const queue = [];
    let done = false;
    let wakeup = null;
    const push = (c) => {
      queue.push(c);
      wakeup?.();
      wakeup = null;
    };
    const finish = () => {
      done = true;
      wakeup?.();
      wakeup = null;
    };
    const body = JSON.stringify({
      model: options.model,
      max_tokens: options.maxTokens ?? 8192,
      system: options.systemPrompt,
      messages,
      stream: true
    });
    const req = https.request(
      {
        hostname: "api.anthropic.com",
        path: "/v1/messages",
        method: "POST",
        headers: {
          ...this.headers(options.apiKey),
          "content-length": Buffer.byteLength(body).toString()
        }
      },
      (res) => {
        if ((res.statusCode ?? 0) >= 400) {
          let errBody = "";
          res.on("data", (d) => errBody += d.toString());
          res.on("end", () => {
            push({ type: "error", error: `API Error ${res.statusCode}: ${errBody}` });
            finish();
          });
          return;
        }
        let buf = "";
        res.on("data", (chunk) => {
          buf += chunk.toString();
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data: "))
              continue;
            const data = line.slice(6).trim();
            if (data === "[DONE]")
              return;
            try {
              const ev = JSON.parse(data);
              if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") {
                push({ type: "text", text: ev.delta.text });
              }
            } catch {
            }
          }
        });
        res.on("end", () => {
          finish();
        });
        res.on("error", (e) => {
          push({ type: "error", error: e.message });
          finish();
        });
      }
    );
    req.on("error", (e) => {
      push({ type: "error", error: e.message });
      finish();
    });
    req.write(body);
    req.end();
    while (true) {
      while (queue.length)
        yield queue.shift();
      if (done)
        break;
      await new Promise((r) => {
        wakeup = r;
      });
    }
    while (queue.length)
      yield queue.shift();
    yield { type: "done" };
  }
  /** Non-streaming convenience wrapper */
  async chat(messages, options) {
    const response = await (0, import_obsidian3.requestUrl)({
      url: this.baseUrl,
      method: "POST",
      headers: this.headers(options.apiKey),
      body: JSON.stringify({
        model: options.model,
        max_tokens: options.maxTokens ?? 8192,
        system: options.systemPrompt,
        messages
      }),
      throw: false
    });
    if (response.status >= 400) {
      throw new Error(`API Error ${response.status}: ${response.text}`);
    }
    return response.json.content?.[0]?.text ?? "";
  }
  /**
   * Fetch Claude models from the Anthropic Models API.
   * Returns the 2 newest versions of each family (opus, sonnet, haiku), in that order.
   */
  async fetchModels(apiKey) {
    const response = await (0, import_obsidian3.requestUrl)({
      url: "https://api.anthropic.com/v1/models",
      method: "GET",
      headers: this.headers(apiKey),
      throw: false
    });
    if (response.status >= 400) {
      throw new Error(`API Error ${response.status}: ${response.text}`);
    }
    const data = response.json.data ?? [];
    if (data.length === 0) {
      throw new Error("No models returned");
    }
    const sorted = data.sort((a, b) => b.created - a.created);
    const families = ["opus", "sonnet", "haiku"];
    return families.flatMap(
      (family) => sorted.filter((m) => m.id.includes(family)).slice(0, 2).map((m) => ({ id: m.id, name: m.id }))
    );
  }
};

// src/SettingsTab.ts
var import_obsidian4 = require("obsidian");
var DEFAULT_SETTINGS = {
  apiKey: "",
  model: "claude-opus-4-6",
  maxTokens: 8192,
  maxContextNotes: 6,
  maxCharsPerNote: 2500,
  systemPrompt: `Du bist ein hilfreicher Assistent mit Zugriff auf die pers\xF6nliche Wissensdatenbank des Nutzers (Obsidian Vault).

Wenn du Fragen beantwortest:
- Nutze die bereitgestellten Notizen als prim\xE4re Wissensquelle
- Verweise auf relevante Notizen mit [[doppelten eckigen Klammern]]
- Antworte auf Deutsch, wenn die Frage auf Deutsch gestellt wird
- Wenn der Kontext unzureichend ist, sage das ehrlich und gib an, was noch fehlen k\xF6nnte
- Verkn\xFCpfe Konzepte aus verschiedenen Notizen kreativ miteinander`,
  autoRetrieveContext: true,
  showContextPreview: true,
  saveThreadsToVault: true,
  threadsFolder: "Calendar/Chat",
  sendOnEnter: false,
  contextProperties: ["collection", "related", "up", "tags"],
  systemContextFile: "",
  useEmbeddings: false,
  embeddingModel: "TaylorAI/bge-micro-v2",
  embedExcludeFolders: [],
  useMempalace: false,
  mempalaceResults: 3,
  useSubscriptionBilling: false,
  claudeCLIPath: "/usr/local/bin/claude",
  promptButtons: [
    {
      label: "Draft Check",
      filePath: "Schreibdenken/ferals/Code/Prompts/COHERENCE CHECK",
      helpText: "\u{1F4DD} DRAFT \u2014 Fr\xFChphase: Kernbotschaft, Koh\xE4renz, grobe Struktur\n\u2702\uFE0F PRE-PUBLISH \u2014 Fast fertig: Feinschliff, Sprache, Logik\n\u{1F50D} DIAGNOSTIC \u2014 Gezielte Analyse: ein spezifisches Problem benennen\n\nGib die Phase an und f\xFCge deinen Text mit @[[Notiz]] ein."
    },
    {
      label: "Monthly Check",
      filePath: "Schreibdenken/ferals/Code/Prompts/MONTHLY COHERENCE AUDIT",
      searchMode: "date",
      searchFolders: ["Schreibdenken/ferals/Content/Artikel", "Schreibdenken/ferals/Content/Newsletter", "Schreibdenken/ferals/Content/Artikel Draft"]
    }
  ]
};
var MODELS = [
  { id: "claude-opus-4-6", name: "Claude Opus 4.6 (St\xE4rkste)" },
  { id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6 (Empfohlen)" },
  { id: "claude-haiku-4-5-20251001", name: "Claude Haiku 4.5 (Schnell)" }
];
var MemexChatSettingsTab = class extends import_obsidian4.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    const allFolders = this.app.vault.getAllFolders().map((f) => f.path).filter((p) => p !== "/").sort();
    const attachFolderDropdown = (wrap, input, getExcluded, onPick) => {
      const dropdown = wrap.createDiv("vc-folder-dropdown");
      dropdown.style.display = "none";
      const refresh = () => {
        const q = input.value.toLowerCase();
        const excluded = getExcluded();
        const matches = allFolders.filter((f) => f.toLowerCase().includes(q) && !excluded.includes(f)).slice(0, 12);
        dropdown.empty();
        if (!matches.length) {
          dropdown.style.display = "none";
          return;
        }
        for (const f of matches) {
          const item = dropdown.createDiv("vc-folder-item");
          item.textContent = f;
          item.addEventListener("mousedown", (e) => {
            e.preventDefault();
            onPick(f);
          });
        }
        dropdown.style.display = "block";
      };
      input.addEventListener("input", refresh);
      input.addEventListener("focus", refresh);
      input.addEventListener("blur", () => setTimeout(() => {
        dropdown.style.display = "none";
      }, 150));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          dropdown.style.display = "none";
          input.blur();
        }
      });
    };
    containerEl.createEl("h2", { text: "Memex Chat Einstellungen" });
    containerEl.createEl("p", {
      text: `Memex Chat v${this.plugin.manifest.version}`,
      cls: "setting-item-description"
    });
    containerEl.createEl("h3", { text: "Claude API" });
    new import_obsidian4.Setting(containerEl).setName("Claude Abo verwenden").setDesc("Claude CLI + OAuth statt API Key nutzen (nur Desktop, ben\xF6tigt claude im PATH)").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.useSubscriptionBilling).onChange(async (value) => {
        this.plugin.settings.useSubscriptionBilling = value;
        await this.plugin.saveSettings();
        this.display();
      })
    );
    const apiKeySetting = new import_obsidian4.Setting(containerEl).setName("API Key").setDesc("Dein Anthropic API Key (sk-ant-...)").addText(
      (text) => text.setPlaceholder("sk-ant-api03-...").setValue(this.plugin.settings.apiKey).onChange(async (value) => {
        this.plugin.settings.apiKey = value.trim();
        await this.plugin.saveSettings();
      })
    );
    if (this.plugin.settings.useSubscriptionBilling) {
      apiKeySetting.settingEl.style.display = "none";
    }
    let modelDrop;
    let refreshBtn;
    const modelSetting = new import_obsidian4.Setting(containerEl).setName("Modell").setDesc("Welches Claude-Modell verwenden? (Aktualisieren zeigt Roh-IDs)").addDropdown((drop) => {
      modelDrop = drop;
      for (const m of MODELS)
        drop.addOption(m.id, m.name);
      drop.setValue(this.plugin.settings.model).onChange(async (value) => {
        this.plugin.settings.model = value;
        await this.plugin.saveSettings();
      });
    });
    if (!this.plugin.settings.useSubscriptionBilling) {
      modelSetting.addButton((btn) => {
        refreshBtn = btn;
        btn.setButtonText("Aktualisieren").onClick(async () => {
          const prev = modelDrop.getValue();
          refreshBtn.setDisabled(true);
          refreshBtn.setButtonText("...");
          try {
            const models = await this.plugin.claude.fetchModels(this.plugin.settings.apiKey);
            modelDrop.selectEl.empty();
            for (const m of models)
              modelDrop.addOption(m.id, m.name);
            modelDrop.setValue(prev);
            this.plugin.settings.model = modelDrop.getValue();
            await this.plugin.saveSettings();
          } catch (err) {
            new import_obsidian4.Notice("Modelle konnten nicht geladen werden: " + err.message);
          } finally {
            refreshBtn.setDisabled(false);
            refreshBtn.setButtonText("Aktualisieren");
          }
        });
      });
    }
    if (this.plugin.settings.useSubscriptionBilling) {
      new import_obsidian4.Setting(containerEl).setName("Claude CLI Pfad").setDesc("Pfad zur claude-Binary (z.B. /usr/local/bin/claude). Nur Desktop.").addText(
        (text) => text.setPlaceholder("/usr/local/bin/claude").setValue(this.plugin.settings.claudeCLIPath).onChange(async (value) => {
          this.plugin.settings.claudeCLIPath = value.trim() || "/usr/local/bin/claude";
          await this.plugin.saveSettings();
        })
      );
    }
    new import_obsidian4.Setting(containerEl).setName("Max. Antwort-Tokens").setDesc("Maximale L\xE4nge der Claude-Antwort. F\xFCr lange Analysen (z.B. Monthly Check) h\xF6her einstellen. (1024\u201316000)").addSlider(
      (slider) => slider.setLimits(1024, 16e3, 512).setValue(this.plugin.settings.maxTokens).setDynamicTooltip().onChange(async (value) => {
        this.plugin.settings.maxTokens = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Senden mit Enter").setDesc("Ein: Enter sendet. Aus: Cmd+Enter sendet (Enter = neue Zeile)").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.sendOnEnter).onChange(async (value) => {
        this.plugin.settings.sendOnEnter = value;
        await this.plugin.saveSettings();
      })
    );
    containerEl.createEl("h3", { text: "Semantische Suche (Embeddings)" });
    containerEl.createEl("p", {
      text: "Erg\xE4nzt TF-IDF um semantische Suche. Die Embeddings kommen vom MemexRagIndexer (Hintergrunddienst mit Ollama, Modell aus dem Plugin \u201ELarge Language Models\u201C); dieses Plugin rechnet selbst nichts. L\xE4uft der Dienst nicht, sucht Memex nur mit TF-IDF.",
      cls: "setting-item-description"
    });
    new import_obsidian4.Setting(containerEl).setName("Semantische Suche aktivieren").setDesc("Nutzt die Embeddings des MemexRagIndexer f\xFCr die Suche und verwandte Notizen").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.useEmbeddings).onChange(async (value) => {
        this.plugin.settings.useEmbeddings = value;
        await this.plugin.saveSettings();
        await this.plugin.initEmbedSearch();
      })
    );
    const exclSetting = new import_obsidian4.Setting(containerEl).setName("Ordner ausschlie\xDFen").setDesc("Diese Ordner erscheinen nicht in den semantischen Treffern und verwandten Notizen.");
    exclSetting.settingEl.style.flexWrap = "wrap";
    exclSetting.settingEl.style.alignItems = "flex-start";
    const exclTagContainer = exclSetting.controlEl.createDiv("vc-prop-tags");
    const renderExclTags = () => {
      exclTagContainer.empty();
      for (const folder of this.plugin.settings.embedExcludeFolders) {
        const tag = exclTagContainer.createEl("span", { cls: "vc-prop-tag" });
        tag.createEl("span", { text: folder });
        const x = tag.createEl("button", { cls: "vc-prop-tag-remove", text: "\xD7" });
        x.onclick = async () => {
          this.plugin.settings.embedExcludeFolders = this.plugin.settings.embedExcludeFolders.filter((f) => f !== folder);
          await this.plugin.saveSettings();
          renderExclTags();
        };
      }
    };
    renderExclTags();
    const exclWrap = exclSetting.controlEl.createDiv("vc-folder-search-wrap");
    const exclInput = exclWrap.createEl("input", {
      cls: "vc-prop-input",
      attr: { type: "text", placeholder: "Ordner suchen\u2026" }
    });
    const addExclFolder = async (folder) => {
      folder = folder.trim().replace(/\/$/, "");
      if (!folder || this.plugin.settings.embedExcludeFolders.includes(folder))
        return;
      this.plugin.settings.embedExcludeFolders = [...this.plugin.settings.embedExcludeFolders, folder];
      await this.plugin.saveSettings();
      exclInput.value = "";
      renderExclTags();
    };
    attachFolderDropdown(
      exclWrap,
      exclInput,
      () => this.plugin.settings.embedExcludeFolders,
      (f) => addExclFolder(f)
    );
    exclInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addExclFolder(exclInput.value);
      }
    });
    containerEl.createEl("h3", { text: "MemPalace" });
    containerEl.createEl("p", {
      text: "Reichert jeden Chat mit Ergebnissen aus dem MemPalace-Wissensarchiv an (ben\xF6tigt /usr/local/bin/mempalace).",
      cls: "setting-item-description"
    });
    new import_obsidian4.Setting(containerEl).setName("MemPalace aktivieren").setDesc("F\xFChrt bei jeder Nachricht eine MemPalace-Suche durch und f\xFCgt die Ergebnisse als Kontext ein.").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.useMempalace).onChange(async (value) => {
        this.plugin.settings.useMempalace = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Anzahl MemPalace-Ergebnisse").setDesc("Wie viele Treffer aus dem MemPalace-Archiv pro Anfrage eingebunden werden (1\u201310).").addSlider(
      (slider) => slider.setLimits(1, 10, 1).setValue(this.plugin.settings.mempalaceResults).setDynamicTooltip().onChange(async (value) => {
        this.plugin.settings.mempalaceResults = value;
        await this.plugin.saveSettings();
      })
    );
    containerEl.createEl("h3", { text: "Kontext-Einstellungen" });
    new import_obsidian4.Setting(containerEl).setName("Max. Kontext-Notizen").setDesc("Wie viele Notizen werden automatisch als Kontext hinzugef\xFCgt? (1\u201315)").addSlider(
      (slider) => slider.setLimits(1, 15, 1).setValue(this.plugin.settings.maxContextNotes).setDynamicTooltip().onChange(async (value) => {
        this.plugin.settings.maxContextNotes = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Max. Zeichen pro Notiz").setDesc("Wie viele Zeichen einer Notiz in den Kontext einbezogen werden (1000\u20138000)").addSlider(
      (slider) => slider.setLimits(1e3, 8e3, 500).setValue(this.plugin.settings.maxCharsPerNote).setDynamicTooltip().onChange(async (value) => {
        this.plugin.settings.maxCharsPerNote = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Automatischer Kontext-Abruf").setDesc("Beim Senden automatisch relevante Notizen suchen und einbinden").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.autoRetrieveContext).onChange(async (value) => {
        this.plugin.settings.autoRetrieveContext = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian4.Setting(containerEl).setName("Kontext-Vorschau anzeigen").setDesc("Vor dem Senden zeigen, welche Notizen als Kontext verwendet werden").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.showContextPreview).onChange(async (value) => {
        this.plugin.settings.showContextPreview = value;
        await this.plugin.saveSettings();
      })
    );
    containerEl.createEl("h3", { text: "Priorit\xE4ts-Properties" });
    containerEl.createEl("p", {
      text: "Frontmatter-Properties, deren Werte bei der Kontextsuche st\xE4rker gewichtet werden (z.B. related, collection, up, tags). Nach \xC4nderung den Index neu aufbauen.",
      cls: "setting-item-description"
    });
    const propSetting = new import_obsidian4.Setting(containerEl).setName("Properties");
    propSetting.settingEl.style.flexWrap = "wrap";
    propSetting.settingEl.style.alignItems = "flex-start";
    const tagContainer = propSetting.controlEl.createDiv("vc-prop-tags");
    const renderTags = () => {
      tagContainer.empty();
      for (const prop of this.plugin.settings.contextProperties) {
        const tag = tagContainer.createEl("span", { cls: "vc-prop-tag" });
        tag.createEl("span", { text: prop });
        const removeBtn = tag.createEl("button", { cls: "vc-prop-tag-remove", text: "\xD7" });
        removeBtn.onclick = async () => {
          this.plugin.settings.contextProperties = this.plugin.settings.contextProperties.filter(
            (p) => p !== prop
          );
          await this.plugin.saveSettings();
          renderTags();
        };
      }
    };
    renderTags();
    const addRow = propSetting.controlEl.createDiv("vc-prop-add-row");
    const addInput = addRow.createEl("input", {
      cls: "vc-prop-input",
      attr: { type: "text", placeholder: "Property hinzuf\xFCgen\u2026" }
    });
    const addBtn = addRow.createEl("button", { cls: "vc-prop-add-btn", text: "+" });
    const doAdd = async () => {
      const val = addInput.value.trim().toLowerCase();
      if (!val || this.plugin.settings.contextProperties.includes(val))
        return;
      this.plugin.settings.contextProperties = [...this.plugin.settings.contextProperties, val];
      await this.plugin.saveSettings();
      addInput.value = "";
      renderTags();
    };
    addBtn.onclick = doAdd;
    addInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        doAdd();
      }
    });
    containerEl.createEl("h3", { text: "Prompt-Buttons" });
    containerEl.createEl("p", {
      text: "Buttons in der Chat-Leiste, die den System-Prompt um den Inhalt einer Vault-Notiz erweitern.",
      cls: "setting-item-description"
    });
    const btnListEl = containerEl.createDiv("vc-pbtn-list");
    const renderBtnList = () => {
      btnListEl.empty();
      for (const [idx, pb] of this.plugin.settings.promptButtons.entries()) {
        const card = btnListEl.createDiv("vc-pbtn-card");
        const row1 = card.createDiv("vc-pbtn-row");
        const labelInput = row1.createEl("input", {
          cls: "vc-pbtn-input",
          attr: { type: "text", placeholder: "Label", value: pb.label }
        });
        labelInput.addEventListener("change", async () => {
          this.plugin.settings.promptButtons[idx].label = labelInput.value.trim();
          await this.plugin.saveSettings();
        });
        const pathInput = row1.createEl("input", {
          cls: "vc-pbtn-input vc-pbtn-path",
          attr: { type: "text", placeholder: "Pfad im Vault (ohne .md)", value: pb.filePath }
        });
        pathInput.addEventListener("change", async () => {
          this.plugin.settings.promptButtons[idx].filePath = pathInput.value.trim();
          await this.plugin.saveSettings();
        });
        const removeBtn = row1.createEl("button", { cls: "vc-prop-tag-remove", text: "\xD7" });
        removeBtn.style.fontSize = "16px";
        removeBtn.onclick = async () => {
          this.plugin.settings.promptButtons.splice(idx, 1);
          await this.plugin.saveSettings();
          renderBtnList();
        };
        const row2 = card.createDiv("vc-pbtn-row2");
        const toggleWrap = row2.createEl("label", { cls: "vc-pbtn-toggle-wrap" });
        const checkbox = toggleWrap.createEl("input", { attr: { type: "checkbox" } });
        checkbox.checked = pb.searchMode === "date";
        toggleWrap.appendText(" Datumsbasierte Suche");
        const folderSection = row2.createDiv("vc-pbtn-folders");
        folderSection.style.display = pb.searchMode === "date" ? "flex" : "none";
        const renderFolders = () => {
          folderSection.empty();
          folderSection.createEl("span", { text: "Ordner: ", cls: "vc-pbtn-folder-label" });
          for (const folder of pb.searchFolders ?? []) {
            const chip = folderSection.createEl("span", { cls: "vc-prop-tag" });
            chip.createEl("span", { text: folder });
            const x = chip.createEl("button", { cls: "vc-prop-tag-remove", text: "\xD7" });
            x.onclick = async () => {
              pb.searchFolders = (pb.searchFolders ?? []).filter((f) => f !== folder);
              await this.plugin.saveSettings();
              renderFolders();
            };
          }
          const folderWrap = folderSection.createDiv("vc-folder-search-wrap");
          folderWrap.style.width = "200px";
          const folderInput = folderWrap.createEl("input", {
            cls: "vc-pbtn-input",
            attr: { type: "text", placeholder: "Ordner suchen\u2026" }
          });
          const doAddFolder = async (val) => {
            val = val.trim().replace(/\/$/, "");
            if (!val || (pb.searchFolders ?? []).includes(val))
              return;
            pb.searchFolders = [...pb.searchFolders ?? [], val];
            await this.plugin.saveSettings();
            renderFolders();
          };
          attachFolderDropdown(folderWrap, folderInput, () => pb.searchFolders ?? [], (f) => doAddFolder(f));
          folderInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              doAddFolder(folderInput.value);
            }
          });
        };
        renderFolders();
        checkbox.addEventListener("change", async () => {
          pb.searchMode = checkbox.checked ? "date" : void 0;
          if (!checkbox.checked)
            pb.searchFolders = [];
          folderSection.style.display = checkbox.checked ? "flex" : "none";
          await this.plugin.saveSettings();
        });
        const helpLabel = card.createEl("label", { cls: "vc-pbtn-folder-label", text: "Hilfetext (optional, erscheint im Chat wenn Button aktiv):" });
        const helpTextArea = card.createEl("textarea", {
          cls: "vc-pbtn-help-textarea",
          attr: { placeholder: "z.B. DRAFT \u2014 Fr\xFChphase\u2026\nPRE-PUBLISH \u2014 Fast fertig\u2026" }
        });
        helpTextArea.value = pb.helpText ?? "";
        const updateHelpRows = () => {
          const lines = helpTextArea.value.split("\n").length;
          helpTextArea.rows = helpTextArea.value.trim() ? Math.max(2, lines) : 1;
        };
        updateHelpRows();
        helpTextArea.addEventListener("input", updateHelpRows);
        helpTextArea.addEventListener("change", async () => {
          pb.helpText = helpTextArea.value.trim() || void 0;
          await this.plugin.saveSettings();
        });
      }
      const addRow2 = btnListEl.createDiv("vc-pbtn-add-row");
      const newLabel = addRow2.createEl("input", {
        cls: "vc-pbtn-input",
        attr: { type: "text", placeholder: "Label (z.B. Draft Check)" }
      });
      const newPath = addRow2.createEl("input", {
        cls: "vc-pbtn-input vc-pbtn-path",
        attr: { type: "text", placeholder: "Pfad/zur/Prompt-Notiz" }
      });
      const addBtn2 = addRow2.createEl("button", { cls: "vc-prop-add-btn", text: "+" });
      addBtn2.onclick = async () => {
        const label = newLabel.value.trim();
        const filePath = newPath.value.trim();
        if (!label || !filePath)
          return;
        this.plugin.settings.promptButtons.push({ label, filePath });
        await this.plugin.saveSettings();
        renderBtnList();
      };
    };
    renderBtnList();
    containerEl.createEl("h3", { text: "Thread-History" });
    new import_obsidian4.Setting(containerEl).setName("Threads im Vault speichern").setDesc("Chat-Threads als Markdown-Notizen im Vault ablegen").addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.saveThreadsToVault).onChange(async (value) => {
        this.plugin.settings.saveThreadsToVault = value;
        await this.plugin.saveSettings();
      })
    );
    const threadsFolderSetting = new import_obsidian4.Setting(containerEl).setName("Threads-Ordner").setDesc("Pfad im Vault, wo Chat-Threads gespeichert werden");
    const tfWrap = threadsFolderSetting.controlEl.createDiv("vc-folder-search-wrap");
    const tfInput = tfWrap.createEl("input", {
      cls: "vc-prop-input",
      attr: { type: "text", placeholder: "Calendar/Chat" }
    });
    tfInput.value = this.plugin.settings.threadsFolder;
    tfInput.addEventListener("input", async () => {
      this.plugin.settings.threadsFolder = tfInput.value;
      await this.plugin.saveSettings();
    });
    attachFolderDropdown(tfWrap, tfInput, () => [], async (f) => {
      tfInput.value = f;
      this.plugin.settings.threadsFolder = f;
      await this.plugin.saveSettings();
    });
    containerEl.createEl("h3", { text: "System Prompt" });
    new import_obsidian4.Setting(containerEl).setName("System Prompt").setDesc("Instruktionen f\xFCr Claude (wie soll er sich verhalten?)").addTextArea((textarea) => {
      textarea.setValue(this.plugin.settings.systemPrompt).onChange(async (value) => {
        this.plugin.settings.systemPrompt = value;
        await this.plugin.saveSettings();
      });
      textarea.inputEl.rows = 8;
      textarea.inputEl.style.width = "100%";
      textarea.inputEl.style.fontFamily = "monospace";
      textarea.inputEl.style.fontSize = "12px";
    });
    new import_obsidian4.Setting(containerEl).setName("System Context (Datei)").setDesc("Optionale Vault-Notiz, deren Inhalt an den System Prompt angeh\xE4ngt wird (Pfad ohne .md)").addText(
      (text) => text.setPlaceholder("z.B. Prompts/Mein System Context").setValue(this.plugin.settings.systemContextFile).onChange(async (value) => {
        this.plugin.settings.systemContextFile = value.trim();
        await this.plugin.saveSettings();
      })
    );
    containerEl.createEl("h3", { text: "Aktionen" });
    new import_obsidian4.Setting(containerEl).setName("Index neu aufbauen").setDesc("Vault-Index neu aufbauen (TF-IDF oder Embedding-Index, je nach Einstellung)").addButton(
      (btn) => btn.setButtonText("Index neu aufbauen").setCta().onClick(async () => {
        btn.setButtonText("Indiziere\u2026");
        btn.setDisabled(true);
        try {
          await this.plugin.rebuildIndex();
          btn.setButtonText("\u2713 Fertig!");
        } catch (e) {
          btn.setButtonText("\u2717 " + (e.message ?? "Fehler"));
        }
        setTimeout(() => {
          btn.setButtonText("Index neu aufbauen");
          btn.setDisabled(false);
        }, 2e3);
      })
    );
  }
};

// src/RelatedNotesView.ts
var import_obsidian5 = require("obsidian");
var VIEW_TYPE_RELATED = "memex-related-notes";
var RelatedNotesView = class extends import_obsidian5.ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.refreshTimer = null;
    this.plugin = plugin;
  }
  getViewType() {
    return VIEW_TYPE_RELATED;
  }
  getDisplayText() {
    return "Verwandte Notizen";
  }
  getIcon() {
    return "sparkles";
  }
  async onOpen() {
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.scheduleRefresh()));
    this.registerEvent(this.app.workspace.on("file-open", () => this.scheduleRefresh()));
    this.render([], []);
    this.scheduleRefresh();
  }
  scheduleRefresh(delay = 400) {
    if (this.refreshTimer)
      clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.refresh(), delay);
  }
  onIndexReady() {
    this.scheduleRefresh(0);
  }
  async refresh() {
    const file = this.app.workspace.getActiveFile();
    if (!file || file.extension !== "md")
      return;
    const es = this.plugin.embedSearch;
    const useMempalace = this.plugin.settings.useMempalace;
    const embedReady = es?.isIndexed() ?? false;
    if (!useMempalace && !embedReady) {
      this.renderStatus("Embedding-Index wird aufgebaut\u2026");
      return;
    }
    this.renderStatus("Suche verwandte Notizen\u2026");
    const topK = this.plugin.settings.mempalaceResults ?? 5;
    const modelShort = "MemexRagIndexer";
    const mpQuery = await this.buildMpQuery(file);
    const [mpResults, nativeResults] = await Promise.all([
      useMempalace ? this.queryMempalace(mpQuery, topK, file.basename) : Promise.resolve([]),
      embedReady ? es.searchSimilarToFile(file) : Promise.resolve([])
    ]);
    const mpNames = new Set(mpResults.map((r) => r.source));
    const dedupedNative = nativeResults.filter((r) => !mpNames.has(r.file.basename));
    this.render(
      this.normalizeScores(mpResults),
      this.normalizeScores(dedupedNative),
      file.basename,
      embedReady ? modelShort : null
    );
  }
  // ─── MemPalace ────────────────────────────────────────────────────────────
  /** Build a semantic query from the note: title + stripped body (first ~300 chars). */
  async buildMpQuery(file) {
    try {
      const raw = await this.app.vault.cachedRead(file);
      let body = raw;
      if (body.startsWith("---")) {
        const end = body.indexOf("\n---", 3);
        if (end > 0)
          body = body.slice(end + 4);
      }
      body = body.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, t, a) => a || t).replace(/!\[.*?\]\(.*?\)/g, "").replace(/\[([^\]]+)\]\(.*?\)/g, "$1").replace(/^#{1,6}\s+/gm, "").replace(/[>*_`]/g, "").replace(/\s+/g, " ").trim().slice(0, 300);
      return `${file.basename} ${body}`.slice(0, 500).trim();
    } catch {
      return file.basename;
    }
  }
  async queryMempalace(query, topK, excludeBasename) {
    return new Promise((resolve) => {
      try {
        const { existsSync } = require("fs");
        const { execFile } = require("child_process");
        if (!existsSync("/usr/local/bin/mempalace")) {
          resolve([]);
          return;
        }
        execFile(
          "/usr/local/bin/mempalace",
          ["search", query, "--results", String(topK + 2)],
          // fetch extra to absorb self-matches
          { timeout: 8e3 },
          (err, stdout) => {
            if (err || !stdout) {
              resolve([]);
              return;
            }
            const results = this.parseMempalace(stdout).filter((r) => r.source !== excludeBasename).slice(0, topK);
            resolve(results);
          }
        );
      } catch {
        resolve([]);
      }
    });
  }
  parseMempalace(output) {
    const results = [];
    const blocks = output.split(/─{10,}/);
    for (const block of blocks) {
      const locMatch = block.match(/\[\d+\]\s+(.+?)\n/);
      const srcMatch = block.match(/Source:\s+(.+?)(?:\.md)?\s*\n/);
      const scoreMatch = block.match(/Match:\s+(-?[\d.]+)/);
      if (!locMatch || !srcMatch || !scoreMatch)
        continue;
      const location = locMatch[1].trim();
      const source = srcMatch[1].trim();
      const score = parseFloat(scoreMatch[1]);
      if (score <= 0)
        continue;
      const afterScore = block.slice(block.indexOf(scoreMatch[0]) + scoreMatch[0].length).trimStart();
      const excerpt = afterScore.replace(/\n{3,}/g, "\n\n").trim().slice(0, 240);
      results.push({ source, location, score, excerpt });
    }
    const seen = /* @__PURE__ */ new Map();
    for (const r of results) {
      const existing = seen.get(r.source);
      if (!existing || r.score > existing.score)
        seen.set(r.source, r);
    }
    return [...seen.values()].sort((a, b) => b.score - a.score);
  }
  // ─── Score normalization ──────────────────────────────────────────────────
  /** Max-normalize scores within a result set so the best item = 1.0.
   *  Preserves relative proportions; each section independently scaled. */
  normalizeScores(items) {
    if (items.length === 0)
      return items;
    const max = Math.max(...items.map((i) => i.score));
    if (max === 0)
      return items;
    return items.map((i) => ({ ...i, score: i.score / max }));
  }
  // ─── Rendering ────────────────────────────────────────────────────────────
  renderStatus(msg) {
    this.contentEl.empty();
    this.contentEl.createDiv({ cls: "vc-related-status", text: msg });
  }
  render(mpResults, nativeResults, forNote, vaultEngine) {
    this.contentEl.empty();
    const header = this.contentEl.createDiv("vc-related-header");
    header.createDiv({ cls: "vc-related-title", text: "Verwandte Notizen" });
    if (forNote)
      header.createDiv({ cls: "vc-related-subtitle", text: forNote });
    if (!mpResults.length && !nativeResults.length) {
      this.contentEl.createDiv({ cls: "vc-related-status", text: forNote ? "Keine Treffer." : "" });
      return;
    }
    if (mpResults.length) {
      this.contentEl.createDiv({ cls: "vc-related-section-label", text: "MemPalace \xB7 semantisch" });
      const mpList = this.contentEl.createDiv("vc-related-list");
      for (const r of mpResults) {
        const item = mpList.createDiv("vc-related-item vc-related-item--mp");
        const info = item.createDiv("vc-related-info");
        const nameRow = info.createDiv("vc-related-name-row");
        nameRow.createSpan({ cls: "vc-related-name", text: r.source });
        nameRow.createSpan({ cls: "vc-related-location", text: r.location });
        if (r.excerpt) {
          info.createDiv({ cls: "vc-related-excerpt", text: r.excerpt });
        }
        const scoreWrap = item.createDiv("vc-related-score-wrap");
        const pct = Math.round(r.score * 100);
        const bar = scoreWrap.createDiv("vc-related-bar");
        bar.createDiv({ cls: "vc-related-bar-fill vc-related-bar-fill--mp" }).style.width = `${pct}%`;
        scoreWrap.createDiv({ cls: "vc-related-pct", text: `${pct}%` });
        item.addEventListener("click", () => {
          const vaultFile = this.app.vault.getMarkdownFiles().find((f) => f.basename === r.source);
          if (vaultFile)
            this.app.workspace.openLinkText(vaultFile.path, vaultFile.path, false);
        });
      }
    }
    if (nativeResults.length) {
      const vaultLabel = vaultEngine ? `Vault \xB7 ${vaultEngine}` : "Vault";
      this.contentEl.createDiv({ cls: "vc-related-section-label", text: vaultLabel });
      const list = this.contentEl.createDiv("vc-related-list");
      for (const r of nativeResults) {
        const item = list.createDiv("vc-related-item");
        const info = item.createDiv("vc-related-info");
        const nameRow = info.createDiv("vc-related-name-row");
        nameRow.createSpan({ cls: "vc-related-name", text: r.title });
        if (r.linked)
          nameRow.createSpan({ cls: "vc-related-linked", text: "verkn\xFCpft" });
        const folder = r.file.parent?.path;
        if (folder && folder !== "/") {
          info.createDiv({ cls: "vc-related-folder", text: folder });
        }
        const scoreWrap = item.createDiv("vc-related-score-wrap");
        const pct = Math.round(r.score * 100);
        const bar = scoreWrap.createDiv("vc-related-bar");
        bar.createDiv({ cls: "vc-related-bar-fill" }).style.width = `${pct}%`;
        scoreWrap.createDiv({ cls: "vc-related-pct", text: `${pct}%` });
        item.addEventListener("click", () => {
          this.app.workspace.openLinkText(r.file.path, r.file.path, false);
        });
      }
    }
  }
};

// src/main.ts
var MemexChatPlugin = class extends import_obsidian6.Plugin {
  constructor() {
    super(...arguments);
    this.embedSearch = null;
    this.hybridSearch = null;
  }
  /** Returns the active search engine: HybridSearch when embeddings are ready, else VaultSearch */
  get activeSearch() {
    return this.hybridSearch ?? this.search;
  }
  async onload() {
    const loaded = await this.loadData();
    const mergedSettings = { ...DEFAULT_SETTINGS, ...loaded?.settings ?? {} };
    if (loaded?.settings?.promptButtons) {
      mergedSettings.promptButtons = loaded.settings.promptButtons.map((saved, i) => ({
        ...DEFAULT_SETTINGS.promptButtons[i] ?? {},
        ...saved
      }));
    }
    this.data = {
      settings: mergedSettings,
      threads: loaded?.threads ?? []
    };
    this.settings = this.data.settings;
    this.search = new VaultSearch(this.app);
    this.claude = new ClaudeClient();
    this.registerView(VIEW_TYPE_MEMEX_CHAT, (leaf) => new ChatView(leaf, this));
    this.registerView(VIEW_TYPE_RELATED, (leaf) => new RelatedNotesView(leaf, this));
    this.addRibbonIcon("message-circle", "Memex Chat \xF6ffnen", () => {
      this.activateView();
    });
    this.addRibbonIcon("sparkles", "Verwandte Notizen", () => {
      this.activateRelatedView();
    });
    this.addCommand({
      id: "open-memex-chat",
      name: "Memex Chat \xF6ffnen",
      callback: () => this.activateView()
    });
    this.addCommand({
      id: "memex-related-notes",
      name: "Verwandte Notizen anzeigen",
      callback: () => this.activateRelatedView()
    });
    this.addCommand({
      id: "memex-chat-rebuild-index",
      name: "Memex Chat: Index neu aufbauen",
      callback: () => this.rebuildIndex()
    });
    this.addCommand({
      id: "memex-chat-active-note",
      name: "Memex Chat: Aktive Notiz als Kontext",
      callback: () => {
        const file = this.app.workspace.getActiveFile();
        if (file) {
          this.activateView().then(() => {
            const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_MEMEX_CHAT)[0];
            if (leaf) {
              const view = leaf.view;
              view.newThread();
              view.setInputValue(`Erkl\xE4re und verkn\xFCpfe [[${file.basename}]] mit anderen Konzepten im Vault.`);
              view.setExplicitContext([file]);
            }
          });
        }
      }
    });
    this.addSettingTab(new MemexChatSettingsTab(this.app, this));
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (this.embedSearch && file instanceof import_obsidian6.TFile && file.extension === "md")
          this.embedSearch.reembedFile(file);
      })
    );
    this.app.workspace.onLayoutReady(() => {
      if (!this.search.isIndexed()) {
        this.search.priorityProperties = this.settings.contextProperties;
        this.search.buildIndex().catch(console.error);
      }
      if (this.settings.useEmbeddings) {
        this.initEmbedSearch().catch(console.error);
      }
    });
  }
  onunload() {
    this.app.workspace.detachLeavesOfType(VIEW_TYPE_MEMEX_CHAT);
  }
  async activateView() {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_MEMEX_CHAT);
    if (existing.length > 0) {
      this.app.workspace.revealLeaf(existing[0]);
      return;
    }
    const leaf = this.app.workspace.getLeaf("tab");
    if (!leaf)
      return;
    await leaf.setViewState({ type: VIEW_TYPE_MEMEX_CHAT, active: true });
    this.app.workspace.revealLeaf(leaf);
  }
  async activateRelatedView() {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_RELATED);
    if (existing.length > 0) {
      this.app.workspace.revealLeaf(existing[0]);
      return;
    }
    const leaf = this.app.workspace.getRightLeaf(false);
    if (!leaf)
      return;
    await leaf.setViewState({ type: VIEW_TYPE_RELATED, active: true });
    this.app.workspace.revealLeaf(leaf);
  }
  notifyRelatedView() {
    this.app.workspace.getLeavesOfType(VIEW_TYPE_RELATED).forEach((l) => {
      if (l.view instanceof RelatedNotesView)
        l.view.onIndexReady();
    });
  }
  /** Create or recreate the EmbedSearch instance (called when settings change) */
  async initEmbedSearch() {
    if (!this.settings.useEmbeddings) {
      this.embedSearch = null;
      this.hybridSearch = null;
      return;
    }
    this.embedSearch = new EmbedSearch(this.app, this.settings.embeddingModel);
    this.embedSearch.excludeFolders = this.settings.embedExcludeFolders ?? [];
    this.embedSearch.contextProperties = this.settings.contextProperties ?? [];
    this.embedSearch.onReady = () => this.notifyRelatedView();
    const modelShort = "MemexRagIndexer";
    const notice = new import_obsidian6.Notice(`Memex [${modelShort}]: verbinde\u2026`, 0);
    this.embedSearch.onModelStatus = (status) => {
      notice.setMessage(`Memex [${modelShort}]: ${status}`);
    };
    this.embedSearch.onProgress = (done, total, speed) => {
      const speedStr = speed > 0 ? ` \u2022 ${speed.toFixed(1)} N/s` : "";
      const remaining = speed > 0 && done < total ? (total - done) / speed : 0;
      const eta = remaining > 0 ? ` \u2022 ~${remaining < 60 ? Math.ceil(remaining) + "s" : Math.ceil(remaining / 60) + "min"}` : "";
      notice.setMessage(`Memex [${modelShort}]: ${done}/${total}${speedStr}${eta}`);
    };
    this.waitForSyncIdle(notice).then(() => this.embedSearch?.buildIndex()).then(() => {
      if (this.embedSearch)
        this.hybridSearch = new HybridSearch(this.search, this.embedSearch);
      notice.setMessage(`\u2713 Memex [${modelShort}]: semantische Suche bereit`);
      setTimeout(() => notice.hide(), 4e3);
      this.notifyRelatedView();
    }).catch((e) => {
      notice.setMessage(`\u2717 Memex: ${e.message}, Suche nur mit TF-IDF`);
      setTimeout(() => notice.hide(), 6e3);
      console.error(e);
    }).finally(() => {
      if (this.embedSearch) {
        this.embedSearch.onProgress = void 0;
        this.embedSearch.onModelStatus = void 0;
      }
    });
  }
  async rebuildIndex() {
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_MEMEX_CHAT);
    const view = leaves[0]?.view;
    if (this.settings.useEmbeddings && this.embedSearch) {
      this.hybridSearch = null;
      this.embedSearch.onModelStatus = (status) => {
        if (view)
          view.setStatus(status);
      };
      this.embedSearch.onProgress = (done, total, speed) => {
        if (view) {
          const speedStr = speed > 0 ? ` \u2022 ${speed.toFixed(1)} N/s` : "";
          const eta = speed > 0 && done < total ? ` \u2022 noch ~${Math.ceil((total - done) / speed)}s` : "";
          view.setStatus(`Embedding ${done}/${total}${speedStr}${eta}`);
        }
      };
      try {
        await this.embedSearch.buildIndex();
        this.hybridSearch = new HybridSearch(this.search, this.embedSearch);
      } finally {
        this.embedSearch.onProgress = void 0;
        this.embedSearch.onModelStatus = void 0;
      }
    } else {
      this.search.priorityProperties = this.settings.contextProperties;
      this.search.onProgress = (done, total) => {
        if (view && done % 200 === 0) {
          view.setStatus(`Indiziere\u2026 ${done}/${total}`);
        }
      };
      await this.search.buildIndex();
      this.search.onProgress = void 0;
    }
    if (view) {
      view.setStatus(`\u2713 ${this.app.vault.getMarkdownFiles().length} Notizen indiziert`);
      setTimeout(() => view.setStatus(""), 3e3);
    }
  }
  /**
   * Waits until Obsidian Sync is idle.
   * Strategy: watch for vault changes; if activity stops for 15 s, sync is done.
   * If no activity within the first 5 s, sync isn't running — return immediately.
   * Falls back after 5 minutes regardless.
   */
  async waitForSyncIdle(notice) {
    const syncPlugin = this.app.internalPlugins?.plugins?.["sync"]?.instance;
    if (!syncPlugin)
      return;
    const PROBE_MS = 5e3;
    const QUIET_MS = 15e3;
    const MAX_MS = 5 * 6e4;
    let lastChange = 0;
    let activitySeen = false;
    const tick = () => {
      lastChange = Date.now();
      activitySeen = true;
    };
    this.app.vault.on("create", tick);
    this.app.vault.on("modify", tick);
    this.app.vault.on("delete", tick);
    try {
      notice.setMessage("Memex: Pr\xFCfe Sync-Status\u2026");
      await new Promise((r) => setTimeout(r, PROBE_MS));
      if (!activitySeen)
        return;
      notice.setMessage("Memex: Warte auf Obsidian Sync\u2026");
      const deadline = Date.now() + MAX_MS;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 2e3));
        if (Date.now() - lastChange >= QUIET_MS)
          return;
      }
    } finally {
      this.app.vault.off("create", tick);
      this.app.vault.off("modify", tick);
      this.app.vault.off("delete", tick);
    }
  }
  async saveSettings() {
    this.data.settings = this.settings;
    await this.saveData(this.data);
  }
};
