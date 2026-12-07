import { initLockForm } from "./lock-form.js";

// Once unlocked, the background script tells the page to remove this window.
initLockForm(document.getElementById("lock-view"));
