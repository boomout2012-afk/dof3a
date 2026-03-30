"""
Dof3a — Gemini PDF Extraction via Google Colab + Drive
=======================================================

Reads textbooks directly from the "كتب الشهادة السودانية" folder
already in your Google Drive, then extracts text using Gemini PDF vision.
No downloads, no uploads — everything stays in Drive.

Steps:
  1. Open Google Colab (colab.research.google.com)
  2. Paste this into a notebook (one cell per section)
  3. Set your GEMINI_API_KEY in Colab Secrets (🔑 icon in sidebar)
  4. Run all cells
  5. Extracted text is saved to Drive at: /MyDrive/dof3a_extractions/

Then sync locally and run: npx tsx scripts/ingest.ts
"""

# ══════════════════════════════════════════════════════════════════════════
# Cell 1: Mount Drive + Locate Books
# ══════════════════════════════════════════════════════════════════════════

# !pip install -q google-generativeai

from google.colab import drive
drive.mount('/content/drive')

import os
import glob

# Books are already in Drive from the copy-books-to-drive script
BOOKS_DIR = "/content/drive/MyDrive/كتب الشهادة السودانية"
OUTPUT_DIR = "/content/drive/MyDrive/dof3a_extractions"
os.makedirs(OUTPUT_DIR, exist_ok=True)

# Verify books are there
if not os.path.exists(BOOKS_DIR):
    print(f"❌ Folder not found: {BOOKS_DIR}")
    print("   Make sure you ran copy-books-to-drive.mjs first")
    print("   Or check the folder name in Google Drive")
else:
    pdfs = sorted(glob.glob(os.path.join(BOOKS_DIR, "*.pdf")))
    print(f"✓ Drive mounted. Found {len(pdfs)} books in Drive:\n")
    for p in pdfs:
        size_mb = os.path.getsize(p) / 1048576
        print(f"  📕 {os.path.basename(p)} ({size_mb:.1f} MB)")
    print(f"\n  Output: {OUTPUT_DIR}")

# ══════════════════════════════════════════════════════════════════════════
# Cell 2: Configure Gemini
# ══════════════════════════════════════════════════════════════════════════

import google.generativeai as genai
import time

# Get API key from Colab Secrets (add via 🔑 icon in sidebar)
try:
    from google.colab import userdata
    GEMINI_API_KEY = userdata.get('GEMINI_API_KEY')
    print("✓ Using API key from Colab secrets")
except Exception:
    GEMINI_API_KEY = input("Enter your GEMINI_API_KEY: ").strip()

genai.configure(api_key=GEMINI_API_KEY)

# ── Configuration ──
BATCH_SIZE = 60          # pages per Gemini request
MODEL_NAME = "gemini-2.5-flash"
DELAY_BETWEEN_BATCHES = 2  # seconds

# Map Arabic book names → English filenames for output + page counts
# The keys match the PDF names in the Drive folder exactly
BOOK_CONFIG = {
    "التربية الإسلامية.pdf":                 {"out": "islamic_studies.txt",    "pages": 178},
    "الأدب والمطالعة.pdf":                   {"out": "arabic_literature.txt",  "pages": 223},
    "البلاغة والتعبير.pdf":                  {"out": "arabic_rhetoric.txt",    "pages": 102},
    "قواعد النحو.pdf":                       {"out": "arabic_grammar.txt",     "pages": 143},
    "اللغة الإنجليزية.pdf":                  {"out": "english.txt",            "pages": 178},
    "الرياضيات المتخصصة 1.pdf":              {"out": "math_specialized_1.txt", "pages": 179},
    "الرياضيات المتخصصة 2.pdf":              {"out": "math_specialized_2.txt", "pages": 206},
    "الرياضيات الأساسية.pdf":                {"out": "math_basic.txt",         "pages": 163},
    "الفيزياء.pdf":                          {"out": "physics.txt",            "pages": 406},
    "الكيمياء.pdf":                          {"out": "chemistry.txt",          "pages": 406},
    "العلوم الهندسية.pdf":                   {"out": "engineering.txt",        "pages": 200},
    "علوم الحاسوب.pdf":                      {"out": "computer_science.txt",   "pages": 200},
    "الأحياء.pdf":                           {"out": "biology.txt",            "pages": 300},
    "دراسات لغوية وأدبية.pdf":               {"out": "linguistic_studies.txt", "pages": 200},
    "اللغة العربية الخاصة.pdf":              {"out": "arabic_special.txt",     "pages": 200},
    "العلوم العسكرية.pdf":                   {"out": "military_science.txt",   "pages": 150},
    "الدراسات الإسلامية.pdf":                {"out": "islamic_studies_adv.txt", "pages": 200},
    "اللغة الفرنسية.pdf":                    {"out": "french.txt",             "pages": 200},
    "الجغرافيا.pdf":                         {"out": "geography.txt",          "pages": 200},
    "التاريخ.pdf":                           {"out": "history.txt",            "pages": 200},
    "العلوم التجارية.pdf":                   {"out": "business.txt",           "pages": 156},
    "العلوم الأسرية.pdf":                    {"out": "family_science.txt",     "pages": 150},
    "الإنتاج الزراعي والحيواني.pdf":         {"out": "agriculture.txt",        "pages": 200},
    "الفنون والتصميم - الباب الأول.pdf":     {"out": "arts_ch1.txt",           "pages": 50},
    "الفنون والتصميم - الباب الثاني.pdf":    {"out": "arts_ch2.txt",           "pages": 50},
    "الفنون والتصميم - الباب الثالث.pdf":    {"out": "arts_ch3.txt",           "pages": 50},
    "الفنون والتصميم - الباب الرابع.pdf":    {"out": "arts_ch4.txt",           "pages": 50},
    "الفنون والتصميم - ملحق نماذج.pdf":      {"out": "arts_appendix.txt",      "pages": 30},
}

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
# Cell 3: Extract all books (reads from Drive, writes to Drive)
# ══════════════════════════════════════════════════════════════════════════

def get_page_count(pdf_path):
    """Try to get actual page count from PDF, fall back to config."""
    try:
        import fitz  # PyMuPDF — available in Colab
        doc = fitz.open(pdf_path)
        count = len(doc)
        doc.close()
        return count
    except Exception:
        pass
    # Fall back to configured estimate
    basename = os.path.basename(pdf_path)
    if basename in BOOK_CONFIG:
        return BOOK_CONFIG[basename]["pages"]
    return 200  # safe default

def extract_book(pdf_path, total_pages):
    """Extract text from a PDF using Gemini, batch by batch."""
    filename = os.path.basename(pdf_path)
    print(f"\n{'━'*60}")
    print(f"📖 {filename} ({total_pages} pages)")
    print(f"{'━'*60}")

    # Upload to Gemini File API (fast — Colab→Google is internal)
    print(f"  ⬆️  Uploading to Gemini...", end=" ", flush=True)
    pdf_file = genai.upload_file(pdf_path, mime_type="application/pdf")
    print(f"✓")

    # Wait for processing
    while pdf_file.state.name == "PROCESSING":
        print("  ⏳ Processing...", flush=True)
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
                markers = text.count('[صفحة')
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

    # Cleanup uploaded file from Gemini
    try:
        genai.delete_file(pdf_file.name)
    except Exception:
        pass

    return "\n\n".join(results)


# ── Main loop — process all PDFs found in Drive ─────────────────────────

# Try to install PyMuPDF for accurate page counts
try:
    import fitz
except ImportError:
    os.system("pip install -q PyMuPDF")

pdfs = sorted(glob.glob(os.path.join(BOOKS_DIR, "*.pdf")))
results_summary = []

for pdf_path in pdfs:
    basename = os.path.basename(pdf_path)
    
    # Determine output filename
    if basename in BOOK_CONFIG:
        out_name = BOOK_CONFIG[basename]["out"]
    else:
        # Unknown book — use sanitized Arabic name
        out_name = basename.replace(".pdf", ".txt")
    
    output_path = os.path.join(OUTPUT_DIR, out_name)

    # Skip if already extracted
    if os.path.exists(output_path):
        size = os.path.getsize(output_path)
        if size > 10000:
            print(f"⏭️  {basename} → {out_name} (already extracted, {size:,} bytes)")
            results_summary.append((basename, "skipped", size))
            continue

    # Get page count
    total_pages = get_page_count(pdf_path)

    try:
        text = extract_book(pdf_path, total_pages)
        with open(output_path, "w", encoding="utf-8") as f:
            f.write(text)
        markers = text.count('[صفحة')
        print(f"\n  ✅ Saved → {out_name} ({len(text):,} chars, {markers} markers)")
        results_summary.append((basename, "done", len(text)))
    except Exception as e:
        print(f"\n  ❌ FAILED: {e}")
        results_summary.append((basename, "failed", 0))

# ══════════════════════════════════════════════════════════════════════════
# Cell 4: Summary + Quality Check
# ══════════════════════════════════════════════════════════════════════════

print(f"\n{'='*60}")
print("📊 EXTRACTION SUMMARY")
print(f"{'='*60}")

for basename, status, size in results_summary:
    icon = {"done": "✅", "skipped": "⏭️", "failed": "❌"}.get(status, "?")
    size_str = f"{size:,} chars" if size else ""
    print(f"  {icon} {basename:40s} {status:8s} {size_str}")

done_count = sum(1 for _, s, _ in results_summary if s in ("done", "skipped"))
fail_count = sum(1 for _, s, _ in results_summary if s == "failed")

print(f"\n  ✅ {done_count} extracted  |  ❌ {fail_count} failed  |  📚 {len(results_summary)} total")

print(f"\n📋 Quality Check:")
all_pass = True
for f in sorted(os.listdir(OUTPUT_DIR)):
    if not f.endswith(".txt"):
        continue
    path = os.path.join(OUTPUT_DIR, f)
    with open(path, "r", encoding="utf-8") as fh:
        text = fh.read()
    markers = text.count('[صفحة')
    ok = len(text) >= 5000 and markers >= 10
    icon = "✅" if ok else "⚠️"
    print(f"  {icon} {f}: {len(text):,} chars, {markers} page markers")
    if not ok:
        all_pass = False

if all_pass:
    print("\n✅ All files pass quality check!")
else:
    print("\n⚠️  Some files below threshold — re-run failed ones")

print(f"\n📂 Extractions saved to Drive: {OUTPUT_DIR}")
print("   Sync to local: dof3a/data/gemini-extractions/")
print("   Then run: npx tsx scripts/ingest.ts")

# ══════════════════════════════════════════════════════════════════════════
# Cell 5 (optional): Download extractions to local machine
# ══════════════════════════════════════════════════════════════════════════

# Uncomment to download extraction files directly from Colab:
# from google.colab import files as colab_files
# for f in sorted(os.listdir(OUTPUT_DIR)):
#     if f.endswith(".txt"):
#         colab_files.download(os.path.join(OUTPUT_DIR, f))
