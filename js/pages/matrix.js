import { getPersonnel, sortByRank, ref, moduleState, moduleByCode, levelLabel } from "../store.js?v=105";
import { hasRole } from "../auth.js?v=105";
import { esc, avatarContent, applyBranding } from "../utils.js?v=105";
import { navigate } from "../router.js?v=105";
import { openModuleDetail } from "./profile.js?v=105";

let filterLevel = "";
let filterModule = "";

function buildGroups() {
  // Sorrend: 0. szint, majd a szinten kívüli szakirányok külön-külön
  // oszlopcsoportként, aztán I–V. Ez adja a fejléc-csoportosítást.
  const groups = [];
  groups.push({ id: "0", label: levelLabel("0"), codes: ref.LEVEL_MODULE_ORDER["0"] });
  ref.LEVEL_MODULE_ORDER.SPEC.forEach((code) => {
    const def = moduleByCode(code);
    groups.push({ id: code, label: `${code} – ${def.name}`, codes: [code] });
  });
  ["I", "II", "III", "IV", "V"].forEach((lvl) => {
    groups.push({ id: lvl, label: levelLabel(lvl), codes: ref.LEVEL_MODULE_ORDER[lvl] });
  });
  return groups;
}

export function renderMatrix(container) {
  const canEdit = hasRole("TRAINING");
  const personnel = sortByRank(getPersonnel());
  const allGroups = buildGroups();
  const allModules = [...new Map(allGroups.flatMap((g) => g.codes).map((c) => [c, moduleByCode(c)])).keys()];

  container.innerHTML = `
    <div class="page-banner page-banner-ops">
      <div class="page-banner-body">
        <div class="eyebrow">ÁLLOMÁNY & KÉPZÉS</div>
        <h2>Kiképzési áttekintés</h2>
        <p>Minden személy × minden modul — színkódolt állapot egy pillantásra.</p>
      </div>
    </div>
    <div class="filters">
      <select id="mx-level"><option value="">Minden szint</option>${ref.LEVELS.map((l) => `<option value="${l.id}">${esc(l.label)}</option>`).join("")}${ref.LEVEL_MODULE_ORDER.SPEC.map((c) => `<option value="${c}">${esc(moduleByCode(c).name)}</option>`).join("")}</select>
      <select id="mx-module"><option value="">Minden modul</option>${allModules.map((c) => `<option value="${c}">${c} — ${esc(moduleByCode(c).name)}</option>`).join("")}</select>
    </div>
    <div class="matrix-wrap">
      <table class="matrix-table" id="matrix-table"></table>
    </div>
    <div class="small text-low mt-2">✓ = teljesítve · ✗ = sikertelen / nincs teljesítve · ⏳ = elmélet kész, gyakorlatra vár · E: = elméleti eredmény · ×N = próbálkozások száma. Kattints egy cellára a részletekért.</div>
  `;

  applyBranding(container.querySelector(".page-banner-ops"), "hero-training-single");
  document.getElementById("mx-level").value = filterLevel;
  document.getElementById("mx-module").value = filterModule;
  document.getElementById("mx-level").addEventListener("change", (e) => { filterLevel = e.target.value; draw(); });
  document.getElementById("mx-module").addEventListener("change", (e) => { filterModule = e.target.value; draw(); });

  const GROUP_ACCENTS = ["#c6a664", "#5fb8c9", "#9b7fd4", "#4e9e6f", "#d9a53a", "#d1554a", "#7fa6d4", "#c98fd1"];

  function draw() {
    let groups = allGroups;
    if (filterLevel) groups = groups.filter((g) => g.id === filterLevel);
    if (filterModule) groups = groups
      .map((g) => ({ ...g, codes: g.codes.filter((c) => c === filterModule) }))
      .filter((g) => g.codes.length);

    const seen = new Set();
    groups = groups.map((g, i) => ({
      ...g,
      accent: GROUP_ACCENTS[i % GROUP_ACCENTS.length],
      codes: g.codes.filter((c) => (seen.has(c) ? false : (seen.add(c), true))),
    })).filter((g) => g.codes.length);

    const sep = (color) => `border-right: 2px solid ${color}; box-shadow: inset -6px 0 12px -6px ${color};`;

    const table = document.getElementById("matrix-table");
    table.innerHTML = `
      <thead>
        <tr>
          <th class="sticky-col" rowspan="2">Ügynök</th>
          ${groups.map((g) => `<th colspan="${g.codes.length}" class="mx-group-head" style="${sep(g.accent)} color:${g.accent}; text-shadow:0 0 10px ${g.accent}66;">${esc(g.label)}</th>`).join("")}
        </tr>
        <tr>
          ${groups.flatMap((g) => g.codes.map((c, i) => `<th title="${esc(moduleByCode(c).name)}" style="${i === g.codes.length - 1 ? sep(g.accent) : ""}">${esc(c)}</th>`)).join("")}
        </tr>
      </thead>
      <tbody>
        ${personnel.map((p) => `
          <tr>
            <td class="sticky-col row-link" data-nav="/personnel/${esc(p.usssId)}">
              <div class="person-cell">
                <div class="avatar">${avatarContent(p.photo, p.name)}</div>
                <div><div class="person-name">${esc(p.name)}</div><div class="person-sub">${esc(p.usssId)}</div></div>
              </div>
            </td>
            ${groups.flatMap((g) => g.codes.map((c, i) => cellHtml(p, c, i === g.codes.length - 1 ? g.accent : null))).join("")}
          </tr>`).join("")}
      </tbody>
    `;

    table.querySelectorAll("[data-nav]").forEach((n) => n.addEventListener("click", () => navigate(n.getAttribute("data-nav"))));
    table.querySelectorAll("[data-cell]").forEach((c) =>
      c.addEventListener("click", () => {
        const [usssId, code] = c.getAttribute("data-cell").split("::");
        const person = personnel.find((x) => x.usssId === usssId);
        openModuleDetail(person, code, canEdit, () => renderMatrix(container));
      })
    );
  }

  function cellHtml(person, code, sepColor) {
    const sepStyle = sepColor ? `border-right: 2px solid ${sepColor}; box-shadow: inset -6px 0 12px -6px ${sepColor};` : "";
    const st = moduleState(person, code);
    const rec = (person.modules && person.modules[code]) || null;
    if (!rec || (rec.theory === null || rec.theory === undefined) && !rec.practical) {
      return `<td class="matrix-cell mc-empty" data-cell="${esc(person.usssId)}::${esc(code)}" style="${sepStyle}"><span class="matrix-empty">—</span></td>`;
    }
    const pct = st.theory !== null && st.theory !== undefined ? `E: ${st.theory}%` : "—";
    const attempts = Math.max((rec.history || []).length, rec.attempts || 0);
    const icon = st.color === "green" ? "✓" : st.color === "yellow" ? "⏳" : "✗";
    return `<td class="matrix-cell mc-${st.color}" data-cell="${esc(person.usssId)}::${esc(code)}" title="Elméleti eredmény" style="${sepStyle}">
      <span class="mc-icon">${icon}</span>
      <span class="mc-pct">${pct}</span>
      ${attempts > 1 ? `<span class="mc-attempts">×${attempts}</span>` : ""}
    </td>`;
  }

  draw();
}
