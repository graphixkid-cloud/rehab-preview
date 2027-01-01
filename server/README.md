# MendPace API

A small Cloudflare Worker that reads photographed exercise sheets with Claude, so the Anthropic key never ships inside the app.

- `POST /v1/read-sheet` with `Authorization: Bearer <Sign in with Apple identity token>` and `{ "images": [{ "mediaType": "image/jpeg", "data": "<base64>" }] }` (1 to 4 pages of one sheet). Returns the plan: exercises matched to the 60-exercise library (or kept in the PT's words), questions where a mark is unclear, safety notes and page numbers.
- `POST /v1/session` and `POST /v1/session/google` trade a Sign in with Apple or Google identity token for a 180-day session token. `GOOGLE_CLIENT_ID` in `wrangler.toml` is the web client in Google Cloud (not a secret).
- `GET /health`

## Set up (once)

```
npm install
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put TEST_TOKEN      # any long random string, for the answer-key test
npx wrangler secret put SESSION_SECRET  # long random string; signs the 180-day session tokens the app gets from POST /v1/session
npx wrangler deploy
```

## Update the exercise list

After clips change: `python3 tools/build_server_library.py` (from the repo root), then deploy.

## Test against the printed scan-test sheets

`MENDPACE_API=<worker url> TEST_TOKEN=<token> node test/run-key.mjs` writes `test/results/report.md`, which puts what Claude read next to the answer key. Pages are in `test/sheets/`; replace them with real phone photos (same file names) to test the camera path. Each sheet costs a few cents.

Locally: put `ANTHROPIC_API_KEY` and `TEST_TOKEN` in `.dev.vars`, run `npx wrangler dev`, and point `MENDPACE_API` at `http://localhost:8787`.
