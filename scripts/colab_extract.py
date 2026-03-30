"""
Dof3a — Gemini PDF Extraction via Google Colab + Drive
=======================================================

Downloads textbooks from sudanexams.com directly to Google Drive,
then extracts text using Gemini PDF vision. No manual uploads needed.

Steps:
  1. Open Google Colab (colab.research.google.com)
  2. Paste this into a notebook (one cell per section)
  3. Set your GEMINI_API_KEY in Colab Secrets
  4. Run all cells
  5. Download gemini_extractions/*.txt → dof3a/data/gemini-extractions/
     OR sync from Drive: /MyDrive/dof3a_extractions/

Then run locally: npx tsx scripts/ingest.ts
"""

# ══════════════════════════════════════════════════════════════════════════
# Cell 1: Mount Drive + Install
# ══════════════════════════════════════════════════════════════════════════

# !pip install -q google-generativeai

from google.colab import drive
drive.mount('/content/drive')

import os
DRIVE_DIR = "/content/drive/MyDrive/dof3a_data"
TEXTBOOKS_DIR = os.path.join(DRIVE_DIR, "textbooks")
OUTPUT_DIR = os.path.join(DRIVE_DIR, "gemini_extractions")
os.makedirs(TEXTBOOKS_DIR, exist_ok=True)
os.makedirs(OUTPUT_DIR, exist_ok=True)
print(f"✓ Drive mounted. Textbooks: {TEXTBOOKS_DIR}")
print(f"  Extractions: {OUTPUT_DIR}")

# ══════════════════════════════════════════════════════════════════════════
# Cell 2: Download textbooks from sudanexams.com to Drive
# ══════════════════════════════════════════════════════════════════════════

import urllib.request
import time

# Download URLs — these are the scanned textbook PDFs
# Update URLs if the site structure changes
BOOKS = {
    "arabic_grammar.pdf": "https://sudanexams.com/books/arabic_grammar.pdf",
    "arabic_literature.pdf": "https://sudanexams.com/books/arabic_literature.pdf",
    "arabic_rhetoric.pdf": "https://sudanexams.com/books/arabic_rhetoric.pdf",
    "business.pdf": "https://sudanexams.com/books/business.pdf",
    "chemistry.pdf": "https://sudanexams.com/books/chemistry.pdf",
    "english.pdf": "https://sudanexams.com/books/english.pdf",
    "islamic_studies.pdf": "https://sudanexams.com/books/islamic_studies.pdf",
    "math_basic.pdf": "https://sudanexams.com/books/math_basic.pdf",
    "math_specialized_1.pdf": "https://sudanexams.com/books/math_specialized_1.pdf",
    "math_specialized_2.pdf": "https://sudanexams.com/books/math_specialized_2.pdf",
}

# Page counts for each scanned textbook
PAGE_COUNTS = {
    "arabic_grammar.pdf": 143,
    "arabic_literature.pdf": 223,
    "arabic_rhetoric.pdf": 102,
    "business.pdf": 156,
    "chemistry.pdf": 406,
    "english.pdf": 178,
    "islamic_studies.pdf": 178,
    "math_basic.pdf": 163,
    "math_specialized_1.pdf": 179,
    "math_specialized_2.pdf": 206,
}

print("📥 Downloading textbooks to Drive...\n")

# ── IMPORTANT: Update these URLs! ──
# The URLs above are PLACEHOLDERS. You need to find the actual download
# links from sudanexams.com or wherever your PDFs are hosted.
# 
# Option A: Update the BOOKS dict above with real URLs
# Option B: Upload PDFs manually to /MyDrive/dof3a_data/textbooks/
#           using the Drive UI (drive.google.com) — this is fastest
#           since your Drive upload uses Google's infrastructure
#
# To upload via Drive UI:
#   1. Go to drive.google.com
#   2. Navigate to My Drive → dof3a_data → textbooks
#   3. Drag and drop your PDF files there
#   4. Skip this cell and go to Cell 3

for filename, url in BOOKS.items():
    dest = os.path.join(TEXTBOOKS_DIR, filename)
    if os.path.exists(dest):
        size = os.path.getsize(dest)
        print(f"  ⏭️  {filename} already on Drive ({size:,} bytes)")
        continue
    try:
        print(f"  ⬇️  Downloading {filename}...", end=" ", flush=True)
        urllib.request.urlretrieve(url, dest)
        size = os.path.getsize(dest)
        print(f"✓ ({size:,} bytes)")
    except Exception as e:
        print(f"❌ {e}")
        print(f"     → Upload manually to {TEXTBOOKS_DIR}/{filename}")

print("\n✓ Check that all PDFs are in Drive before continuing")

# ══════════════════════════════════════════════════════════════════════════
# Cell 3: Configure Gemini
# ══════════════════════════════════════════════════════════════════════════

import google.generativeai as genai
import re

# Get API key from Colab Secrets (add via 🔑 icon in sidebar)
try:
    from google.colab import userdata
    GEMINI_API_KEY = userdata.get('GEMINI_API_KEY')
    print("✓ Using API key from Colab secrets")
except Exception:
    GEMINI_API_KEY = input("Enter your GEMINI_API_KEY: ").strip()

genai.configure(api_key=GEMINI_API_KEY)

BATCH_SIZE = 60  # pages per batch
MODEL_NAME = "gemini-2.5-flash"
DELAY_BETWEEN_BATCHES = 2  # seconds

def build_prompt(start_page, end_page):
    return f"""أنت أداة نسخ نصوص. انسخ كل النص من الصفحات {start_page} إلى {end_page} من هذا الكتاب المدرسي.

القواعد:
- انسخ كل كلمة كما هي بالضبط. لا تلخص ولا تحذف شيئاً.
- ضع علامة [صفحة N] في بداية كل صفحة جديدة، حيث N هو رقم الصفحة الفعلي.
- اكتب المعادلات الرياضية بصيغة LaTeX: استخدم $...$ للمعادلات المضمنة في النص و $$...$$ للمعادلات المنفصلة.
- حافظ على عناوين الفصول والأبواب والوحدات كما هي.
- إذا كان هناك جدول، حاول تمثيله بصيغة Markdown.
- تجاهل أرقام الصفحات المطبوعة والهوامش العلوية والسفلية."""

print("✓ Gemini configured")

# ══════════════════════════════════════════════════════════════════════════
# Cell 4: Extract all books (reads from Drive, writes to Drive)
# ══════════════════════════════════════════════════════════════════════════

def extract_book(pdf_path, filename, total_pages):
    """Extract text from a PDF using Gemini, batch by batch."""
    print(f"\n{'━'*60}")
    print(f"📖 {filename} ({total_pages} pages)")
    print(f"{'━'*60}")

    # Upload to Gemini File API (fast — Colab→Google is internal)
    print(f"  ⬆️  Uploading to Gemini...", end=" ", flush=True)
    pdf_file = genai.upload_file(pdf_path, mime_type="application/pdf")
    print(f"✓ {pdf_file.uri}")

    # Wait for processing
    while pdf_file.state.name == "PROCESSING":
        print("  ⏳ Processing...", end=" ", flush=True)
        time.sleep(3)
        pdf_file = genai.get_file(pdf_file.name)
    
    if pdf_file.state.name != "ACTIVE":
        raise RuntimeError(f"File processing failed: {pdf_file.state.name}")
    print(f"  ✓ File ready")

    # Build batches
    batches = []
    for start in range(1, total_pages + 1, BATCH_SIZE):
        end = min(start + BATCH_SIZE - 1, total_pages)
        batches.append((start, end))

    model = genai.GenerativeModel(MODEL_NAME)
    results = []

    for i, (start, end) in enumerate(batches):
        prompt = build_prompt(start, end)
        print(f"  📄 Batch {i+1}/{len(batches)}: pages {start}-{end}...", end=" ", flush=True)

        for attempt in range(5):
            try:
                response = model.generate_content(
                    [pdf_file, prompt],
                    generation_config=genai.GenerationConfig(max_output_tokens=65536),
                )
                text = response.text or ""
                results.append(text)
                markers = len(re.findall(r'\[صفحة', text))
                print(f"✓ {len(text):,} chars, {markers} markers")
                break
            except Exception as e:
                if attempt < 4:
                    wait = [3, 8, 15, 30, 60][attempt]
                    print(f"\n  ⚠ {e}\n  Retry in {wait}s ({attempt+2}/5)...")
                    time.sleep(wait)
                else:
                    print(f"\n  ❌ Failed: {e}")
                    results.append("")

        if i < len(batches) - 1:
            time.sleep(DELAY_BETWEEN_BATCHES)

    # Cleanup
    try:
        genai.delete_file(pdf_file.name)
    except Exception:
        pass

    return "\n\n".join(results)


# ── Main loop ────────────────────────────────────────────────────────────

results_summary = []

for filename, total_pages in PAGE_COUNTS.items():
    stem = filename.replace(".pdf", "")
    output_path = os.path.join(OUTPUT_DIR, f"{stem}.txt")
    pdf_path = os.path.join(TEXTBOOKS_DIR, filename)

    # Skip if already extracted
    if os.path.exists(output_path):
        size = os.path.getsize(output_path)
        if size > 10000:
            print(f"⏭️  {filename} — already extracted ({size:,} bytes)")
            results_summary.append((filename, "skipped", size))
            continue

    # Skip if PDF not available
    if not os.path.exists(pdf_path):
        print(f"⚠️  {filename} — not found at {pdf_path}")
        results_summary.append((filename, "missing", 0))
        continue

    try:
        text = extract_book(pdf_path, filename, total_pages)
        with open(output_path, "w", encoding="utf-8") as f:
            f.write(text)
        markers = len(re.findall(r'\[صفحة', text))
        print(f"\n  ✅ Saved ({len(text):,} chars, {markers} markers)")
        results_summary.append((filename, "done", len(text)))
    except Exception as e:
        print(f"\n  ❌ FAILED: {e}")
        results_summary.append((filename, "failed", 0))

# ══════════════════════════════════════════════════════════════════════════
# Cell 5: Summary + Quality Check
# ══════════════════════════════════════════════════════════════════════════

print(f"\n{'='*60}")
print("📊 EXTRACTION SUMMARY")
print(f"{'='*60}")

for filename, status, size in results_summary:
    icon = {"done": "✅", "skipped": "⏭️", "failed": "❌", "missing": "⚠️"}.get(status, "?")
    print(f"  {icon} {filename:30s} {status:8s} {size:>10,} chars")

print(f"\n📋 Quality Check:")
all_pass = True
for f in sorted(os.listdir(OUTPUT_DIR)):
    if not f.endswith(".txt"): continue
    with open(os.path.join(OUTPUT_DIR, f), "r", encoding="utf-8") as fh:
        text = fh.read()
    markers = len(re.findall(r'\[صفحة', text))
    ok = len(text) >= 10000 and markers >= 50
    icon = "✅" if ok else "❌"
    print(f"  {icon} {f}: {len(text):,} chars, {markers} markers")
    if not ok: all_pass = False

if all_pass:
    print("\n✅ All files pass quality check!")
else:
    print("\n⚠️ Some files below threshold")

print(f"\n📂 Files are saved on Drive at: {OUTPUT_DIR}")
print("   Copy them to your local: dof3a/data/gemini-extractions/")
print("   Then run: npx tsx scripts/ingest.ts")

# ══════════════════════════════════════════════════════════════════════════
# Cell 6 (optional): Download to local machine
# ══════════════════════════════════════════════════════════════════════════

# Uncomment to download extraction files directly:
# from google.colab import files as colab_files
# for f in sorted(os.listdir(OUTPUT_DIR)):
#     if f.endswith(".txt"):
#         colab_files.download(os.path.join(OUTPUT_DIR, f))
