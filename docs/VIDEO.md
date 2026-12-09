# Mintwatch — demo video

**Watch:** [invcadm.github.io/mintwatch-demo](https://invcadm.github.io/mintwatch-demo/) · [direct MP4](https://github.com/invcadm/mintwatch/releases/download/v0.1.0/mintwatch-demo.mp4)  
**Player source:** https://github.com/invcadm/mintwatch-demo  
**Runtime:** 2:38 · 1920×1080 · 30 fps · H.264 / AAC  
**Local backup:** `demo/mintwatch-demo.mp4` (gitignored)

The video is a narrated product walkthrough built from screenshots of the running app. The demo-lab segment shows a **simulated** authority rotation; the collector, rules, investigator, composer and verifier are the real pipeline, and the simulated read is labelled `demo://` / `SIM` throughout.

## Chapters

| Time | Section |
|---|---|
| 0:00 | Hook — risk does not announce itself |
| 0:06 | The problem — snapshot checks miss later changes |
| 0:29 | Continuous watch and the evidence ledger |
| 0:45 | Deterministic loop — the model only writes |
| 1:07 | Source cross-check — disagreement stays visible |
| 1:22 | Demo lab — simulated authority rotation |
| 1:39 | Incident — claims, citations, raw evidence |
| 1:53 | Verifier — catch the fabricated $12.4M claim |
| 2:12 | Exit — Jupiter quote, unsigned transaction, human signature |
| 2:28 | Close — repo and run instructions |

## Narration

> Risk doesn't announce itself. Mintwatch keeps watching.
>
> Most token checks are a snapshot. A launch-day screen can pass, and the token still changes at block one thousand. Mint or freeze authority can rotate. Liquidity can drain. Holders can concentrate, while everyone looks somewhere else. The gap isn't data. It's continuous, provable attention.
>
> Mintwatch watches the tokens you actually hold. Every sixty seconds it reads CoinGecko market data and Solana mint state, then writes each reading to an evidence ledger. Every number on screen traces back to a stored, hashed response.
>
> The loop is deterministic by design. Collect, extract, evaluate, verify, act. Thresholds, severity and cooldowns live in a rule engine, not a prompt. The language model writes prose, but it never emits a digit and never gets tool access. A verifier checks every sentence after generation.
>
> On the token page, CoinGecko and Solana RPC sit side by side. When the two sources disagree about authority, Mintwatch keeps both readings, raises severity, and shows the conflict instead of hiding it.
>
> To prove the loop, the demo lab injects a single simulated authority rotation. The collector, rules, investigator, composer and verifier are the real pipeline. Only the authority read is simulated, and it stays labelled as demo evidence.
>
> An incident is written as claims, not paragraphs. Each sentence carries citation chips, and every number is matched back to a fact in the ledger. Open any source to inspect the raw response behind it.
>
> Then the adversarial check. A fabricated draft claims the deployer withdrew twelve point four million dollars. The verifier rejects it: one unmatched number, an unsupported time window, and four of six checks passing. The draft never reaches the alert.
>
> When action is warranted, Mintwatch asks Jupiter for an exit quote: route, price impact, expected output. It hands an unsigned transaction to Phantom. The human signs. The agent never moves funds on its own.
>
> Mintwatch. Evidence-grounded risk for Solana tokens. Read the code, run the loop, or challenge the verifier yourself.

## Rebuild

The pipeline lives in `.video/` (source committed; generated frames, audio and clips are gitignored). Requirements: Node 20+, Python 3.11+, `ffmpeg`/`ffprobe`, `pip install edge-tts`.

```bash
python .video/make_audio.py   # narration → 48 kHz mono WAV
node .video/build-video.mjs   # frames + narration → demo/mintwatch-demo.mp4
```

Frames are rendered from `.video/frames.html` at 1600×900, one scene per query string (`?scene=title`, `?scene=problem`, and so on). Screenshots under `docs/screenshots/` are the product surfaces used inside the frames. Update those, re-render, and the video rebuilds without a screen recorder.
