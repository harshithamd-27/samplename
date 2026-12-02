(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const token = sessionStorage.getItem("vsf_token");
  let allRecords = [];
  let userEmail = "";

  function escapeHtml(value) {
    return String(value == null || value === "" ? "—" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function field(data, ...keys) {
    for (const key of keys) {
      if (data && data[key] !== undefined && data[key] !== null && data[key] !== "") return data[key];
    }
    return "";
  }

  function normalise(record) {
    const data = record.data || record.child_data || {};
    return {
      id: record.id || record.assessment_id,
      name: field(data, "name", "child_name"),
      age: field(data, "age"),
      gender: field(data, "gender"),
      dob: field(data, "dob", "date_of_birth"),
      assessed: field(data, "assessed", "assessment_date", "date_of_assessment"),
      informant: field(data, "informant", "informant_relationship"),
      handedness: field(data, "handedness"),
      bowelBladder: field(data, "bowelBladder", "bowel_control", "bladder_control"),
      createdAt: record.created_at || "",
      updatedAt: record.updated_at || "",
      raw: data
    };
  }

  async function api(path, options = {}) {
    const headers = Object.assign({ "Content-Type": "application/json", "Authorization": "Bearer " + token }, options.headers || {});
    const response = await fetch(path, Object.assign({}, options, { headers }));
    let result = {};
    try { result = await response.json(); } catch (_error) { /* ignore invalid response */ }
    if (!response.ok) {
      const error = new Error(result.error || `Request failed (${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return result;
  }

  async function signOut() {
    if (token) {
      try {
        await fetch("/api/logout", { method: "POST", headers: { Authorization: "Bearer " + token } });
      } catch (_error) { /* clear the local browser session even if offline */ }
    }
    sessionStorage.removeItem("vsf_token");
    sessionStorage.removeItem("vsf_user_email");
    sessionStorage.removeItem("vsf_last_saved_child_id");
    window.location.replace("/");
  }

  function setAlert(message) {
    const alert = $("dashboardError");
    alert.textContent = message || "";
    alert.hidden = !message;
  }

  function drawBarChart(canvasId, labels, values) {
    const canvas = $(canvasId);
    const empty = $(canvasId === "ageChart" ? "ageChartEmpty" : "activityChartEmpty");
    const hasData = values.some((value) => value > 0);
    canvas.hidden = !hasData;
    empty.hidden = hasData;
    if (!hasData) return;

    const width = Math.max(320, canvas.clientWidth || 600);
    const height = canvasId === "ageChart" ? 220 : 210;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    canvas.style.height = height + "px";
    const ctx = canvas.getContext("2d");
    ctx.scale(ratio, ratio);
    ctx.clearRect(0, 0, width, height);
    const left = 34, right = 12, top = 14, bottom = 38;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const maxValue = Math.max(1, ...values);
    const tickStep = Math.max(1, Math.ceil(maxValue / 4));
    ctx.font = "10px Manrope, sans-serif";
    ctx.textAlign = "right";
    for (let tick = 0; tick <= maxValue; tick += tickStep) {
      const y = top + plotHeight - (tick / maxValue) * plotHeight;
      ctx.strokeStyle = "#edf1f7";
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(width - right, y); ctx.stroke();
      ctx.fillStyle = "#8a95a9"; ctx.fillText(String(tick), left - 8, y + 3);
    }
    const slot = plotWidth / labels.length;
    const barWidth = Math.min(48, slot * 0.56);
    values.forEach((value, index) => {
      const barHeight = (value / maxValue) * plotHeight;
      const x = left + slot * index + (slot - barWidth) / 2;
      const y = top + plotHeight - barHeight;
      const gradient = ctx.createLinearGradient(0, y, 0, top + plotHeight);
      gradient.addColorStop(0, "#315ca8");
      gradient.addColorStop(1, "#14a39a");
      ctx.fillStyle = gradient;
      const radius = Math.min(7, barWidth / 2);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.arcTo(x + barWidth, y, x + barWidth, y + radius, radius);
      ctx.lineTo(x + barWidth, top + plotHeight);
      ctx.lineTo(x, top + plotHeight);
      ctx.lineTo(x, y + radius);
      ctx.arcTo(x, y, x + radius, y, radius);
      ctx.fill();
      ctx.fillStyle = "#66738c";
      ctx.textAlign = "center";
      ctx.fillText(labels[index], x + barWidth / 2, height - 13);
      if (value > 0) {
        ctx.fillStyle = "#263657";
        ctx.font = "700 10px Manrope, sans-serif";
        ctx.fillText(String(value), x + barWidth / 2, Math.max(10, y - 6));
        ctx.font = "10px Manrope, sans-serif";
      }
    });
  }

  function drawActivityChart(records) {
    const now = new Date();
    const months = [];
    for (let index = 5; index >= 0; index -= 1) {
      const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
      months.push({ key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`, label: date.toLocaleString(undefined, { month: "short" }) });
    }
    const counts = months.map((month) => records.filter((record) => String(record.assessed || record.createdAt).slice(0, 7) === month.key).length);
    drawBarChart("activityChart", months.map((month) => month.label), counts);
  }

  function renderStats(records) {
    const males = records.filter((record) => String(record.gender).toLowerCase() === "male").length;
    const females = records.filter((record) => String(record.gender).toLowerCase() === "female").length;
    const others = records.length - males - females;
    const ages = records.map((record) => Number(record.age)).filter((age) => Number.isFinite(age) && age >= 0);
    const average = ages.length ? (ages.reduce((sum, age) => sum + age, 0) / ages.length).toFixed(1) : "—";
    $("totalStudents").textContent = records.length;
    $("maleStudents").textContent = males;
    $("femaleStudents").textContent = females;
    $("averageAge").textContent = average === "—" ? average : average + " yrs";
    $("maleLegend").textContent = males;
    $("femaleLegend").textContent = females;
    $("otherLegend").textContent = others;
    $("genderTotal").textContent = records.length;
    const total = Math.max(1, records.length);
    const maleEnd = males / total * 100;
    const femaleEnd = (males + females) / total * 100;
    $("genderDonut").style.background = records.length
      ? `conic-gradient(#315ca8 0% ${maleEnd}%, #14a39a ${maleEnd}% ${femaleEnd}%, #dbe2ee ${femaleEnd}% 100%)`
      : "conic-gradient(#dbe2ee 0% 100%)";

    const groups = [0, 0, 0, 0, 0];
    ages.forEach((age) => {
      if (age <= 3) groups[0] += 1;
      else if (age <= 6) groups[1] += 1;
      else if (age <= 10) groups[2] += 1;
      else if (age <= 15) groups[3] += 1;
      else groups[4] += 1;
    });
    drawBarChart("ageChart", ["0–3", "4–6", "7–10", "11–15", "16–25"], groups);
    drawActivityChart(records);
  }

  function detailMarkup(record) {
    const data = [
      ["Date of birth", record.dob], ["Assessment date", record.assessed],
      ["Informant", record.informant], ["Handedness", record.handedness],
      ["Bowel & bladder control", record.bowelBladder], ["Created", record.createdAt]
    ];
    return `<div class="detail-grid">${data.map(([label, value]) => `<div class="detail-item"><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b></div>`).join("")}</div>`;
  }

  function renderTable(records) {
    const query = $("studentSearch").value.trim().toLowerCase();
    const filtered = records.filter((record) => [record.name, record.gender, record.informant, record.handedness].join(" ").toLowerCase().includes(query));
    const tbody = $("studentRows");
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="8" class="empty-cell">${records.length ? "No students match your search." : "No student records yet. Select Add student to create the first record."}</td></tr>`;
      $("recordCount").textContent = records.length ? `0 of ${records.length} records shown` : "0 student records";
      return;
    }
    tbody.innerHTML = filtered.map((record) => `
      <tr>
        <td><span class="student-name">${escapeHtml(record.name)}</span><span class="student-id">Record #${escapeHtml(record.id)}</span></td>
        <td>${escapeHtml(record.age)} yrs</td>
        <td><span class="gender-tag">${escapeHtml(record.gender)}</span></td>
        <td>${escapeHtml(record.dob)}</td>
        <td>${escapeHtml(record.assessed)}</td>
        <td>${escapeHtml(record.informant)}</td>
        <td>${escapeHtml(record.handedness)}</td>
        <td><button class="details-toggle" data-detail="${escapeHtml(record.id)}" type="button">View details</button></td>
      </tr>
      <tr class="detail-row" id="detail-${escapeHtml(record.id)}" hidden><td colspan="8">${detailMarkup(record)}</td></tr>
    `).join("");
    tbody.querySelectorAll("[data-detail]").forEach((button) => button.addEventListener("click", () => {
      const row = $("detail-" + button.dataset.detail);
      row.hidden = !row.hidden;
      button.textContent = row.hidden ? "View details" : "Hide details";
    }));
    $("recordCount").textContent = `Showing ${filtered.length} of ${records.length} student record${records.length === 1 ? "" : "s"}`;
  }

  function exportCsv() {
    if (!allRecords.length) return setAlert("There are no student records to export yet.");
    const headings = ["Record ID", "Name", "Age", "Gender", "Date of Birth", "Assessment Date", "Informant", "Handedness", "Bowel & Bladder Control"];
    const rows = allRecords.map((record) => [record.id, record.name, record.age, record.gender, record.dob, record.assessed, record.informant, record.handedness, record.bowelBladder]);
    const quote = (value) => `"${String(value == null ? "" : value).replace(/"/g, '""')}"`;
    const csv = [headings, ...rows].map((row) => row.map(quote).join(",")).join("\r\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vikasam-student-records.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function loadDashboard() {
    if (!token) return signOut();
    try {
      const me = await api("/api/me");
      userEmail = me.email;
      $("userEmail").textContent = userEmail;
      $("todayLabel").textContent = new Date().toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" });
      const records = await api("/api/children");
      allRecords = records.map(normalise);
      renderStats(allRecords);
      renderTable(allRecords);
      const savedId = sessionStorage.getItem("vsf_last_saved_child_id");
      if (savedId) {
        const saved = allRecords.find((record) => String(record.id) === savedId);
        if (saved) setAlert(`Saved successfully: ${saved.name} has been added to your student records.`);
        sessionStorage.removeItem("vsf_last_saved_child_id");
      }
    } catch (error) {
      if (error.status === 401) return signOut();
      setAlert(error.message || "Unable to load student records. Check that the backend is running.");
      $("studentRows").innerHTML = '<tr><td colspan="8" class="empty-cell">Could not load student records.</td></tr>';
      $("recordCount").textContent = "Records unavailable";
    }
  }

  $("addStudentBtn").addEventListener("click", () => { window.location.href = "/"; });
  $("refreshBtn").addEventListener("click", () => { setAlert(""); loadDashboard(); });
  $("logoutBtn").addEventListener("click", signOut);
  $("studentSearch").addEventListener("input", () => renderTable(allRecords));
  $("exportBtn").addEventListener("click", exportCsv);
  window.addEventListener("resize", () => renderStats(allRecords));

  loadDashboard();
})();
