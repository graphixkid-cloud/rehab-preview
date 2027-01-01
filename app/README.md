# MendPace app for iPhone and Android (Expo SDK 58)

The paying-customer flow for the TestFlight test:

1. **Welcome** (`src/app/welcome.tsx`): what MendPace does, then Sign in with Apple. The Apple token is traded once
   for a 180-day MendPace session token (`POST /v1/session`), kept in the iPhone Keychain.
2. **Add your sheet** (`src/app/scan.tsx`): the iPhone document scanner (or photos already taken), up to 4 pages,
   read by the server (`POST /v1/read-sheet`). The patient reviews the plan, answers anything the reader wasn't sure
   about, sees New / Changed / Removed against their current plan, and saves it.
3. **Today / My plan** (`src/app/(tabs)`): today's exercises and sessions; the full plan with demos
   (`src/app/exercise/[id].tsx`, clips from `clips/manifest.json`).
4. **Session** (`src/app/session.tsx`): pain check, demo, reps, holds, timers, rests, pain check. 7/10 or more = rest
   and tell your PT (interim rule, not yet signed off by a PT).
5. **Paywall** (`src/app/paywall.tsx`): before the second session. Monthly $7.99 with a 7-day trial, or the $29.99
   Recovery Pass, through RevenueCat. Without the phone's RevenueCat key (`EXPO_PUBLIC_REVENUECAT_IOS_KEY` or `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`) it runs in test mode (no money moves).

Settings has **Erase and start over**, which returns the phone to a brand-new customer for the next test.

## Run on the Mac

```sh
npm install
npx expo run:ios            # builds with Xcode and opens the simulator
npx expo run:ios --device   # a plugged-in iPhone
```

Optional `.env.local` (not committed): `EXPO_PUBLIC_API_BASE`, `EXPO_PUBLIC_REVENUECAT_IOS_KEY`, `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`, `EXPO_PUBLIC_CLIP_BASE`.

## Android

The same code builds the Android app (package `app.mendpace.patient`). `android/` is generated, so don't edit it: change
`app.json`, a plugin in `plugins/`, or the local module in `modules/`.

```sh
npx expo run:android            # needs Android Studio with an emulator running, or a plugged-in phone
npx expo prebuild -p android    # then open app/android in Android Studio
cd android && ./gradlew :app:assembleRelease   # an installable APK in app/build/outputs/apk/release
```

What Android does differently:

- **Icons** go through `src/components/symbol.tsx`, which pairs each SF Symbol with a Material icon.
- **Back button**: `src/lib/back.ts`. In a session it asks before ending, like the X.
- **Voice with the phone locked**: `modules/session-awake` runs a foreground service with a quiet notification, because
  Android otherwise stops the count when the screen goes off. The iPhone uses its background audio mode instead.
  Samsung also stops JS timers when another app is in front, so anything the count or the voice waits on must use
  `wait` or `every` from `src/lib/awake.ts`, not `setTimeout` or `setInterval`.
- **Tablets** may turn sideways (`TabletRotationPackage` in the same module); phones stay upright.
- **Reminders** are set again each time the app opens, because a force stop wipes them. They are only on time
  with "Alarms & reminders" allowed (`SCHEDULE_EXACT_ALARM`), which "Your day" offers. Without it Android may take an hour
  and Samsung many. Don't use `USE_EXACT_ALARM`: Google Play keeps it for alarm and calendar apps.
- **Scanner**: Google's document scanner, from Play services. Without it the app offers photos.
- **Sign-in** is Sign in with Google: `src/lib/google.ts` and the local module `modules/google-sign-in` (Credential Manager).
  Google only answers builds whose signing key has an Android client in Google Cloud (project `mendpace-purchases`); other
  builds look as if the patient cancelled. `adb logcat -s GoogleSignIn` says why.
- **Saved plans**: with an account (Google here, Apple on the iPhone) the plan, sessions and choices are also kept on the server
  (`src/lib/backup.ts`, `backUp` in `src/lib/store.tsx`), after every change and when the app opens. Reminders, appearance and the
  PT's email stay on the phone. Settings > Delete account erases the saved copy; Erase and start over only clears the phone.
- **The Recovery Pass needs an account** on Android. Google can't look up a consumed purchase again, so after a reinstall or
  on a new phone only the account brings it back. Monthly can be bought without one.
- **Purchases** use the public `goog_` key in `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`; without it they are pretend.
  Google only sells to copies whose package was uploaded to Play, signed in with a tester's Google account. The Recovery Pass
  must stay "consumable" in RevenueCat, or it can't be bought again.
- Google Play needs MendPace's own Terms of Use; the paywall leaves the link out until they exist.
