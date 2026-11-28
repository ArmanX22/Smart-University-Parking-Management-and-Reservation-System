# Smart University Parking Management and Reservation System

A complete, real-time web application for **Bangladesh Army University of Science and Technology (BAUST), Saidpur**, deployed live at **https://smartunipark.vercel.app/**.

## Features
1. **Role-Based Authentication & Firebase Auth**:
   - **Student / Teacher / Staff Portal**: Log In & Sign Up with Role selector (`Student`, `Teacher`, `Staff`) and strict `@baust.edu.bd` email validation.
   - **Admin Control Portal**: Request-based Admin onboarding requiring Main Admin (`admin@baust.edu.bd`) approval, plus Approve/Reject/Revoke management.
   - **Password Reset & Security**: Show/Hide eye toggles and official `@baust.edu.bd` password reset emails via Firebase Authentication.
2. **50-Slot Parking Layout**:
   - **Motorcycle (`M01`–`M25`)**: 25 slots organized into **Left Side (`M01`–`M13`)** and **Right Side (`M14`–`M25`)** separated by a **Central Passage**.
   - **Car (`C01`–`C15`)**: 15 serial-numbered slots.
   - **Bus (`B01`–`B10`)**: 10 serial-numbered slots with live capacity status alerts.
3. **Real-Time Sync, Reservations & Waitlist**:
   - Real-time cross-device and multi-tab sync powered by **Firebase Realtime Database**.
   - **10-minute** and **15-minute** grace periods with live countdown timers, automatic expiry/cancellation, and priority waitlist reallocation.
   - **1-Active-Slot-Per-User** rule for regular users and duplicate vehicle prevention.
   - Clickable summary stat filters (`Total Slots`, `Available`, `Reserved`, `Occupied`) with disabled filtered-out slots.
4. **Navigation & Profile Management**:
   - Left push-sidebar drawer (`Account Menu`) with **Profile & Account Settings** (photo upload, ID, department, contact number, default vehicle), **Change Password**, and **Log Out**.
