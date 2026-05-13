console.log("[ApplySlash] content script loaded", window.location.href);

type ProfileFields = {
  firstName?: string;
  lastName?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  location?: string;
  linkedin?: string;
  linkedinUrl?: string;
  portfolio?: string;
  portfolioUrl?: string;
  resume?: string;
  resumeUrl?: string;
  notice?: string;
  noticePeriod?: string;
  experience?: string;
  summary?: string;
  intro?: string;
};

type ApplySlashSettings = {
  profile: ProfileFields;
  isEnabled: boolean;
  disabledHosts: string[];
};

type Command = {
  slash: string;
  title: string;
  description: string;
  getValue: (profile: ProfileFields) => string;
};

type TextEditable = HTMLInputElement | HTMLTextAreaElement;

type TextContext = {
  kind: "text";
  target: TextEditable;
  token: string;
  tokenStart: number;
  cursor: number;
  rect: DOMRect;
};

type ContentEditableContext = {
  kind: "contenteditable";
  target: HTMLElement;
  token: string;
  range: Range;
  rect: DOMRect;
};

type SlashContext = TextContext | ContentEditableContext;

type ChromeApi = {
  storage?: {
    local?: {
      get: (key: string, callback: (items: Record<string, unknown>) => void) => void;
    };
    onChanged?: {
      addListener: (
        callback: (
          changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
          areaName: string,
        ) => void,
      ) => void;
    };
  };
  runtime?: {
    onMessage?: {
      addListener: (
        callback: (
          message: { type?: string },
          sender: unknown,
          sendResponse: (response: { status: string; href: string }) => void,
        ) => boolean | void,
      ) => void;
    };
  };
};

type AIStatus = {
  available: boolean;
  provider: string;
  availability: string;
};

type LanguageModelSession = {
  prompt: (input: string) => Promise<string>;
  destroy?: () => void;
};

type LanguageModelApi = {
  availability?: (options?: Record<string, unknown>) => Promise<string>;
  create?: (options?: Record<string, unknown>) => Promise<LanguageModelSession>;
};

const STORAGE_KEY = "applyslash_settings";
const DEMO_PROFILE: Required<Pick<ProfileFields, "firstName" | "fullName" | "email" | "linkedinUrl" | "portfolioUrl">> = {
  firstName: "Rishav",
  fullName: "Rishav Harichandan",
  email: "test@example.com",
  linkedinUrl: "https://linkedin.com/in/example",
  portfolioUrl: "https://portfolio.example.com",
};

const COMMANDS: Command[] = [
  {
    slash: "/first",
    title: "First name",
    description: "Insert first name",
    getValue: (profile) => profile.firstName || getFirstName(profile.fullName) || DEMO_PROFILE.firstName,
  },
  {
    slash: "/firstname",
    title: "First name",
    description: "Insert first name",
    getValue: (profile) => profile.firstName || getFirstName(profile.fullName) || DEMO_PROFILE.firstName,
  },
  {
    slash: "/last",
    title: "Last name",
    description: "Insert last name",
    getValue: (profile) => profile.lastName || getLastName(profile.fullName) || "Harichandan",
  },
  {
    slash: "/lastname",
    title: "Last name",
    description: "Insert last name",
    getValue: (profile) => profile.lastName || getLastName(profile.fullName) || "Harichandan",
  },
  {
    slash: "/name",
    title: "Full name",
    description: "Insert full name",
    getValue: (profile) => profile.fullName || DEMO_PROFILE.fullName,
  },
  {
    slash: "/email",
    title: "Email",
    description: "Insert email",
    getValue: (profile) => profile.email || DEMO_PROFILE.email,
  },
  {
    slash: "/phone",
    title: "Phone",
    description: "Insert phone",
    getValue: (profile) => profile.phone || "+1 555 0100",
  },
  {
    slash: "/location",
    title: "Location",
    description: "Insert location",
    getValue: (profile) => profile.location || "San Francisco, CA",
  },
  {
    slash: "/linkedin",
    title: "LinkedIn",
    description: "Insert LinkedIn URL",
    getValue: (profile) => profile.linkedinUrl || profile.linkedin || DEMO_PROFILE.linkedinUrl,
  },
  {
    slash: "/portfolio",
    title: "Portfolio",
    description: "Insert portfolio URL",
    getValue: (profile) => profile.portfolioUrl || profile.portfolio || DEMO_PROFILE.portfolioUrl,
  },
  {
    slash: "/resume",
    title: "Resume",
    description: "Insert resume URL",
    getValue: (profile) => profile.resumeUrl || profile.resume || "https://resume.example.com",
  },
  {
    slash: "/notice",
    title: "Notice period",
    description: "Insert notice period",
    getValue: (profile) => profile.noticePeriod || profile.notice || "Available immediately",
  },
  {
    slash: "/exp",
    title: "Experience",
    description: "Insert experience",
    getValue: (profile) => profile.experience || "5+ years",
  },
  {
    slash: "/intro",
    title: "Intro",
    description: "Insert intro",
    getValue: (profile) => profile.intro || profile.summary || "I am excited to apply and share how my experience can help your team.",
  },
];

const chromeApi = (globalThis as typeof globalThis & { chrome?: ChromeApi }).chrome;
let settings: ApplySlashSettings = { profile: {}, isEnabled: true, disabledHosts: [] };
let settingsLoaded = false;
let activeContext: SlashContext | null = null;
let selectedIndex = 0;
let palette: HTMLDivElement | null = null;
let toast: HTMLDivElement | null = null;
let aiCard: HTMLDivElement | null = null;
let activeAskContext: SlashContext | null = null;
let activeAskQuestion = "";
let currentAiAnswer = "";
let askDebounce: number | undefined;

function normalizeSettings(value: unknown): ApplySlashSettings {
  if (!value || typeof value !== "object") {
    return { profile: {}, isEnabled: true, disabledHosts: [] };
  }

  const candidate = value as Partial<ApplySlashSettings>;
  return {
    profile: candidate.profile && typeof candidate.profile === "object" ? candidate.profile : {},
    isEnabled: typeof candidate.isEnabled === "boolean" ? candidate.isEnabled : true,
    disabledHosts: Array.isArray(candidate.disabledHosts)
      ? candidate.disabledHosts.filter((host): host is string => typeof host === "string")
      : [],
  };
}

function loadProfile() {
  if (!chromeApi?.storage?.local) {
    settingsLoaded = true;
    console.log("[ApplySlash] profile loaded", settings.profile);
    return;
  }

  chromeApi.storage.local.get(STORAGE_KEY, (items) => {
    settings = normalizeSettings(items[STORAGE_KEY]);
    settingsLoaded = true;
    console.log("[ApplySlash] profile loaded", settings.profile);
    if (!isActive()) closePalette();
  });
}

function watchProfile() {
  chromeApi?.storage?.onChanged?.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes[STORAGE_KEY]) return;
    settings = normalizeSettings(changes[STORAGE_KEY].newValue);
    settingsLoaded = true;
    console.log("[ApplySlash] profile loaded", settings.profile);
    if (!isActive()) closePalette();
  });
}

function isActive() {
  return settingsLoaded && settings.isEnabled && !settings.disabledHosts.includes(window.location.hostname);
}

function getAIHost() {
  return globalThis as typeof globalThis & {
    LanguageModel?: LanguageModelApi;
    ai?: {
      languageModel?: LanguageModelApi;
      assistant?: {
        capabilities?: () => Promise<{ available?: string }>;
        create?: (options?: Record<string, unknown>) => Promise<LanguageModelSession>;
      };
    };
    Writer?: unknown;
    Rewriter?: unknown;
    Summarizer?: unknown;
    Translator?: unknown;
    chrome?: { aiOriginTrial?: unknown };
  };
}

async function getLocalAIStatus(): Promise<AIStatus> {
  const host = getAIHost();

  try {
    if (host.LanguageModel?.create) {
      const availability = host.LanguageModel.availability ? await host.LanguageModel.availability() : "available";
      const status = { available: availability !== "unavailable", provider: "LanguageModel", availability };
      console.log(status.available ? "[ApplySlash] Chrome AI available" : "[ApplySlash] No local AI support", status);
      return status;
    }

    if (host.ai?.languageModel?.create) {
      const availability = host.ai.languageModel.availability ? await host.ai.languageModel.availability() : "available";
      const status = { available: availability !== "unavailable", provider: "window.ai", availability };
      console.log(status.available ? "[ApplySlash] Chrome AI available" : "[ApplySlash] No local AI support", status);
      return status;
    }

    if (host.ai?.assistant?.create) {
      const capabilities = host.ai.assistant.capabilities ? await host.ai.assistant.capabilities() : { available: "available" };
      const availability = capabilities.available ?? "available";
      const status = { available: availability !== "no", provider: "window.ai", availability };
      console.log(status.available ? "[ApplySlash] Chrome AI available" : "[ApplySlash] No local AI support", status);
      return status;
    }
  } catch (error) {
    console.log("[ApplySlash] Falling back", error);
  }

  console.log("[ApplySlash] No local AI support");
  return { available: false, provider: "Unavailable", availability: "unavailable" };
}

async function createLocalAISession() {
  const host = getAIHost();
  const options = {
    initialPrompts: [
      {
        role: "system",
        content:
          "You are ApplySlash, a local-first job application writing assistant. Write concise, natural, human-sounding answers. Use the supplied candidate and page context. Do not invent credentials.",
      },
    ],
  };

  if (host.LanguageModel?.create) return host.LanguageModel.create(options);
  if (host.ai?.languageModel?.create) return host.ai.languageModel.create(options);
  if (host.ai?.assistant?.create) return host.ai.assistant.create(options);

  throw new Error("Chrome built-in AI not available in this browser version.");
}

async function runLocalAI(prompt: string) {
  const status = await getLocalAIStatus();
  if (!status.available) {
    throw new Error("Chrome built-in AI not available in this browser version.");
  }

  const session = await createLocalAISession();
  try {
    return (await session.prompt(prompt)).trim();
  } finally {
    session.destroy?.();
  }
}

function getFirstName(fullName = "") {
  return fullName.trim().split(/\s+/)[0] || "";
}

function getLastName(fullName = "") {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return parts.length > 1 ? parts.at(-1) ?? "" : "";
}

function commandForToken(token: string) {
  return COMMANDS.find((command) => command.slash === token.toLowerCase());
}

function matchingCommands(token: string) {
  const normalizedToken = token.toLowerCase();
  return COMMANDS.filter((command) => command.slash.startsWith(normalizedToken));
}

function isSupportedInput(target: EventTarget | null): target is TextEditable {
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return false;
  if (target.disabled || target.readOnly) return false;
  if (target instanceof HTMLTextAreaElement) return true;

  const type = target.getAttribute("type");
  const normalizedType = (type || "text").toLowerCase();
  return ["text", "email", "tel", "url", "search"].includes(normalizedType);
}

function getContentEditable(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return null;
  const editable = target.closest<HTMLElement>(
    [
      '[contenteditable="true"]',
      '[contenteditable="plaintext-only"]',
      '[role="textbox"]',
      ".ql-editor",
      ".ProseMirror",
      ".public-DraftEditor-content",
      '[data-contents="true"]',
      '[data-slate-editor="true"]',
    ].join(", "),
  );
  if (!editable || editable.getAttribute("aria-disabled") === "true") return null;
  return editable;
}

function getTokenStart(text: string) {
  let index = text.length - 1;
  while (index >= 0 && !/\s/.test(text[index])) index -= 1;
  return index + 1;
}

function getTextContext(target: TextEditable): SlashContext | null {
  const cursor = target.selectionStart;
  if (cursor === null) return null;

  const tokenStart = getTokenStart(target.value.slice(0, cursor));
  const token = target.value.slice(tokenStart, cursor);
  if (!token.startsWith("/")) return null;

  const context = {
    kind: "text" as const,
    target,
    token,
    tokenStart,
    cursor,
    rect: target.getBoundingClientRect(),
  };

  console.log("[ApplySlash] slash token detected", token);
  return context;
}

function getRangeFromTextOffsets(root: HTMLElement, startOffset: number, endOffset: number) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let currentOffset = 0;
  let startSet = false;

  while (walker.nextNode()) {
    const node = walker.currentNode;
    const textLength = node.textContent?.length ?? 0;
    const nextOffset = currentOffset + textLength;

    if (!startSet && startOffset <= nextOffset) {
      range.setStart(node, Math.max(0, startOffset - currentOffset));
      startSet = true;
    }

    if (startSet && endOffset <= nextOffset) {
      range.setEnd(node, Math.max(0, endOffset - currentOffset));
      return range;
    }

    currentOffset = nextOffset;
  }

  return null;
}

function getRootTextBeforeCursor(root: HTMLElement, selection: Selection) {
  const anchorNode = selection.anchorNode;
  if (!anchorNode) return "";

  const range = document.createRange();
  range.selectNodeContents(root);

  try {
    range.setEnd(anchorNode, selection.anchorOffset);
  } catch {
    return "";
  }

  return range.toString();
}

function getContentEditableContext(target: HTMLElement): SlashContext | null {
  const selection = window.getSelection();
  if (!selection || !selection.isCollapsed || !selection.anchorNode || !target.contains(selection.anchorNode)) return null;

  const beforeCursor = getRootTextBeforeCursor(target, selection);
  const cursor = beforeCursor.length;
  const tokenStart = getTokenStart(beforeCursor);
  const token = beforeCursor.slice(tokenStart, cursor);
  if (!token.startsWith("/")) return null;

  const range =
    selection.anchorNode.nodeType === Node.TEXT_NODE
      ? (() => {
          const textNode = selection.anchorNode;
          const localCursor = selection.anchorOffset;
          const text = textNode.textContent ?? "";
          const localTokenStart = getTokenStart(text.slice(0, localCursor));
          const localToken = text.slice(localTokenStart, localCursor);
          if (localToken !== token) return null;

          const tokenRange = document.createRange();
          tokenRange.setStart(textNode, localTokenStart);
          tokenRange.setEnd(textNode, localCursor);
          return tokenRange;
        })()
      : getRangeFromTextOffsets(target, tokenStart, cursor);

  if (!range) return null;

  const rect = range.getBoundingClientRect();

  const context = {
    kind: "contenteditable" as const,
    target,
    token,
    range,
    rect: rect.width || rect.height ? rect : target.getBoundingClientRect(),
  };

  console.log("[ApplySlash] slash token detected", token);
  return context;
}

function getSlashContext(target: EventTarget | null): SlashContext | null {
  if (isSupportedInput(target)) return getTextContext(target);

  const editable = getContentEditable(target);
  if (editable) return getContentEditableContext(editable);

  return null;
}

function findAskStart(text: string) {
  const lower = text.toLowerCase();
  let index = lower.lastIndexOf("/ask ");

  while (index >= 0) {
    const before = text[index - 1];
    if (!before || /\s/.test(before)) return index;
    index = lower.lastIndexOf("/ask ", index - 1);
  }

  return -1;
}

function getTextAskContext(target: TextEditable): SlashContext | null {
  const cursor = target.selectionStart;
  if (cursor === null) return null;

  const beforeCursor = target.value.slice(0, cursor);
  const tokenStart = findAskStart(beforeCursor);
  if (tokenStart < 0) return null;

  const token = target.value.slice(tokenStart, cursor);
  if (token.trim().length <= "/ask".length) return null;

  return {
    kind: "text",
    target,
    token,
    tokenStart,
    cursor,
    rect: target.getBoundingClientRect(),
  };
}

function getContentEditableAskContext(target: HTMLElement): SlashContext | null {
  const selection = window.getSelection();
  if (!selection || !selection.isCollapsed || !selection.anchorNode || !target.contains(selection.anchorNode)) return null;

  const beforeCursor = getRootTextBeforeCursor(target, selection);
  const cursor = beforeCursor.length;
  const tokenStart = findAskStart(beforeCursor);
  if (tokenStart < 0) return null;

  const token = beforeCursor.slice(tokenStart, cursor);
  if (token.trim().length <= "/ask".length) return null;

  const range = getRangeFromTextOffsets(target, tokenStart, cursor);
  if (!range) return null;

  const rect = range.getBoundingClientRect();
  return {
    kind: "contenteditable",
    target,
    token,
    range,
    rect: rect.width || rect.height ? rect : target.getBoundingClientRect(),
  };
}

function getAskContext(target: EventTarget | null): SlashContext | null {
  if (isSupportedInput(target)) return getTextAskContext(target);

  const editable = getContentEditable(target);
  if (editable) return getContentEditableAskContext(editable);

  return null;
}

function getFallbackTextContext(target: TextEditable): TextContext | null {
  const cursor = target.selectionStart;
  if (cursor === null) return null;

  const tokenContext = getTextContext(target);
  if (tokenContext?.kind === "text") return tokenContext;

  return {
    kind: "text",
    target,
    token: "",
    tokenStart: cursor,
    cursor,
    rect: target.getBoundingClientRect(),
  };
}

function getFallbackContentEditableContext(target: HTMLElement): ContentEditableContext | null {
  const tokenContext = getContentEditableContext(target);
  if (tokenContext?.kind === "contenteditable") return tokenContext;

  const selection = window.getSelection();
  if (!selection || !selection.isCollapsed || !selection.anchorNode || !target.contains(selection.anchorNode)) return null;

  const range = selection.getRangeAt(0).cloneRange();
  const rect = range.getBoundingClientRect();

  return {
    kind: "contenteditable",
    target,
    token: "",
    range,
    rect: rect.width || rect.height ? rect : target.getBoundingClientRect(),
  };
}

function getFallbackInsertionContext(target: EventTarget | null): SlashContext | null {
  if (isSupportedInput(target)) return getFallbackTextContext(target);

  const editable = getContentEditable(target);
  if (editable) return getFallbackContentEditableContext(editable);

  return null;
}

function injectStyles() {
  if (document.getElementById("applyslash-debug-styles")) return;

  const style = document.createElement("style");
  style.id = "applyslash-debug-styles";
  style.textContent = `
    .applyslash-palette,
    .applyslash-ai-card,
    .applyslash-toast,
    .applyslash-badge {
      position: fixed;
      z-index: 2147483647;
      box-sizing: border-box;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }

    .applyslash-badge,
    .applyslash-toast {
      right: 16px;
      bottom: 16px;
      border: 1px solid rgba(17, 24, 39, 0.12);
      border-radius: 999px;
      background: #111827;
      color: #ffffff;
      box-shadow: 0 16px 48px rgba(17, 24, 39, 0.22);
      font-size: 12px;
      font-weight: 800;
      padding: 9px 12px;
    }

    .applyslash-toast {
      border-radius: 12px;
      max-width: 320px;
      line-height: 1.35;
    }

    .applyslash-palette {
      width: min(360px, calc(100vw - 24px));
      overflow: hidden;
      border: 1px solid rgba(17, 24, 39, 0.12);
      border-radius: 14px;
      background: rgba(255, 255, 255, 0.98);
      box-shadow: 0 24px 70px rgba(17, 24, 39, 0.18), 0 3px 10px rgba(17, 24, 39, 0.08);
      color: #111827;
    }

    .applyslash-ai-card {
      width: min(420px, calc(100vw - 24px));
      overflow: hidden;
      border: 1px solid rgba(17, 24, 39, 0.12);
      border-radius: 14px;
      background: rgba(255, 255, 255, 0.98);
      box-shadow: 0 24px 70px rgba(17, 24, 39, 0.18), 0 3px 10px rgba(17, 24, 39, 0.08);
      color: #111827;
    }

    .applyslash-palette-head {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 12px;
      border-bottom: 1px solid rgba(17, 24, 39, 0.08);
      font-size: 12px;
      font-weight: 800;
    }

    .applyslash-ai-body {
      max-height: 240px;
      overflow: auto;
      padding: 12px;
      color: #1f2937;
      font-size: 13px;
      line-height: 1.5;
      white-space: pre-wrap;
    }

    .applyslash-ai-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 0 12px 12px;
    }

    .applyslash-ai-actions button {
      border: 1px solid rgba(17, 24, 39, 0.12);
      border-radius: 9px;
      background: #ffffff;
      color: #111827;
      cursor: pointer;
      font: 800 12px/1 ui-sans-serif, system-ui, sans-serif;
      padding: 9px 10px;
    }

    .applyslash-ai-actions button:first-child {
      background: #111827;
      color: #ffffff;
    }

    .applyslash-palette-head span {
      color: #6b7280;
      font-weight: 650;
    }

    .applyslash-list {
      max-height: 288px;
      overflow: auto;
      padding: 6px;
    }

    .applyslash-item {
      display: grid;
      grid-template-columns: 96px 1fr;
      gap: 10px;
      width: 100%;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: inherit;
      cursor: pointer;
      font: inherit;
      padding: 10px;
      text-align: left;
    }

    .applyslash-item:hover,
    .applyslash-item.is-selected {
      background: #f4f7fb;
    }

    .applyslash-code {
      color: #0f766e;
      font-family: "SFMono-Regular", Consolas, monospace;
      font-size: 12px;
      font-weight: 800;
    }

    .applyslash-name {
      display: block;
      font-size: 13px;
      font-weight: 800;
      line-height: 18px;
    }

    .applyslash-desc {
      display: block;
      overflow: hidden;
      color: #6b7280;
      font-size: 12px;
      line-height: 17px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `;
  document.documentElement.appendChild(style);
}

function showActiveBadge() {
  injectStyles();
  const badge = document.createElement("div");
  badge.className = "applyslash-badge";
  badge.textContent = "ApplySlash active";
  document.documentElement.appendChild(badge);
  window.setTimeout(() => badge.remove(), 3000);
}

function showToast(message: string) {
  injectStyles();
  toast?.remove();
  toast = document.createElement("div");
  toast.className = "applyslash-toast";
  toast.textContent = message;
  document.documentElement.appendChild(toast);
  window.setTimeout(() => {
    toast?.remove();
    toast = null;
  }, 2600);
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function positionPalette(context: SlashContext) {
  if (!palette) return;

  const rect = context.rect;
  const width = 360;
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
  const top = Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - 320));
  palette.style.left = `${left}px`;
  palette.style.top = `${top}px`;
}

function positionAiCard(context: SlashContext) {
  if (!aiCard) return;

  const rect = context.rect;
  const width = 420;
  const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
  const top = Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - 330));
  aiCard.style.left = `${left}px`;
  aiCard.style.top = `${top}px`;
}

function closePalette() {
  palette?.remove();
  palette = null;
  activeContext = null;
  selectedIndex = 0;
}

function closeAiCard() {
  aiCard?.remove();
  aiCard = null;
}

function renderPalette(context: SlashContext) {
  const commands = matchingCommands(context.token);
  if (!commands.length) {
    closePalette();
    return;
  }

  injectStyles();
  activeContext = context;
  selectedIndex = Math.min(selectedIndex, commands.length - 1);

  if (!palette) {
    palette = document.createElement("div");
    palette.className = "applyslash-palette";
    document.documentElement.appendChild(palette);
  }

  palette.innerHTML = `
    <div class="applyslash-palette-head">ApplySlash <span>Enter to insert</span></div>
    <div class="applyslash-list">
      ${commands
        .map((command, index) => `
          <button class="applyslash-item ${index === selectedIndex ? "is-selected" : ""}" data-index="${index}" type="button">
            <span class="applyslash-code">${escapeHtml(command.slash)}</span>
            <span>
              <span class="applyslash-name">${escapeHtml(command.title)}</span>
              <span class="applyslash-desc">${escapeHtml(command.description)}</span>
            </span>
          </button>
        `)
        .join("")}
    </div>
  `;

  palette.querySelectorAll<HTMLButtonElement>(".applyslash-item").forEach((button) => {
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => insertCommand(commands[Number(button.dataset.index)]));
  });

  positionPalette(context);
}

function setNativeValue(element: TextEditable, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")?.set;
  if (!setter) throw new Error("No native value setter found");
  setter.call(element, value);
}

function dispatchEditEvents(target: HTMLElement, data: string) {
  target.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data }));
  target.dispatchEvent(new Event("change", { bubbles: true }));
}

function insertIntoText(context: TextContext, value: string) {
  const { target, tokenStart, cursor } = context;
  const nextValue = `${target.value.slice(0, tokenStart)}${value}${target.value.slice(cursor)}`;
  const nextCursor = tokenStart + value.length;
  setNativeValue(target, nextValue);
  target.focus();
  target.setSelectionRange(nextCursor, nextCursor);
  dispatchEditEvents(target, value);

  if (target.value !== nextValue) {
    throw new Error("Value did not persist after insertion");
  }
}

function insertIntoContentEditable(context: ContentEditableContext, value: string) {
  const selection = window.getSelection();
  try {
    context.range.deleteContents();
    const textNode = document.createTextNode(value);
    context.range.insertNode(textNode);
    context.range.setStartAfter(textNode);
    context.range.setEndAfter(textNode);
    selection?.removeAllRanges();
    selection?.addRange(context.range);
    dispatchEditEvents(context.target, value);
    console.log("[ApplySlash] inserted into contenteditable", value);
  } catch (error) {
    console.log("[ApplySlash] insertion failed", error);
    selection?.removeAllRanges();
    selection?.addRange(context.range);

    const inserted = document.execCommand("insertText", false, value);
    if (!inserted) {
      throw error instanceof Error ? error : new Error("contenteditable range replacement failed");
    }

    dispatchEditEvents(context.target, value);
    console.log("[ApplySlash] inserted into contenteditable", value);
  }
}

async function copyFallback(value: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

function insertValue(context: SlashContext, value: string) {
  try {
    if (context.kind === "text") {
      insertIntoText(context, value);
    } else {
      insertIntoContentEditable(context, value);
    }

    console.log("[ApplySlash] inserted value", value);
    closePalette();
  } catch (error) {
    console.log("[ApplySlash] insertion failed", error);
    void copyFallback(value).finally(() => {
      showToast("Inline insertion failed. Value copied instead.");
      closePalette();
    });
  }
}

function insertCommand(command: Command | undefined) {
  if (!command || !activeContext) return;

  console.log("[ApplySlash] command match found", command.slash);
  insertValue(activeContext, command.getValue(settings.profile));
}

function getFieldLabel(context: SlashContext) {
  const target = context.target;
  const ariaLabel = target.getAttribute("aria-label");
  if (ariaLabel) return ariaLabel;

  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    if (target.placeholder) return target.placeholder;
    if (target.id) {
      const label = document.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(target.id)}"]`);
      if (label?.innerText.trim()) return label.innerText.trim();
    }
    const parentLabel = target.closest("label");
    if (parentLabel?.textContent?.trim()) return parentLabel.textContent.trim();
  }

  return target.getAttribute("data-placeholder") || target.getAttribute("aria-placeholder") || "";
}

function getProfileContext() {
  return Object.entries(settings.profile)
    .filter(([, value]) => typeof value === "string" && value.trim().length > 0)
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n");
}

function getVisiblePageText() {
  const text = document.body?.innerText ?? "";
  return text.replace(/\s+/g, " ").trim().slice(0, 2800);
}

function buildAskPrompt(question: string, context: SlashContext, mode: "answer" | "regenerate" | "shorter" | "human" | "confident") {
  const instructionByMode = {
    answer: "Answer the application question directly.",
    regenerate: "Generate a fresh version with different wording.",
    shorter: "Make the answer shorter and sharper.",
    human: "Make the answer sound more natural and human, without being casual.",
    confident: "Make the answer more confident and direct, without exaggerating.",
  };

  return [
    "Write a concise job application answer. Keep it natural, specific, truthful, and paste-ready. Do not invent facts.",
    `Task: ${instructionByMode[mode]}`,
    `Question: ${question}`,
    `Candidate profile:\n${getProfileContext() || "No saved profile. Use only safe generic wording."}`,
    `Current page title: ${document.title || "Unknown"}`,
    `Current field label: ${getFieldLabel(context) || "Unknown"}`,
    `Visible company/job page text:\n${getVisiblePageText() || "Unavailable"}`,
    currentAiAnswer && mode !== "answer" ? `Previous answer:\n${currentAiAnswer}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function renderAiCard(context: SlashContext, body: string, isLoading = false, showActions = false) {
  injectStyles();
  closePalette();

  if (!aiCard) {
    aiCard = document.createElement("div");
    aiCard.className = "applyslash-ai-card";
    document.documentElement.appendChild(aiCard);
  }

  aiCard.innerHTML = `
    <div class="applyslash-palette-head">ApplySlash Local AI <span>${isLoading ? "Generating..." : "Gemini Nano / Chrome AI"}</span></div>
    <div class="applyslash-ai-body">${escapeHtml(body)}</div>
    ${
      showActions
        ? `<div class="applyslash-ai-actions">
            <button type="button" data-action="insert">Insert</button>
            <button type="button" data-action="regenerate">Regenerate</button>
            <button type="button" data-action="shorter">Shorter</button>
            <button type="button" data-action="human">More human</button>
            <button type="button" data-action="confident">More confident</button>
          </div>`
        : ""
    }
  `;

  aiCard.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => handleAiAction(button.dataset.action ?? ""));
  });

  positionAiCard(context);
}

async function generateAskAnswer(mode: "answer" | "regenerate" | "shorter" | "human" | "confident" = "answer") {
  if (!activeAskContext || !activeAskQuestion) return;

  renderAiCard(activeAskContext, "Generating...", true);

  try {
    const answer = await runLocalAI(buildAskPrompt(activeAskQuestion, activeAskContext, mode));
    currentAiAnswer = answer;
    renderAiCard(activeAskContext, answer, false, true);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Chrome built-in AI not available in this browser version.";
    console.log("[ApplySlash] Falling back", error);
    showToast(message);
    renderAiCard(activeAskContext, message);
  }
}

function handleAiAction(action: string) {
  if (!activeAskContext) return;

  if (action === "insert" && currentAiAnswer) {
    insertValue(activeAskContext, currentAiAnswer);
    closeAiCard();
    return;
  }

  if (action === "regenerate" || action === "shorter" || action === "human" || action === "confident") {
    void generateAskAnswer(action);
  }
}

function scheduleAskGeneration(context: SlashContext) {
  const question = context.token.replace(/^\/ask\s*/i, "").trim();
  if (question.length < 8) {
    renderAiCard(context, "Keep typing your question after /ask.");
    return;
  }

  activeAskContext = context;
  activeAskQuestion = question;
  currentAiAnswer = "";
  renderAiCard(context, "Generating...", true);
  window.clearTimeout(askDebounce);
  askDebounce = window.setTimeout(() => {
    void generateAskAnswer("answer");
  }, 900);
}

function handleInput(event: Event) {
  if (!isActive()) {
    closePalette();
    closeAiCard();
    return;
  }

  const askContext = getAskContext(event.target);
  if (askContext) {
    scheduleAskGeneration(askContext);
    return;
  }

  const context = getSlashContext(event.target);
  if (!context) {
    closePalette();
    return;
  }

  renderPalette(context);
}

function handleKeyDown(event: KeyboardEvent) {
  if (!isActive()) {
    closePalette();
    closeAiCard();
    return;
  }

  if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "y") {
    const fallbackContext = getFallbackInsertionContext(event.target);
    const nameCommand = commandForToken("/name");
    if (fallbackContext && nameCommand) {
      event.preventDefault();
      event.stopPropagation();
      activeContext = fallbackContext;
      console.log("[ApplySlash] command match found", nameCommand.slash);
      insertValue(fallbackContext, nameCommand.getValue(settings.profile));
    }
    return;
  }

  const askContext = getAskContext(event.target);
  if (askContext) {
    activeAskContext = askContext;
    activeAskQuestion = askContext.token.replace(/^\/ask\s*/i, "").trim();

    if (event.key === "Escape") {
      closeAiCard();
      return;
    }

    if (["Enter", "Tab"].includes(event.key) && activeAskQuestion) {
      event.preventDefault();
      event.stopPropagation();
      window.clearTimeout(askDebounce);
      void generateAskAnswer("answer");
      return;
    }
  }

  const context = getSlashContext(event.target);
  if (context) activeContext = context;

  if (event.key === "Escape" && palette) {
    event.preventDefault();
    closePalette();
    return;
  }

  if (palette && activeContext && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
    const matches = matchingCommands(activeContext.token);
    if (!matches.length) return;
    event.preventDefault();
    selectedIndex =
      event.key === "ArrowDown"
        ? Math.min(matches.length - 1, selectedIndex + 1)
        : Math.max(0, selectedIndex - 1);
    renderPalette(activeContext);
    return;
  }

  if (!activeContext) return;

  const exactCommand = commandForToken(activeContext.token);
  const shouldInsertExact = exactCommand && ["Enter", "Tab", " "].includes(event.key);
  const shouldInsertSelected = palette && event.key === "Enter";

  if (shouldInsertExact || shouldInsertSelected) {
    event.preventDefault();
    event.stopPropagation();

    const command = exactCommand ?? matchingCommands(activeContext.token)[selectedIndex];
    insertCommand(command);
  }
}

function handleFocusIn(event: FocusEvent) {
  if (isSupportedInput(event.target) || getContentEditable(event.target)) {
    console.log("[ApplySlash] focused editable", event.target);
  }
}

document.addEventListener("input", handleInput, true);
document.addEventListener("keydown", handleKeyDown, true);
document.addEventListener("focusin", handleFocusIn, true);
document.addEventListener("mousedown", (event) => {
  const target = event.target;
  if (target instanceof Node && (palette?.contains(target) || aiCard?.contains(target))) return;
  closePalette();
}, true);

chromeApi?.runtime?.onMessage?.addListener((message, _sender, sendResponse) => {
  if (message.type !== "APPLYSLASH_STATUS") return;

  sendResponse({ status: "active", href: window.location.href });
  return true;
});

loadProfile();
watchProfile();
showActiveBadge();
