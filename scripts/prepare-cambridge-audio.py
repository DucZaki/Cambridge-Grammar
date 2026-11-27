import concurrent.futures
import os
import re
import subprocess
import tempfile
import urllib.request
from pathlib import Path

import mlx_whisper

TRACKS = [
    (2, "rec-1a", "Recording 1a"),
    (3, "rec-1b", "Recording 1b"),
    (4, "rec-2", "Recording 2"),
    (5, "rec-3a", "Recording 3a"),
    (6, "rec-3b", "Recording 3b"),
    (7, "rec-4", "Recording 4"),
    (8, "rec-5", "Recording 5"),
    (9, "rec-6", "Recording 6"),
    (10, "rec-7", "Recording 7"),
    (11, "rec-8a", "Recording 8a"),
    (12, "rec-8b", "Recording 8b"),
    (13, "rec-9", "Recording 9"),
    (14, "rec-10", "Recording 10"),
    (15, "rec-11", "Recording 11"),
    (16, "rec-12", "Recording 12"),
    (17, "rec-13a", "Recording 13a"),
    (18, "rec-13b", "Recording 13b"),
    (19, "rec-14", "Recording 14"),
    (20, "rec-15a", "Recording 15a"),
    (21, "rec-15b", "Recording 15b"),
    (22, "rec-15c", "Recording 15c"),
    (23, "rec-16", "Recording 16"),
    (24, "rec-17", "Recording 17"),
    (25, "rec-18", "Recording 18"),
    (26, "rec-19a", "Recording 19a"),
    (27, "rec-19b", "Recording 19b"),
    (28, "rec-20", "Recording 20"),
    (29, "rec-21", "Recording 21"),
    (30, "rec-22", "Recording 22"),
    (31, "rec-23", "Recording 23"),
    (32, "rec-24", "Recording 24"),
    (33, "rec-25", "Recording 25"),
]

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "public" / "audio"
SUB_DIR = ROOT / "public" / "subtitles"
FFMPEG = "/opt/homebrew/bin/ffmpeg"
MODEL_REPO = "mlx-community/whisper-small.en-mlx"

TRACK_LABEL_ONLY_RE = re.compile(
    r"^(?:cd\s*)?(?:recording|track)\s*\d+\s*[a-c]?[.!?:]?$", re.IGNORECASE
)
TRACK_LABEL_PREFIX_RE = re.compile(
    r"^(?:cd\s*)?(?:recording|track)\s*\d+\s*[a-c]?[.!?:,\s-]+\s*", re.IGNORECASE
)


def format_srt_time(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hours = ms_total // 3600000
    minutes = (ms_total % 3600000) // 60000
    secs = (ms_total % 60000) // 1000
    millis = ms_total % 1000
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def download_track(item: tuple[int, str, str]) -> str:
    track_num, rec_id, label = item
    out_path = AUDIO_DIR / f"{rec_id}.mp3"
    if out_path.exists() and out_path.stat().st_size > 50_000:
        return f"SKIP {rec_id} ({out_path.stat().st_size // 1024} KB)"

    url = f"https://zbenglish.net/g4elts/{track_num:02d}%20Cambridge%20Grammar%20for%20IELTS.mp3"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    if len(data) < 50_000:
        raise RuntimeError(f"Downloaded file too small for {label}: {len(data)} bytes")
    tmp_path = out_path.with_suffix(".tmp")
    tmp_path.write_bytes(data)
    tmp_path.replace(out_path)
    return f"DOWN {rec_id} ({len(data) // 1024} KB)"


def detect_intro_offset(mp3_path: Path) -> float:
    """
    Cambridge audio tracks start with "Recording 1a" (~1.5s) followed by 1.5-4s of silence,
    which causes Whisper's first 30s window to terminate early. Detect that silence_end
    within the first 10s so transcription starts cleanly at the dialogue.
    """
    proc = subprocess.run(
        [
            FFMPEG,
            "-t",
            "10",
            "-i",
            str(mp3_path),
            "-af",
            "silencedetect=noise=-35dB:d=0.6",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    for line in proc.stderr.splitlines():
        m = re.search(r"silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)", line)
        if m:
            s_end = float(m.group(1))
            if 1.0 <= s_end <= 8.5:
                return max(0.0, s_end - 0.15)
    return 0.0


def post_process_segments(raw_segments: list[dict], offset: float) -> list[dict]:
    cleaned: list[dict] = []
    for seg in raw_segments:
        text = re.sub(r"\s+", " ", seg.get("text", "")).strip()
        if not text:
            continue
        start = float(seg.get("start", 0.0)) + offset
        end = float(seg.get("end", 0.0)) + offset
        if end <= start:
            continue

        if start < 12.0:
            if TRACK_LABEL_ONLY_RE.match(text):
                continue
            stripped = TRACK_LABEL_PREFIX_RE.sub("", text).strip()
            if stripped:
                text = stripped

        cleaned.append({"start": start, "end": end, "text": text})

    merged: list[dict] = []
    for seg in cleaned:
        if merged:
            prev = merged[-1]
            ends_sentence = prev["text"].endswith((".", "?", "!"))
            gap = seg["start"] - prev["end"]
            combined_words = len(prev["text"].split()) + len(seg["text"].split())
            if not ends_sentence and gap < 0.75 and combined_words <= 18:
                prev["text"] = f"{prev['text']} {seg['text']}".strip()
                prev["end"] = seg["end"]
                continue
        merged.append(dict(seg))

    padded: list[dict] = []
    prev_padded_end = 0.0
    for idx, seg in enumerate(merged):
        p_start = max(prev_padded_end, seg["start"] - 0.06)
        if idx + 1 < len(merged):
            next_raw_start = merged[idx + 1]["start"]
            p_end = min(seg["end"] + 0.16, next_raw_start - 0.02)
            if p_end <= p_start:
                p_end = max(p_start + 0.1, seg["end"])
        else:
            p_end = seg["end"] + 0.2
        prev_padded_end = p_end
        padded.append({"start": p_start, "end": p_end, "text": seg["text"]})

    return padded


def write_srt(cues: list[dict], out_path: Path) -> None:
    blocks = []
    for i, cue in enumerate(cues, 1):
        blocks.append(
            f"{i}\n{format_srt_time(cue['start'])} --> {format_srt_time(cue['end'])}\n{cue['text']}"
        )
    out_path.write_text("\n\n".join(blocks) + "\n", encoding="utf-8")


def main() -> None:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    SUB_DIR.mkdir(parents=True, exist_ok=True)

    print("=== Downloading 32 MP3 files ===")
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        for res in ex.map(download_track, TRACKS):
            print(" ", res)

    print("\n=== Transcribing with mlx-whisper ===")
    with tempfile.TemporaryDirectory(prefix="cgfi-wav-") as tmp_dir:
        for _, rec_id, label in TRACKS:
            mp3_path = AUDIO_DIR / f"{rec_id}.mp3"
            srt_path = SUB_DIR / f"{rec_id}.srt"
            if srt_path.exists() and srt_path.stat().st_size > 100:
                print(f"  SKIP {rec_id}.srt")
                continue

            offset = detect_intro_offset(mp3_path)
            wav_path = Path(tmp_dir) / f"{rec_id}.wav"
            subprocess.run(
                [
                    FFMPEG,
                    "-y",
                    "-ss",
                    f"{offset:.3f}",
                    "-i",
                    str(mp3_path),
                    "-ar",
                    "16000",
                    "-ac",
                    "1",
                    str(wav_path),
                ],
                capture_output=True,
                check=True,
            )

            result = mlx_whisper.transcribe(
                str(wav_path),
                path_or_hf_repo=MODEL_REPO,
                language="en",
                condition_on_previous_text=False,
                no_speech_threshold=None,
                word_timestamps=True,
            )
            cues = post_process_segments(result.get("segments", []), offset)
            write_srt(cues, srt_path)
            wav_path.unlink(missing_ok=True)
            print(f"  OK {rec_id}.srt ({label}, offset={offset:.2f}s): {len(cues)} cues")

    rec1a_srt = SUB_DIR / "rec-1a.srt"
    if rec1a_srt.exists():
        print("\n=== First 5 cues of rec-1a.srt ===")
        blocks = rec1a_srt.read_text(encoding="utf-8").strip().split("\n\n")
        for b in blocks[:5]:
            print(b)
            print("---")


if __name__ == "__main__":
    main()
