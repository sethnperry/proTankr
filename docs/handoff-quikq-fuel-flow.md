# Handoff: streamline the QuikQ fuel-stop flow

Status: **recon finished, nothing built.** The previous session read the code and wrote this down. Five decisions are
open (bottom). Do not start building until the operator has answered them.

## Goal

The driver pulls up to the pump and taps QuikQ once. ProTankr already has the fuel stop staged (product, truck,
odometer). QuikQ opens; the driver picks the pump and starts. On return to ProTankr the only thing left is
**Finished Fueling**.

## Known facts about QuikQ (do not assume more)

- Android package name `com.quikq.mobile` (Google Play, "QuikQ Digital Payments"). Built with Expo / React Native.
- It has a biometric lock, but the session expires after a few days. QuikQ owns its own login.
- No known deep link to a location, pump or product. A launch opens the app only.
- iOS URL scheme and bundle ID are unknown.
- Never store, copy or inject QuikQ credentials. (Driver tip, not code: save the login in Google Password Manager or Samsung Pass.)

## The build that was asked for

1. **Fueling defaults.** Per-driver saved product (diesel or diesel+DEF) and default payment method, preselected on the
   fuel stop screen. Truck number from the active equipment. Odometer prefilled from Geotab when linked (editable), manual
   entry when not. Other payment methods unchanged.
2. **QuikQ button.** Create the fuel stop record first (timestamp, location, truck, odometer, product, method = QuikQ),
   then launch QuikQ. Android native (Capacitor): `@capacitor/app-launcher`, `openUrl` with the package name, `canOpenUrl`
   first. The launch target (Android package, iOS scheme / bundle ID) is a **platform setting editable without a
   deploy**; Android default `com.quikq.mobile`, iOS default empty. If QuikQ isn't installed or the iOS target is empty:
   short message plus an "Open store page" link; the staged record stays valid so the driver can finish by hand. In the
   PWA/browser it can't launch: show "Open QuikQ, then come back" and keep the record staged.
3. **Return handling.** On app resume (`visibilitychange` / Capacitor `appStateChange`) within a window after launch,
   show one compact sheet: **Finished Fueling** (gallons optional) and **Pump Down**. No receipt for QuikQ. Pump Down
   keeps its current behavior (maintenance work order, reopens the payment-method window).
4. **Abandon handling.** If the driver never returns or backs out, keep the staged record as a draft or discard it. No
   penalty, no nagging.
5. **Login.** See above: no credential handling in code.

Constraints: reuse existing fuel stop components (no rebuilding modals or keypads); complete file replacements, not diffs;
dark `#111111` theme with inline React styles; no new polling (reuse data already collected); every external launch needs a
failure path.

Out of scope: QuikQ transaction import (gallons / price / location auto-fill), deep-linking to a store or pump, geofence
auto-open at Love's, the iOS launch target.

Test plan to report on: Android build with QuikQ installed (tap, QuikQ opens, return shows the sheet); QuikQ not
installed (fallback message and store link); Geotab linked vs not (odometer prefill vs manual); backing out of QuikQ
without fueling (no stuck state).

## Recon findings

### Fuel stop flow

- `app/planner/components/fuel/FuelSheet.tsx` (840 lines) is the whole screen. Supporting files:
  `FuelEditSheet.tsx`, `FuelHistoryModal.tsx`, `VaultUnlockInline.tsx`; logic in `lib/fuel/`
  (`fuelFlow.ts` + `fuelFlow.test.ts`, `types.ts`, `useFuelStop.ts`, `useFuelSetup.ts`, `nearbyStores.ts`, `stopPlace.ts`).
- **Starting a stop.** Tapping Fuel on the Driver Dashboard calls `fuel.start({ truckId, trailerId, tripId })`
  (`app/planner/home/useHomeRacks.tsx:286`), which makes a `fuel_purchases` row via `newFuelStop` with status `fueling` and
  `started_at` stamped. `useFuelStop` (`lib/fuel/useFuelStop.ts`) writes it to localStorage
  (`proTankr:u:<uid>:fuelStop`) first, then upserts, retries when `online` fires, and reloads an unfinished stop on open.
  `discard()` deletes it.
- **Payment grid** (bottom of `FuelSheet.tsx`): the company's active methods (except `fuel_card`), then Company Card,
  My Card, Cash. Methods that failed this stop are struck through (`failedKeys`).
- **Quick pop-out for `rfid` and `company_account`** (`isQuickKind` in `lib/fuel/types.ts`): truck (or account number),
  employee ID (`profiles.employee_number`), the driver's PIN for that method (`driver_fuel_pins`), the method's numbered
  steps, odometer, diesel gallons, Filled to full. **Finished Fueling** runs `finishQuick`, then `stop.complete` with an
  empty payment row. **Pump Down** (`recordPumpDown`) asks pump number, issue (`PUMP_ISSUES`) and store/city, saves the
  attempt, creates a work order (`createWorkOrder` + `pumpDownWorkOrder`, source `pump_down`), closes the pop-out and
  returns to the grid.
- **Card / cash pop-out:** odometer, Diesel or Diesel+DEF, card pick from the Vault (`vault_entries`), then Finished
  Fueling goes to a details screen (receipt, store, gallons, total). Pump Down is shared.
- **"QuikQ" in the code:** it is **only a name.** `app/admin/FuelSettingsModal.tsx` seeds a new RFID method with
  the name "Love's QuikQ" and steps. The type is `rfid`; nothing launches an outside app. Receipt rules
  (`receiptRequired`) never ask a receipt for `rfid` / `company_account`.

### Odometer and Geotab (client side)

- `useTruckReadingState(truckId, active, pollMs, fresh)` (`lib/telematics/useTruckReading.ts`) reads the truck's
  telematics reading. It is created in `app/planner/home/useHomeSteps.tsx:140` and active while the fuel sheet is open.
- `HomeView.tsx:1434` passes `liveOdometer={truckReading?.odometerMi ?? null}` to `FuelSheet`.
- Linked: `FuelSheet` fills the odometer if empty (never overwrites a typed value) and shows `TrackerCheck` when the entry
  matches (`matchesTracker`). Not linked: the field is blank and manual. No new polling needed.

### Capacitor / native

- `capacitor.config.ts`: hosted shell (`server.url = https://www.protankr.com`), `appId com.protankr.app`.
  `@capacitor/core|cli|android|ios` ^6.2.2 are **devDependencies**.
- **`@capacitor/app-launcher` is not installed.** Nothing in `app/` or `lib/` imports Capacitor. No `ios/` or `android/`
  folders exist; `docs/NATIVE-APPS.md` says `cap add` runs on the operator's Mac. The cloud container has no Android SDK or
  device, so **the native launch and return path can't be tested in a session** (only the web fallback and logic can).

### Settings storage

- **Per driver:** `profiles` (user_id, display_name, hire_date, division, region, local_area, employee_number,
  employment_type, email_trip_package). `user_settings` (active company, current truck/trailer). `driver_fuel_pins`
  (PIN per method, own-rows RLS). **No table for fuel defaults.**
- **Per company:** `fuel_settings`, `fuel_payment_methods` (steps, guide, account number, sort, is_active).
- **Platform:** `platform_settings` (key text, value jsonb; any signed-in user reads, super admin writes; migration
  `20261101000000`). Reader pattern in `lib/platformSettings.ts` (fails open). The Dash (`app/superadmin/page.tsx`) edits
  keys with `supabase.from("platform_settings").upsert(...)`. Existing keys: `terminal_training_campaign`, `squawk`.
  A launch-target key (e.g. `quikq_launch`) fits here with no deploy.

### Resume handling

No shared hook. Several places listen separately for `visibilitychange` / `pageshow`
(`useEmptyMoves.ts`, `usePlanSlotsRestore.ts`, `useAmbientTemp.ts`, `CalculatorLayoutClient.tsx`, `lib/ui/startPoll.ts`).
Nothing uses Capacitor `appStateChange`.

## Open decisions for the operator (ask before building)

1. **Where per-driver defaults live.** Proposed: new `profiles` columns `fuel_default_products` and
   `fuel_default_method_id` (a migration), so defaults follow the driver to a new phone. Alternative: phone only.
2. **QuikQ as a method kind.** Proposed: a "launch app" flag on the method so existing RFID methods are unchanged.
3. **Tap count.** Today: Fuel (stamps the stop) then the QuikQ tile (stages and launches) is two taps. One tap would mean
   skipping the grid for a saved default method.
4. **Native work now or later.** Add `@capacitor/app-launcher` and the launch code now (untestable here, web fallback
   verified), or build and ship the web side first.
5. **Resume window and event.** `visibilitychange` is enough for the PWA; native would add `appStateChange` once the
   package exists. What window after launch counts as "returned" (e.g. 30 minutes)?

## Notes for whoever builds it

- Pump Down already creates the work order and reopens the grid; reuse it, don't copy it.
- The staged record is the existing `fuel_purchases` row; the launch must never be the thing that creates it first.
- Add the `platform_settings` key with a read that **fails open to the Android default** `com.quikq.mobile`, like
  `readCampaignEnabled`. Editing UI goes on the ProTankr Dash.
- Repo rules in `CLAUDE.md` apply: size-limit tests in `app/planner/architecture.test.ts` (400 lines per file in
  `modals/loading`, 450 for components), so new logic goes in small files. Migrations are applied through the Supabase
  Management API (`POST /v1/projects/<ref>/database/query`).

## Addendum: scope narrowed to web/PWA, and what was built (2026-12-02)

Capacitor and `@capacitor/app-launcher` are out of scope for now; nothing native was touched. Built:

- `lib/fuel/quikq.ts` (+ test): pure helpers and the isolated `openQuikQ()` launch experiment (Android intent link by package,
  one string). Delete or swap that one function to remove the experiment. Setting key `quikq_launch` in `platform_settings`
  (`android_package`, `return_window_min`), edited on the ProTankr Dash (`app/superadmin/QuikQSettingsCard.tsx`); an empty
  package turns the launch off. A QuikQ method is an RFID / account method whose name matches quikq/quickq.
- Saved defaults: `profiles.fuel_default_products` and `fuel_default_method_id` (migration `20261203000000`, applied), hook
  `lib/fuel/useFuelDefaults.ts`. Product chips on the fuel grid save on tap; the method is saved when a stop is staged or
  finished; the default method's tile is first and says "Default".
- Staging: the QuikQ tile stages the stop (method, odometer, product, phone position) then tries the launch. With the
  odometer already known (tracker, or typed earlier) that is one tap; otherwise the pop-out asks for it and has an
  OPEN QUIKQ button. A staged banner (Open QuikQ again / Finished Fueling / store link on fallback) stays on the grid.
- Return: `lib/fuel/useQuikQReturn.ts` fires once after a hide then visible (or a reload) inside the window;
  `QuikQReturnSheet` offers Finished Fueling (gallons optional) and Pump Down (the existing form). "Not yet" closes it;
  the marker is cleared the moment it fires or expires, so nothing nags. Wiring is in `FuelSheetHost.tsx`, which wraps
  `FuelSheet.tsx` (the screen, now `FuelSheetMain`).

Tested (headless Chromium with an Android user agent, demo solo account; test data removed afterwards): staging, the
intent navigation attempt, the fallback message with store link, the return sheet on a simulated hide/show, Finished
Fueling with no gallons (saved complete), Pump Down from the return sheet (form opens), Not yet / reload / no re-show,
cancelling a staged draft. NOT tested: whether the intent link really opens QuikQ on a phone (headless can't), an installed
PWA, and the Geotab-linked odometer prefill (the demo truck has no tracker; the prefill is the existing `liveOdometer`).

### Launch result (2026-12-02, tested on a real Android phone)

The plain launcher intent only ever opened QuikQ's Play Store page (Chrome adds BROWSABLE, which a launcher activity doesn't
match). QuikQ answers `quikq://`: the intent link `intent://#Intent;scheme=quikq;package=com.quikq.mobile;end` and plain
`quikq://` both opened the app. `openQuikQ()` now uses the scheme form (setting `scheme`, default `quikq`); with the package on
the intent, Chrome falls back to the Play Store page when QuikQ is not installed. The temporary `/quikq-test` page is removed.
