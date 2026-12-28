# Ayna – Device QA Checklist

Background location, push notifications and battery behaviour are never
"working" until tested on a physical device. This file tracks what must
be verified on hardware before each milestone.

---

## Phase 1 – Scaffold

- [ ] **Dev-build installs and launches**
  Build the development APK (`eas build --profile development --platform android`)
  and sideload it onto an Android device. The placeholder home screen ("Ayna")
  should appear without errors.

---

## Phase 3 – Location (add items here)

*(To be filled in during phase 3.)*

- [ ] Foreground location updates while app is open
- [ ] Background location updates while app is backgrounded (screen on)
- [ ] Background location updates while screen is locked
- [ ] Location after app is swiped away (foreground service notification visible)
- [ ] Offline queue: fix is stored and sent on reconnect
- [ ] "Updates only while app is open" label shown when background access refused

---

## Phase 5 – Push notifications (add items here)

*(To be filled in during phase 5.)*

- [ ] Push notification received while app is in foreground
- [ ] Push notification received while app is backgrounded
- [ ] Push notification received while app is killed

---

## Phase 7 – Device QA scripts

*(Full scripts added during phase 7.)*

- [ ] Locked-phone walk (30 min, Balanced accuracy)
- [ ] Airplane mode toggle and reconnect
- [ ] App swiped away; relaunch; location resumes
- [ ] Android aggressive battery saver mode
- [ ] 4-hour battery drain at Balanced accuracy
- [ ] 4-hour battery drain at High accuracy
