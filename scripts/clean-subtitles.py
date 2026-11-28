import re
from pathlib import Path

SUB_DIR = Path(__file__).resolve().parent.parent / "public" / "subtitles"

HESITATION_RE = re.compile(
    r"(?:(?<=^)|(?<=[\s,;:\(\[\"-]))(?:uhm?|uh|um|erm?|er|ah+|hmm+|mm+|eh+)(?=$|[\s,.;:!?\'\"\)\]-])",
    re.IGNORECASE,
)

LEADING_FILLER_RE = re.compile(
    r"^(?:(?:oh|okay|ok|well|right|sure|yeah|yep|alright|all\s+right)(?:[,.;:!?]+\s*|\s+(?=well\b|okay\b|ok\b|right\b|so\b|i\b|we\b|you\b|they\b|he\b|she\b|it\b|now\b|let's\b|how\b|what\b|can\b|do\b|my\b)))+",
    re.IGNORECASE,
)

ONLY_FILLER_SENTENCE_RE = re.compile(
    r"^(?:oh|okay|ok|right|sure|yeah|yep|well|alright|all\s+right|uhm?|er|erm|ah|hmm|mm)[,.;:!?]*$",
    re.IGNORECASE,
)


def clean_text(text: str) -> str:
    # 1. Strip vocal hesitations
    t = HESITATION_RE.sub("", text)
    # Collapse repeated punctuation/spaces created by removal
    t = re.sub(r"\s+([,.;:!?])", r"\1", t)
    t = re.sub(r"([,.;:!?])\s*,+", r"\1", t)
    t = re.sub(r"^[\s,.;:!?-]+", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    if not t:
        return ""

    # 2. Clean each sentence independently
    raw_sentences = re.split(r"(?<=[.!?])\s+", t)
    kept: list[str] = []
    for sent in raw_sentences:
        s = sent.strip()
        if not s or ONLY_FILLER_SENTENCE_RE.match(s):
            continue

        # Repeatedly strip leading conversational openers (e.g., "Oh, okay. Well, ...")
        prev = None
        while s and prev != s:
            prev = s
            s = LEADING_FILLER_RE.sub("", s).strip()
            s = re.sub(r"^[-,.;:!?\s]+", "", s).strip()

        if not s or ONLY_FILLER_SENTENCE_RE.match(s):
            continue

        # Capitalize first alphabetical character cleanly
        if s[0].islower():
            s = s[0].upper() + s[1:]
        kept.append(s)

    return " ".join(kept).strip()


def process_srt(path: Path) -> tuple[int, int]:
    raw = path.read_text(encoding="utf-8").strip()
    if not raw:
        return 0, 0
    blocks = re.split(r"\n\s*\n", raw)
    cleaned_cues: list[tuple[str, str]] = []

    for block in blocks:
        lines = [l.strip() for l in block.splitlines() if l.strip()]
        time_idx = next((i for i, l in enumerate(lines) if "-->" in l), -1)
        if time_idx == -1:
            continue
        ts_line = lines[time_idx]
        text = " ".join(lines[time_idx + 1 :])
        new_text = clean_text(text)
        if new_text:
            cleaned_cues.append((ts_line, new_text))

    out_blocks = []
    for idx, (ts_line, new_text) in enumerate(cleaned_cues, 1):
        out_blocks.append(f"{idx}\n{ts_line}\n{new_text}")

    path.write_text("\n\n".join(out_blocks) + "\n", encoding="utf-8")
    return len(blocks), len(cleaned_cues)


def main() -> None:
    total_before = 0
    total_after = 0
    for p in sorted(SUB_DIR.glob("*.srt")):
        before, after = process_srt(p)
        total_before += before
        total_after += after
    print(f"Cleaned 32 SRT files: {total_before} cues -> {total_after} cues")

    rec1a = SUB_DIR / "rec-1a.srt"
    print("\n=== First 6 cleaned cues of rec-1a.srt ===")
    for b in rec1a.read_text(encoding="utf-8").strip().split("\n\n")[:6]:
        print(b)
        print("---")


if __name__ == "__main__":
    main()
