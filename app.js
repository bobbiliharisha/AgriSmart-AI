/* ── pH live indicator ────────────────────────────────────────────────────── */
const phInput     = document.getElementById("soil_ph");
const phIndicator = document.getElementById("phIndicator");

function updatePhIndicator(val) {
  const v = parseFloat(val);
  if (isNaN(v)) {
    phIndicator.textContent = "—";
    phIndicator.className = "ph-indicator";
    return;
  }
  if (v < 6.0) {
    phIndicator.textContent = "Acidic";
    phIndicator.className = "ph-indicator ph-acid";
  } else if (v <= 7.5) {
    phIndicator.textContent = "Neutral";
    phIndicator.className = "ph-indicator ph-neutral";
  } else {
    phIndicator.textContent = "Alkaline";
    phIndicator.className = "ph-indicator ph-alk";
  }
}

phInput.addEventListener("input", () => updatePhIndicator(phInput.value));

/* ── Helpers ──────────────────────────────────────────────────────────────── */
function setLoading(loading) {
  const btn     = document.getElementById("submitBtn");
  const btnText = btn.querySelector(".btn-text");
  const spinner = document.getElementById("spinner");

  btn.disabled = loading;
  btnText.hidden = loading;
  spinner.hidden = !loading;
}

function showError(msg) {
  document.getElementById("resultEmpty").hidden   = true;
  document.getElementById("resultContent").hidden = true;
  document.getElementById("errorBox").hidden      = false;
  document.getElementById("resultContent").hidden = true;
  document.getElementById("errorMsg").textContent = msg;
}

function hideError() {
  document.getElementById("errorBox").hidden = true;
}

/**
 * Minimal markdown renderer:
 *  **bold**, # / ## headings mapped to <h3>, bullet lists, line breaks.
 */
function renderMarkdown(text) {
  const lines = text.split("\n");
  let html = "";
  let inList = false;

  for (let raw of lines) {
    let line = raw
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    // Bold  **text**
    line = line.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    // Italic *text*
    line = line.replace(/\*(.+?)\*/g, "<em>$1</em>");

    // Headings  # ## ###
    if (/^#{1,3}\s/.test(line)) {
      if (inList) { html += "</ul>"; inList = false; }
      html += `<h3>${line.replace(/^#{1,3}\s/, "")}</h3>`;
      continue;
    }

    // Numbered section headers like "1. **Title**"
    if (/^\d+\.\s+<strong>/.test(line)) {
      if (inList) { html += "</ul>"; inList = false; }
      html += `<h3>${line.replace(/^\d+\.\s+/, "")}</h3>`;
      continue;
    }

    // Bullet lists
    if (/^[-*]\s/.test(line)) {
      if (!inList) { html += "<ul>"; inList = true; }
      html += `<li>${line.replace(/^[-*]\s/, "")}</li>`;
      continue;
    }

    // Close list if needed
    if (inList) { html += "</ul>"; inList = false; }

    // Blank lines → paragraph break
    if (line.trim() === "") {
      html += "<br/>";
    } else {
      html += `<p>${line}</p>`;
    }
  }

  if (inList) html += "</ul>";
  return html;
}

/* ── Form submit ─────────────────────────────────────────────────────────── */
document.getElementById("advisorForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  hideError();

  const form = e.target;

  // HTML5 validity
  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }

  const payload = {
    crop:          form.crop.value.trim(),
    season:        form.season.value,
    soil_type:     form.soil_type.value,
    soil_ph:       form.soil_ph.value,
    field_size:    form.field_size.value,
    irrigation:    form.irrigation.value,
    previous_crop: form.previous_crop.value.trim(),
    issues:        form.issues.value.trim(),
  };

  setLoading(true);
  document.getElementById("resultContent").hidden = true;
  document.getElementById("resultEmpty").hidden   = true;

  try {
    const res  = await fetch("/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const json = await res.json();

    if (!res.ok || json.error) {
      showError(json.error || "An unexpected error occurred.");
      return;
    }

    // ── Build meta bar ─────────────────────────────────────────────────────
    const metaItems = [
      { key: "Crop",       val: payload.crop },
      { key: "Soil",       val: payload.soil_type },
      { key: "pH",         val: payload.soil_ph },
      { key: "Season",     val: payload.season },
      { key: "Field",      val: `${payload.field_size} acres` },
      { key: "Irrigation", val: payload.irrigation },
    ];

    document.getElementById("resultMeta").innerHTML = metaItems
      .map(m => `<span class="meta-item"><span class="meta-key">${m.key}:</span> ${m.val}</span>`)
      .join("");

    // ── Render recommendation ──────────────────────────────────────────────
    document.getElementById("resultBody").innerHTML = renderMarkdown(json.recommendation);

    document.getElementById("resultContent").hidden = false;
    document.getElementById("resultContent").scrollIntoView({ behavior: "smooth", block: "start" });

  } catch (err) {
    showError("Network error – could not reach the server. Please try again.");
  } finally {
    setLoading(false);
  }
});

/* ── Copy button ─────────────────────────────────────────────────────────── */
document.getElementById("copyBtn").addEventListener("click", () => {
  const bodyEl = document.getElementById("resultBody");
  navigator.clipboard.writeText(bodyEl.innerText).then(() => {
    const btn = document.getElementById("copyBtn");
    btn.textContent = "✅ Copied!";
    setTimeout(() => { btn.textContent = "📋 Copy"; }, 2000);
  });
});
