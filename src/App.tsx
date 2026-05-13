import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Globe2, Search, Settings, Sparkles } from "lucide-react";
import "./App.css";
import { generateAnswer, getAIModel, type ChromeAIStatus } from "./lib/chromeAI";
import { buildCommands } from "./lib/commands";
import { getSettings, saveSettings, type ApplySlashSettings } from "./lib/storage";

type RuntimeApi = {
  runtime?: {
    openOptionsPage?: () => void;
    getURL?: (path: string) => string;
    lastError?: { message?: string };
  };
  tabs?: {
    create?: (options: { url: string }) => void;
    query?: (
      options: { active: boolean; currentWindow: boolean },
      callback: (tabs: Array<{ id?: number; url?: string }>) => void,
    ) => void;
    sendMessage?: (
      tabId: number,
      message: { type: string },
      callback: (response?: { status?: string; href?: string }) => void,
    ) => void;
  };
};

function getChromeApi() {
  return (globalThis as typeof globalThis & { chrome?: RuntimeApi }).chrome;
}

async function copyText(value: string) {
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

function openSettings() {
  const chromeApi = getChromeApi();

  if (chromeApi?.runtime?.openOptionsPage) {
    chromeApi.runtime.openOptionsPage();
    return;
  }

  if (chromeApi?.tabs?.create && chromeApi.runtime?.getURL) {
    chromeApi.tabs.create({ url: chromeApi.runtime.getURL("options.html") });
    return;
  }

  window.open("/options.html", "_blank", "noopener,noreferrer");
}

function getCurrentHostname() {
  const chromeApi = getChromeApi();

  return new Promise<string | null>((resolve) => {
    if (!chromeApi?.tabs?.query) {
      resolve(null);
      return;
    }

    chromeApi.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const url = tabs[0]?.url;
      if (!url) {
        resolve(null);
        return;
      }

      try {
        const hostname = new URL(url).hostname;
        resolve(hostname || null);
      } catch {
        resolve(null);
      }
    });
  });
}

function getActiveTab() {
  const chromeApi = getChromeApi();

  return new Promise<{ id?: number; url?: string } | null>((resolve) => {
    if (!chromeApi?.tabs?.query) {
      resolve(null);
      return;
    }

    chromeApi.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      resolve(tabs[0] ?? null);
    });
  });
}

function App() {
  const [settings, setSettings] = useState<ApplySlashSettings | null>(null);
  const [currentHostname, setCurrentHostname] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [contentStatus, setContentStatus] = useState("");
  const [isContentActive, setIsContentActive] = useState<boolean | null>(null);
  const [aiStatus, setAiStatus] = useState<ChromeAIStatus | null>(null);
  const [aiTestOutput, setAiTestOutput] = useState("");
  const [isTestingAi, setIsTestingAi] = useState(false);

  useEffect(() => {
    getSettings().then(setSettings);
    getCurrentHostname().then(setCurrentHostname);
    getAIModel().then(setAiStatus);
  }, []);

  const commands = useMemo(
    () => buildCommands(settings?.profile).filter((command) => command.kind === "static"),
    [settings],
  );

  const filteredCommands = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return commands;

    return commands.filter((command) =>
      [command.slash, command.title, command.description, command.value]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery),
    );
  }, [commands, query]);

  async function handleCopy(commandId: string, value: string) {
    if (!value.trim()) return;

    await copyText(value);
    setCopiedId(commandId);
    window.setTimeout(() => setCopiedId(null), 1400);
  }

  async function updateSettings(nextSettings: ApplySlashSettings) {
    setSettings(nextSettings);
    await saveSettings(nextSettings);
  }

  async function handleEnabledChange(isEnabled: boolean) {
    if (!settings) return;
    await updateSettings({ ...settings, isEnabled });
  }

  async function handleSiteToggle() {
    if (!settings || !currentHostname) return;

    const disabledHosts = settings.disabledHosts.includes(currentHostname)
      ? settings.disabledHosts.filter((hostname) => hostname !== currentHostname)
      : [...settings.disabledHosts, currentHostname];

    await updateSettings({ ...settings, disabledHosts });
  }

  async function handleContentScriptTest() {
    const chromeApi = getChromeApi();
    const activeTab = await getActiveTab();

    if (!chromeApi?.tabs?.sendMessage || !activeTab?.id) {
      setContentStatus("Cannot inspect this tab.");
      return;
    }

    chromeApi.tabs.sendMessage(activeTab.id, { type: "APPLYSLASH_STATUS" }, (response) => {
      const error = chromeApi.runtime?.lastError;
      if (error || response?.status !== "active") {
        setContentStatus("Content script not running on this page");
        setIsContentActive(false);
        return;
      }

      setContentStatus("Content script active on this page");
      setIsContentActive(true);
    });
  }

  async function handleLocalAiTest() {
    setIsTestingAi(true);
    setAiTestOutput("");

    try {
      const answer = await generateAnswer("Write a short answer for why I want to join a company.");
      setAiTestOutput(answer);
      setAiStatus(await getAIModel());
    } catch (error) {
      setAiTestOutput(error instanceof Error ? error.message : "Chrome built-in AI is unavailable.");
      setAiStatus(await getAIModel());
    } finally {
      setIsTestingAi(false);
    }
  }

  const isEnabled = settings?.isEnabled ?? true;
  const isSiteDisabled = currentHostname ? settings?.disabledHosts.includes(currentHostname) ?? false : false;

  return (
    <main className="popup-shell">
      <header className="popup-header">
        <div>
          <div className="brand-mark">
            <Sparkles aria-hidden="true" size={16} />
          </div>
          <h1>ApplySlash</h1>
          <p>Fast profile snippets and AI answers for applications.</p>
        </div>
        <button className="icon-button" type="button" onClick={openSettings} title="Open Settings">
          <Settings aria-hidden="true" size={18} />
        </button>
      </header>

      <section className="control-panel" aria-label="Slash command controls">
        <label className="toggle-row">
          <span>
            <strong>Enable slash commands</strong>
            <small>{isEnabled ? "Palette opens when you type /" : "Slash commands are paused everywhere"}</small>
          </span>
          <input
            checked={isEnabled}
            disabled={!settings}
            onChange={(event) => handleEnabledChange(event.target.checked)}
            type="checkbox"
          />
        </label>

        <button className="site-toggle" disabled={!settings || !currentHostname} type="button" onClick={handleSiteToggle}>
          <Globe2 aria-hidden="true" size={15} />
          <span>{isSiteDisabled ? "Enable on this site" : "Disable on this site"}</span>
        </button>
        {currentHostname ? <p className="site-host">{currentHostname}</p> : null}
        <button className="debug-button" type="button" onClick={handleContentScriptTest}>
          Test content script on this page
        </button>
        {contentStatus ? <p className="debug-status">{contentStatus}</p> : null}
      </section>

      <section className="debug-panel" aria-label="Local AI status">
        <div className="debug-grid">
          <span>Chrome AI available</span>
          <strong>{aiStatus?.available ? "Yes" : "No"}</strong>
          <span>Current AI provider</span>
          <strong>{aiStatus?.provider ?? "Checking..."}</strong>
          <span>Content script active</span>
          <strong>{isContentActive === null ? "Unknown" : isContentActive ? "Yes" : "No"}</strong>
          <span>Current hostname</span>
          <strong>{currentHostname ?? "Unavailable"}</strong>
        </div>
        <button className="debug-button" disabled={isTestingAi} type="button" onClick={handleLocalAiTest}>
          {isTestingAi ? "Testing Local AI..." : "Test Local AI"}
        </button>
        {aiTestOutput ? <p className="ai-test-output">{aiTestOutput}</p> : null}
      </section>

      <label className="search-box">
        <Search aria-hidden="true" size={16} />
        <input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search commands"
          type="search"
        />
      </label>

      <section className="command-list" aria-label="Saved slash commands">
        {filteredCommands.map((command) => {
          const hasValue = command.value.trim().length > 0;
          const isCopied = copiedId === command.id;

          return (
            <article className="command-row" key={command.id}>
              <div className="command-copy">
                <code>{command.slash}</code>
                <strong>{command.title}</strong>
                <span>{hasValue ? command.value : "Add this value in Settings"}</span>
              </div>
              <button
                className="copy-button"
                disabled={!hasValue}
                type="button"
                onClick={() => handleCopy(command.id, command.value)}
                title={hasValue ? `Copy ${command.title}` : "No saved value yet"}
              >
                {isCopied ? <Check aria-hidden="true" size={16} /> : <Copy aria-hidden="true" size={16} />}
              </button>
            </article>
          );
        })}
      </section>

      <footer className="popup-footer">
        <button className="settings-button" type="button" onClick={openSettings}>
          <Settings aria-hidden="true" size={16} />
          Open Settings
        </button>
        <span>{isEnabled && !isSiteDisabled ? "Type / in any field to use the palette." : "Copy buttons stay available."}</span>
      </footer>
    </main>
  );
}

export default App;
