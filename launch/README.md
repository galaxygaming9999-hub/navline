# Launch carousel

Six slides (1080×1350, exported at 2160×2700) for X and the DoraHacks page. Post slides 1–4 together, then 5–6 as a
reply.

- `png/`: the exported slides, in posting order.
- `carousel.html`: the storyboard. Open it in a browser to see every slide; "Export all slides as PNG" saves them again.
- `make_carousel.py`: builds `carousel.html`. Run it from the repo root (`python launch/make_carousel.py`); it reads the
  brand marks from `app/src/lib/brand-marks.ts`.

Logos are trademarks of their owners and appear only to identify the mock testnet markets.

## Demo video

`video/navline-demo.mp4` (on YouTube: https://youtu.be/nrrYv4uU-Kw). Rebuild it with `video/record.mjs`: it drives the
live app in Edge with Playwright, captures frames, and needs narration WAVs made by `video/tts.ps1` from
`video/lines.json`. Captions are in `video/captions.srt`.
