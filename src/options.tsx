import { StrictMode, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { Check, Save, UserRound } from "lucide-react";
import "./index.css";
import "./App.css";
import { DEFAULT_SETTINGS, getSettings, saveSettings, type ApplySlashSettings, type ProfileFields } from "./lib/storage";

type FieldConfig = {
  key: keyof ProfileFields;
  label: string;
  placeholder: string;
  multiline?: boolean;
};

const PROFILE_FIELDS: FieldConfig[] = [
  { key: "fullName", label: "Full name", placeholder: "Rishav Kumar" },
  { key: "email", label: "Email", placeholder: "you@example.com" },
  { key: "phone", label: "Phone", placeholder: "+1 555 0100" },
  { key: "location", label: "Location", placeholder: "San Francisco, CA" },
  { key: "linkedin", label: "LinkedIn", placeholder: "https://linkedin.com/in/..." },
  { key: "portfolio", label: "Portfolio", placeholder: "https://your-site.com" },
  { key: "github", label: "GitHub", placeholder: "https://github.com/..." },
  {
    key: "summary",
    label: "Professional summary",
    placeholder: "A concise summary of your skills, experience, and target roles.",
    multiline: true,
  },
  {
    key: "intro",
    label: "Cover intro",
    placeholder: "A reusable opening paragraph for application notes.",
    multiline: true,
  },
  { key: "workAuthorization", label: "Work authorization", placeholder: "Authorized to work in..." },
  { key: "availability", label: "Availability", placeholder: "Available to start..." },
];

export function OptionsPage() {
  const [settings, setSettings] = useState<ApplySlashSettings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    getSettings().then(setSettings).catch(() => {
      setStatus("error");
      setError("Unable to load saved settings.");
    });
  }, []);

  function updateProfile(key: keyof ProfileFields, value: string) {
    setSettings((current) => ({
      ...current,
      profile: {
        ...current.profile,
        [key]: value,
      },
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("idle");
    setError("");

    try {
      await saveSettings(settings);
      setStatus("saved");
      window.setTimeout(() => setStatus("idle"), 1800);
    } catch (saveError) {
      setStatus("error");
      setError(saveError instanceof Error ? saveError.message : "Unable to save settings.");
    }
  }

  return (
    <main className="options-shell">
      <section className="options-hero">
        <div className="brand-mark">
          <UserRound aria-hidden="true" size={17} />
        </div>
        <div>
          <p className="eyebrow">ApplySlash local-first</p>
          <h1>Profile settings</h1>
          <p>
            Save the details you repeatedly paste into applications. Local AI uses this context when Chrome supports built-in AI. Everything stays in
            <code> chrome.storage.local </code>
            on this browser.
          </p>
        </div>
      </section>

      <form className="settings-form" onSubmit={handleSubmit}>
        <section className="settings-panel">
          <div className="panel-heading">
            <UserRound aria-hidden="true" size={18} />
            <div>
              <h2>Profile fields</h2>
              <p>These map directly to slash commands like /name, /email, /linkedin, /portfolio, and /intro.</p>
            </div>
          </div>

          <div className="field-grid">
            {PROFILE_FIELDS.map((field) => (
              <label className={field.multiline ? "field span-2" : "field"} key={field.key}>
                <span>{field.label}</span>
                {field.multiline ? (
                  <textarea
                    value={settings.profile[field.key]}
                    onChange={(event) => updateProfile(field.key, event.target.value)}
                    placeholder={field.placeholder}
                    rows={4}
                  />
                ) : (
                  <input
                    value={settings.profile[field.key]}
                    onChange={(event) => updateProfile(field.key, event.target.value)}
                    placeholder={field.placeholder}
                  />
                )}
              </label>
            ))}
          </div>
        </section>

        <div className="form-actions">
          <button className="primary-button" type="submit">
            {status === "saved" ? <Check aria-hidden="true" size={17} /> : <Save aria-hidden="true" size={17} />}
            {status === "saved" ? "Saved" : "Save settings"}
          </button>
          {status === "error" ? <span className="form-error">{error}</span> : null}
        </div>
      </form>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <OptionsPage />
  </StrictMode>,
);
