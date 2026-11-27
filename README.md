# Smart University Parking Management and Reservation System

A complete web application built from the requirements in `SE3.pdf`.

## Features
1. **Role-Based Authentication (Log In & Sign Up)**:
   - **Student / Teacher / Staff Portal**: Users can create accounts, log in, reserve available slots, confirm arrival, cancel their own reservations, and join priority waitlists.
   - **Admin Control Portal**: Administrators (`admin@uni.edu` / `admin123`, or newly registered admin accounts) have full control to assign, confirm, release any slot, and manage system logs.
2. **Motorcycle Parking (`M01`–`M16`)**:
   - Serial-based slots organized into **Left Side (`M01`–`M08`)** and **Right Side (`M09`–`M16`)** separated by a **Central Passage**.
3. **Car Parking (`C01`–`C12`)**:
   - Serial-numbered parking slots showing Available, Reserved, and Occupied states.
4. **Bus Parking (`B01`–`B06`)**:
   - Organized bus slot management with occupancy tracking and capacity alerts when full.
5. **Time-Based Reservation, Countdown & Priority Waitlist**:
   - **10-minute** and **15-minute** grace periods with live countdown timers.
   - **Confirm Arrival**: Marks a reserved slot as **Occupied**.
   - **Auto-Cancellation & Reallocation**: Automatically cancels expired reservations and reallocates the slot to the next user in the priority waitlist queue.
