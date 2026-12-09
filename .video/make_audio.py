import asyncio
import json
import os
import subprocess
import sys

import edge_tts

ROOT = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(ROOT, "audio", "raw")
WAV = os.path.join(ROOT, "audio", "wav")

VOICE = "en-US-AriaNeural"
RATE = "+6%"

SCENES = [
    ("01-title", "Risk doesn't announce itself. Mintwatch keeps watching."),
    (
        "02-problem",
        "Most token checks are a snapshot. A launch-day screen can pass, and the token still changes at block one thousand. "
        "Mint or freeze authority can rotate. Liquidity can drain. Holders can concentrate, while everyone looks somewhere else. "
        "The gap isn't data. It's continuous, provable attention.",
    ),
    (
        "03-dashboard",
        "Mintwatch watches the tokens you actually hold. Every sixty seconds it reads CoinGecko market data and Solana mint state, "
        "then writes each reading to an evidence ledger. Every number on screen traces back to a stored, hashed response.",
    ),
    (
        "04-loop",
        "The loop is deterministic by design. Collect, extract, evaluate, verify, act. Thresholds, severity and cooldowns live in a rule engine, not a prompt. "
        "The language model writes prose, but it never emits a digit and never gets tool access. A verifier checks every sentence after generation.",
    ),
    (
        "05-token",
        "On the token page, CoinGecko and Solana RPC sit side by side. When the two sources disagree about authority, "
        "Mintwatch keeps both readings, raises severity, and shows the conflict instead of hiding it.",
    ),
    (
        "06-demo",
        "To prove the loop, the demo lab injects a single simulated authority rotation. The collector, rules, investigator, composer and verifier are the real pipeline. "
        "Only the authority read is simulated, and it stays labelled as demo evidence.",
    ),
    (
        "07-incident",
        "An incident is written as claims, not paragraphs. Each sentence carries citation chips, and every number is matched back to a fact in the ledger. "
        "Open any source to inspect the raw response behind it.",
    ),
    (
        "08-challenge",
        "Then the adversarial check. A fabricated draft claims the deployer withdrew twelve point four million dollars. "
        "The verifier rejects it: one unmatched number, an unsupported time window, and four of six checks passing. The draft never reaches the alert.",
    ),
    (
        "09-quote",
        "When action is warranted, Mintwatch asks Jupiter for an exit quote: route, price impact, expected output. It hands an unsigned transaction to Phantom. "
        "The human signs. The agent never moves funds on its own.",
    ),
    (
        "10-end",
        "Mintwatch. Evidence-grounded risk for Solana tokens. Read the code, run the loop, or challenge the verifier yourself.",
    ),
]


def ffprobe_duration(path: str) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path],
        text=True,
    )
    return float(out.strip())


async def synth(key: str, text: str) -> None:
    mp3 = os.path.join(RAW, f"{key}.mp3")
    wav = os.path.join(WAV, f"{key}.wav")
    communicate = edge_tts.Communicate(text, VOICE, rate=RATE)
    await communicate.save(mp3)
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", mp3, "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", wav],
        check=True,
    )
    print(f"{key}: {ffprobe_duration(wav):.2f}s -> {wav}", flush=True)


async def main() -> None:
    os.makedirs(RAW, exist_ok=True)
    os.makedirs(WAV, exist_ok=True)
    manifest = []
    for key, text in SCENES:
        await synth(key, text)
        manifest.append({"key": key, "text": text, "duration": ffprobe_duration(os.path.join(WAV, f"{key}.wav"))})
    total = sum(item["duration"] for item in manifest)
    with open(os.path.join(ROOT, "audio", "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
    print(f"total narration: {total:.2f}s", flush=True)


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    asyncio.run(main())
