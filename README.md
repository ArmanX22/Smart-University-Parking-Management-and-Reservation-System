# Smart University Parking Management and Reservation System

A simple, zero-setup web application built directly from the requirements in `SE3.pdf`.

## How to Run
No installation, server, or database setup is required:
1. Open `index.html` by double-clicking it (opens in Chrome, Edge, or any modern browser).
2. All parking slots, countdown timers, waitlists, and activity logs work live and persist in `localStorage`.

## Features Implemented (from Proposal)
1. **Motorcycle Parking (`M01`–`M16`)**:
   - Serial-based slots organized into **Left Side (`M01`–`M08`)** and **Right Side (`M09`–`M16`)** with an empty **Central Passage** in the middle.
2. **Car Parking (`C01`–`C12`)**:
   - Serial-numbered parking slots showing Available, Reserved, and Occupied states.
3. **Bus Parking (`B01`–`B06`) & Fulbaria Route Planner**:
   - Tracks current bus occupancy and includes a **Plan / Assign Fulbaria Route Bus** button.
   - Assigns an available slot in advance if space exists, or displays a **Capacity Alert** indicating the need for an additional/alternative designated parking area when full.
4. **Time-Based Reservation, Countdown & Priority Reallocation**:
   - Supports **10-minute** and **15-minute** grace periods (plus a **Demo Timer (15s)** toggle in the top bar for quick live presentations).
   - **Confirm Arrival**: Converts a reserved slot to **Occupied**.
   - **Automatic Expiry**: Cancels unused reservations when the timer reaches `00:00` and releases the slot.
   - **Priority Waitlist**: Another user can request a currently reserved slot; the original user keeps priority until the timer expires, after which the slot is automatically allocated to the next requester.
