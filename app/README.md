# MendPace iPhone app (Expo SDK 58)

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
   Recovery Pass, through RevenueCat. Without `EXPO_PUBLIC_REVENUECAT_IOS_KEY` it runs in test mode (no money moves).

Settings has **Erase and start over**, which returns the phone to a brand-new customer for the next test.

## Run on the Mac

```sh
npm install
npx expo run:ios            # builds with Xcode and opens the simulator
npx expo run:ios --device   # a plugged-in iPhone
```

Optional `.env.local` (not committed): `EXPO_PUBLIC_API_BASE`, `EXPO_PUBLIC_REVENUECAT_IOS_KEY`, `EXPO_PUBLIC_CLIP_BASE`.
