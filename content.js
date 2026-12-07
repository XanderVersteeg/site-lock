(() => {
  const HOST_ID = "site-lock-overlay-host";

  // Remove leftovers from a previous copy of this script (after an extension reload).
  document.getElementById(HOST_ID)?.remove();
  document.querySelectorAll("style[data-site-lock]").forEach((el) => el.remove());

  const guard = document.createElement("style");
  guard.dataset.siteLock = "";
  let host = null;
  let locked = false;
  let latestCheck = 0;

  // Keep the page invisible until we know whether it is locked.
  guard.textContent = "html > body { opacity: 0 !important; }";
  document.documentElement.append(guard);

  function buildOverlay() {
    const el = document.createElement("div");
    el.id = HOST_ID;
    el.style.cssText =
      "all: initial; position: fixed; inset: 0; z-index: 2147483647; display: block;";
    const root = el.attachShadow({ mode: "closed" });
    root.innerHTML = `
      <style>
        .backdrop {
          position: absolute; inset: 0;
          display: flex; align-items: center; justify-content: center;
          background: radial-gradient(circle at 80% 0%, #2a2350 0%, #0e0f17 60%);
          color: #8d90a8; font: 14px/1.5 "Segoe UI", system-ui, sans-serif;
          text-align: center; padding: 24px;
        }
        h1 { margin: 0 0 6px; color: #eef0fa; font-size: 22px; font-weight: 600; }
        p { margin: 0; }
        iframe {
          position: absolute; top: 12px; right: 12px;
          width: 340px; height: 410px; max-width: calc(100% - 24px);
          border: 1px solid #34364d; border-radius: 14px;
          box-shadow: 0 18px 50px rgba(0, 0, 0, .55);
          background: #14151f; color-scheme: dark;
        }
        @media (max-width: 900px) { .message { display: none; } }
      </style>
      <div class="backdrop">
        <div class="message">
          <h1>This site is locked</h1>
          <p>Enter your password in the Site Lock window to continue.</p>
        </div>
      </div>
    `;
    const frame = document.createElement("iframe");
    frame.title = "Site Lock";
    frame.src = chrome.runtime.getURL("unlock.html");
    frame.addEventListener("load", () => frame.focus());
    root.append(frame);
    return el;
  }

  const observer = new MutationObserver(() => {
    if (!chrome.runtime?.id) return observer.disconnect();
    if (!locked) return;
    if (!guard.isConnected) document.documentElement.append(guard);
    if (!host.isConnected) document.documentElement.append(host);
  });

  function lock() {
    locked = true;
    guard.textContent = "html > body { display: none !important; }";
    if (!guard.isConnected) document.documentElement.append(guard);
    host ??= buildOverlay();
    if (!host.isConnected) document.documentElement.append(host);
    observer.observe(document.documentElement, { childList: true });
    document.querySelectorAll("video, audio").forEach((media) => media.pause());
  }

  function unlock() {
    locked = false;
    observer.disconnect();
    guard.remove();
    host?.remove();
    host = null;
  }

  async function check() {
    const id = ++latestCheck;
    let result;
    try {
      result = await chrome.runtime.sendMessage({ type: "check", hostname: location.hostname });
    } catch (error) {
      console.warn("Site Lock check failed", error);
    }
    if (id !== latestCheck) return; // a newer check supersedes this one
    if (result?.locked) lock();
    else unlock();
  }

  // Stop the hidden page from playing media or reacting to keyboard shortcuts.
  document.addEventListener(
    "play",
    (event) => {
      if (locked) event.target.pause?.();
    },
    true,
  );
  for (const type of ["keydown", "keypress", "keyup"]) {
    window.addEventListener(
      type,
      (event) => {
        if (locked) event.stopImmediatePropagation();
      },
      true,
    );
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "recheck") check();
  });

  // Pages restored by back/forward navigation may have missed a lock.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) check();
  });

  check();
})();
