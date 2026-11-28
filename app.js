(() => {
  const STORAGE_KEY = "smart_uni_parking_prod_v2";
  const SESSION_USER_KEY = "smart_uni_parking_session_user_v1";

  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyAP2W6TopoUIRC8871mWDp7j_Bu8WHSxKA",
    authDomain: "smartunipark.firebaseapp.com",
    databaseURL: "https://smartunipark-default-rtdb.firebaseio.com",
    projectId: "smartunipark",
    storageBucket: "smartunipark.firebasestorage.app",
    messagingSenderId: "142974264720",
    appId: "1:142974264720:web:896e68cd272efc38823f15"
  };

  let db = null;
  let auth = null;
  try {
    if (typeof firebase !== "undefined") {
      if (!firebase.apps.length) {
        firebase.initializeApp(FIREBASE_CONFIG);
      }
      db = firebase.database();
      if (typeof firebase.auth === "function") {
        auth = firebase.auth();
      }
    }
  } catch (err) {
    console.warn("Firebase init fallback to localStorage:", err);
  }

  function userDbKey(email) {
    return String(email || "")
      .trim()
      .toLowerCase()
      .replace(/[.#$\[\]/]/g, "_");
  }

  function loadSessionUser() {
    try {
      const raw = sessionStorage.getItem(SESSION_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSessionUser(user) {
    if (user) {
      sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));
    } else {
      sessionStorage.removeItem(SESSION_USER_KEY);
    }
  }

  /** Escape user-provided text before rendering into HTML. */
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /** Format milliseconds into MM:SS countdown string. */
  function formatTime(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  /** Build initial clean state with all serial slots and default admin account. */
  function createInitialState() {
    const slots = [];

    // 1. Motorcycle: M01-M25 (M01-M13 Left, M14-M25 Right)
    for (let i = 1; i <= 25; i++) {
      slots.push({
        id: `M${String(i).padStart(2, "0")}`,
        type: "motorcycle",
        side: i <= 13 ? "left" : "right",
        status: "available",
        holder: null,
        holderEmail: null,
        holderRole: null,
        vehicle: null,
        expiresAt: null,
        graceMinutes: 10,
        waitlist: []
      });
    }

    // 2. Car: C01-C15
    for (let i = 1; i <= 15; i++) {
      slots.push({
        id: `C${String(i).padStart(2, "0")}`,
        type: "car",
        status: "available",
        holder: null,
        holderEmail: null,
        holderRole: null,
        vehicle: null,
        expiresAt: null,
        graceMinutes: 15,
        waitlist: []
      });
    }

    // 3. Bus: B01-B10
    for (let i = 1; i <= 10; i++) {
      slots.push({
        id: `B${String(i).padStart(2, "0")}`,
        type: "bus",
        status: "available",
        holder: null,
        holderEmail: null,
        holderRole: null,
        vehicle: null,
        expiresAt: null,
        graceMinutes: 15,
        waitlist: []
      });
    }

    return {
      users: [
        {
          name: "Parking Admin",
          email: "admin@baust.edu.bd",
          password: "admin123",
          role: "Admin",
          status: "approved",
          note: "Main Administrator",
          vehicle: ""
        }
      ],
      currentUser: null,
      slots,
      logs: [
        {
          time: new Date().toLocaleTimeString(),
          text: "Smart University Parking System initialized and ready."
        }
      ],
      activeZone: "all",
      statusFilter: "all"
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.slots) || !Array.isArray(parsed.users)) {
        return createInitialState();
      }
      if (!parsed.statusFilter) parsed.statusFilter = "all";
      parsed.users = parsed.users.map((u) => ({
        ...u,
        status: u.status || "approved"
      }));
      parsed.currentUser = loadSessionUser();
      return parsed;
    } catch {
      return createInitialState();
    }
  }

  let state = loadState();
  let selectedSlotId = null;
  let modalMode = "slot"; // "slot" | "profile" | "password"
  let authMode = "login";
  let authPortal = "user"; // "user" | "admin"

  function saveState() {
    saveSessionUser(state.currentUser);
    const sharedState = { ...state, currentUser: null };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sharedState));
  }

  function saveSlot(slot) {
    if (!db || !slot) return;
    db.ref("slots/" + slot.id).set({
      id: slot.id,
      type: slot.type,
      side: slot.side || null,
      status: slot.status,
      holder: slot.holder || null,
      holderEmail: slot.holderEmail || null,
      holderRole: slot.holderRole || null,
      vehicle: slot.vehicle || null,
      expiresAt: slot.expiresAt || null,
      graceMinutes: slot.graceMinutes || 10,
      waitlist: Array.isArray(slot.waitlist) ? slot.waitlist : []
    }).catch((err) => console.warn("Firebase saveSlot error:", err));
  }

  function saveUser(user) {
    if (!db || !user || !user.email) return;
    db.ref("users/" + userDbKey(user.email)).set(user).catch((err) =>
      console.warn("Firebase saveUser error:", err)
    );
  }

  function deleteUser(email) {
    if (!db || !email) return;
    db.ref("users/" + userDbKey(email)).remove().catch((err) =>
      console.warn("Firebase deleteUser error:", err)
    );
  }

  function clearCloudLogs() {
    if (!db) return;
    db.ref("logs").remove().catch((err) =>
      console.warn("Firebase clearLogs error:", err)
    );
  }

  function addLog(text) {
    const entry = {
      time: new Date().toLocaleTimeString(),
      text
    };
    state.logs.unshift(entry);
    if (state.logs.length > 60) state.logs.pop();
    if (db) {
      db.ref("logs").push({ ...entry, ts: Date.now() }).catch((err) =>
        console.warn("Firebase addLog error:", err)
      );
    }
  }

  function isAdmin() {
    return state.currentUser && state.currentUser.role === "Admin";
  }

  function canManageSlot(slot) {
    if (!state.currentUser) return false;
    if (isAdmin()) return true;
    return slot.holderEmail && slot.holderEmail === state.currentUser.email;
  }

  function findActiveVehicleSlot(vehicle, excludeSlotId = null) {
    const normalized = vehicle.trim().toLowerCase();
    if (!normalized || normalized === "n/a") return null;
    return state.slots.find(
      (s) =>
        s.id !== excludeSlotId &&
        s.status !== "available" &&
        s.vehicle &&
        s.vehicle.trim().toLowerCase() === normalized
    );
  }

  function findActiveUserSlot(email, excludeSlotId = null) {
    const normalized = String(email || "").trim().toLowerCase();
    if (!normalized) return null;
    return state.slots.find(
      (s) =>
        s.id !== excludeSlotId &&
        s.status !== "available" &&
        s.holderEmail &&
        s.holderEmail.trim().toLowerCase() === normalized
    );
  }

  // DOM References
  const authView = document.getElementById("authView");
  const appView = document.getElementById("appView");
  const signupTabBtn = document.getElementById("signupTabBtn");
  const loginForm = document.getElementById("loginForm");
  const signupForm = document.getElementById("signupForm");
  const loginRoleGroup = document.getElementById("loginRoleGroup");
  const signupRoleGroup = document.getElementById("signupRoleGroup");
  const signupVehicleGroup = document.getElementById("signupVehicleGroup");
  const adminNoteGroup = document.getElementById("adminNoteGroup");
  const signupSubmitBtn = document.getElementById("signupSubmitBtn");
  const authError = document.getElementById("authError");
  const authSuccess = document.getElementById("authSuccess");
  const adminAccessPanel = document.getElementById("adminAccessPanel");
  const adminRequestsList = document.getElementById("adminRequestsList");
  const pendingAdminCount = document.getElementById("pendingAdminCount");

  const currentUserName = document.getElementById("currentUserName");
  const currentUserRole = document.getElementById("currentUserRole");
  const statTotal = document.getElementById("statTotal");
  const statAvailable = document.getElementById("statAvailable");
  const statReserved = document.getElementById("statReserved");
  const statOccupied = document.getElementById("statOccupied");
  const motoLeftGrid = document.getElementById("motoLeftGrid");
  const motoRightGrid = document.getElementById("motoRightGrid");
  const carGrid = document.getElementById("carGrid");
  const busGrid = document.getElementById("busGrid");
  const motoCount = document.getElementById("motoCount");
  const carCount = document.getElementById("carCount");
  const busCount = document.getElementById("busCount");
  const busAlertBox = document.getElementById("busAlertBox");
  const reservationsList = document.getElementById("reservationsList");
  const activeResCount = document.getElementById("activeResCount");
  const activityLog = document.getElementById("activityLog");
  const clearLogBtn = document.getElementById("clearLogBtn");
  const statusFilterSelect = document.getElementById("statusFilter");
  const slotModal = document.getElementById("slotModal");
  const modalTitle = document.getElementById("modalTitle");
  const modalBody = document.getElementById("modalBody");

  function setAuthMessage(errMsg, okMsg = "") {
    authError.style.display = errMsg ? "block" : "none";
    authError.textContent = errMsg || "";
    authSuccess.style.display = okMsg ? "block" : "none";
    authSuccess.textContent = okMsg || "";
  }

  function isValidBaustEduEmail(email) {
    return /^[^\s@]+@(?:[a-z0-9-]+\.)*baust\.edu\.bd$/i.test(String(email || "").trim());
  }

  function updateEmailPlaceholders() {
    const loginEmailEl = document.getElementById("loginEmail");
    const loginRoleEl = document.getElementById("loginRole");
    const signupEmailEl = document.getElementById("signupEmail");
    const signupEmailHintEl = document.getElementById("signupEmailHint");
    const signupRoleEl = document.getElementById("signupRole");

    if (authPortal === "admin") {
      loginEmailEl.placeholder = "e.g. admin@baust.edu.bd";
      signupEmailEl.placeholder = "e.g. name@baust.edu.bd";
      if (signupEmailHintEl) {
        signupEmailHintEl.innerHTML =
          "Required: Official BAUST email only (<strong>e.g. name@baust.edu.bd</strong>)";
      }
    } else {
      const loginRoleVal = loginRoleEl ? loginRoleEl.value : "Student";
      loginEmailEl.placeholder =
        loginRoleVal === "Student" ? "e.g. id@baust.edu.bd" : "e.g. name@baust.edu.bd";

      const roleVal = signupRoleEl ? signupRoleEl.value : "Student";
      const exampleEmail = roleVal === "Student" ? "id@baust.edu.bd" : "name@baust.edu.bd";
      signupEmailEl.placeholder = `e.g. ${exampleEmail}`;
      if (signupEmailHintEl) {
        signupEmailHintEl.innerHTML = `Required: Official BAUST email only (<strong>e.g. ${exampleEmail}</strong>)`;
      }
    }
  }

  function renderAuthUI() {
    signupTabBtn.textContent = authPortal === "admin" ? "Request Access" : "Sign Up";
    const signupEmailLabelEl = document.getElementById("signupEmailLabel");
    if (signupEmailLabelEl) {
      signupEmailLabelEl.innerHTML =
        authPortal === "admin"
          ? 'University edu mail <span style="color:#dc2626;" aria-hidden="true">*</span>'
          : 'BAUST Email <span style="color:#dc2626;" aria-hidden="true">*</span>';
    }

    document.querySelectorAll(".auth-tab").forEach((tab) => {
      const active = tab.dataset.authMode === authMode;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".role-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.portal === authPortal);
    });

    loginForm.style.display = authMode === "login" ? "block" : "none";
    signupForm.style.display = authMode === "signup" ? "block" : "none";
    if (loginRoleGroup) {
      loginRoleGroup.style.display = authPortal === "user" ? "block" : "none";
    }
    signupRoleGroup.style.display = authPortal === "user" ? "block" : "none";
    signupVehicleGroup.style.display = authPortal === "user" ? "block" : "none";
    adminNoteGroup.style.display = authPortal === "admin" ? "block" : "none";
    signupSubmitBtn.textContent =
      authPortal === "admin" ? "Submit Admin Request" : "Create Account";
    updateEmailPlaceholders();
  }

  function createSlotElement(slot) {
    const btn = document.createElement("button");
    btn.type = "button";
    const filteredOut =
      state.statusFilter !== "all" && slot.status !== state.statusFilter;
    btn.className = `slot-btn slot-${slot.status}${filteredOut ? " filtered-out" : ""}`;
    btn.disabled = filteredOut;
    btn.dataset.slotId = slot.id;

    let statusText = "Available";
    let metaText = "Click to reserve";

    if (slot.status === "reserved") {
      const remaining = slot.expiresAt - Date.now();
      statusText = `Reserved • ${formatTime(remaining)}`;
      metaText = slot.holder ? `${slot.holder} (${slot.holderRole || "User"})` : "Reserved";
      if (slot.waitlist.length > 0) {
        metaText += ` (+${slot.waitlist.length} waiting)`;
      }
    } else if (slot.status === "occupied") {
      statusText = "Occupied";
      metaText = slot.holder ? `${slot.holder} (${slot.holderRole || "User"})` : "In use";
    }

    btn.innerHTML = `
      <span class="slot-id">${escapeHtml(slot.id)}</span>
      <span class="slot-status" data-timer-slot="${escapeHtml(slot.id)}">${escapeHtml(statusText)}</span>
      <span class="slot-meta">${escapeHtml(metaText)}</span>
    `;
    btn.addEventListener("click", () => {
      if (filteredOut) return;
      openSlotModal(slot.id);
    });
    return btn;
  }

  function renderBusAlert() {
    const buses = state.slots.filter((s) => s.type === "bus");
    const avail = buses.filter((s) => s.status === "available");

    busAlertBox.className = "alert-box show";
    if (avail.length === 0) {
      busAlertBox.classList.add("alert-danger");
      busAlertBox.innerHTML = `<strong>Capacity Alert:</strong> All ${buses.length} bus slots are currently occupied or reserved. Management should designate an <strong>additional or alternative bus parking area</strong>.`;
    } else {
      busAlertBox.classList.add("alert-success");
      busAlertBox.innerHTML = `<strong>Bus Parking Status:</strong> ${avail.length} of ${buses.length} bus slot(s) currently available (${avail
        .map((s) => s.id)
        .join(", ")}).`;
    }
  }

  function render() {
    if (!state.currentUser) {
      authView.style.display = "flex";
      appView.style.display = "none";
      renderAuthUI();
      return;
    }

    authView.style.display = "none";
    appView.style.display = "block";

    currentUserName.textContent = state.currentUser.name;
    currentUserRole.textContent = state.currentUser.role;
    currentUserRole.className = `role-badge${isAdmin() ? " role-admin" : ""}`;
    clearLogBtn.style.display = isAdmin() ? "inline-flex" : "none";

    const total = state.slots.length;
    const avail = state.slots.filter((s) => s.status === "available").length;
    const res = state.slots.filter((s) => s.status === "reserved").length;
    const occ = state.slots.filter((s) => s.status === "occupied").length;

    statTotal.textContent = total;
    statAvailable.textContent = avail;
    statReserved.textContent = res;
    statOccupied.textContent = occ;

    if (statusFilterSelect) {
      statusFilterSelect.value = state.statusFilter || "all";
    }
    document.querySelectorAll(".stat-filter-btn").forEach((btn) => {
      const active = btn.dataset.statusFilter === (state.statusFilter || "all");
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    document.querySelectorAll(".tab").forEach((tab) => {
      const active = tab.dataset.zone === state.activeZone;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    ["motorcycle", "car", "bus"].forEach((z) => {
      const el = document.getElementById(`zone-${z}`);
      el.classList.toggle("hidden", state.activeZone !== "all" && state.activeZone !== z);
    });

    motoLeftGrid.innerHTML = "";
    motoRightGrid.innerHTML = "";
    carGrid.innerHTML = "";
    busGrid.innerHTML = "";

    const motos = state.slots.filter((s) => s.type === "motorcycle");
    const cars = state.slots.filter((s) => s.type === "car");
    const buses = state.slots.filter((s) => s.type === "bus");

    motos.forEach((s) => {
      const el = createSlotElement(s);
      if (s.side === "left") motoLeftGrid.appendChild(el);
      else motoRightGrid.appendChild(el);
    });
    cars.forEach((s) => carGrid.appendChild(createSlotElement(s)));
    buses.forEach((s) => busGrid.appendChild(createSlotElement(s)));

    const countText = (list) =>
      `${list.filter((s) => s.status === "available").length}/${list.length} Available`;
    motoCount.textContent = countText(motos);
    carCount.textContent = countText(cars);
    busCount.textContent = countText(buses);

    renderBusAlert();

    // Update panel title based on role
    const resPanelTitle = document.getElementById("reservationsPanelTitle");
    if (resPanelTitle) {
      resPanelTitle.textContent = isAdmin()
        ? "All Active Bookings (Admin View)"
        : "My Reservations & Waitlist";
    }

    // Admin sees ALL active bookings (reserved + occupied); others see only their own
    const activeSlots = isAdmin()
      ? state.slots.filter((s) => s.status === "reserved" || s.status === "occupied")
      : state.slots.filter(
          (s) =>
            (s.status === "reserved" || s.status === "occupied") &&
            s.holderEmail === state.currentUser.email
        );
    activeResCount.textContent = activeSlots.length;
    reservationsList.innerHTML = "";

    if (activeSlots.length === 0) {
      reservationsList.innerHTML =
        isAdmin()
          ? '<p class="empty-state">No active bookings in the system.</p>'
          : '<p class="empty-state">You have no active reservations. Click any available slot above to reserve it.</p>';
    } else {
      activeSlots.forEach((slot) => {
        const isReserved = slot.status === "reserved";
        const remaining = isReserved ? slot.expiresAt - Date.now() : null;
        const nextInfo =
          slot.waitlist && slot.waitlist.length > 0
            ? ` • Next in queue: ${slot.waitlist[0].holder}`
            : "";
        const allowed = canManageSlot(slot);
        const item = document.createElement("div");
        item.className = isReserved ? "res-item" : "res-item res-occupied";
        item.innerHTML = `
          <div class="res-info">
            <strong>${escapeHtml(slot.id)} — ${escapeHtml(slot.holder || "N/A")} (${escapeHtml(slot.holderRole || "User")})</strong>
            <div class="res-sub">
              Vehicle: ${escapeHtml(slot.vehicle || "N/A")} •
              Status: <span style="font-weight:600;color:${isReserved ? "var(--res-text, #d97706)" : "var(--occ-text, #dc2626)"}">
                ${isReserved ? "Reserved" : "Occupied"}
              </span>
              ${isReserved ? ` • Waitlist: ${slot.waitlist.length}${escapeHtml(nextInfo)}` : ""}
            </div>
          </div>
          <div class="res-actions">
            ${isReserved ? `<span class="timer-pill" data-timer-pill="${escapeHtml(slot.id)}">${formatTime(remaining)}</span>` : ""}
            ${
              allowed && isReserved
                ? `<button type="button" class="btn btn-small btn-success" data-action="confirm" data-id="${escapeHtml(slot.id)}">Confirm Arrival</button>
                   <button type="button" class="btn btn-small btn-outline" data-action="cancel" data-id="${escapeHtml(slot.id)}">Cancel</button>`
                : allowed && !isReserved
                ? `<button type="button" class="btn btn-small btn-danger" data-action="release" data-id="${escapeHtml(slot.id)}">Release Slot</button>`
                : ""
            }
          </div>
        `;
        reservationsList.appendChild(item);
      });
    }

    activityLog.innerHTML = "";
    if (state.logs.length === 0) {
      activityLog.innerHTML = '<li class="empty-state">No activity recorded yet.</li>';
    } else {
      state.logs.forEach((entry) => {
        const li = document.createElement("li");
        li.innerHTML = `<span class="log-time">[${escapeHtml(entry.time)}]</span>${escapeHtml(entry.text)}`;
        activityLog.appendChild(li);
      });
    }

    // Admin-Only Approval Requests Panel
    if (isAdmin()) {
      adminAccessPanel.style.display = "block";
      const adminUsers = state.users.filter((u) => u.role === "Admin");
      const otherAdmins = adminUsers.filter(
        (u) => u.email.toLowerCase() !== "admin@baust.edu.bd"
      );
      const pendingAdmins = otherAdmins.filter((u) => u.status === "pending");
      const resetRequests = state.users.filter((u) => u.resetRequested === true);
      pendingAdminCount.textContent = pendingAdmins.length + resetRequests.length;
      adminRequestsList.innerHTML = "";

      if (otherAdmins.length === 0 && resetRequests.length === 0) {
        adminRequestsList.innerHTML =
          '<p class="empty-state">No pending Admin access requests.</p>';
      } else {
        resetRequests.forEach((reqUser) => {
          const row = document.createElement("div");
          row.className = "invite-item";
          row.innerHTML = `
            <div>
              <strong>${escapeHtml(reqUser.name)}</strong> (${escapeHtml(reqUser.email)})
              <div class="res-sub">Password Reset Request (${escapeHtml(reqUser.role)})</div>
            </div>
            <div class="res-actions">
              <span class="invite-status slot-reserved">RESET REQUEST</span>
              <button type="button" class="btn btn-small btn-success" data-admin-action="resetpw" data-email="${escapeHtml(reqUser.email)}">Set Temp PW (baust123)</button>
              <button type="button" class="btn btn-small btn-outline" data-admin-action="dismissreset" data-email="${escapeHtml(reqUser.email)}">Dismiss</button>
            </div>
          `;
          adminRequestsList.appendChild(row);
        });
        otherAdmins.forEach((adm) => {
          const row = document.createElement("div");
          row.className = "invite-item";
          const statusClass =
            adm.status === "approved"
              ? "invite-unused"
              : adm.status === "pending"
              ? "slot-reserved"
              : "invite-used";
          row.innerHTML = `
            <div>
              <strong>${escapeHtml(adm.name)}</strong> (${escapeHtml(adm.email)})
              ${adm.note ? `<div class="res-sub">${escapeHtml(adm.note)}</div>` : ""}
            </div>
            <div class="res-actions">
              <span class="invite-status ${statusClass}">${escapeHtml(adm.status.toUpperCase())}</span>
              ${
                adm.status === "pending"
                  ? `<button type="button" class="btn btn-small btn-success" data-admin-action="approve" data-email="${escapeHtml(adm.email)}">Approve</button>
                     <button type="button" class="btn btn-small btn-danger" data-admin-action="reject" data-email="${escapeHtml(adm.email)}">Reject</button>`
                  : adm.email !== state.currentUser.email
                  ? `<button type="button" class="btn btn-small btn-outline" data-admin-action="revoke" data-email="${escapeHtml(adm.email)}">Revoke</button>`
                  : ""
              }
            </div>
          `;
          adminRequestsList.appendChild(row);
        });
      }
    } else {
      adminAccessPanel.style.display = "none";
    }
  }

  function updateCountdownsInPlace() {
    const now = Date.now();
    state.slots.forEach((slot) => {
      if (slot.status !== "reserved" || !slot.expiresAt) return;
      const formatted = formatTime(slot.expiresAt - now);

      const slotStatusEl = document.querySelector(`[data-timer-slot="${slot.id}"]`);
      if (slotStatusEl) slotStatusEl.textContent = `Reserved • ${formatted}`;

      const pillEl = document.querySelector(`[data-timer-pill="${slot.id}"]`);
      if (pillEl) pillEl.textContent = formatted;

      if (slotModal.open && selectedSlotId === slot.id) {
        const modalTimerEl = document.getElementById("modalTimer");
        if (modalTimerEl) modalTimerEl.textContent = formatted;
      }
    });
  }

  function confirmArrival(slotId) {
    const slot = state.slots.find((s) => s.id === slotId);
    if (!slot || slot.status !== "reserved" || !canManageSlot(slot)) return;
    slot.status = "occupied";
    slot.expiresAt = null;
    slot.waitlist = [];
    addLog(`Booking confirmed: ${slot.holder} (${slot.holderRole}) arrived at slot ${slot.id}.`);
    saveSlot(slot);
    saveState();
    render();
  }

  function releaseOrPromote(slotId, reason) {
    const slot = state.slots.find((s) => s.id === slotId);
    if (!slot) return;

    const prevHolder = slot.holder;
    if (slot.waitlist && slot.waitlist.length > 0) {
      const nextUser = slot.waitlist.shift();
      slot.status = "reserved";
      slot.holder = nextUser.holder;
      slot.holderEmail = nextUser.holderEmail;
      slot.holderRole = nextUser.holderRole;
      slot.vehicle = nextUser.vehicle;
      slot.graceMinutes = nextUser.graceMinutes;
      slot.expiresAt = Date.now() + nextUser.graceMinutes * 60 * 1000;
      addLog(
        `${reason} for ${prevHolder} on ${slot.id}. Slot automatically reallocated to next requester: ${nextUser.holder} (${nextUser.holderRole}).`
      );
    } else {
      slot.status = "available";
      slot.holder = null;
      slot.holderEmail = null;
      slot.holderRole = null;
      slot.vehicle = null;
      slot.expiresAt = null;
      slot.waitlist = [];
      addLog(`${reason}: Slot ${slot.id} is now Available.`);
    }
    saveSlot(slot);
    saveState();
    render();
  }

  function showModalError(msg) {
    const box = document.getElementById("modalError");
    if (!box) return;
    box.textContent = msg;
    box.style.display = "block";
  }

  function openSlotModal(slotId) {
    const slot = state.slots.find((s) => s.id === slotId);
    if (!slot || !state.currentUser) return;
    slotModal.classList.remove("modal-profile");
    modalMode = "slot";
    selectedSlotId = slotId;

    const user = state.currentUser;
    const adminUser = isAdmin();

    if (slot.status === "available") {
      if (!adminUser) {
        const existingUserSlot = findActiveUserSlot(user.email, slot.id);
        if (existingUserSlot) {
          modalTitle.textContent = `Slot ${slot.id} — Booking Limit Reached`;
          modalBody.innerHTML = `
            <div class="modal-error" style="display:block;">
              You already have an active <strong>${escapeHtml(existingUserSlot.status)}</strong> booking on slot <strong>${escapeHtml(existingUserSlot.id)}</strong> (${escapeHtml(existingUserSlot.vehicle || "N/A")}).<br />
              Only <strong>1 active slot per user</strong> is allowed at a time. Please cancel or release slot <strong>${escapeHtml(existingUserSlot.id)}</strong> first.
            </div>
            <div class="modal-footer">
              <button type="button" id="closeLimitModalBtn" class="btn btn-primary">OK</button>
            </div>
          `;
          const closeLimitBtn = document.getElementById("closeLimitModalBtn");
          if (closeLimitBtn) closeLimitBtn.addEventListener("click", () => slotModal.close());
          slotModal.showModal();
          return;
        }
      }
      modalTitle.textContent = `Reserve Slot ${slot.id} (${slot.type.toUpperCase()})`;
      modalBody.innerHTML = `
        <div id="modalError" class="modal-error" style="display:none;"></div>
        <div class="form-group">
          <label for="holderInput">User Name</label>
          <input id="holderInput" type="text" required value="${escapeHtml(adminUser ? "" : user.name)}" ${adminUser ? 'placeholder="Driver / User Name"' : "readonly"} />
        </div>
        <div class="form-group">
          <label for="vehicleInput">Vehicle Number</label>
          <input id="vehicleInput" type="text" required value="${escapeHtml(adminUser ? "" : user.vehicle || "")}" placeholder="e.g. DHA-LA-4521" />
        </div>
        <div class="form-group">
          <label for="graceSelect">Reservation Grace Period</label>
          <select id="graceSelect">
            <option value="10">10 Minutes</option>
            <option value="15">15 Minutes</option>
          </select>
        </div>
        <div class="modal-footer">
          ${
            adminUser
              ? '<button type="button" id="occupyDirectBtn" class="btn btn-outline">Assign Occupied</button>'
              : ""
          }
          <button type="submit" class="btn btn-primary">Reserve Slot</button>
        </div>
      `;

      const occupyBtn = document.getElementById("occupyDirectBtn");
      if (occupyBtn) {
        occupyBtn.addEventListener("click", () => {
          const holder = document.getElementById("holderInput").value.trim() || "Assigned Vehicle";
          const vehicle = document.getElementById("vehicleInput").value.trim() || "N/A";
          const dup = findActiveVehicleSlot(vehicle, slot.id);
          if (dup) {
            showModalError(`Vehicle "${vehicle}" is already ${dup.status} in slot ${dup.id}.`);
            return;
          }
          slot.status = "occupied";
          slot.holder = holder;
          slot.holderEmail = user.email;
          slot.holderRole = "Admin Assigned";
          slot.vehicle = vehicle;
          slot.expiresAt = null;
          slot.waitlist = [];
          addLog(`Admin assigned ${holder} (${vehicle}) to slot ${slot.id} (Occupied).`);
          saveSlot(slot);
          saveState();
          slotModal.close();
          render();
        });
      }
    } else if (slot.status === "reserved") {
      const remaining = formatTime(slot.expiresAt - Date.now());
      const queueNames =
        slot.waitlist.length > 0
          ? slot.waitlist.map((w, idx) => `${idx + 1}. ${w.holder} (${w.vehicle})`).join(", ")
          : "None";
      const allowed = canManageSlot(slot);

      modalTitle.textContent = `Slot ${slot.id} — Reserved`;
      modalBody.innerHTML = `
        <div id="modalError" class="modal-error" style="display:none;"></div>
        <p><strong>Reserved By:</strong> ${escapeHtml(slot.holder)} (${escapeHtml(slot.holderRole || "User")})</p>
        <p><strong>Vehicle:</strong> ${escapeHtml(slot.vehicle || "N/A")}</p>
        <p><strong>Time Remaining:</strong> <span id="modalTimer">${remaining}</span></p>
        <p><strong>Waitlist Queue (${slot.waitlist.length}):</strong> ${escapeHtml(queueNames)}</p>
        <hr style="margin: 0.9rem 0; border: 0; border-top: 1px solid var(--border);" />
        <div class="form-group">
          <label for="waitVehicleInput">Request This Slot (Join Waitlist Queue)</label>
          <input id="waitVehicleInput" type="text" value="${escapeHtml(user.vehicle || "")}" placeholder="Your vehicle number (e.g. DHA-LA-8821)" />
        </div>
        <div class="modal-footer">
          <button type="button" id="joinWaitlistBtn" class="btn btn-outline">Join Queue</button>
          ${
            allowed
              ? `<button type="button" id="modalCancelResBtn" class="btn btn-danger">Cancel Booking</button>
                 <button type="button" id="modalConfirmBtn" class="btn btn-success">Confirm Arrival</button>`
              : ""
          }
        </div>
      `;

      const confirmBtn = document.getElementById("modalConfirmBtn");
      if (confirmBtn) {
        confirmBtn.addEventListener("click", () => {
          confirmArrival(slot.id);
          slotModal.close();
        });
      }
      const cancelBtn = document.getElementById("modalCancelResBtn");
      if (cancelBtn) {
        cancelBtn.addEventListener("click", () => {
          releaseOrPromote(slot.id, `Reservation cancelled by ${user.name}`);
          slotModal.close();
        });
      }
      document.getElementById("joinWaitlistBtn").addEventListener("click", () => {
        if (!adminUser) {
          const existingUserSlot = findActiveUserSlot(user.email, slot.id);
          if (existingUserSlot) {
            showModalError(
              `You already hold active slot ${existingUserSlot.id}. Release or cancel it before requesting another slot.`
            );
            return;
          }
        }
        const wVehicle = document.getElementById("waitVehicleInput").value.trim() || "N/A";
        const alreadyInQueue = slot.waitlist.some((w) => w.holderEmail === user.email);
        if (alreadyInQueue || slot.holderEmail === user.email) {
          showModalError(`You already hold or are queued for slot ${slot.id}.`);
          return;
        }
        slot.waitlist.push({
          holder: user.name,
          holderEmail: user.email,
          holderRole: user.role,
          vehicle: wVehicle,
          graceMinutes: 10
        });
        addLog(
          `${user.name} (${user.role}) joined the priority waitlist for slot ${slot.id}.`
        );
        saveSlot(slot);
        saveState();
        slotModal.close();
        render();
      });
    } else {
      const allowed = canManageSlot(slot);
      modalTitle.textContent = `Slot ${slot.id} — Occupied`;
      modalBody.innerHTML = `
        <p><strong>Occupant:</strong> ${escapeHtml(slot.holder || "N/A")} (${escapeHtml(slot.holderRole || "User")})</p>
        <p><strong>Vehicle:</strong> ${escapeHtml(slot.vehicle || "N/A")}</p>
        <div class="modal-footer">
          ${
            allowed
              ? '<button type="button" id="releaseSlotBtn" class="btn btn-danger">Vehicle Left (Release Slot)</button>'
              : '<span style="font-size:0.82rem;color:var(--muted);">Only the occupant or Admin can release this slot.</span>'
          }
        </div>
      `;
      const releaseBtn = document.getElementById("releaseSlotBtn");
      if (releaseBtn) {
        releaseBtn.addEventListener("click", () => {
          releaseOrPromote(slot.id, "Vehicle departed");
          slotModal.close();
        });
      }
    }

    slotModal.showModal();
  }

  // Auth Events
  document.querySelectorAll(".auth-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      authMode = tab.dataset.authMode;
      setAuthMessage("", "");
      renderAuthUI();
    });
  });

  document.querySelectorAll(".role-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      authPortal = btn.dataset.portal;
      authMode = "login";
      loginForm.reset();
      signupForm.reset();
      setAuthMessage("", "");
      renderAuthUI();
    });
  });

  document.getElementById("loginRole").addEventListener("change", updateEmailPlaceholders);
  document.getElementById("signupRole").addEventListener("change", updateEmailPlaceholders);

  const eyeOpenSvg = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
  const eyeClosedSvg = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;

  document.querySelectorAll(".toggle-pw-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.dataset.target);
      if (!input) return;
      const showing = input.type === "text";
      input.type = showing ? "password" : "text";
      btn.innerHTML = showing ? eyeOpenSvg : eyeClosedSvg;
      btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
      btn.title = showing ? "Show password" : "Hide password";
    });
  });

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("loginEmail").value.trim().toLowerCase();
    const password = document.getElementById("loginPassword").value;

    const user = state.users.find((u) => u.email.toLowerCase() === email);
    if (!user) {
      setAuthMessage("Invalid university edu mail or password.");
      return;
    }

    let authenticated = false;
    if (auth) {
      try {
        await auth.signInWithEmailAndPassword(email, password);
        authenticated = true;
      } catch (err) {
        if (user.password && user.password === password) {
          authenticated = true;
          if (password.length >= 6) {
            auth.createUserWithEmailAndPassword(email, password).catch(() => {});
          }
        }
      }
    } else if (user.password && user.password === password) {
      authenticated = true;
    }

    if (!authenticated) {
      setAuthMessage("Invalid university edu mail or password.");
      return;
    }
    if (authPortal === "admin" && user.role !== "Admin") {
      setAuthMessage("This account is not an Admin account. Switch to Student / Teacher / Staff.");
      return;
    }
    if (authPortal === "user" && user.role === "Admin") {
      setAuthMessage("Admin accounts must log in through the Admin Control portal.");
      return;
    }
    if (authPortal === "user") {
      const selectedLoginRole = document.getElementById("loginRole").value;
      if (user.role !== selectedLoginRole) {
        setAuthMessage(
          `This account is registered as ${user.role}. Please select "${user.role}" in the Role dropdown.`
        );
        return;
      }
    }
    if (user.role === "Admin" && user.status === "pending") {
      setAuthMessage("Your Admin access request is pending approval from the Main Admin.");
      return;
    }
    if (user.role === "Admin" && user.status === "rejected") {
      setAuthMessage("Your Admin access request was declined by the Main Admin.");
      return;
    }

    state.currentUser = {
      name: user.name,
      email: user.email,
      role: user.role,
      vehicle: user.vehicle || ""
    };
    state.activeZone = "all";
    state.statusFilter = "all";
    addLog(`${user.name} (${user.role}) logged in.`);
    saveState();
    loginForm.reset();
    setAuthMessage("", "");
    render();
  });

  signupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("signupName").value.trim();
    const role = authPortal === "admin" ? "Admin" : document.getElementById("signupRole").value;
    const email = document.getElementById("signupEmail").value.trim().toLowerCase();
    const vehicle = document.getElementById("signupVehicle").value.trim();
    const note = document.getElementById("signupNote").value.trim();
    const password = document.getElementById("signupPassword").value;

    if (!name || !email || password.length < 6) {
      setAuthMessage("Please fill all required fields (password minimum 6 characters).");
      return;
    }

    if (!isValidBaustEduEmail(email)) {
      setAuthMessage(
        "Registration requires an official BAUST email ending with @baust.edu.bd (e.g. id@baust.edu.bd)."
      );
      return;
    }

    const exists = state.users.some((u) => u.email.toLowerCase() === email);
    if (exists) {
      setAuthMessage("An account with this email already exists. Please log in.");
      return;
    }

    if (auth) {
      try {
        await auth.createUserWithEmailAndPassword(email, password);
        await auth.signOut();
      } catch (err) {
        if (err && err.code === "auth/email-already-in-use") {
          setAuthMessage("This email is already registered. Please log in or use Forgot Password.");
          return;
        }
        if (err && err.code === "auth/weak-password") {
          setAuthMessage("Password must be at least 6 characters.");
          return;
        }
        setAuthMessage(err?.message || "Could not create account. Please try again.");
        return;
      }
    }

    const isAdminRequest = authPortal === "admin";
    const newUser = {
      name,
      email,
      password,
      role,
      status: isAdminRequest ? "pending" : "approved",
      note: isAdminRequest ? note || "Admin Access Requested" : "",
      vehicle: isAdminRequest ? "" : vehicle
    };
    state.users.push(newUser);
    addLog(
      isAdminRequest
        ? `Admin access request submitted by ${name} (${email}) — awaiting Main Admin approval.`
        : `New ${role} account registered: ${name} (${email}).`
    );
    saveUser(newUser);
    saveState();
    signupForm.reset();

    authMode = "login";
    document.getElementById("loginEmail").value = email;
    document.getElementById("loginPassword").value = "";
    setAuthMessage(
      "",
      isAdminRequest
        ? "Admin access request submitted! Wait for Main Admin approval before logging in."
        : "Account created successfully! Please log in with your email/ID and password."
    );
    render();
  });

  adminRequestsList.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-admin-action]");
    if (!btn || !isAdmin()) return;
    const { adminAction, email } = btn.dataset;

    if (adminAction === "resetpw" || adminAction === "dismissreset") {
      const reqTarget = state.users.find(
        (u) => u.email.toLowerCase() === email.toLowerCase()
      );
      if (!reqTarget) return;
      if (adminAction === "resetpw") {
        reqTarget.password = "baust123";
        reqTarget.resetRequested = false;
        addLog(`Admin reset password for ${reqTarget.name} (${reqTarget.email}) to temporary password.`);
      } else {
        reqTarget.resetRequested = false;
        addLog(`Admin dismissed password reset request for ${reqTarget.email}.`);
      }
      saveUser(reqTarget);
      saveState();
      render();
      return;
    }

    const target = state.users.find(
      (u) => u.role === "Admin" && u.email.toLowerCase() === email.toLowerCase()
    );
    if (!target) return;

    if (adminAction === "approve") {
      target.status = "approved";
      addLog(`Main Admin approved Admin access for ${target.name} (${target.email}).`);
      saveUser(target);
    } else if (adminAction === "reject") {
      target.status = "rejected";
      addLog(`Main Admin declined Admin access request from ${target.name} (${target.email}).`);
      saveUser(target);
    } else if (adminAction === "revoke") {
      state.users = state.users.filter((u) => u.email !== target.email);
      addLog(`Main Admin revoked Admin access for ${target.name} (${target.email}).`);
      deleteUser(target.email);
    }
    saveState();
    render();
  });

  function performLogout() {
    if (state.currentUser) {
      addLog(`${state.currentUser.name} logged out.`);
    }
    closeAccountMenu();
    state.currentUser = null;
    state.activeZone = "all";
    state.statusFilter = "all";
    saveState();
    render();
  }

  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) logoutBtn.addEventListener("click", performLogout);

  // 3-Dot Account Menu
  const accountMenuWrap = document.getElementById("accountMenuWrap");
  const accountMenuBtn = document.getElementById("accountMenuBtn");
  const accountDropdown = document.getElementById("accountDropdown");

  function closeAccountMenu() {
    if (!appView || !accountMenuBtn) return;
    appView.classList.remove("sidebar-open");
    accountMenuBtn.setAttribute("aria-expanded", "false");
  }

  function getDeptShortCode(dept) {
    const match = String(dept || "").match(/\(([A-Z]+)\)/);
    if (match) return match[1];
    if (String(dept || "").toLowerCase().includes("admin")) return "ADMIN";
    return "";
  }

  function getUserInitials(name) {
    const parts = String(name || "U").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function resizeImageToDataUrl(file, maxDim = 160) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  let pendingProfileAvatar = null;

  function openProfileModal() {
    if (!state.currentUser) return;
    modalMode = "profile";
    selectedSlotId = null;
    slotModal.classList.add("modal-profile");

    const userRec =
      state.users.find((x) => x.email.toLowerCase() === state.currentUser.email.toLowerCase()) ||
      state.currentUser;
    const u = { ...state.currentUser, ...userRec };
    pendingProfileAvatar = u.avatar || "";

    const deptList = [
      "Department of Computer Science and Engineering (CSE)",
      "Department of Electrical and Electronic Engineering (EEE)",
      "Department of Mechanical Engineering (ME)",
      "Department of Civil Engineering (CE)",
      "Department of Industrial and Production Engineering (IPE)",
      "Department of Business Administration (DBA)",
      "Department of English",
      "Department of Arts and Sciences",
      "Administration / Security Office",
      "Other"
    ];
    const currentDept = u.department || "";
    const deptShort = getDeptShortCode(currentDept);
    const headerChip = deptShort ? `${deptShort} • ${u.role.toUpperCase()}` : u.role.toUpperCase();

    modalTitle.innerHTML = `
      <div class="profile-header-title">
        <span class="profile-header-badge-icon">👤</span>
        <div>
          <div style="font-size:1.05rem;font-weight:700;">
            Profile &amp; Account Settings
            <span class="profile-role-chip">${escapeHtml(headerChip)}</span>
          </div>
          <div class="profile-header-sub">${escapeHtml(u.email)}</div>
        </div>
      </div>
    `;

    const avatarInner = pendingProfileAvatar
      ? `<img src="${escapeHtml(pendingProfileAvatar)}" alt="Profile avatar" />`
      : `<span class="profile-avatar-initials">${escapeHtml(getUserInitials(u.name))}</span>
         <span class="profile-avatar-role">${escapeHtml(u.role)}</span>`;

    modalBody.innerHTML = `
      <div id="modalError" class="modal-error" style="display:none;"></div>
      <div id="modalSuccess" class="modal-success" style="display:none;"></div>

      <div class="profile-photo-card">
        <div class="profile-avatar-wrap">
          <div class="profile-avatar-circle" id="profileAvatarPreview">${avatarInner}</div>
          <button type="button" id="profileCamBtn" class="profile-cam-btn" title="Change photo" aria-label="Change photo">📷</button>
          <input type="file" id="profilePhotoInput" accept="image/jpeg,image/png,image/webp" hidden />
        </div>
        <div class="profile-photo-info">
          <h4>Profile Photo</h4>
          <p>Upload your official BAUST photo (JPG, PNG, or WebP). Automatically resized for fast cloud sync.</p>
          <div class="profile-photo-actions">
            <button type="button" id="profileSelectPhotoBtn" class="btn btn-small btn-outline">Select Photo</button>
            <button type="button" id="profileRemovePhotoBtn" class="btn btn-small btn-outline" style="${pendingProfileAvatar ? "" : "display:none;"}color:#dc2626;border-color:#fecaca;">Remove</button>
          </div>
        </div>
      </div>

      <div class="profile-summary-grid">
        <div class="profile-info-card">
          <div class="profile-info-label">Assigned Role</div>
          <div class="profile-info-value">
            <span class="role-badge${u.role === "Admin" ? " role-admin" : ""}">${escapeHtml(u.role)}</span>
          </div>
          <div class="profile-info-sub">${escapeHtml(u.email)}</div>
        </div>
        <div class="profile-info-card">
          <div class="profile-info-label">Department &amp; ID</div>
          <div class="profile-info-value">${escapeHtml(currentDept || "Department not set")}</div>
          <div class="profile-info-sub">${escapeHtml(u.uniId ? `ID: ${u.uniId}` : "ID not set")}</div>
        </div>
      </div>

      <div class="form-group">
        <label for="profileName">Full Name <span style="color:#dc2626;">*</span></label>
        <input id="profileName" type="text" required value="${escapeHtml(u.name)}" placeholder="Enter your full name" />
      </div>

      <div class="profile-form-grid">
        <div class="form-group">
          <label for="profileUniId">${u.role === "Student" ? "Student ID" : "Employee / University ID"}</label>
          <input id="profileUniId" type="text" value="${escapeHtml(u.uniId || "")}" placeholder="e.g. BAUST-220201076" />
        </div>
        <div class="form-group">
          <label for="profilePhone">Contact Number</label>
          <input id="profilePhone" type="tel" value="${escapeHtml(u.phone || "")}" placeholder="e.g. +880 17XX-XXXXXX" />
        </div>
      </div>

      <div class="form-group">
        <label for="profileDept">Department</label>
        <select id="profileDept">
          <option value="">-- Select Department --</option>
          ${deptList
            .map(
              (d) =>
                `<option value="${escapeHtml(d)}"${currentDept === d ? " selected" : ""}>${escapeHtml(d)}</option>`
            )
            .join("")}
        </select>
      </div>

      <div class="form-group">
        <label for="profileVehicle">Default Vehicle Number</label>
        <input id="profileVehicle" type="text" value="${escapeHtml(u.vehicle || "")}" placeholder="e.g. DHA-LA-4521" />
      </div>

      <div class="modal-footer">
        <button type="button" id="cancelProfileBtn" class="btn btn-outline">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Changes</button>
      </div>
    `;

    const photoInput = document.getElementById("profilePhotoInput");
    const previewEl = document.getElementById("profileAvatarPreview");
    const removeBtn = document.getElementById("profileRemovePhotoBtn");

    document.getElementById("profileSelectPhotoBtn").addEventListener("click", () => photoInput.click());
    document.getElementById("profileCamBtn").addEventListener("click", () => photoInput.click());
    document.getElementById("cancelProfileBtn").addEventListener("click", () => slotModal.close());

    removeBtn.addEventListener("click", () => {
      pendingProfileAvatar = "";
      previewEl.innerHTML = `
        <span class="profile-avatar-initials">${escapeHtml(getUserInitials(u.name))}</span>
        <span class="profile-avatar-role">${escapeHtml(u.role)}</span>
      `;
      removeBtn.style.display = "none";
      photoInput.value = "";
    });

    photoInput.addEventListener("change", async () => {
      const file = photoInput.files && photoInput.files[0];
      if (!file) return;
      if (file.size > 3 * 1024 * 1024) {
        showModalError("Please select an image smaller than 3 MB.");
        return;
      }
      try {
        const dataUrl = await resizeImageToDataUrl(file, 160);
        pendingProfileAvatar = dataUrl;
        previewEl.innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="Profile avatar" />`;
        removeBtn.style.display = "inline-flex";
      } catch {
        showModalError("Could not process that image. Please try another JPG/PNG/WebP.");
      }
    });

    slotModal.showModal();
  }

  function openChangePasswordModal() {
    if (!state.currentUser) return;
    slotModal.classList.remove("modal-profile");
    modalMode = "password";
    selectedSlotId = null;
    modalTitle.textContent = "Change Password";
    modalBody.innerHTML = `
      <div id="modalError" class="modal-error" style="display:none;"></div>
      <div id="modalSuccess" class="modal-success" style="display:none;"></div>
      <div class="form-group">
        <label for="currentPwInput">Current Password</label>
        <div class="password-field">
          <input id="currentPwInput" type="password" required placeholder="Enter current password" />
          <button type="button" class="toggle-pw-btn" data-target="currentPwInput" aria-label="Show password" title="Show password">${eyeOpenSvg}</button>
        </div>
      </div>
      <div class="form-group">
        <label for="newPwInput">New Password</label>
        <div class="password-field">
          <input id="newPwInput" type="password" required minlength="6" placeholder="Minimum 6 characters" />
          <button type="button" class="toggle-pw-btn" data-target="newPwInput" aria-label="Show password" title="Show password">${eyeOpenSvg}</button>
        </div>
      </div>
      <div class="form-group">
        <label for="confirmPwInput">Confirm New Password</label>
        <div class="password-field">
          <input id="confirmPwInput" type="password" required minlength="6" placeholder="Re-enter new password" />
          <button type="button" class="toggle-pw-btn" data-target="confirmPwInput" aria-label="Show password" title="Show password">${eyeOpenSvg}</button>
        </div>
      </div>
      <div class="modal-footer">
        <button type="submit" class="btn btn-primary">Update Password</button>
      </div>
    `;
    modalBody.querySelectorAll(".toggle-pw-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const input = document.getElementById(btn.dataset.target);
        if (!input) return;
        const showing = input.type === "text";
        input.type = showing ? "password" : "text";
        btn.innerHTML = showing ? eyeOpenSvg : eyeClosedSvg;
        btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
        btn.title = showing ? "Show password" : "Hide password";
      });
    });
    slotModal.showModal();
  }

  const closeSidebarBtn = document.getElementById("closeSidebarBtn");
  if (closeSidebarBtn) {
    closeSidebarBtn.addEventListener("click", closeAccountMenu);
  }

  if (accountMenuBtn && accountDropdown) {
    accountMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = !appView.classList.contains("sidebar-open");
      appView.classList.toggle("sidebar-open", willOpen);
      accountMenuBtn.setAttribute("aria-expanded", String(willOpen));
    });

    accountDropdown.addEventListener("click", (e) => {
      const item = e.target.closest("button[data-menu-action]");
      if (!item) return;
      const action = item.dataset.menuAction;
      closeAccountMenu();
      if (action === "profile") openProfileModal();
      else if (action === "password") openChangePasswordModal();
      else if (action === "logout") performLogout();
    });

    document.addEventListener("click", (e) => {
      if (
        appView.classList.contains("sidebar-open") &&
        !accountDropdown.contains(e.target) &&
        !accountMenuBtn.contains(e.target)
      ) {
        closeAccountMenu();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAccountMenu();
    });
  }

  function openForgotPasswordModal() {
    slotModal.classList.remove("modal-profile");
    modalMode = "forgot";
    selectedSlotId = null;
    const prefillEmail = (document.getElementById("loginEmail")?.value || "").trim();
    modalTitle.textContent = "Forgot Password";
    modalBody.innerHTML = `
      <div id="modalError" class="modal-error" style="display:none;"></div>
      <div id="modalSuccess" class="modal-success" style="display:none;"></div>
      <p style="font-size:0.88rem;color:var(--muted);margin-bottom:0.85rem;">
        Enter your registered <strong>@baust.edu.bd</strong> email. We will send an official password reset link directly to your inbox.
      </p>
      <div class="form-group">
        <label for="forgotEmailInput">University edu mail <span style="color:#dc2626;">*</span></label>
        <input id="forgotEmailInput" type="email" required value="${escapeHtml(prefillEmail)}" placeholder="e.g. id@baust.edu.bd" />
      </div>
      <div class="modal-footer">
        <button type="submit" class="btn btn-primary">Send Reset Link to Email</button>
      </div>
    `;
    slotModal.showModal();
  }

  const forgotPasswordBtn = document.getElementById("forgotPasswordBtn");
  if (forgotPasswordBtn) {
    forgotPasswordBtn.addEventListener("click", openForgotPasswordModal);
  }

  // Reservation / Account Modal Form Submit
  document.getElementById("slotForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    if (modalMode === "forgot") {
      const email = document.getElementById("forgotEmailInput").value.trim().toLowerCase();
      if (!email) {
        showModalError("Please enter your University edu mail.");
        return;
      }
      const userRec = state.users.find((u) => u.email.toLowerCase() === email);
      if (!userRec) {
        showModalError("No account found with this email. Please Sign Up first.");
        return;
      }
      if (!auth) {
        showModalError("Email reset service is unavailable offline. Please try again online.");
        return;
      }
      try {
        // Ensure legacy RTDB accounts created before Firebase Auth exist in Firebase Auth before sending reset email
        if (userRec.password) {
          const tempSeedPw =
            userRec.password.length >= 6 ? userRec.password : `${userRec.password}00`;
          try {
            await auth.createUserWithEmailAndPassword(email, tempSeedPw);
            await auth.signOut();
          } catch (_) {
            // Already exists in Firebase Auth; proceed to send reset email
          }
        }
        await auth.sendPasswordResetEmail(email);
        addLog(`Password reset email sent to ${email}.`);
        saveState();
        document.getElementById("loginEmail").value = email;
        document.getElementById("loginPassword").value = "";
        modalTitle.textContent = "Check Your University Inbox";
        modalBody.innerHTML = `
          <div style="text-align:center;padding:0.5rem 0;">
            <div style="width:52px;height:52px;margin:0 auto 0.85rem;border-radius:50%;background:#dcfce7;color:#15803d;display:flex;align-items:center;justify-content:center;font-size:1.6rem;font-weight:700;">✓</div>
            <p style="font-size:0.95rem;font-weight:600;color:var(--text);margin-bottom:0.4rem;">
              Password reset link sent!
            </p>
            <p style="font-size:0.86rem;color:var(--muted);margin-bottom:0.9rem;">
              We sent a reset link to <strong>${escapeHtml(email)}</strong>.<br />
              Open the email from <strong>BAUST Smart Parking</strong> and click the link to set a new password.
            </p>
            <p style="font-size:0.8rem;color:var(--muted);background:#f8fafc;border:1px solid var(--border);border-radius:8px;padding:0.55rem 0.75rem;margin-bottom:1rem;">
              Didn&apos;t see it? Check your <strong>Spam / Junk</strong> folder or wait 1 minute.
            </p>
            <div class="modal-footer" style="justify-content:center;gap:0.6rem;">
              <button type="button" id="resendResetBtn" class="btn btn-outline">Resend Email</button>
              <button type="button" id="doneResetBtn" class="btn btn-primary">Back to Log In</button>
            </div>
          </div>
        `;
        const doneBtn = document.getElementById("doneResetBtn");
        if (doneBtn) doneBtn.addEventListener("click", () => slotModal.close());
        const resendBtn = document.getElementById("resendResetBtn");
        if (resendBtn) {
          resendBtn.addEventListener("click", async () => {
            resendBtn.disabled = true;
            resendBtn.textContent = "Sending...";
            try {
              await auth.sendPasswordResetEmail(email);
              resendBtn.textContent = "Sent Again ✓";
            } catch {
              resendBtn.textContent = "Try Again";
              resendBtn.disabled = false;
            }
          });
        }
      } catch (err) {
        if (err && err.code === "auth/user-not-found") {
          showModalError("No account found with this email. Please Sign Up first.");
        } else if (err && err.code === "auth/invalid-email") {
          showModalError("Please enter a valid University edu mail.");
        } else {
          showModalError(err?.message || "Failed to send password reset email.");
        }
      }
      return;
    }

    if (!state.currentUser) return;

    if (modalMode === "profile") {
      const newName = document.getElementById("profileName").value.trim();
      const newUniId = (document.getElementById("profileUniId")?.value || "").trim();
      const newPhone = (document.getElementById("profilePhone")?.value || "").trim();
      const newDept = (document.getElementById("profileDept")?.value || "").trim();
      const newVehicle = document.getElementById("profileVehicle").value.trim();
      if (!newName) {
        showModalError("Full Name cannot be empty.");
        return;
      }
      state.currentUser.name = newName;
      state.currentUser.uniId = newUniId;
      state.currentUser.phone = newPhone;
      state.currentUser.department = newDept;
      state.currentUser.vehicle = newVehicle;
      state.currentUser.avatar = pendingProfileAvatar || "";
      const userRec = state.users.find(
        (u) => u.email.toLowerCase() === state.currentUser.email.toLowerCase()
      );
      if (userRec) {
        userRec.name = newName;
        userRec.uniId = newUniId;
        userRec.phone = newPhone;
        userRec.department = newDept;
        userRec.vehicle = newVehicle;
        userRec.avatar = pendingProfileAvatar || "";
        saveUser(userRec);
      }
      addLog(`${newName} updated profile settings.`);
      saveState();
      slotModal.close();
      render();
      return;
    }

    if (modalMode === "password") {
      const currentPw = document.getElementById("currentPwInput").value;
      const newPw = document.getElementById("newPwInput").value;
      const confirmPw = document.getElementById("confirmPwInput").value;
      const userRec = state.users.find(
        (u) => u.email.toLowerCase() === state.currentUser.email.toLowerCase()
      );
      if (newPw.length < 6) {
        showModalError("New password must be at least 6 characters.");
        return;
      }
      if (newPw !== confirmPw) {
        showModalError("New password and confirm password do not match.");
        return;
      }
      if (auth) {
        try {
          const cred = await auth.signInWithEmailAndPassword(state.currentUser.email, currentPw);
          if (cred && cred.user) {
            await cred.user.updatePassword(newPw);
          }
        } catch (err) {
          if (userRec && userRec.password === currentPw) {
            userRec.password = newPw;
          } else {
            showModalError("Current password is incorrect.");
            return;
          }
        }
      } else if (!userRec || userRec.password !== currentPw) {
        showModalError("Current password is incorrect.");
        return;
      }
      if (userRec) {
        userRec.password = newPw;
        saveUser(userRec);
      }
      addLog(`${state.currentUser.name} changed account password.`);
      saveState();
      slotModal.close();
      render();
      return;
    }

    const slot = state.slots.find((s) => s.id === selectedSlotId);
    if (!slot || slot.status !== "available") return;

    const holder = document.getElementById("holderInput").value.trim();
    const vehicle = document.getElementById("vehicleInput").value.trim();
    const graceMinutes = Number(document.getElementById("graceSelect").value) || 10;

    if (!holder || !vehicle) {
      showModalError("Please enter both User Name and Vehicle Number.");
      return;
    }

    if (!isAdmin()) {
      const existingUserSlot = findActiveUserSlot(state.currentUser.email, slot.id);
      if (existingUserSlot) {
        showModalError(
          `You already have an active ${existingUserSlot.status} booking on slot ${existingUserSlot.id}. Only 1 active slot per user is allowed.`
        );
        return;
      }
    }

    const dup = findActiveVehicleSlot(vehicle, slot.id);
    if (dup) {
      showModalError(`Vehicle "${vehicle}" is already ${dup.status} in slot ${dup.id}.`);
      return;
    }

    slot.status = "reserved";
    slot.holder = holder;
    slot.holderEmail = state.currentUser.email;
    slot.holderRole = state.currentUser.role;
    slot.vehicle = vehicle;
    slot.graceMinutes = graceMinutes;
    slot.expiresAt = Date.now() + graceMinutes * 60 * 1000;
    slot.waitlist = [];

    addLog(
      `Booked slot ${slot.id} for ${holder} (${slot.holderRole}, ${vehicle}) with a ${graceMinutes}-minute countdown.`
    );
    saveSlot(slot);
    saveState();
    slotModal.close();
    render();
  });

  reservationsList.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === "confirm") confirmArrival(id);
    if (action === "cancel") {
      const slot = state.slots.find((s) => s.id === id);
      if (slot && canManageSlot(slot)) {
        releaseOrPromote(id, `Reservation cancelled by ${state.currentUser.name}`);
      }
    }
    if (action === "release") {
      const slot = state.slots.find((s) => s.id === id);
      if (slot && canManageSlot(slot)) {
        releaseOrPromote(id, `Vehicle departed (released by ${state.currentUser.name})`);
      }
    }
  });

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.activeZone = tab.dataset.zone;
      saveState();
      render();
    });
  });

  if (statusFilterSelect) {
    statusFilterSelect.addEventListener("change", () => {
      state.statusFilter = statusFilterSelect.value;
      saveState();
      render();
    });
  }

  document.querySelectorAll(".stat-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetFilter = btn.dataset.statusFilter || "all";
      state.statusFilter =
        targetFilter !== "all" && state.statusFilter === targetFilter ? "all" : targetFilter;
      saveState();
      render();
    });
  });

  clearLogBtn.addEventListener("click", () => {
    if (!isAdmin()) return;
    state.logs = [];
    clearCloudLogs();
    saveState();
    render();
  });

  document.getElementById("closeModalBtn").addEventListener("click", () => {
    slotModal.close();
  });

  slotModal.addEventListener("click", (e) => {
    if (e.target === slotModal) slotModal.close();
  });

  setInterval(() => {
    const now = Date.now();
    let expiredAny = false;

    state.slots.forEach((slot) => {
      if (slot.status === "reserved" && slot.expiresAt && now >= slot.expiresAt) {
        if (slotModal.open && selectedSlotId === slot.id) {
          slotModal.close();
        }
        releaseOrPromote(slot.id, "Timer expired (Auto-Cancelled)");
        expiredAny = true;
      }
    });

    if (!expiredAny && state.currentUser && state.slots.some((s) => s.status === "reserved")) {
      updateCountdownsInPlace();
    }
  }, 1000);

  function initFirebaseSync() {
    if (!db) return;

    const baseSlots = createInitialState().slots;
    db.ref("slots").on("value", (snap) => {
      if (!snap.exists()) {
        state.slots.forEach((s) => saveSlot(s));
        return;
      }
      const remoteMap = snap.val() || {};
      if (!remoteMap["M25"] || !remoteMap["C15"] || !remoteMap["B10"]) {
        const cleanMap = {};
        baseSlots.forEach((s) => {
          cleanMap[s.id] = s;
        });
        db.ref("slots").set(cleanMap);
        return;
      }
      state.slots = baseSlots.map((tmpl) => {
        const r = remoteMap[tmpl.id];
        if (!r) return tmpl;
        return {
          ...tmpl,
          ...r,
          waitlist: Array.isArray(r.waitlist) ? r.waitlist : []
        };
      });
      saveState();
      render();
    });

    const defaultAdmins = createInitialState().users;
    db.ref("users").on("value", (snap) => {
      if (!snap.exists()) {
        state.users.forEach((u) => saveUser(u));
        return;
      }
      const legacyAdmins = ["admin@baust.edu", "admin@uni.edu"];
      const remoteUsers = Object.values(snap.val() || {})
        .filter((u) => {
          const em = String(u.email || "").toLowerCase();
          if (legacyAdmins.includes(em)) {
            deleteUser(em);
            return false;
          }
          return true;
        })
        .map((u) => ({
          ...u,
          status: u.status || "approved"
        }));
      defaultAdmins.forEach((adm) => {
        if (!remoteUsers.some((u) => u.email.toLowerCase() === adm.email.toLowerCase())) {
          remoteUsers.push(adm);
          saveUser(adm);
        }
      });
      state.users = remoteUsers;
      saveState();
      render();
    });

    db.ref("logs")
      .limitToLast(60)
      .on("value", (snap) => {
        const val = snap.val();
        if (!val) {
          state.logs = [];
        } else {
          state.logs = Object.values(val)
            .sort((a, b) => (b.ts || 0) - (a.ts || 0))
            .map((entry) => ({ time: entry.time, text: entry.text }));
        }
        saveState();
        render();
      });
  }

  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY) {
      state = loadState();
      render();
    }
  });

  initFirebaseSync();
  render();
})();
