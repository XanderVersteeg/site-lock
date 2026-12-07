import { formatHours, initLockForm } from "./lock-form.js";

const $ = (id) => document.getElementById(id);
const send = (message) => chrome.runtime.sendMessage(message);

async function currentSite() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url?.startsWith("http")) return null;
  return new URL(tab.url).hostname.replace(/^www\./, "");
}

function siteRow(site) {
  const item = document.createElement("li");
  const name = document.createElement("span");
  name.textContent = site;
  name.title = site;
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "remove";
  remove.textContent = "✕";
  remove.setAttribute("aria-label", `Remove ${site}`);
  remove.title = "Remove";
  remove.addEventListener("click", async () => {
    await send({ type: "removeSite", site });
    await render();
  });
  item.append(name, remove);
  return item;
}

async function render() {
  const { unlocked, until, sites, settings } = await send({ type: "getState" });
  $("lock-view").hidden = unlocked;
  $("main-view").hidden = !unlocked;
  if (!unlocked) {
    if (!$("settings-panel").hidden) showSettings(false);
    $("lock-view").querySelector("input").focus();
    return;
  }
  if ($("settings-panel").hidden) fillSettings(settings);

  const time = new Date(until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  $("status").textContent = `Unlocked until ${time}`;

  $("site-list").replaceChildren(...sites.map(siteRow));
  $("count").textContent = sites.length;
  $("empty").hidden = sites.length > 0;

  const current = await currentSite();
  const covered = current && sites.some((s) => current === s || current.endsWith(`.${s}`));
  $("add-current").hidden = !current || covered;
  $("add-current").textContent = current ? `+ Lock current site (${current})` : "";
  $("add-current").dataset.site = current ?? "";
}

async function addSite(input) {
  const result = await send({ type: "addSite", input });
  $("add-error").textContent = result?.ok ? "" : (result?.error ?? "Something went wrong.");
  if (result?.ok) $("site-input").value = "";
  await render();
}

$("add-form").addEventListener("submit", (event) => {
  event.preventDefault();
  addSite($("site-input").value);
});
$("add-current").addEventListener("click", (event) => addSite(event.currentTarget.dataset.site));
$("site-input").addEventListener("input", () => ($("add-error").textContent = ""));
$("lock-now").addEventListener("click", async () => {
  await send({ type: "lock" });
  await render();
});

function setPasswordFormOpen(open) {
  const form = $("password-form");
  form.hidden = !open;
  $("toggle-password").setAttribute("aria-expanded", String(open));
  $("password-message").textContent = "";
  form.reset();
  if (open) form.elements.current.focus();
}

$("toggle-password").addEventListener("click", () =>
  setPasswordFormOpen($("password-form").hidden),
);
$("password-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const { current, next, confirm } = form.elements;
  const result = await send({
    type: "changePassword",
    current: current.value,
    next: next.value,
    confirm: confirm.value,
  });
  const message = $("password-message");
  message.textContent = "";
  if (result?.ok) {
    setPasswordFormOpen(false);
    showMessage(message, "Password changed.", true);
    return;
  }
  showMessage(message, result?.error ?? NO_RESPONSE);
  (form.elements[result?.field] ?? current).select();
});
$("password-form").addEventListener("input", () => ($("password-message").textContent = ""));

// Settings
const NO_RESPONSE = "Site Lock didn't respond. Click reload on brave://extensions and try again.";
const toggles = [$("mute-locked"), $("lock-on-close")];

function showMessage(element, text, success = false) {
  element.textContent = text;
  element.classList.toggle("success", success);
}

function fillSettings(settings) {
  if (!settings) return;
  $("default-hours").value = formatHours(settings.defaultHours);
  for (const toggle of toggles) toggle.checked = settings[toggle.name];
}

function showSettings(open) {
  $("sites-panel").hidden = open;
  $("settings-panel").hidden = !open;
  $("open-settings").setAttribute("aria-pressed", String(open));
  for (const id of ["duration-message", "toggle-message", "password-message"]) {
    $(id).textContent = "";
  }
  if (open) {
    $("default-hours").focus();
  } else {
    setPasswordFormOpen(false);
    $("site-input").focus();
  }
}

async function saveSettings(changes) {
  const result = await send({ type: "saveSettings", settings: changes });
  if (result?.ok) fillSettings(result.settings);
  return result;
}

$("open-settings").addEventListener("click", () => showSettings($("settings-panel").hidden));
$("close-settings").addEventListener("click", () => showSettings(false));

$("duration-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const result = await saveSettings({ defaultHours: $("default-hours").value });
  showMessage(
    $("duration-message"),
    result?.ok ? "Saved." : (result?.error ?? NO_RESPONSE),
    Boolean(result?.ok),
  );
  if (result?.ok) await reloadLockFormDefault();
  else $("default-hours").select();
});
$("default-hours").addEventListener("input", () => ($("duration-message").textContent = ""));

for (const toggle of toggles) {
  toggle.addEventListener("change", async () => {
    const result = await saveSettings({ [toggle.name]: toggle.checked });
    if (result?.ok) {
      showMessage($("toggle-message"), "Saved.", true);
    } else {
      toggle.checked = !toggle.checked; // keep the switch showing what is actually stored
      showMessage($("toggle-message"), result?.error ?? NO_RESPONSE);
    }
  });
}

const reloadLockFormDefault = initLockForm($("lock-view"), async () => {
  await render();
  $("site-input").focus();
});

await render();
if (!$("main-view").hidden) $("site-input").focus();
