(() => {
  const STORAGE_KEY = "smart_uni_parking_prod_v1";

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

    // 1. Motorcycle: M01-M16 (M01-M08 Left, M09-M16 Right)
    for (let i = 1; i <= 16; i++) {
      slots.push({
        id: `M${String(i).padStart(2, "0")}`,
        type: "motorcycle",
        side: i <= 8 ? "left" : "right",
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

    // 2. Car: C01-C12
    for (let i = 1; i <= 12; i++) {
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

    // 3. Bus: B01-B06
    for (let i = 1; i <= 6; i++) {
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
          email: "admin@uni.edu",
          password: "admin123",
          role: "Admin",
          vehicle: ""
        }
      ],
      adminInvites: [],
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
      if (!Array.isArray(parsed.adminInvites)) parsed.adminInvites = [];
      return parsed;
    } catch {
      return createInitialState();
    }
  }

  let state = loadState();
  let selectedSlotId = null;
  let authMode = "login";
  let authPortal = "user"; // "user" | "admin"

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function addLog(text) {
    state.logs.unshift({
      time: new Date().toLocaleTimeString(),
      text
    });
    if (state.logs.length > 60) state.logs.pop();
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

  // DOM References
  const authView = document.getElementById("authView");
  const appView = document.getElementById("appView");
  const authModeTabs = document.getElementById("authModeTabs");
  const signupTabBtn = document.getElementById("signupTabBtn");
  const loginForm = document.getElementById("loginForm");
  const signupForm = document.getElementById("signupForm");
  const signupRoleGroup = document.getElementById("signupRoleGroup");
  const signupVehicleGroup = document.getElementById("signupVehicleGroup");
  const adminAccessIdGroup = document.getElementById("adminAccessIdGroup");
  const adminInviteToggle = document.getElementById("adminInviteToggle");
  const backToAdminLogin = document.getElementById("backToAdminLogin");
  const signupSubmitBtn = document.getElementById("signupSubmitBtn");
  const authError = document.getElementById("authError");
  const authSuccess = document.getElementById("authSuccess");
  const adminAccessPanel = document.getElementById("adminAccessPanel");
  const adminInvitesList = document.getElementById("adminInvitesList");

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

  function renderAuthUI() {
    if (authPortal === "admin") {
      signupTabBtn.style.display = "none";
      authModeTabs.style.gridTemplateColumns = "1fr";
    } else {
      signupTabBtn.style.display = "block";
      authModeTabs.style.gridTemplateColumns = "1fr 1fr";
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
    signupRoleGroup.style.display = authPortal === "user" ? "block" : "none";
    signupVehicleGroup.style.display = authPortal === "user" ? "block" : "none";
    adminAccessIdGroup.style.display = authPortal === "admin" ? "block" : "none";
    adminInviteToggle.style.display = authPortal === "admin" && authMode === "login" ? "block" : "none";
    backToAdminLogin.style.display = authPortal === "admin" && authMode === "signup" ? "block" : "none";
    signupSubmitBtn.textContent = authPortal === "admin" ? "Activate Admin Account" : "Create Account";
  }

  function createSlotElement(slot) {
    const btn = document.createElement("button");
    btn.type = "button";
    const filteredOut =
      state.statusFilter !== "all" && slot.status !== state.statusFilter;
    btn.className = `slot-btn slot-${slot.status}${filteredOut ? " filtered-out" : ""}`;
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
    btn.addEventListener("click", () => openSlotModal(slot.id));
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

    statusFilterSelect.value = state.statusFilter || "all";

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

    const reservedSlots = state.slots.filter((s) => s.status === "reserved");
    activeResCount.textContent = reservedSlots.length;
    reservationsList.innerHTML = "";

    if (reservedSlots.length === 0) {
      reservationsList.innerHTML =
        '<p class="empty-state">No active reservations. Click any available slot above to reserve it.</p>';
    } else {
      reservedSlots.forEach((slot) => {
        const remaining = slot.expiresAt - Date.now();
        const nextInfo =
          slot.waitlist.length > 0
            ? ` • Next in queue: ${slot.waitlist[0].holder}`
            : "";
        const allowed = canManageSlot(slot);
        const item = document.createElement("div");
        item.className = "res-item";
        item.innerHTML = `
          <div class="res-info">
            <strong>${escapeHtml(slot.id)} — ${escapeHtml(slot.holder)} (${escapeHtml(slot.holderRole || "User")})</strong>
            <div class="res-sub">
              Vehicle: ${escapeHtml(slot.vehicle || "N/A")} • Waitlist: ${slot.waitlist.length}${escapeHtml(nextInfo)}
            </div>
          </div>
          <div class="res-actions">
            <span class="timer-pill" data-timer-pill="${escapeHtml(slot.id)}">${formatTime(remaining)}</span>
            ${
              allowed
                ? `<button type="button" class="btn btn-small btn-success" data-action="confirm" data-id="${escapeHtml(slot.id)}">Confirm Arrival</button>
                   <button type="button" class="btn btn-small btn-outline" data-action="cancel" data-id="${escapeHtml(slot.id)}">Cancel</button>`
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

    // Admin-Only Access Control Panel
    if (isAdmin()) {
      adminAccessPanel.style.display = "block";
      adminInvitesList.innerHTML = "";
      if (state.adminInvites.length === 0) {
        adminInvitesList.innerHTML =
          '<p class="empty-state">No Admin Access IDs generated yet. Click "Generate Unique Access ID" to authorize another Admin.</p>';
      } else {
        state.adminInvites.forEach((inv) => {
          const row = document.createElement("div");
          row.className = "invite-item";
          row.innerHTML = `
            <div>
              <span class="invite-code">${escapeHtml(inv.code)}</span>
              <span class="invite-status ${inv.used ? "invite-used" : "invite-unused"}">${
            inv.used ? `Used by ${escapeHtml(inv.usedBy)}` : "Unused"
          }</span>
            </div>
            <div class="res-actions">
              ${
                !inv.used
                  ? `<button type="button" class="btn btn-small btn-outline" data-invite-action="copy" data-code="${escapeHtml(inv.code)}">Copy ID</button>
                     <button type="button" class="btn btn-small btn-danger" data-invite-action="revoke" data-code="${escapeHtml(inv.code)}">Revoke</button>`
                  : ""
              }
            </div>
          `;
          adminInvitesList.appendChild(row);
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
    selectedSlotId = slotId;

    const user = state.currentUser;
    const adminUser = isAdmin();

    if (slot.status === "available") {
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
      setAuthMessage("", "");
      renderAuthUI();
    });
  });

  document.getElementById("openAdminActivateBtn").addEventListener("click", () => {
    authPortal = "admin";
    authMode = "signup";
    setAuthMessage("", "");
    renderAuthUI();
  });

  document.getElementById("backToAdminLoginBtn").addEventListener("click", () => {
    authPortal = "admin";
    authMode = "login";
    setAuthMessage("", "");
    renderAuthUI();
  });

  loginForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const email = document.getElementById("loginEmail").value.trim().toLowerCase();
    const password = document.getElementById("loginPassword").value;

    const user = state.users.find(
      (u) => u.email.toLowerCase() === email && u.password === password
    );
    if (!user) {
      setAuthMessage("Invalid email/ID or password.");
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

    state.currentUser = {
      name: user.name,
      email: user.email,
      role: user.role,
      vehicle: user.vehicle || ""
    };
    addLog(`${user.name} (${user.role}) logged in.`);
    saveState();
    loginForm.reset();
    setAuthMessage("", "");
    render();
  });

  signupForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("signupName").value.trim();
    const role = authPortal === "admin" ? "Admin" : document.getElementById("signupRole").value;
    const email = document.getElementById("signupEmail").value.trim().toLowerCase();
    const vehicle = document.getElementById("signupVehicle").value.trim();
    const password = document.getElementById("signupPassword").value;
    const accessId = document.getElementById("signupAccessId").value.trim().toUpperCase();

    if (!name || !email || password.length < 4) {
      setAuthMessage("Please fill all required fields (password min 4 chars).");
      return;
    }

    let matchedInvite = null;
    if (authPortal === "admin") {
      if (!accessId) {
        setAuthMessage("A Unique Admin Access ID is required. Contact the main Admin.");
        return;
      }
      matchedInvite = state.adminInvites.find(
        (inv) => inv.code.toUpperCase() === accessId && !inv.used
      );
      if (!matchedInvite) {
        setAuthMessage("Invalid or already used Admin Access ID. Access denied.");
        return;
      }
    }

    const exists = state.users.some((u) => u.email.toLowerCase() === email);
    if (exists) {
      setAuthMessage("An account with this Email/ID already exists. Please log in.");
      return;
    }

    if (matchedInvite) {
      matchedInvite.used = true;
      matchedInvite.usedBy = email;
    }

    const newUser = { name, email, password, role, vehicle: authPortal === "admin" ? "" : vehicle };
    state.users.push(newUser);
    addLog(`New ${role} account registered: ${name} (${email}).`);
    saveState();
    signupForm.reset();

    // Redirect to Log In tab with email pre-filled so user logs in explicitly
    authMode = "login";
    document.getElementById("loginEmail").value = email;
    document.getElementById("loginPassword").value = "";
    setAuthMessage(
      "",
      authPortal === "admin"
        ? "Admin account activated! Please log in with your email/ID and password."
        : "Account created successfully! Please log in with your email/ID and password."
    );
    render();
  });

  document.getElementById("generateAdminIdBtn").addEventListener("click", () => {
    if (!isAdmin()) return;
    const suffix = Math.random().toString(36).substring(2, 6).toUpperCase() +
      Math.floor(10 + Math.random() * 90);
    const code = `BAUST-ADM-${suffix}`;
    state.adminInvites.unshift({
      code,
      used: false,
      usedBy: null,
      createdAt: new Date().toLocaleTimeString()
    });
    addLog(`Admin ${state.currentUser.name} generated Unique Admin Access ID: ${code}.`);
    saveState();
    render();
  });

  adminInvitesList.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-invite-action]");
    if (!btn || !isAdmin()) return;
    const { inviteAction, code } = btn.dataset;
    if (inviteAction === "copy") {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(code).catch(() => {});
      }
      btn.textContent = "Copied!";
      setTimeout(() => {
        btn.textContent = "Copy ID";
      }, 1500);
    } else if (inviteAction === "revoke") {
      state.adminInvites = state.adminInvites.filter((inv) => inv.code !== code);
      addLog(`Admin ${state.currentUser.name} revoked Admin Access ID: ${code}.`);
      saveState();
      render();
    }
  });

  document.getElementById("logoutBtn").addEventListener("click", () => {
    if (state.currentUser) {
      addLog(`${state.currentUser.name} logged out.`);
    }
    state.currentUser = null;
    saveState();
    render();
  });

  // Reservation Form Submit
  document.getElementById("slotForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const slot = state.slots.find((s) => s.id === selectedSlotId);
    if (!slot || slot.status !== "available" || !state.currentUser) return;

    const holder = document.getElementById("holderInput").value.trim();
    const vehicle = document.getElementById("vehicleInput").value.trim();
    const graceMinutes = Number(document.getElementById("graceSelect").value) || 10;

    if (!holder || !vehicle) {
      showModalError("Please enter both User Name and Vehicle Number.");
      return;
    }

    const dup = findActiveVehicleSlot(vehicle, slot.id);
    if (dup) {
      showModalError(`Vehicle "${vehicle}" is already ${dup.status} in slot ${dup.id}.`);
      return;
    }

    slot.status = "reserved";
    slot.holder = holder;
    slot.holderEmail = state.currentUser.email;
    slot.holderRole = isAdmin() ? "Admin Assigned" : state.currentUser.role;
    slot.vehicle = vehicle;
    slot.graceMinutes = graceMinutes;
    slot.expiresAt = Date.now() + graceMinutes * 60 * 1000;
    slot.waitlist = [];

    addLog(
      `Booked slot ${slot.id} for ${holder} (${slot.holderRole}, ${vehicle}) with a ${graceMinutes}-minute countdown.`
    );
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
  });

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.activeZone = tab.dataset.zone;
      saveState();
      render();
    });
  });

  statusFilterSelect.addEventListener("change", () => {
    state.statusFilter = statusFilterSelect.value;
    saveState();
    render();
  });

  clearLogBtn.addEventListener("click", () => {
    if (!isAdmin()) return;
    state.logs = [];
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

  render();
})();
