const fields = ["engine", "apiKey", "model", "lang", "defaultTo"];
const defaults = { engine: "local", apiKey: "", model: "claude-opus-5-5", lang: "en-US", defaultTo: "" };

chrome.storage.local.get(defaults, (s) => {
  fields.forEach((f) => (document.getElementById(f).value = s[f]));
});

document.getElementById("save").addEventListener("click", () => {
  const values = {};
  fields.forEach((f) => (values[f] = document.getElementById(f).value.trim()));
  if (!values.lang) values.lang = "en-US";
  chrome.storage.local.set(values, () => {
    document.getElementById("saved").textContent = "Saved ✓";
    setTimeout(() => (document.getElementById("saved").textContent = ""), 2000);
  });
});
