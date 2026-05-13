export type ChromeAIProvider = "LanguageModel" | "window.ai" | "Writer" | "Rewriter" | "Unavailable";

export type ChromeAIStatus = {
  available: boolean;
  provider: ChromeAIProvider;
  availability: string;
};

export type RewriteMode = "regenerate" | "shorter" | "human" | "confident";

type LanguageModelSession = {
  prompt: (input: string) => Promise<string>;
  destroy?: () => void;
};

type LanguageModelApi = {
  availability?: (options?: Record<string, unknown>) => Promise<string>;
  create?: (options?: Record<string, unknown>) => Promise<LanguageModelSession>;
};

type LegacyAiApi = {
  languageModel?: LanguageModelApi;
  assistant?: {
    capabilities?: () => Promise<{ available?: string }>;
    create?: (options?: Record<string, unknown>) => Promise<LanguageModelSession>;
  };
};

function getGlobalAI() {
  const root = globalThis as typeof globalThis & {
    LanguageModel?: LanguageModelApi;
    ai?: LegacyAiApi;
    Writer?: unknown;
    Rewriter?: unknown;
    Summarizer?: unknown;
    Translator?: unknown;
    chrome?: { aiOriginTrial?: unknown };
  };

  return root;
}

function normalizeAvailability(value: unknown) {
  return typeof value === "string" ? value : "unknown";
}

export async function getAIModel(): Promise<ChromeAIStatus> {
  const root = getGlobalAI();

  try {
    if (root.LanguageModel?.create) {
      const availability = root.LanguageModel.availability
        ? normalizeAvailability(await root.LanguageModel.availability())
        : "available";
      const available = availability !== "unavailable";
      console.log(available ? "[ApplySlash] Chrome AI available" : "[ApplySlash] No local AI support", {
        provider: "LanguageModel",
        availability,
      });
      return { available, provider: "LanguageModel", availability };
    }

    if (root.ai?.languageModel?.create) {
      const availability = root.ai.languageModel.availability
        ? normalizeAvailability(await root.ai.languageModel.availability())
        : "available";
      const available = availability !== "unavailable";
      console.log(available ? "[ApplySlash] Chrome AI available" : "[ApplySlash] No local AI support", {
        provider: "window.ai",
        availability,
      });
      return { available, provider: "window.ai", availability };
    }

    if (root.ai?.assistant?.create) {
      const availability = root.ai.assistant.capabilities
        ? normalizeAvailability((await root.ai.assistant.capabilities()).available)
        : "available";
      const available = availability !== "no";
      console.log(available ? "[ApplySlash] Chrome AI available" : "[ApplySlash] No local AI support", {
        provider: "window.ai",
        availability,
      });
      return { available, provider: "window.ai", availability };
    }
  } catch (error) {
    console.log("[ApplySlash] Falling back", error);
  }

  console.log("[ApplySlash] No local AI support");
  return { available: false, provider: "Unavailable", availability: "unavailable" };
}

export async function isChromeAIAvailable() {
  return (await getAIModel()).available;
}

async function createSession(systemPrompt?: string): Promise<LanguageModelSession> {
  const root = getGlobalAI();
  const options = systemPrompt
    ? {
        initialPrompts: [{ role: "system", content: systemPrompt }],
      }
    : undefined;

  if (root.LanguageModel?.create) return root.LanguageModel.create(options);
  if (root.ai?.languageModel?.create) return root.ai.languageModel.create(options);
  if (root.ai?.assistant?.create) return root.ai.assistant.create(options);

  throw new Error("Chrome built-in AI not available in this browser version.");
}

export async function generateAnswer(prompt: string): Promise<string> {
  const status = await getAIModel();
  if (!status.available) {
    throw new Error("Chrome built-in AI not available in this browser version.");
  }

  const session = await createSession(
    "You are ApplySlash, a local-first job application writing assistant. Write concise, natural, truthful answers. Do not invent credentials.",
  );

  try {
    return (await session.prompt(prompt)).trim();
  } finally {
    session.destroy?.();
  }
}

export async function rewriteAnswer(answer: string, mode: RewriteMode): Promise<string> {
  const instructionByMode: Record<RewriteMode, string> = {
    regenerate: "Rewrite this with fresh wording while keeping the same facts.",
    shorter: "Make this shorter and sharper.",
    human: "Make this sound warmer and more human, without sounding fake.",
    confident: "Make this sound more confident and direct, without exaggerating.",
  };

  return generateAnswer(`${instructionByMode[mode]}\n\nAnswer:\n${answer}`);
}
