(() => {
  "use strict";

  const citation = document.getElementById("citation-text");
  const button = document.getElementById("copy-citation");
  const box = citation?.closest(".citation-box");
  if (!citation || !button || !box) return;

  const placeholder = "Oops, working on it :)";
  const defaultLabel = button.textContent;
  let resetTimer = 0;

  function citationValue() {
    return citation.textContent.trim();
  }

  function sync() {
    const value = citationValue();
    const ready = Boolean(value) && value !== placeholder;
    box.classList.toggle("is-placeholder", !ready);
    button.disabled = !ready;
  }

  sync();

  function legacyCopy(value) {
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "-9999px";
    document.body.append(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (error) {
      copied = false;
    }
    area.remove();
    return copied;
  }

  button.addEventListener("click", async () => {
    const value = citationValue();
    if (!value) return;
    let copied = false;
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
    } catch (error) {
      copied = legacyCopy(value);
    }
    if (!copied) return;
    clearTimeout(resetTimer);
    button.textContent = "Copied!";
    resetTimer = setTimeout(() => {
      button.textContent = defaultLabel;
    }, 1600);
  });
})();
