// Shows hours the way they are typed locally, e.g. "1,5" in Dutch.
export function formatHours(hours) {
  return Number(hours).toLocaleString(undefined, { maximumFractionDigits: 2, useGrouping: false });
}

// Password + duration form shared by the toolbar popup and the in-page unlock window.
// The duration is pre-filled with the default from the settings, so ignoring it
// still re-locks after that time. Returns a function that reloads that default.
export function initLockForm(form, onUnlocked = () => {}) {
  const input = form.querySelector('input[type="password"]');
  const hours = form.querySelector('input[name="hours"]');
  const error = form.querySelector(".error");

  async function loadDefaultHours() {
    const state = await chrome.runtime.sendMessage({ type: "getState" });
    if (state?.defaultHours) hours.value = formatHours(state.defaultHours);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const result = await chrome.runtime.sendMessage({
      type: "unlock",
      password: input.value,
      hours: hours.value,
    });
    if (result?.ok) {
      input.value = "";
      error.textContent = "";
      await loadDefaultHours();
      onUnlocked();
      return;
    }
    error.textContent = result?.error ?? "Something went wrong.";
    (result?.field === "hours" ? hours : input).select();
    form.classList.remove("shake");
    void form.offsetWidth; // restart the animation
    form.classList.add("shake");
  });

  for (const field of [input, hours]) {
    field.addEventListener("input", () => (error.textContent = ""));
  }
  window.addEventListener("focus", () => {
    if (document.activeElement !== hours) input.focus();
  });
  input.focus();
  loadDefaultHours();
  return loadDefaultHours;
}
