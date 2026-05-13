type RuntimeMessage = {
  type: "APPLYSLASH_PING";
};

type RuntimeApi = {
  runtime?: {
    onMessage?: {
      addListener: (
        callback: (
          message: RuntimeMessage,
          sender: unknown,
          sendResponse: (response: { ok: true }) => void,
        ) => boolean | void,
      ) => void;
    };
  };
};

const chromeApi = (globalThis as typeof globalThis & { chrome?: RuntimeApi }).chrome;

chromeApi?.runtime?.onMessage?.addListener((message, _sender, sendResponse) => {
  if (message.type !== "APPLYSLASH_PING") return;

  sendResponse({ ok: true });
});
