# Exercise demo library

60 launch exercises, each shown by a woman (`w`) and a man (`m`), in the day (`sage`) and evening (`night`) grades. 960x720.
Loops are mp4 with a poster jpg; isometrics and holds are a single still jpg.

**Every clip is pending review by a licensed physical therapist** (`review.status: "pending"`). The app labels every demo
"Awaiting PT review". Set a clip to `approved` (with `by` and `date`) only after a PT has signed it off.

## Files

- `manifest.json`: the library. Per exercise: `id`, `name`, `area`, `kind` (`loop` or `still`), `position`, `setup`, `steps`, `dose`,
  `script` (voice text), `aliases` (other names used on clinic sheets, still to fill in with the PT), `core`, `prototypeId`
  (the id used by this test build's sample plan), `review`, and `media["w-sage"|"w-night"|"m-sage"|"m-night"]` with
  `video` and/or `poster` entries (`file`, `bytes`, `sha256`).
- `media/`: the files. Each name carries the first 10 hex digits of its SHA-256, so a fixed clip gets a new name and every
  cache downloads it again. Old names can be deleted once no released app lists them.

Rebuild after any clip changes: `python3 tools/build_clips.py /mnt/project-files/demo-library`.

## Storage and offline (as in the demo library plan)

- Today the files are served from this site (GitHub Pages). For launch, upload `clips/` to a Cloudflare R2 bucket on our own
  domain (e.g. `media.mendpace.com`) and change `CLIP_BASE` in `index.html`. Nothing else changes. Requests carry no patient data.
- **Core set** (`core: true`, 20 exercises): kept on the phone. In the Expo app, bundle these files in the binary.
- **The patient's plan**: downloaded once when the plan is set, then kept. In the Expo app, save to the document directory
  (not the cache directory, which iOS can clear).
- **Everything else** streams, and the patient can save any demo, or all of them, for use without internet.
- In this web build the service worker (`sw.js`) serves saved files offline, with byte ranges so Safari can play them.
