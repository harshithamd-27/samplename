(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var currentEmail = "";
  var resetEmail = "";
  var resetToken = "";
  var rec = null;
  var serverRecordId = null;
  var lang = "en";
  var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function show(el, message) {
    if (!el) return;
    el.textContent = message || "";
    el.classList.toggle("show", Boolean(message));
  }

  function hide(el) {
    if (el) el.classList.remove("show");
  }

  function toast(message) {
    var element = $("toast");
    if (!element) return;
    element.textContent = message || "";
    element.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { element.classList.remove("show"); }, 3000);
  }

  function getToken() {
    return sessionStorage.getItem("vsf_token") || "";
  }

  function clearDraft() {
    sessionStorage.removeItem("vsf_active_record");
    sessionStorage.removeItem("vsf_active_record_id");
    sessionStorage.removeItem("vsf_active_page");
  }

  function clearSession() {
    sessionStorage.removeItem("vsf_token");
    sessionStorage.removeItem("vsf_user_email");
    clearDraft();
    currentEmail = "";
    rec = null;
    serverRecordId = null;
  }

  function updateUserLabels() {
    document.querySelectorAll(".who").forEach(function (element) {
      element.textContent = currentEmail;
    });
    document.querySelectorAll(".student-name-label").forEach(function (element) {
      element.textContent = rec && rec.name ? rec.name : "";
    });
  }

  function go(pageId) {
    var target = $(pageId);
    if (!target) {
      console.error("VikasamAssess page not found:", pageId);
      toast("The " + pageId + " page is not available. Please contact the project administrator.");
      return false;
    }
    document.querySelectorAll(".page").forEach(function (page) {
      page.classList.remove("active");
    });
    target.classList.add("active");
    window.scrollTo(0, 0);
    if (getToken() && pageId !== "login") {
      sessionStorage.setItem("vsf_active_page", pageId);
    }
    return true;
  }

  async function requestJson(path, options, useAuth) {
    options = options || {};
    var headers = Object.assign({}, options.headers || {});
    if (options.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    if (useAuth && getToken()) {
      headers.Authorization = "Bearer " + getToken();
    }
    var response = await fetch(path, Object.assign({}, options, { headers: headers }));
    var result = {};
    try { result = await response.json(); } catch (_error) { /* response may be empty */ }
    if (!response.ok) {
      var error = new Error(result.error || result.message || ("Request failed (" + response.status + ")."));
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function setSignInView() {
    $("viewSignin").hidden = false;
    $("viewSignup").hidden = true;
    $("viewReset").hidden = true;
  }

  async function signIn() {
    show($("loginErr"), "");
    show($("loginOk"), "");
    show($("eErr"), "");
    show($("pErr"), "");
    var email = $("email").value.trim().toLowerCase();
    var password = $("pass").value;

    if (!email || !emailRe.test(email)) {
      show($("eErr"), "Enter a valid email address.");
      return;
    }
    if (!password) {
      show($("pErr"), "Enter your password.");
      return;
    }

    var button = $("nextBtn");
    button.disabled = true;
    try {
      var result = await requestJson("/api/login", {
        method: "POST",
        body: JSON.stringify({ email: email, password: password })
      }, false);

      clearDraft();
      rec = null;
      serverRecordId = null;
      currentEmail = result.email;
      sessionStorage.setItem("vsf_token", result.token);
      sessionStorage.setItem("vsf_user_email", result.email);
      $("pass").value = "";
      updateUserLabels();
      go("student");
    } catch (error) {
      show($("loginErr"), error.message || "Unable to sign in. Check your details and try again.");
    } finally {
      button.disabled = false;
    }
  }

  $("nextBtn").addEventListener("click", signIn);
  ["email", "pass"].forEach(function (id) {
    $(id).addEventListener("keydown", function (event) {
      if (event.key === "Enter") signIn();
    });
  });

  document.querySelectorAll("[data-eye]").forEach(function (button) {
    button.addEventListener("click", function () {
      var input = $(button.dataset.eye);
      if (!input) return;
      input.type = input.type === "password" ? "text" : "password";
    });
  });

  $("signupBtn").addEventListener("click", function () {
    $("viewSignin").hidden = true;
    $("viewSignup").hidden = false;
    $("viewReset").hidden = true;
    $("suEmail").value = $("email").value.trim();
    show($("suErr"), "");
  });

  $("suBack").addEventListener("click", setSignInView);

  $("suCreate").addEventListener("click", async function () {
    var email = $("suEmail").value.trim().toLowerCase();
    var password = $("suPass").value;
    var confirm = $("suConf").value;
    show($("suErr"), "");
    if (!emailRe.test(email)) return show($("suErr"), "Enter a valid email address.");
    if (password.length < 8 || !/\d/.test(password)) return show($("suErr"), "Use at least 8 characters and include one number.");
    if (password !== confirm) return show($("suErr"), "The passwords do not match.");

    var button = $("suCreate");
    button.disabled = true;
    try {
      var result = await requestJson("/api/signup", {
        method: "POST",
        body: JSON.stringify({ email: email, password: password })
      }, false);
      $("suPass").value = "";
      $("suConf").value = "";
      setSignInView();
      $("email").value = email;
      show($("loginOk"), result.message || "Account created. Please sign in.");
    } catch (error) {
      show($("suErr"), error.message || "Unable to create account.");
    } finally {
      button.disabled = false;
    }
  });

  // Password reset uses the verified reset token returned by the backend.
  function resetStep(number) {
    [1, 2, 3].forEach(function (stepNumber) {
      $("step" + stepNumber).hidden = stepNumber !== number;
      $("s" + stepNumber).classList.toggle("on", stepNumber <= number);
    });
    $("resetSub").textContent = number === 1
      ? "Enter your registered email and we will send a verification code."
      : number === 2
        ? "Enter the six-digit code sent to your email."
        : "Choose a new password for your account.";
  }

  $("forgotBtn").addEventListener("click", function () {
    $("viewSignin").hidden = true;
    $("viewSignup").hidden = true;
    $("viewReset").hidden = false;
    $("rEmail").value = $("email").value.trim();
    resetEmail = "";
    resetToken = "";
    $("rCode").value = "";
    $("nPass").value = "";
    $("cPass").value = "";
    show($("resetErr"), "");
    show($("resetOk"), "");
    resetStep(1);
  });

  $("backBtn").addEventListener("click", setSignInView);

  $("sendCode").addEventListener("click", async function () {
    var email = $("rEmail").value.trim().toLowerCase();
    show($("resetErr"), "");
    show($("resetOk"), "");
    if (!emailRe.test(email)) return show($("resetErr"), "Enter a valid email address.");
    try {
      var result = await requestJson("/api/forgot/send", {
        method: "POST", body: JSON.stringify({ email: email })
      }, false);
      resetEmail = email;
      resetStep(2);
      show($("resetOk"), result.message || "Verification code sent. Check your inbox and spam folder.");
    } catch (error) {
      show($("resetErr"), error.message || "Could not send the verification code.");
    }
  });

  $("verifyCode").addEventListener("click", async function () {
    var code = $("rCode").value.trim();
    show($("resetErr"), "");
    show($("resetOk"), "");
    if (!/^\d{6}$/.test(code)) return show($("resetErr"), "Enter the six-digit verification code.");
    try {
      var result = await requestJson("/api/forgot/verify", {
        method: "POST", body: JSON.stringify({ email: resetEmail, code: code })
      }, false);
      resetToken = result.reset_token || "";
      if (!resetToken) throw new Error("The server did not return a reset token. Request a new code.");
      resetStep(3);
      show($("resetOk"), "Email verified. You can now set a new password.");
    } catch (error) {
      show($("resetErr"), error.message || "Verification failed.");
    }
  });

  $("savePass").addEventListener("click", async function () {
    var password = $("nPass").value;
    var confirm = $("cPass").value;
    show($("resetErr"), "");
    show($("resetOk"), "");
    if (!resetToken) return show($("resetErr"), "Verify your email before changing the password.");
    if (password.length < 8 || !/\d/.test(password)) return show($("resetErr"), "Use at least 8 characters and include one number.");
    if (password !== confirm) return show($("resetErr"), "The passwords do not match.");
    try {
      var result = await requestJson("/api/forgot/reset", {
        method: "POST",
        headers: { Authorization: "Bearer " + resetToken },
        body: JSON.stringify({ password: password })
      }, false);
      resetToken = "";
      $("email").value = resetEmail;
      $("pass").value = "";
      setSignInView();
      show($("loginOk"), result.message || "Password changed. Please sign in again.");
    } catch (error) {
      show($("resetErr"), error.message || "Could not change the password.");
    }
  });

  async function logout() {
    var token = getToken();
    if (token) {
      try {
        await requestJson("/api/logout", { method: "POST" }, true);
      } catch (_error) { /* local logout must still complete */ }
    }
    clearSession();
    $("pass").value = "";
    setSignInView();
    go("login");
  }

  if ($("logoutBtn")) $("logoutBtn").addEventListener("click", logout);
  if ($("logoutBtn2")) $("logoutBtn2").addEventListener("click", logout);
  if ($("backLogin")) $("backLogin").addEventListener("click", logout);
  if ($("backEdit")) $("backEdit").addEventListener("click", function () { go("student"); });
  if ($("addAnother")) $("addAnother").addEventListener("click", function () {
    clearDraft(); rec = null; serverRecordId = null; $("form").reset(); toggleInformantOther(false); go("student");
  });

  // ---------------------- Assessment field definitions ----------------------
  var CASE = [
    ["Family History", "Enter details regarding parentage, sibling history, etc."],
    ["Pre-natal History", "Enter details regarding maternal pregnancy health, complications, etc."],
    ["Peri-natal History", "Enter delivery type, gestational age, birth weight, birth cry, etc."],
    ["Post-natal History", "Enter NICU admission details, complications, post-birth notes, etc."],
    ["Medical History", "Enter relevant medical or surgical history, medications, allergies, and notes."]
  ];

  var MOTOR = [
    ["Head control", "Select age", ["1–2 months", "3 months", "4 months", "5–6 months", "After 6 months", "Not Achieved"]],
    ["Turning over", "Select age", ["3 months", "4 months", "5 months", "6 months", "7–8 months", "After 8 months", "Not Achieved"]],
    ["Sitting", "Select age", ["5 months", "6 months", "7 months", "8 months", "9–10 months", "After 10 months", "Not Achieved"]],
    ["Walking", "Select age", ["9–10 months", "11–12 months", "13–15 months", "16–18 months", "After 18 months", "Not Achieved"]]
  ];

  var SPM = [
    ["Babbling", "Select age", ["3–4 months", "5–6 months", "7–8 months", "9–10 months", "After 10 months", "Not Achieved"]],
    ["First word", "Select age", ["9–10 months", "11–12 months", "13–15 months", "16–18 months", "After 18 months", "Not Achieved"]],
    ["Phrases", "Select status", ["Achieved", "Partially achieved", "Not Achieved"]],
    ["First sentence", "Select status", ["Achieved", "Partially achieved", "Not Achieved"]]
  ];

  var OPME = [
    ["Face", "Symmetry / Drooling observations", "Movement / Puffing abilities"],
    ["Lips", "Symmetry / Deviation notes", "Lip seal status"],
    ["Jaws (Mandible/Maxilla)", "Occlusion status", "Mastication status"],
    ["Teeth", "Dentition status", "Biting / Chewing status"],
    ["Tongue", "Size and structure", "Lateralization / Elevation / Extension status"],
    ["Hard & Soft Palate", "Structural observation", "Elevation / Function status"]
  ];

  var PA = ["Present", "Absent"];
  var PRAG = [
    "1. Greeting skills", "2. Labelling", "3. Requesting", "4. Turn taking",
    "5. Topic initiation", "6. Topic maintenance", "7. Narration"
  ];
  var TSP = [
    "1. Seeking / Seeker", "2. Avoiding / Avoider", "3. Sensitivity / Sensor",
    "4. Registration / Bystander", "5. General Processing", "6. Auditory Processing",
    "7. Visual Processing", "8. Touch Processing", "9. Movement Processing",
    "10. Oral / Behavioral Processing"
  ];
  var ABA = [
    "Pre-Requisites", "Mand / Requests", "Joint Attention",
    "Instruction Following & Body Parts", "Receptive / Tactile Identification",
    "Imitation (Gross/Fine/Oral)", "Visual Performance & Matching",
    "Echoics & Intraverbals", "Behaviors to Target"
  ];
  var RECO = [
    "Occupational Therapy (OT)", "Applied Behavior Analysis (ABA) Therapy",
    "Speech & Language Therapy", "Intensive Home Stimulation Program",
    "Parent Training & Education Program", "Regular Follow-up & Re-evaluation"
  ];

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function ctl(group, key, spec, ariaLabel) {
    var attributes = ' data-g="' + esc(group) + '" data-k="' + esc(key) + '" aria-label="' + esc(ariaLabel || key) + '"';
    if (Array.isArray(spec)) {
      return '<select' + attributes + '><option value="">Select option</option>' + spec.map(function (option) {
        return '<option value="' + esc(option) + '">' + esc(option) + '</option>';
      }).join("") + '</select>';
    }
    if (String(spec).charAt(0) === "@") {
      return '<textarea' + attributes + ' placeholder="' + esc(String(spec).slice(1)) + '"></textarea>';
    }
    return '<input type="text"' + attributes + ' placeholder="' + esc(spec) + '" autocomplete="off">';
  }

  function kv(group, rows) {
    return '<div class="kv">' + rows.map(function (row) {
      return '<label>' + esc(row[0]) + '</label>' + ctl(group, row[0], row[1]);
    }).join("") + '</div>';
  }

  function sc(title) {
    return '<h3 class="sec">' + esc(title) + '</h3>';
  }

  function tb(group, columns, rows) {
    return '<div class="tw"><table class="opme"><thead><tr>' + columns.map(function (column) {
      return '<th>' + esc(column) + '</th>';
    }).join("") + '</tr></thead><tbody>' + rows.map(function (row) {
      return '<tr><td>' + esc(row[0]) + '</td>' + row.slice(1).map(function (spec, index) {
        return '<td>' + ctl(group, row[0] + "|" + columns[index + 1], spec, row[0] + " " + columns[index + 1]) + '</td>';
      }).join("") + '</tr>';
    }).join("") + '</tbody></table></div>';
  }

  function opRow2(row) {
    function cell(key, placeholder) {
      var attributes = ' data-g="opme" data-k="' + esc(row[0] + "|" + key) + '" aria-label="' + esc(row[0] + " " + key) + '"';
      if (placeholder.indexOf(" / ") > 0) {
        return '<td><select' + attributes + '><option value="">Select option</option>' + placeholder.split(" / ").map(function (option) {
          return '<option value="' + esc(option) + '">' + esc(option) + '</option>';
        }).join("") + '</select></td>';
      }
      return '<td><input type="text"' + attributes + ' placeholder="' + esc(placeholder) + '" autocomplete="off"></td>';
    }
    return '<tr><td>' + esc(row[0]) + '</td>' + cell("Appearance", row[1]) + cell("Movement / Function", row[2]) + '</tr>';
  }

  function speechMore() {
    return sc("Sensory & Environmental Factors") + kv("sensory", [
      ["Auditory Skills", "@Observations / reports"],
      ["Visual Skills", "@Observations / reports"],
      ["Tactile Skills", "@Observations / reports"],
      ["Speech & Language Stimulation", "@Environmental stimulation notes / screen exposure hours"]
    ]) + sc("Social, Behavioral & Pre-Linguistic Profile") + kv("social", [
      ["Social Smile & Recognition", ["Present", "Absent", "Inconsistent"]],
      ["Stranger Response & Discrimination", "@Notes"],
      ["Activity Shifting & Coordination", "@Eye contact / eye-hand coordination notes"],
      ["Sitting Behavior & Attention Span", ["Poor", "Adequate", "Good"]],
      ["Emotional Regulation & Behaviors", "@Behavioral observations"]
    ]) + sc("Pragmatic Skills Matrix") + tb("pragmatic", ["Skill Area", "Non-Verbal", "Verbal"], PRAG.map(function (name) { return [name, PA, PA]; })) + sc("Communication Profile & Standardized Assessment") + kv("comm", [
      ["Comprehension", "@Details on receptive responses, sound source turning, name call response, etc."],
      ["Expression", "@Details on vocalizations, babbling, gesturing, expressiveness, etc."]
    ]) + tb("assess", ["Assessment Tool", "Findings / Interpretation"], [
      ["REELS – Receptive Language Age", "Range / level"],
      ["REELS – Expressive Language Age", "Range / level"],
      ["M-CHAT Interpretation", ["Low Risk", "Moderate Risk", "High Risk"]]
    ]) + kv("diag", [["Provisional Diagnosis", "@Enter provisional diagnosis / impression here"]]);
  }

  function otBody() {
    return kv("otGen", [["General Observation", "@Enter behavioral observations during the OT session"]]) +
      sc("Motor, Cognitive & Perceptual Skills") + kv("motorOT", [
        ["Gross Motor Skills", "@Walking, running, stair climbing, jumping, hopping status"],
        ["Fine Motor Skills", "@Dominance, pencil grasp, pencil pressure, scribbling, task endurance"],
        ["Cognitive-Perceptual & Social", "@Eye contact, name response, orientation, memory, play interaction, waiting skills"]
      ]) + sc("Toddler Sensory Profile 2 Summary") +
      tb("tsp", ["Quadrant / Processing Domain", "Level / Result"], TSP.map(function (name) { return [name, "Level / result"]; })) +
      sc("Play & Activities of Daily Living (ADL)") + kv("adl", [
        ["Play Classification", "@Parten's / Takata's play stage"],
        ["Grooming & Hygiene", "@Cooperation level, oral hygiene status"],
        ["Eating & Feeding", "@Feeding independence, food consistency tolerance"],
        ["Bathing, Toileting & Dressing", "@Cooperation level, independence status"]
      ]);
  }

  function abaBody() {
    return tb("aba", ["Curriculum Area / Domain", "Baseline Performance", "Recommendations / Targets"], ABA.map(function (name) {
      return [name, "Baseline status", "Target goals"];
    })) + kv("reinf", [["Identified Reinforcers", "@List effective reinforcers"]]) +
      sc("Recommendations") + '<div class="chk">' + RECO.map(function (item) {
        return '<label class="ck"><input type="checkbox" data-g="reco" data-k="' + esc(item) + '"><span>' + esc(item) + '</span></label>';
      }).join("") + '</div>' + sc("Team Sign-Off") + '<div class="sg">' +
      kv("sign", [["Head of Clinic / Consultant Name", "Name"], ["Designation / Qualification", "Designation / Qualification"], ["Centre Name", "Centre Name"]]) +
      kv("sign", [["Speech Language Pathologist", "Name"], ["Occupational Therapist", "Name"], ["ABA Assessor / Behavior Analyst", "Name"]]) + '</div>';
  }

  function caseBody() {
    return sc("Case History") + kv("caseHistory", CASE.map(function (item) {
      return [item[0], "@" + item[1]];
    }));
  }

  function developmentBody() {
    return sc("Motor Milestones") + tb("motor", ["Milestone", "Age / Status"], MOTOR.map(function (item) {
      return [item[0], item[2]];
    })) + sc("Speech & Language Milestones") + tb("speechMs", ["Milestone", "Age / Status"], SPM.map(function (item) {
      return [item[0], item[2]];
    }));
  }

  function speechBody() {
    return sc("Speech and Language Diagnostic Report") + speechMore() +
      sc("Oral Peripheral Mechanism Examination (OPME)") +
      '<div class="tw"><table class="opme"><thead><tr><th>Structure</th><th>Appearance / Structure</th><th>Movement / Function</th></tr></thead><tbody>' +
      OPME.map(opRow2).join("") + '</tbody></table></div>' +
      kv("note", [["Additional Notes", "@Additional speech and language assessment notes"]]);
  }

  var PREV = { case: "student", dev: "case", speech: "dev", ot: "speech", aba: "ot" };
  var NEXT = { case: "dev", dev: "speech", speech: "ot", ot: "aba", aba: "dashboard" };

  function addAssessmentPage(id, title, bodyHtml, stepNumber) {
    var host = $("assessmentPages");
    var html = '<main class="page pg" id="' + id + '">' +
      '<div class="top"><div class="brand">Vikasam Seva Foundation</div><div><span class="who"></span> &nbsp; <button type="button" class="btn ghost lo" style="padding:9px 16px">Log out</button></div></div>' +
      '<div class="sheet"><header class="hbar"><h1>' + esc(title) + '</h1><span class="step-count">Step ' + stepNumber + ' of 6</span></header>' +
      '<p class="sub">Student: <strong class="student-name-label"></strong></p>' +
      '<form class="pgform" id="' + id + 'Form" data-id="' + id + '" novalidate>' + bodyHtml +
      '<div class="msg bad" id="' + id + 'Err" role="alert"></div>' +
      '<div class="actions"><button type="button" class="btn ghost bk">Back</button><button type="submit" class="btn primary">' + (id === "aba" ? "Save &amp; Finish" : "Save &amp; Next") + '</button></div>' +
      '</form></div></main>';
    host.insertAdjacentHTML("beforeend", html);
  }

  function buildAssessmentPages() {
    addAssessmentPage("case", "Case History", caseBody(), 2);
    addAssessmentPage("dev", "Developmental History", developmentBody(), 3);
    addAssessmentPage("speech", "Speech & Language Assessment", speechBody(), 4);
    addAssessmentPage("ot", "Occupational Therapy (OT) Assessment", otBody(), 5);
    addAssessmentPage("aba", "Applied Behavior Analysis (ABA) Assessment", abaBody(), 6);
  }

  buildAssessmentPages();

  // Persist the complete assessment JSON in a single student record.
  async function persist() {
    var token = getToken();
    if (!token) throw new Error("Your login session has expired. Please sign in again.");
    if (!rec || !rec.name) throw new Error("Save the child information before continuing.");

    var isNewRecord = serverRecordId === null;
    var response = await fetch(
      isNewRecord ? "/api/children" : ("/api/children/" + encodeURIComponent(serverRecordId)),
      {
        method: isNewRecord ? "POST" : "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + token
        },
        body: JSON.stringify(rec)
      }
    );
    var result = {};
    try { result = await response.json(); } catch (_error) { /* handled below */ }
    if (!response.ok) {
      var error = new Error(result.error || "Could not save the student assessment.");
      error.status = response.status;
      throw error;
    }

    if (isNewRecord) {
      if (!result.assessment_id) throw new Error("The server saved the record but did not return its record ID.");
      serverRecordId = Number(result.assessment_id);
    }
    rec.id = serverRecordId;
    sessionStorage.setItem("vsf_active_record", JSON.stringify(rec));
    sessionStorage.setItem("vsf_active_record_id", String(serverRecordId));
    return result;
  }

  function fillChildForm() {
    if (!rec) return;
    var map = {
      name: "name", age: "age", gender: "gender", dob: "dob",
      assessed: "doa", informant: "informant", handedness: "hand", bowelBladder: "bb"
    };
    Object.keys(map).forEach(function (key) {
      if ($(map[key])) $(map[key]).value = rec[key] || "";
    });
    if (rec.informant && !["Mother", "Father", "Grandparent", "Guardian", "Teacher", "Caregiver", "Other"].includes(rec.informant)) {
      $("informant").value = "Other";
      $("informantOther").value = rec.informant;
      toggleInformantOther(true);
    }
  }

  function fillAssessmentForms() {
    if (!rec) return;
    document.querySelectorAll("[data-g][data-k]").forEach(function (element) {
      var group = rec[element.dataset.g] || {};
      var value = group[element.dataset.k];
      if (element.type === "checkbox") element.checked = value === "Yes";
      else if (value !== undefined && value !== null) element.value = value;
    });
  }

  function saveActivePage(pageId) {
    if (pageId) sessionStorage.setItem("vsf_active_page", pageId);
  }

  // Child Information: create the student record, then move to Case History.
  var todayDate = new Date();
  var todayLocal = new Date(todayDate.getTime() - todayDate.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  $("dob").max = todayLocal;
  if (!$("doa").value) $("doa").value = todayLocal;

  $("dob").addEventListener("change", function () {
    if (!$("dob").value) return;
    var birth = new Date($("dob").value + "T00:00:00");
    var now = new Date();
    var age = now.getFullYear() - birth.getFullYear();
    var monthDelta = now.getMonth() - birth.getMonth();
    if (monthDelta < 0 || (monthDelta === 0 && now.getDate() < birth.getDate())) age--;
    if (age >= 0) $("age").value = age;
  });

  function toggleInformantOther(enabled) {
    $("informant").hidden = enabled;
    $("informantOther").hidden = !enabled;
    $("informantBack").hidden = !enabled;
  }

  $("informant").addEventListener("change", function () {
    if ($("informant").value === "Other") {
      toggleInformantOther(true);
      $("informantOther").focus();
    }
  });

  $("informantBack").addEventListener("click", function () {
    $("informantOther").value = "";
    $("informant").value = "";
    toggleInformantOther(false);
    $("informant").focus();
  });

  $("resetForm").addEventListener("click", function () {
    $("form").reset();
    toggleInformantOther(false);
    $("doa").value = todayLocal;
    show($("formErr"), "");
  });

  $("form").addEventListener("submit", async function (event) {
    event.preventDefault();
    show($("formErr"), "");

    var name = $("name").value.trim();
    var age = $("age").value.trim();
    var gender = $("gender").value;
    var dob = $("dob").value;
    var assessed = $("doa").value;
    var informant = $("informant").value === "Other" ? $("informantOther").value.trim() : $("informant").value;
    var handedness = $("hand").value;
    var bowelBladder = $("bb").value;

    var missing = [];
    if (!name) missing.push("Name");
    if (!age) missing.push("Age");
    if (!gender) missing.push("Gender");
    if (!dob) missing.push("Date of Birth");
    if (!assessed) missing.push("Date of Assessment");
    if (!informant) missing.push("Informant");
    if (!handedness) missing.push("Handedness");
    if (!bowelBladder) missing.push("Bowel & Bladder Control");
    if (/[0-9]/.test(name)) return show($("formErr"), "Child name should not contain numbers.");
    if (Number(age) < 0 || Number(age) > 25) return show($("formErr"), "Enter a valid age between 0 and 25.");
    if (missing.length) return show($("formErr"), "Please complete: " + missing.join(", ") + ".");

    rec = Object.assign(rec || {}, {
      name: name,
      age: age,
      gender: gender,
      dob: dob,
      assessed: assessed,
      informant: informant,
      handedness: handedness,
      bowelBladder: bowelBladder,
      savedBy: currentEmail,
      savedAt: new Date().toISOString()
    });

    var button = $("form").querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await persist();
      updateUserLabels();
      saveActivePage("case");
      go("case");
      toast("Child information saved. Continue with Case History.");
    } catch (error) {
      show($("formErr"), error.message || "Could not save child information.");
      if (error.status === 401) show($("formErr"), "Your session expired. Please log in again.");
      console.error("Child information save error:", error);
    } finally {
      button.disabled = false;
    }
  });

  // Assessment pages: collect the current section, update the same child record,
  // and move forward only after the backend confirms the save.
  document.querySelectorAll(".pgform").forEach(function (form) {
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var pageId = form.dataset.id;
      var errorBox = $(pageId + "Err");
      show(errorBox, "");
      if (!rec || serverRecordId === null) {
        show(errorBox, "Please complete and save Child Information first.");
        go("student");
        return;
      }

      form.querySelectorAll("[data-g][data-k]").forEach(function (element) {
        var group = element.dataset.g;
        var key = element.dataset.k;
        if (!rec[group]) rec[group] = {};
        rec[group][key] = element.type === "checkbox"
          ? (element.checked ? "Yes" : "")
          : element.value.trim();
      });

      var button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        await persist();
        var nextPage = NEXT[pageId];
        if (!nextPage) throw new Error("The next assessment page has not been configured.");
        if (nextPage === "dashboard") {
          sessionStorage.setItem("vsf_last_saved_child_id", String(serverRecordId));
          clearDraft();
          window.location.assign("/dashboard");
          return;
        }
        updateUserLabels();
        saveActivePage(nextPage);
        go(nextPage);
        toast(T("Details saved."));
      } catch (error) {
        show(errorBox, error.message || "Could not save this assessment section.");
        console.error("Assessment save error:", error);
      } finally {
        button.disabled = false;
      }
    });
  });

  document.querySelectorAll(".pg .bk").forEach(function (button) {
    button.addEventListener("click", function () {
      var page = button.closest("main");
      var previous = PREV[page.id];
      if (previous) {
        saveActivePage(previous);
        go(previous);
      }
    });
  });

  document.querySelectorAll(".pg .lo").forEach(function (button) {
    button.addEventListener("click", logout);
  });

  // Kannada translations retained from the supplied project.
var KN = {
    "Name should not contain numbers.": "ಹೆಸರಿನಲ್ಲಿ ಸಂಖ್ಯೆಗಳು ಇರಬಾರದು.",
    "Type here": "ಇಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ",
    "Select option": "ಆಯ್ಕೆಮಾಡಿ",
    "Symmetry": "ಸಮಮಿತಿ",
    "Drooling observations": "ಜೊಲ್ಲು ಸುರಿಯುವಿಕೆ ಗಮನಿಕೆಗಳು",
    "Deviation notes": "ವಿಚಲನ ಟಿಪ್ಪಣಿಗಳು",
    "Movement": "ಚಲನೆ",
    "Puffing abilities": "ಗಾಳಿ ತುಂಬುವ ಸಾಮರ್ಥ್ಯ",
    "Biting": "ಕಚ್ಚುವುದು",
    "Chewing": "ಅಗಿಯುವುದು",
    "Lateralization": "ಪಾರ್ಶ್ವ ಚಲನೆ",
    "Elevation": "ಎತ್ತುವಿಕೆ",
    "Extension": "ಚಾಚುವಿಕೆ",
    "Function": "ಕಾರ್ಯ",
    "Select appearance": "ಗೋಚರತೆ ಆಯ್ಕೆಮಾಡಿ",
    "Select function": "ಕಾರ್ಯ ಆಯ್ಕೆಮಾಡಿ",
    "Symmetrical": "ಸಮಮಿತ",
    "Asymmetrical": "ಅಸಮಮಿತ",
    "Drooling present": "ಜೊಲ್ಲು ಸುರಿಯುತ್ತದೆ",
    "Deviation present": "ವಿಚಲನ ಇದೆ",
    "Normal occlusion": "ಸಾಮಾನ್ಯ ಹಲ್ಲು ಕಚ್ಚುವಿಕೆ",
    "Overbite": "ಮೇಲ್ದವಡೆ ಮುಂದೆ",
    "Underbite": "ಕೆಳದವಡೆ ಮುಂದೆ",
    "Open bite": "ತೆರೆದ ಕಚ್ಚುವಿಕೆ",
    "Complete dentition": "ಪೂರ್ಣ ದಂತಪಂಕ್ತಿ",
    "Missing teeth": "ಹಲ್ಲುಗಳು ಇಲ್ಲ",
    "Malaligned teeth": "ಹಲ್ಲುಗಳ ಜೋಡಣೆ ಸರಿಯಿಲ್ಲ",
    "Normal size and structure": "ಸಾಮಾನ್ಯ ಗಾತ್ರ ಮತ್ತು ರಚನೆ",
    "Macroglossia": "ದೊಡ್ಡ ನಾಲಿಗೆ",
    "Microglossia": "ಚಿಕ್ಕ ನಾಲಿಗೆ",
    "Tongue-tie": "ನಾಲಿಗೆ ಬಂಧನ",
    "Intact": "ಅಖಂಡ",
    "Cleft palate": "ಸೀಳು ಅಂಗುಳ",
    "High arched palate": "ಎತ್ತರದ ಕಮಾನು ಅಂಗುಳ",
    "Adequate puffing": "ಸಾಕಷ್ಟು ಗಾಳಿ ತುಂಬುವಿಕೆ",
    "Reduced puffing": "ಕಡಿಮೆ ಗಾಳಿ ತುಂಬುವಿಕೆ",
    "Unable to puff": "ಗಾಳಿ ತುಂಬಲು ಸಾಧ್ಯವಿಲ್ಲ",
    "Adequate lip seal": "ಸಾಕಷ್ಟು ತುಟಿ ಮುಚ್ಚುವಿಕೆ",
    "Reduced lip seal": "ಕಡಿಮೆ ತುಟಿ ಮುಚ್ಚುವಿಕೆ",
    "Unable to seal lips": "ತುಟಿ ಮುಚ್ಚಲು ಸಾಧ್ಯವಿಲ್ಲ",
    "Adequate mastication": "ಸಾಕಷ್ಟು ಅಗಿಯುವಿಕೆ",
    "Reduced mastication": "ಕಡಿಮೆ ಅಗಿಯುವಿಕೆ",
    "Unable to chew": "ಅಗಿಯಲು ಸಾಧ್ಯವಿಲ್ಲ",
    "Adequate biting/chewing": "ಸಾಕಷ್ಟು ಕಚ್ಚುವ/ಅಗಿಯುವ ಸಾಮರ್ಥ್ಯ",
    "Reduced biting/chewing": "ಕಡಿಮೆ ಕಚ್ಚುವ/ಅಗಿಯುವ ಸಾಮರ್ಥ್ಯ",
    "Unable to bite/chew": "ಕಚ್ಚಲು/ಅಗಿಯಲು ಸಾಧ್ಯವಿಲ್ಲ",
    "Adequate movement": "ಸಾಕಷ್ಟು ಚಲನೆ",
    "Reduced lateralization": "ಪಾರ್ಶ್ವ ಚಲನೆ ಕಡಿಮೆ",
    "Reduced elevation": "ಎತ್ತುವಿಕೆ ಕಡಿಮೆ",
    "Reduced extension": "ಚಾಚುವಿಕೆ ಕಡಿಮೆ",
    "Adequate elevation": "ಸಾಕಷ್ಟು ಎತ್ತುವಿಕೆ",
    "Absent elevation": "ಎತ್ತುವಿಕೆ ಇಲ್ಲ",
    "Select age": "ವಯಸ್ಸು ಆಯ್ಕೆಮಾಡಿ",
    "Partially achieved": "ಭಾಗಶಃ ಸಾಧಿಸಲಾಗಿದೆ",
    "All details saved": "ಎಲ್ಲಾ ವಿವರಗಳನ್ನು ಉಳಿಸಲಾಗಿದೆ",
    "Case History": "ಪ್ರಕರಣದ ಇತಿಹಾಸ",
    "Family History": "ಕುಟುಂಬದ ಇತಿಹಾಸ",
    "Pre-natal History": "ಪ್ರಸವಪೂರ್ವ ಇತಿಹಾಸ",
    "Peri-natal History": "ಪ್ರಸವಕಾಲದ ಇತಿಹಾಸ",
    "Post-natal History": "ಪ್ರಸವೋತ್ತರ ಇತಿಹಾಸ",
    "Medical History": "ವೈದ್ಯಕೀಯ ಇತಿಹಾಸ",
    "Developmental History": "ಬೆಳವಣಿಗೆಯ ಇತಿಹಾಸ",
    "Motor Milestones": "ಚಲನಾ ಮೈಲಿಗಲ್ಲುಗಳು",
    "Speech & Language Milestones": "ಮಾತು ಮತ್ತು ಭಾಷಾ ಮೈಲಿಗಲ್ಲುಗಳು",
    "Head control": "ತಲೆ ನಿಲ್ಲಿಸುವುದು",
    "Turning over": "ಮಗುಚಿಕೊಳ್ಳುವುದು",
    "Sitting": "ಕುಳಿತುಕೊಳ್ಳುವುದು",
    "Walking": "ನಡೆಯುವುದು",
    "Babbling": "ಬಬಲ್ ಮಾಡುವುದು",
    "First word": "ಮೊದಲ ಪದ",
    "Phrases": "ಪದಗುಚ್ಛಗಳು",
    "First sentence": "ಮೊದಲ ವಾಕ್ಯ",
    "Status": "ಸ್ಥಿತಿ",
    "Speech and Language Diagnostic Report": "ಮಾತು ಮತ್ತು ಭಾಷಾ ರೋಗನಿರ್ಣಯ ವರದಿ",
    "Oral Peripheral Mechanism Examination (OPME)": "ಮೌಖಿಕ ಬಾಹ್ಯ ಯಂತ್ರಾಂಗ ಪರೀಕ್ಷೆ (OPME)",
    "Structure": "ರಚನೆ",
    "Appearance": "ಗೋಚರತೆ",
    "Movement / Function": "ಚಲನೆ / ಕಾರ್ಯ",
    "Face": "ಮುಖ",
    "Lips": "ತುಟಿಗಳು",
    "Jaws (Mandible/Maxilla)": "ದವಡೆಗಳು (ಕೆಳ/ಮೇಲ್ದವಡೆ)",
    "Teeth": "ಹಲ್ಲುಗಳು",
    "Tongue": "ನಾಲಿಗೆ",
    "Hard & Soft Palate": "ಗಟ್ಟಿ ಮತ್ತು ಮೃದು ಅಂಗುಳ",
    "Note": "ಟಿಪ್ಪಣಿ",
    "Vikasam Seva Foundation": "ವಿಕಾಸಂ ಸೇವಾ ಫೌಂಡೇಶನ್",
    "Log out": "ಲಾಗ್ ಔಟ್",
    "Language": "ಭಾಷೆ",
    "Child information": "ಮಗುವಿನ ಮಾಹಿತಿ",
    "Name": "ಹೆಸರು",
    "Age": "ವಯಸ್ಸು",
    "Gender": "ಲಿಂಗ",
    "Male": "ಗಂಡು",
    "Female": "ಹೆಣ್ಣು",
    "Other": "ಇತರೆ",
    "Date of Birth": "ಹುಟ್ಟಿದ ದಿನಾಂಕ",
    "Date of Assessment": "ಮೌಲ್ಯಮಾಪನ ದಿನಾಂಕ",
    "Informant": "ಮಾಹಿತಿದಾರ",
    "Mother": "ತಾಯಿ",
    "Father": "ತಂದೆ",
    "Grandparent": "ಅಜ್ಜ/ಅಜ್ಜಿ",
    "Guardian": "ಪಾಲಕರು",
    "Teacher": "ಶಿಕ್ಷಕರು",
    "Caregiver": "ಆರೈಕೆದಾರರು",
    "Handedness": "ಕೈ ಪ್ರಾಬಲ್ಯ",
    "Right-Handed": "ಬಲಗೈ",
    "Left-Handed": "ಎಡಗೈ",
    "Bowel & Bladder Control": "ಮಲ ಮತ್ತು ಮೂತ್ರ ನಿಯಂತ್ರಣ",
    "Back": "ಹಿಂದೆ",
    "Clear form": "ಫಾರ್ಮ್ ತೆರವುಗೊಳಿಸಿ",
    "Save & Next": "ಉಳಿಸಿ ಮತ್ತು ಮುಂದೆ",
    "Add another child": "ಇನ್ನೊಂದು ಮಗುವನ್ನು ಸೇರಿಸಿ",
    "Please complete:": "ದಯವಿಟ್ಟು ಭರ್ತಿ ಮಾಡಿ:",
    "Details saved.": "ವಿವರಗಳನ್ನು ಉಳಿಸಲಾಗಿದೆ."
};

  var MO = /^(After )?(\d+(?:–\d+)?) months?$/;
  function T(text) {
    if (lang !== "kn") return text;
    if (KN[text]) return KN[text];
    var match = MO.exec(text);
    return match ? (match[1] ? match[2] + " ತಿಂಗಳ ನಂತರ" : match[2] + " ತಿಂಗಳು") : text;
  }

  function applyLanguage(language) {
    lang = language;
    document.documentElement.lang = language === "kn" ? "kn" : "en";
    document.querySelectorAll("#student *, .pg *, #next *").forEach(function (element) {
      if (element.closest("#summary")) return;
      if (element.children.length === 0 && !["INPUT", "TEXTAREA"].includes(element.tagName)) {
        var english = element.dataset.en || element.textContent.trim();
        if (KN[english] || MO.test(english)) {
          element.dataset.en = english;
          element.textContent = T(english);
        }
      }
      var placeholder = element.dataset.enph || element.getAttribute("placeholder");
      if (placeholder && KN[placeholder]) {
        element.dataset.enph = placeholder;
        element.setAttribute("placeholder", T(placeholder));
      }
    });
    $("langSel").value = language;
  }

  $("langSel").addEventListener("change", function () {
    applyLanguage($("langSel").value);
  });
  applyLanguage("en");

  function fillSavedData() {
    if (!rec) return;
    fillChildForm();
    fillAssessmentForms();
    updateUserLabels();
  }

  async function restoreSession() {
    if (!getToken()) {
      go("login");
      return;
    }
    try {
      var me = await requestJson("/api/me", { method: "GET" }, true);
      currentEmail = me.email || sessionStorage.getItem("vsf_user_email") || "";
      sessionStorage.setItem("vsf_user_email", currentEmail);
      try {
        rec = JSON.parse(sessionStorage.getItem("vsf_active_record") || "null");
      } catch (_error) { rec = null; }
      var savedId = sessionStorage.getItem("vsf_active_record_id");
      serverRecordId = savedId ? Number(savedId) : null;
      fillSavedData();
      var pageId = rec ? (sessionStorage.getItem("vsf_active_page") || "student") : "student";
      if (!$(pageId)) pageId = "student";
      go(pageId);
    } catch (error) {
      console.warn("Stored login session is no longer valid:", error.message);
      clearSession();
      setSignInView();
      go("login");
    }
  }

  restoreSession();
})();
