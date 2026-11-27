(() => {
  const STORAGE_KEY = "smart_uni_parking_v1";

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

  /** Build initial seed data matching SE3.pdf proposal. */
  function createInitialState() {
    const now = Date.now();
    const slots = [];

    // 1. Motorcycle: M01-M16 (M01-M08 Left, M09-M16 Right)
    for (let i = 1; i <= 16; i++) {
      const id = `M${String(i).padStart(2, "0")}`;
      const side = i <= 8 ? "left" : "right";
      const slot = {
        id,
        type: "motorcycle",
        side,
        status: "available",
        holder: null,
        vehicle: null,
        expiresAt: null,
        graceMinutes: 10,
        waitlist: []
      };
      if (id === "M02" || id === "M10") {
        slot.status = "occupied";
        slot.holder = id === "M02" ? "Student (CSE-21)" : "Faculty Member";
        slot.vehicle = id === "M02" ? "DHA-LA-1234" : "DHA-HA-5678";
      } else if (id === "M05") {
        slot.status = "reserved";
        slot.holder = "Tanvir Ahmed";
        slot.vehicle = "DHA-LA-9012";
        slot.expiresAt = now + 10 * 60 * 1000;
        slot.graceMinutes = 10;
      }
      slots.push(slot);
    }

    // 2. Car: C01-C12
    for (let i = 1; i <= 12; i++) {
      const id = `C${String(i).padStart(2, "0")}`;
      const slot = {
        id,
        type: "car",
        status: "available",
        holder: null,
        vehicle: null,
        expiresAt: null,
        graceMinutes: 15,
        waitlist: []
      };
      if (id === "C01" || id === "C04") {
        slot.status = "occupied";
        slot.holder = id === "C01" ? "Prof. Rahman" : "Admin Office";
        slot.vehicle = id === "C01" ? "DHA-GA-1122" : "DHA-GA-3344";
      }
      slots.push(slot);
    }

    // 3. Bus: B01-B06 (5 occupied by existing buses, 1 available for Fulbaria demo)
    const existingRoutes = [
      "Campus Shuttle 1",
      "Campus Shuttle 2",
      "Town Route A",
      "Town Route B",
      "Staff Bus"
    ];
    for (let i = 1; i <= 6; i++) {
      const id = `B${String(i).padStart(2, "0")}`;
      const isOccupied = i <= 5;
      slots.push({
        id,
        type: "bus",
        status: isOccupied ? "occupied" : "available",
        holder: isOccupied ? existingRoutes[i - 1] : null,
        vehicle: isOccupied ? `UNI-BUS-0${i}` : null,
        expiresAt: null,
        graceMinutes: 15,
        waitlist: []
      });
    }

    return {
      slots,
      logs: [
        {
          time: new Date().toLocaleTimeString(),
          text: "System initialized with serial-based Motorcycle (M01-M16), Car (C01-C12), and Bus (B01-B06) slots."
        }
      ],
      demoSpeed: false,
      activeZone: "all",
      statusFilter: "all"
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.slots)) return createInitialState();
      if (!parsed.statusFilter) parsed.statusFilter = "all";
      return parsed;
    } catch {
      return createInitialState();
    }
  }

  let state = loadState();
  let selectedSlotId = null;

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function addLog(text) {
    state.logs.unshift({
      time: new Date().toLocaleTimeString(),
      text
    });
    if (state.logs.length > 50) state.logs.pop();
  }

  function getGraceDurationMs(minutes) {
    return state.demoSpeed ? 15 * 1000 : minutes * 60 * 1000;
  }

  /** Check if a vehicle number is already active in another slot. */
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
  const demoSpeedToggle = document.getElementById("demoSpeedToggle");
  const statusFilterSelect = document.getElementById("statusFilter");
  const slotModal = document.getElementById("slotModal");
  const modalTitle = document.getElementById("modalTitle");
  const modalBody = document.getElementById("modalBody");

  /** Create a single slot button element. */
  function createSlotElement(slot) {
    const btn = document.createElement("button");
    btn.type = "button";
    const filteredOut =
      state.statusFilter !== "all" && slot.status !== state.statusFilter;
    btn.className = `slot-btn slot-${slot.status}${filteredOut ? " filtered-out" : ""}`;
    btn.dataset.slotId = slot.id;

    let statusText = "Available";
    let metaText = "Click to book";

    if (slot.status === "reserved") {
      const remaining = slot.expiresAt - Date.now();
      statusText = `Reserved • ${formatTime(remaining)}`;
      metaText = slot.holder || "Reserved";
      if (slot.waitlist.length > 0) {
        metaText += ` (+${slot.waitlist.length} waiting)`;
      }
    } else if (slot.status === "occupied") {
      statusText = "Occupied";
      metaText = slot.holder || "In use";
    }

    btn.innerHTML = `
      <span class="slot-id">${escapeHtml(slot.id)}</span>
      <span class="slot-status" data-timer-slot="${escapeHtml(slot.id)}">${escapeHtml(statusText)}</span>
      <span class="slot-meta">${escapeHtml(metaText)}</span>
    `;
    btn.addEventListener("click", () => openSlotModal(slot.id));
    return btn;
  }

  /** Update bus occupancy status banner for Fulbaria route awareness. */
  function renderBusAlert() {
    const buses = state.slots.filter((s) => s.type === "bus");
    const avail = buses.filter((s) => s.status === "available");
    const fulbariaSlot = buses.find(
      (s) => s.holder && s.holder.toLowerCase().includes("fulbaria")
    );

    busAlertBox.className = "alert-box show";
    if (fulbariaSlot) {
      busAlertBox.classList.add("alert-success");
      busAlertBox.innerHTML = `<strong>Fulbaria Route Bus Planned:</strong> Assigned to slot <strong>${escapeHtml(
        fulbariaSlot.id
      )}</strong> (${escapeHtml(fulbariaSlot.status.toUpperCase())}).`;
    } else if (avail.length === 0) {
      busAlertBox.classList.add("alert-danger");
      busAlertBox.innerHTML = `<strong>Capacity Alert:</strong> All ${buses.length} bus slots are currently occupied or reserved. Management must arrange an <strong>additional or alternative designated parking area</strong> for the upcoming Fulbaria route bus.`;
    } else {
      busAlertBox.classList.add("alert-warning");
      busAlertBox.innerHTML = `<strong>Notice:</strong> ${avail.length} of ${buses.length} bus slot(s) available (${avail
        .map((s) => s.id)
        .join(", ")}). Use the planner below to assign the upcoming Fulbaria route bus in advance.`;
    }
  }

  /** Render all UI sections from current state. */
  function render() {
    const total = state.slots.length;
    const avail = state.slots.filter((s) => s.status === "available").length;
    const res = state.slots.filter((s) => s.status === "reserved").length;
    const occ = state.slots.filter((s) => s.status === "occupied").length;

    statTotal.textContent = total;
    statAvailable.textContent = avail;
    statReserved.textContent = res;
    statOccupied.textContent = occ;

    demoSpeedToggle.checked = Boolean(state.demoSpeed);
    statusFilterSelect.value = state.statusFilter || "all";

    // Zone visibility
    document.querySelectorAll(".tab").forEach((tab) => {
      const active = tab.dataset.zone === state.activeZone;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    ["motorcycle", "car", "bus"].forEach((z) => {
      const el = document.getElementById(`zone-${z}`);
      el.classList.toggle("hidden", state.activeZone !== "all" && state.activeZone !== z);
    });

    // Zone grids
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

    // Active reservations list
    const reservedSlots = state.slots.filter((s) => s.status === "reserved");
    activeResCount.textContent = reservedSlots.length;
    reservationsList.innerHTML = "";

    if (reservedSlots.length === 0) {
      reservationsList.innerHTML =
        '<p class="empty-state">No active reservations. Click any green slot above to reserve it.</p>';
    } else {
      reservedSlots.forEach((slot) => {
        const remaining = slot.expiresAt - Date.now();
        const nextInfo =
          slot.waitlist.length > 0
            ? ` • Next in queue: ${slot.waitlist[0].holder}`
            : "";
        const item = document.createElement("div");
        item.className = "res-item";
        item.innerHTML = `
          <div class="res-info">
            <strong>${escapeHtml(slot.id)} — ${escapeHtml(slot.holder)}</strong>
            <div class="res-sub">
              Vehicle: ${escapeHtml(slot.vehicle || "N/A")} • Waitlist: ${slot.waitlist.length}${escapeHtml(nextInfo)}
            </div>
          </div>
          <div class="res-actions">
            <span class="timer-pill" data-timer-pill="${escapeHtml(slot.id)}">${formatTime(remaining)}</span>
            <button type="button" class="btn btn-small btn-success" data-action="confirm" data-id="${escapeHtml(slot.id)}">Confirm Arrival</button>
            <button type="button" class="btn btn-small btn-outline" data-action="cancel" data-id="${escapeHtml(slot.id)}">Cancel</button>
          </div>
        `;
        reservationsList.appendChild(item);
      });
    }

    // Activity log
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
  }

  /** Update only countdown text in-place every second to avoid DOM click flicker. */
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

  /** Confirm arrival for a reserved slot -> becomes occupied. */
  function confirmArrival(slotId) {
    const slot = state.slots.find((s) => s.id === slotId);
    if (!slot || slot.status !== "reserved") return;
    slot.status = "occupied";
    slot.expiresAt = null;
    slot.waitlist = [];
    addLog(`Booking confirmed: ${slot.holder} arrived at slot ${slot.id} (now Occupied).`);
    saveState();
    render();
  }

  /** Cancel reservation or release occupied slot, promoting next in waitlist if any. */
  function releaseOrPromote(slotId, reason) {
    const slot = state.slots.find((s) => s.id === slotId);
    if (!slot) return;

    const prevHolder = slot.holder;
    if (slot.waitlist && slot.waitlist.length > 0) {
      const nextUser = slot.waitlist.shift();
      slot.status = "reserved";
      slot.holder = nextUser.holder;
      slot.vehicle = nextUser.vehicle;
      slot.graceMinutes = nextUser.graceMinutes;
      slot.expiresAt = Date.now() + getGraceDurationMs(nextUser.graceMinutes);
      addLog(
        `${reason} for ${prevHolder} on ${slot.id}. Slot automatically reallocated to next requester: ${nextUser.holder}.`
      );
    } else {
      slot.status = "available";
      slot.holder = null;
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

  /** Open modal for a clicked slot. */
  function openSlotModal(slotId) {
    const slot = state.slots.find((s) => s.id === slotId);
    if (!slot) return;
    selectedSlotId = slotId;

    if (slot.status === "available") {
      modalTitle.textContent = `Reserve Slot ${slot.id} (${slot.type.toUpperCase()})`;
      modalBody.innerHTML = `
        <div id="modalError" class="modal-error" style="display:none;"></div>
        <div class="form-group">
          <label for="holderInput">User Name / ID</label>
          <input id="holderInput" type="text" required placeholder="e.g. Rahim (CSE-22)" />
        </div>
        <div class="form-group">
          <label for="vehicleInput">Vehicle / Route Number</label>
          <input id="vehicleInput" type="text" required placeholder="e.g. DHA-LA-4521" />
        </div>
        <div class="form-group">
          <label for="graceSelect">Reservation Grace Period</label>
          <select id="graceSelect">
            <option value="10">10 Minutes ${state.demoSpeed ? "(15s in Demo Mode)" : ""}</option>
            <option value="15">15 Minutes ${state.demoSpeed ? "(15s in Demo Mode)" : ""}</option>
          </select>
        </div>
        <div class="modal-footer">
          <button type="button" id="occupyDirectBtn" class="btn btn-outline">Mark Occupied (Walk-in)</button>
          <button type="submit" class="btn btn-primary">Reserve Slot</button>
        </div>
      `;

      document.getElementById("occupyDirectBtn").addEventListener("click", () => {
        const holder = document.getElementById("holderInput").value.trim() || "Walk-in User";
        const vehicle = document.getElementById("vehicleInput").value.trim() || "N/A";
        const dup = findActiveVehicleSlot(vehicle, slot.id);
        if (dup) {
          showModalError(`Vehicle "${vehicle}" is already ${dup.status} in slot ${dup.id}.`);
          return;
        }
        slot.status = "occupied";
        slot.holder = holder;
        slot.vehicle = vehicle;
        slot.expiresAt = null;
        slot.waitlist = [];
        addLog(`Walk-in arrival: ${holder} parked at slot ${slot.id}.`);
        saveState();
        slotModal.close();
        render();
      });
    } else if (slot.status === "reserved") {
      const remaining = formatTime(slot.expiresAt - Date.now());
      const queueNames =
        slot.waitlist.length > 0
          ? slot.waitlist.map((w, idx) => `${idx + 1}. ${w.holder} (${w.vehicle})`).join(", ")
          : "None";
      modalTitle.textContent = `Slot ${slot.id} — Reserved`;
      modalBody.innerHTML = `
        <div id="modalError" class="modal-error" style="display:none;"></div>
        <p><strong>Current Holder:</strong> ${escapeHtml(slot.holder)}</p>
        <p><strong>Vehicle:</strong> ${escapeHtml(slot.vehicle || "N/A")}</p>
        <p><strong>Time Remaining:</strong> <span id="modalTimer">${remaining}</span></p>
        <p><strong>Waitlist Queue (${slot.waitlist.length}):</strong> ${escapeHtml(queueNames)}</p>
        <hr style="margin: 0.9rem 0; border: 0; border-top: 1px solid var(--border);" />
        <div class="form-group">
          <label for="waitHolderInput">Request This Slot (Join Waitlist)</label>
          <input id="waitHolderInput" type="text" placeholder="Next user name / ID" />
        </div>
        <div class="form-group">
          <input id="waitVehicleInput" type="text" placeholder="Next user vehicle number" />
        </div>
        <div class="modal-footer">
          <button type="button" id="joinWaitlistBtn" class="btn btn-outline">Join Queue</button>
          <button type="button" id="modalCancelResBtn" class="btn btn-danger">Cancel Booking</button>
          <button type="button" id="modalConfirmBtn" class="btn btn-success">Confirm Arrival</button>
        </div>
      `;

      document.getElementById("modalConfirmBtn").addEventListener("click", () => {
        confirmArrival(slot.id);
        slotModal.close();
      });
      document.getElementById("modalCancelResBtn").addEventListener("click", () => {
        releaseOrPromote(slot.id, "Reservation cancelled manually");
        slotModal.close();
      });
      document.getElementById("joinWaitlistBtn").addEventListener("click", () => {
        const wHolder = document.getElementById("waitHolderInput").value.trim();
        const wVehicle = document.getElementById("waitVehicleInput").value.trim() || "N/A";
        if (!wHolder) {
          showModalError("Please enter a user name/ID to join the queue.");
          return;
        }
        const alreadyInQueue = slot.waitlist.some(
          (w) => w.holder.toLowerCase() === wHolder.toLowerCase()
        );
        if (alreadyInQueue || slot.holder.toLowerCase() === wHolder.toLowerCase()) {
          showModalError(`${wHolder} already holds or is queued for slot ${slot.id}.`);
          return;
        }
        slot.waitlist.push({
          holder: wHolder,
          vehicle: wVehicle,
          graceMinutes: 10
        });
        addLog(
          `${wHolder} requested reserved slot ${slot.id} and was added to the priority queue (original user retains priority until timer expires).`
        );
        saveState();
        slotModal.close();
        render();
      });
    } else {
      modalTitle.textContent = `Slot ${slot.id} — Occupied`;
      modalBody.innerHTML = `
        <p><strong>Occupant:</strong> ${escapeHtml(slot.holder || "N/A")}</p>
        <p><strong>Vehicle:</strong> ${escapeHtml(slot.vehicle || "N/A")}</p>
        <div class="modal-footer">
          <button type="button" id="releaseSlotBtn" class="btn btn-danger">Vehicle Left (Release Slot)</button>
        </div>
      `;
      document.getElementById("releaseSlotBtn").addEventListener("click", () => {
        releaseOrPromote(slot.id, "Vehicle departed");
        slotModal.close();
      });
    }

    slotModal.showModal();
  }

  // Handle reservation form submit
  document.getElementById("slotForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const slot = state.slots.find((s) => s.id === selectedSlotId);
    if (!slot || slot.status !== "available") return;

    const holder = document.getElementById("holderInput").value.trim();
    const vehicle = document.getElementById("vehicleInput").value.trim();
    const graceMinutes = Number(document.getElementById("graceSelect").value) || 10;

    if (!holder || !vehicle) {
      showModalError("Please enter both User Name/ID and Vehicle Number.");
      return;
    }

    const dup = findActiveVehicleSlot(vehicle, slot.id);
    if (dup) {
      showModalError(`Vehicle "${vehicle}" is already ${dup.status} in slot ${dup.id}.`);
      return;
    }

    slot.status = "reserved";
    slot.holder = holder;
    slot.vehicle = vehicle;
    slot.graceMinutes = graceMinutes;
    slot.expiresAt = Date.now() + getGraceDurationMs(graceMinutes);
    slot.waitlist = [];

    addLog(
      `Booked slot ${slot.id} for ${holder} (${vehicle}) with a ${
        state.demoSpeed ? "15s demo" : graceMinutes + "-min"
      } countdown timer.`
    );
    saveState();
    slotModal.close();
    render();
  });

  // Active Reservations action buttons (event delegation)
  reservationsList.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === "confirm") confirmArrival(id);
    if (action === "cancel") releaseOrPromote(id, "Reservation cancelled manually");
  });

  // Fulbaria Route Bus Advance Planner
  document.getElementById("planFulbariaBtn").addEventListener("click", () => {
    const buses = state.slots.filter((s) => s.type === "bus");
    const existing = buses.find(
      (s) => s.holder && s.holder.toLowerCase().includes("fulbaria")
    );
    if (existing) {
      addLog(`Fulbaria route bus is already assigned to slot ${existing.id}.`);
      saveState();
      render();
      return;
    }

    const availBusSlot = buses.find((s) => s.status === "available");
    if (availBusSlot) {
      availBusSlot.status = "reserved";
      availBusSlot.holder = "Fulbaria Route Bus (Planned)";
      availBusSlot.vehicle = "FULBARIA-BUS-NEW";
      availBusSlot.graceMinutes = 15;
      availBusSlot.expiresAt = Date.now() + getGraceDurationMs(15);
      addLog(
        `Advance Planning: Assigned Fulbaria Route Bus to available bus slot ${availBusSlot.id}.`
      );
    } else {
      addLog(
        "OVERFLOW ALERT: No bus slots available for the upcoming Fulbaria route bus. Additional or alternative parking area required."
      );
    }
    saveState();
    render();
  });

  // Zone Tabs & Status Filter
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

  // Demo Speed Toggle
  demoSpeedToggle.addEventListener("change", () => {
    state.demoSpeed = demoSpeedToggle.checked;
    addLog(
      state.demoSpeed
        ? "Demo Timer enabled: new reservations use a 15-second countdown."
        : "Demo Timer disabled: reservations use standard 10/15-minute countdowns."
    );
    saveState();
    render();
  });

  // Clear Log & Reset Demo
  document.getElementById("clearLogBtn").addEventListener("click", () => {
    state.logs = [];
    saveState();
    render();
  });

  document.getElementById("resetBtn").addEventListener("click", () => {
    state = createInitialState();
    saveState();
    render();
  });

  document.getElementById("closeModalBtn").addEventListener("click", () => {
    slotModal.close();
  });

  // Close modal when clicking backdrop
  slotModal.addEventListener("click", (e) => {
    if (e.target === slotModal) slotModal.close();
  });

  // 1-second live countdown tick & automatic expiration handler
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

    if (!expiredAny && state.slots.some((s) => s.status === "reserved")) {
      updateCountdownsInPlace();
    }
  }, 1000);

  render();
})();
