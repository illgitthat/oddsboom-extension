// Checks GitHub for a newer release twice a day and badges the toolbar icon.
// It never installs anything: the popup shows what changed and links to the download.
importScripts("check.js");

const { check, compareVersions } = globalThis.OddsboomUpdate;
const ALARM = "update-check";
const EVERY_MINUTES = 12 * 60;

function badge(update) {
  const newer = update && update.latest && compareVersions(update.latest, update.current) > 0;
  chrome.action.setBadgeText({ text: newer ? "NEW" : "" });
  if (newer) chrome.action.setBadgeBackgroundColor({ color: "#16a34a" });
  chrome.action.setTitle({ title: newer ? `Oddsboom: v${update.latest} is available` : "Oddsboom" });
}

async function run() {
  const current = chrome.runtime.getManifest().version;
  try {
    const update = await check(current);
    await chrome.storage.local.set({ update });
    badge(update);
    return update;
  } catch (e) {
    // Offline or rate-limited: keep the last result, but drop it if this build has caught up.
    const { update } = await chrome.storage.local.get("update");
    const stale = update && update.current !== current ? null : update;
    badge(stale);
    return stale;
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: EVERY_MINUTES });
  run();
});
chrome.runtime.onStartup.addListener(run);
chrome.alarms.onAlarm.addListener((alarm) => alarm.name === ALARM && run());

// The popup asks for a fresh check when the stored one is old.
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg !== "check-update") return;
  run().then(reply);
  return true;
});
