const OB = globalThis.Oddsboom;
const $ = (sel) => document.querySelector(sel);
let settings = OB.DEFAULTS;

function save() {
  chrome.storage.sync.set(settings);
  render();
}

// What each fee setting does, shown under the picker.
const FEE_NOTES = {
  taker: "Odds after the fee for taking a listed price.",
  maker: "Odds after the fee when your resting order fills. Market orders still show the taker fee.",
  off: "Listed prices, no fees.",
};

function render() {
  $("#enabled").checked = settings.enabled;
  $("#main").classList.toggle("off", !settings.enabled);
  for (const input of document.querySelectorAll('[name="fees"]')) input.checked = input.value === settings.fees;
  for (const input of document.querySelectorAll("[data-format]")) input.checked = settings[input.dataset.format];
  for (const input of document.querySelectorAll("[data-site]")) input.checked = settings.sites[input.dataset.site] !== false;
  $("#pmTier").value = settings.pmTier;
  $("#pxTier").value = settings.pxTier;

  $("#feeNote").textContent = FEE_NOTES[settings.fees] || "";
  $("#tiers").classList.toggle("off", settings.fees === "off");

  // A 60¢ Kalshi contract as it would look on the page.
  const kalshi = OB.SITES[0];
  const odds = OB.formats(OB.allIn(kalshi, 0.6, settings, { makerFees: true }), settings);
  $("#preview").classList.toggle("empty", !odds);
  $("#previewOdds").textContent = odds;
  $("#previewNote").textContent = !odds
    ? "Pick a format to show odds."
    : settings.fees === "off"
      ? "Kalshi, no fee"
      : `Kalshi, after the ${settings.fees} fee`;
}

function build() {
  const sites = $("#sites");
  for (const site of OB.SITES) {
    const item = document.createElement("label");
    item.title = `Fees: ${site.feeNote}`;
    item.innerHTML = `<input type="checkbox" data-site="${site.id}" />`;
    item.append(` ${site.label}`);
    sites.append(item);
  }
  for (const [id, tier] of Object.entries(OB.PM_TIERS)) {
    $("#pmTier").append(new Option(`${tier.label} · ${+(tier.rate * 100).toFixed(2)}%`, id));
  }
  for (const [id, tier] of Object.entries(OB.PX_TIERS)) {
    $("#pxTier").append(new Option(`${tier.label} · ${+(2.5 * (1 - tier.back)).toFixed(3)}%`, id));
  }
}

document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "enabled") settings.enabled = t.checked;
  else if (t.name === "fees") settings.fees = t.value;
  else if (t.dataset.format) settings[t.dataset.format] = t.checked;
  else if (t.id === "pmTier") settings.pmTier = t.value;
  else if (t.id === "pxTier") settings.pxTier = t.value;
  else if (t.dataset.site) settings.sites = { ...settings.sites, [t.dataset.site]: t.checked };
  else return;
  save();
});

build();
chrome.storage.sync.get(null, (stored) => {
  settings = OB.withDefaults(stored);
  render();
  requestAnimationFrame(() => document.body.classList.add("ready"));
});
