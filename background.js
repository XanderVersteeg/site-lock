import { PASSWORD } from "./config.js";

const RELOCK_ALARM = "relock";

const DEFAULT_SETTINGS = {
  defaultHours: 1, // pre-filled unlock duration, also used when the field is left empty
  muteLockedTabs: true, // silence tabs while their site is locked
  lockOnClose: true, // lock when the last window closes, even if Brave keeps running
};

async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  return { ...DEFAULT_SETTINGS, ...settings };
}

// storage.session is held in memory only, so closing the browser forgets the unlock.
// The unlock is stored as an expiry time; past it, everything is locked again.
async function unlockedUntil() {
  const { unlockedUntil } = await chrome.storage.session.get("unlockedUntil");
  return typeof unlockedUntil === "number" && unlockedUntil > Date.now() ? unlockedUntil : null;
}

async function isUnlocked() {
  return (await unlockedUntil()) !== null;
}

// Accepts "1", "1.5", "1,5" or ",5" (hours). Empty means the fallback.
function parseHours(input, fallback = null) {
  const text = String(input ?? "").trim().replace(",", ".");
  if (!text) return fallback;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const hours = Number(text);
  return hours > 0 ? hours : null;
}

// A changed password is stored as a salted SHA-256 hash; until then, config.js applies.
async function hashPassword(password, salt) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function checkPassword(password) {
  const { passwordHash, passwordSalt } = await chrome.storage.local.get([
    "passwordHash",
    "passwordSalt",
  ]);
  if (!passwordHash) return password === PASSWORD;
  return (await hashPassword(String(password), passwordSalt)) === passwordHash;
}

async function getSites() {
  const { sites } = await chrome.storage.local.get("sites");
  return sites ?? [];
}

function stripHost(hostname) {
  return hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
}

// Accepts "youtube.com", "www.youtube.com" or a full URL and returns the bare domain.
function parseSite(input) {
  const text = String(input).trim();
  if (!text) return null;
  try {
    const url = new URL(text.includes("://") ? text : `https://${text}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = stripHost(url.hostname);
    return host.includes(".") || host === "localhost" ? host : null;
  } catch {
    return null;
  }
}

// A listed domain also covers all of its subdomains.
function matches(hostname, sites) {
  const host = stripHost(hostname);
  return sites.some((site) => host === site || host.endsWith(`.${site}`));
}

// Tell every open page to re-evaluate whether it should be locked.
async function refreshTabs() {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    chrome.tabs.sendMessage(tab.id, { type: "recheck" }).catch(() => {});
  }
}

// Mute locked tabs; only unmute tabs that this extension muted itself.
async function setMuted(tab, mute) {
  if (!tab) return;
  const info = tab.mutedInfo;
  if (mute && !info?.muted) {
    await chrome.tabs.update(tab.id, { muted: true }).catch(() => {});
  } else if (!mute && info?.muted && info.extensionId === chrome.runtime.id) {
    await chrome.tabs.update(tab.id, { muted: false }).catch(() => {});
  }
}

async function lockSession() {
  await chrome.storage.session.remove(["unlocked", "unlockedUntil"]);
  await chrome.alarms.clear(RELOCK_ALARM);
  await refreshTabs();
}

const handlers = {
  async check({ hostname }, sender) {
    const locked = !(await isUnlocked()) && matches(hostname, await getSites());
    const { muteLockedTabs } = await getSettings();
    await setMuted(sender.tab, locked && muteLockedTabs);
    return { locked };
  },

  // The default duration is needed by the unlock form, so it is shared even while locked.
  async getState() {
    const until = await unlockedUntil();
    const settings = await getSettings();
    return {
      unlocked: until !== null,
      until,
      defaultHours: settings.defaultHours,
      sites: until ? await getSites() : [],
      settings: until ? settings : null,
    };
  },

  async saveSettings({ settings: changes = {} }) {
    if (!(await isUnlocked())) return { ok: false, error: "Unlock first." };
    const settings = await getSettings();
    if ("defaultHours" in changes) {
      const hours = parseHours(changes.defaultHours);
      if (hours === null) {
        return { ok: false, field: "defaultHours", error: "Enter the hours as a number, e.g. 1 or 1,5." };
      }
      settings.defaultHours = hours;
    }
    for (const key of ["muteLockedTabs", "lockOnClose"]) {
      if (key in changes) settings[key] = Boolean(changes[key]);
    }
    await chrome.storage.local.set({ settings });
    if ("muteLockedTabs" in changes) await refreshTabs(); // re-apply muting to open tabs
    return { ok: true, settings };
  },

  async unlock({ password, hours: input }) {
    if (!(await checkPassword(password))) return { ok: false, error: "Wrong password, try again." };
    const hours = parseHours(input, (await getSettings()).defaultHours);
    if (hours === null) {
      return { ok: false, field: "hours", error: "Enter the hours as a number, e.g. 1 or 1,5." };
    }
    const until = Date.now() + hours * 60 * 60 * 1000;
    await chrome.storage.session.set({ unlockedUntil: until });
    await chrome.alarms.create(RELOCK_ALARM, { when: until });
    await refreshTabs();
    return { ok: true, until };
  },

  async lock() {
    await lockSession();
    return { ok: true };
  },

  async changePassword({ current, next, confirm }) {
    if (!(await isUnlocked())) return { ok: false, error: "Unlock first." };
    if (!(await checkPassword(current))) {
      return { ok: false, field: "current", error: "Current password is wrong." };
    }
    const password = String(next ?? "");
    if (password.length < 1) {
      return { ok: false, field: "next", error: "Enter a new password." };
    }
    if (password !== confirm) {
      return { ok: false, field: "confirm", error: "The new passwords don't match." };
    }
    const salt = crypto.randomUUID();
    await chrome.storage.local.set({
      passwordSalt: salt,
      passwordHash: await hashPassword(password, salt),
    });
    return { ok: true };
  },

  async addSite({ input }) {
    if (!(await isUnlocked())) return { ok: false, error: "Unlock first." };
    const site = parseSite(input);
    if (!site) return { ok: false, error: "That doesn't look like a website." };
    const sites = await getSites();
    if (sites.includes(site)) return { ok: false, error: `${site} is already locked.` };
    await chrome.storage.local.set({ sites: [...sites, site].sort() });
    await refreshTabs();
    return { ok: true, site };
  },

  async removeSite({ site }) {
    if (!(await isUnlocked())) return { ok: false, error: "Unlock first." };
    const sites = await getSites();
    await chrome.storage.local.set({ sites: sites.filter((s) => s !== site) });
    await refreshTabs();
    return { ok: true };
  },
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handler = handlers[message?.type];
  if (!handler) return false;
  handler(message, sender).then(sendResponse, (error) => {
    console.error(error);
    sendResponse({ ok: false, error: `Site Lock error: ${error?.message ?? error}` });
  });
  return true; // keep the channel open for the async response
});

// If Brave keeps running in the background after the last window closes,
// the session storage would survive, so lock explicitly in that case too.
chrome.windows.onRemoved.addListener(async () => {
  const windows = await chrome.windows.getAll();
  if (windows.length === 0 && (await getSettings()).lockOnClose) await lockSession();
});

chrome.runtime.onStartup.addListener(lockSession);

// Re-lock automatically once the chosen duration is over.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === RELOCK_ALARM) lockSession();
});

// Cover tabs that were already open when the extension was installed or reloaded.
chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
  for (const tab of tabs) {
    chrome.scripting
      .executeScript({ target: { tabId: tab.id }, files: ["content.js"] })
      .catch(() => {}); // some pages (e.g. the web store) refuse injection
  }
});
