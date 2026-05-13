export type ProfileFields = {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  linkedinUrl: string;
  portfolio: string;
  portfolioUrl: string;
  github: string;
  resume: string;
  resumeUrl: string;
  notice: string;
  noticePeriod: string;
  experience: string;
  summary: string;
  intro: string;
  workAuthorization: string;
  availability: string;
};

export type ApplySlashSettings = {
  profile: ProfileFields;
  isEnabled: boolean;
  disabledHosts: string[];
};

type ChromeStorageApi = {
  storage?: {
    local?: {
      get: (key: string, callback: (items: Record<string, unknown>) => void) => void;
      set: (items: Record<string, unknown>, callback?: () => void) => void;
    };
  };
  runtime?: {
    lastError?: { message?: string };
  };
};

export const STORAGE_KEY = "applyslash_settings";

export const DEFAULT_PROFILE: ProfileFields = {
  firstName: "",
  lastName: "",
  fullName: "",
  email: "",
  phone: "",
  location: "",
  linkedin: "",
  linkedinUrl: "",
  portfolio: "",
  portfolioUrl: "",
  github: "",
  resume: "",
  resumeUrl: "",
  notice: "",
  noticePeriod: "",
  experience: "",
  summary: "",
  intro: "",
  workAuthorization: "",
  availability: "",
};

export const DEFAULT_SETTINGS: ApplySlashSettings = {
  profile: DEFAULT_PROFILE,
  isEnabled: true,
  disabledHosts: [],
};

function getChromeApi() {
  return (globalThis as typeof globalThis & { chrome?: ChromeStorageApi }).chrome;
}

function normalizeSettings(value: unknown): ApplySlashSettings {
  if (!value || typeof value !== "object") return DEFAULT_SETTINGS;

  const maybeSettings = value as Partial<ApplySlashSettings>;
  const profile = maybeSettings.profile && typeof maybeSettings.profile === "object" ? maybeSettings.profile : {};

  return {
    profile: {
      ...DEFAULT_PROFILE,
      ...(profile as Partial<ProfileFields>),
    },
    isEnabled: typeof maybeSettings.isEnabled === "boolean" ? maybeSettings.isEnabled : true,
    disabledHosts: Array.isArray(maybeSettings.disabledHosts)
      ? maybeSettings.disabledHosts.filter((host): host is string => typeof host === "string")
      : [],
  };
}

export async function getSettings(): Promise<ApplySlashSettings> {
  const chromeApi = getChromeApi();

  if (chromeApi?.storage?.local) {
    return new Promise((resolve, reject) => {
      chromeApi.storage?.local?.get(STORAGE_KEY, (items) => {
        const error = chromeApi.runtime?.lastError;
        if (error?.message) {
          reject(new Error(error.message));
          return;
        }

        resolve(normalizeSettings(items[STORAGE_KEY]));
      });
    });
  }

  const stored = window.localStorage.getItem(STORAGE_KEY);
  return normalizeSettings(stored ? JSON.parse(stored) : null);
}

export async function saveSettings(settings: ApplySlashSettings): Promise<void> {
  const normalizedSettings = normalizeSettings(settings);
  const chromeApi = getChromeApi();

  if (chromeApi?.storage?.local) {
    return new Promise((resolve, reject) => {
      chromeApi.storage?.local?.set({ [STORAGE_KEY]: normalizedSettings }, () => {
        const error = chromeApi.runtime?.lastError;
        if (error?.message) {
          reject(new Error(error.message));
          return;
        }

        resolve();
      });
    });
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizedSettings));
}
