<img src="desktop/icon.png" alt="" width="96">

# Bubblewright

[![CI](https://github.com/hackermen0/Bubblewright/actions/workflows/ci.yml/badge.svg)](https://github.com/hackermen0/Bubblewright/actions/workflows/ci.yml)

**An AI-assisted studio for translating and typesetting manga.**

Bubblewright turns a raw manga page into a typeset English one. It finds the speech bubbles, reads and translates the Japanese, erases the original lettering and typesets the translation, and lets you correct every step by hand.

![Detecting, translating, cleaning and typesetting a page](docs/images/demo.gif)

**Before and after** (detected, translated and cleaned by the app, with the lettering adjusted by hand):

![The original Japanese page next to the translated page](docs/images/before-after.jpg)

<sub>Artwork: [*Pepper&Carrot*](https://www.peppercarrot.com), episode 35, by David Revoy. Japanese translation by guruguru. Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); translated into English here with Bubblewright.</sub>

## Highlights

- **Custom bubble detector.** YOLOv8m-seg fine-tuned on 6,457 manga pages, reaching 0.981 mask mAP50.
- **Sound effect detection.** A second detector finds text in the artwork, and anything overlapping a bubble is filtered out using the bubble masks.
- **Erases letters, not artwork.** Only the pixels of the lettering are replaced, so see-through bubbles, outlines and screentone stay as drawn. Plain backgrounds are filled with their own colour, and the rest is redrawn with LaMa.
- **Healing brush in the browser.** Texture extraction and Poisson blending written from scratch in TypeScript, alongside clone, restore and eraser brushes.
- **Context-aware translation.** Gemini receives the whole page at once, with what it needs to know from the series: who the characters are, how they are related and speak, your terms and notes, and what was said just before.
- **Finds the characters by itself (optional).** You say once who is who, and Bubblewright recognises them on every page and in later chapters, with their faces, and works out who says the bubbles that have a tail. It runs on your computer and uses a model with [its own licence](#model-weights).
- **Series manager.** A map of the characters with faces from the manga and how they are related, plus terms, running jokes, notes and chapter summaries. It also shows exactly what is sent to Gemini for a page, and can change a name on every translated page for free. **Fill in from a chapter** lets Gemini suggest all of it except the faces from the text of a chapter, and you choose what to keep.
- **Typesetting.** Text is sized to fit each bubble, with 18 free fonts or your own, vertical text, outlines, and dragging to reposition. Sound effects can be lettered in the style of the original: its fill, outline, tilt and shape are measured from the page, and a font is chosen to match. Letters can also be see-through, so that the art shows inside them.
- **Layers.** Every page is a tree of its panels, the bubbles and sound effects in them, the redrawing, the cleaned page and the original. Panels are found by themselves and can be redrawn. Any layer can be hidden, locked, renamed and moved.
- **Keyboard shortcuts.** Every tool has a key, shown when you point at its button. Change them under **Settings > Shortcuts**, and export them to use them on another computer.
- **Checking and export.** Compare with the original by split screen or onion skin. Export a page or the whole chapter as finished pages, cleaned pages, lettering on its own, or layered Photoshop files.

## Photoshop export

Select **Photoshop files** in Export. Bubblewright remembers your choices the next time you export a PSD.

- **Simple** is the default. Find lines by panel and dialogue, such as `P1 - Wait!`. Text and sound effects sit in separate folders above the cleaned page. If separating them would change which letters cover others, they share a folder in their original order.
- **By panel** keeps the editor's folders and individual bubble layers. Hide a bubble group to reveal the original lettering, or hide just its text to leave an empty bubble.
- **Photoshop or Photopea** keeps horizontal dialogue editable. Install the fonts listed in the export window first. Choose **Fixed lines** to shape lines by hand, or **Text boxes** to let added words wrap at the edge of the bubble.
- **Clip Studio, Krita or GIMP** draws the borders into the lettering. Each line of dialogue stays on its own image layer and needs no installed fonts.

These extra layers start hidden, so they don't change the page:

- **Japanese text** shows the original lettering of each bubble in its place. Its layers are named with the Japanese that was read.
- **Sound effects** in files for Photoshop are smart objects that stay sharp when enlarged. Above each is a copy in plain letters that you can type over, with the same font, size, colour and tilt. It doesn't keep bends.
- **Outline** is a white shape of each bubble, in By panel files for Photoshop.

![The typesetting tab, with the page strip on the left and lettering controls on the right](docs/images/editor.png)

## How it works

```mermaid
flowchart LR
    subgraph app["Editor: SvelteKit, runs in Electron or a browser"]
        UI[Canvas and panels]
        HEAL[Healing and clone brushes]
        TYPE[Typesetting and export]
    end

    subgraph api["Backend: FastAPI"]
        DET[Detection]
        TXT[OCR and translation]
        INP[Inpainting]
        WS[(Workspace files)]
    end

    UI -->|REST| api
    UI --- HEAL
    UI --- TYPE
    DET --> YOLO[YOLOv8m-seg: bubbles]
    DET --> TEXT[YOLO12m: text in artwork]
    TXT --> OCR[MangaOCR]
    TXT --> GEM[Gemini]
    INP --> FILL[Colour fill: plain backgrounds]
    INP --> LAMA[LaMa: artwork and screentone]
```

1. **Detect.** The segmentation model returns a mask for each bubble, which becomes an editable polygon. For sound effects, bubbles are painted white first so the text detector only sees the artwork. Running it again only adds what is missing: your shapes and texts stay, and what you deleted stays deleted. **Reset to AI Detection** starts the page over.
2. **Read and translate.** Each bubble is masked, cropped and read with MangaOCR, then the texts still without a translation are sent in one Gemini request, in reading order.
3. **Erase.** The letters inside each region are found first, by a small model or, without its file, by rules. What surrounds them decides how they are filled: with one colour, a smooth blend, or LaMa at full resolution. Pages are always redrawn from the original, so steps can be repeated in any order.
4. **Retouch and typeset.** Brush strokes are stored as data rather than pixels, so they can be undone and are replayed at full resolution on export.

## Bubble detection results

Measured on a validation set containing 14,741 bubbles:

| Metric | Bounding box | Segmentation mask |
|--------|:------------:|:-----------------:|
| Precision | 0.965 | 0.966 |
| Recall | 0.971 | 0.977 |
| mAP50 | 0.980 | 0.981 |
| mAP50-95 | 0.954 | 0.904 |

## Quality checks

On 25 December 2026, an AI assistant (Claude) compared 57 translated lines against the artwork in a seven-page chapter. No human translator has checked its judgement. Each setting was tested once with Gemini Helium.

| Translation input | Right | Weak | Wrong |
| --- | ---: | ---: | ---: |
| Text only | 36 | 9 | 12 |
| Text and page image | 54 | 3 | 0 |

Sending the page image helped on this chapter. It costs more and is off by default. You can turn it on in Settings. The counts combine dialogue and sound effects, so they don't tell us how well sound effects translated on their own.

- **Cleaning.** The new letter detector matched hand-checked masks more closely. Overlap rose from 0.75 to 0.92 for regular text and from 0.59 to 0.81 for sound effects. This measures which pixels the app selects for removal. It doesn't measure how well the background is redrawn.
- **Lettering.** On seven finished pages, the average difference between automatic and hand-picked font sizes fell from 4.2 px to 1.6 px.

See the [original chapter review and remaining issues](TODO.md) for details.

## Getting started

### Windows x64 preview

If you have `Bubblewright-Setup.exe`, that's the only file you need. It has everything inside, Python included, and needs no administrator password. Allow 1.5 GB of free space.

1. Run the installer. Windows may warn about an unknown publisher, because this test build isn't signed.
2. Bubblewright opens a small window, and the editor in your default browser. Leave the window open while you work. The first time, the editor downloads about 647 MB of models.
3. To use Gemini, add your own key in Settings. When you are done, close the editor tab and choose **Quit** in the window.

Open **Bubblewright** from the Start menu next time. To update, run a newer installer. To remove it, use **Installed apps** in Windows Settings, or **Programs and Features** in Control Panel. Your projects and settings stay in `%LOCALAPPDATA%\Bubblewright`, and it asks whether to delete the models too. If the editor doesn't start, choose **Show the log**. Remove any personal information before sharing it.

### Run from source

You need **Python 3.11 to 3.13**, **Node.js 18+** and a free [Gemini API key](https://aistudio.google.com/apikey), which is only used for translation. A GPU is optional.

```bash
git clone https://github.com/hackermen0/Bubblewright.git
cd Bubblewright

# Backend
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python Backend/download_models.py    # fetches any missing models (647 MB in all)

# Frontend
cd Frontend
npm install
```

Start the two halves in separate terminals:

```bash
# Terminal 1, with the virtual environment active
cd Backend/Server
uvicorn main:app --port 8000

# Terminal 2
cd Frontend
npm run dev
```

Open <http://localhost:5173> and choose **New series** to name your manga, then **Add chapter** to add its pages. Open a series to pick up a saved chapter. If models are missing, the app downloads them first and shows how far it is.

### Your own fonts

Bubblewright comes with 18 free fonts, 16 of them suited to sound effects. The usual manga lettering fonts, such as Wild Words, Anime Ace and Komika, may not be passed on with the app, so get those from their makers and add them yourself: in the Typesetting panel, choose **Add Fonts** and pick your `.ttf` or `.otf` files. They are copied to your user settings folder, outside the project, and stay on your computer. **Load System Fonts** lists the ones already installed (Chrome and Edge only).

If a chapter uses a font that isn't there, the panel says so and the text is shown in another font until you add it.

### Translation settings

Open **Settings > API key and model** to:

- **Add your Gemini API key.** It is saved unencrypted in your user settings folder, outside the project, and is only sent to Google. The app never shows it again, apart from its last four characters. A `GEMINI_API_KEY` in a `.env` file (see `.env.example`) also works, and is used when no key is saved in the app.
- **Choose the model.** Gemini Helium is the default and has a free tier.
- **Send the page image for better translation.** Off by default. Gemini can then correct misread Japanese, but each page costs about two to three times as much on a paid key and the whole page is sent to Google.
- **Translate at half price.** On by default. Google does the work when it has room, usually within a minute or two but sometimes up to 15. Free keys do not have this and work as usual.

**Settings > Usage and costs** shows what you have used this month and what each of the latest translations cost.

Bubblewright keeps the cost low by itself. With Gemini Helium at half price, a page averages about 0.05¢ (an estimate), or 0.13¢ with its image (measured on five manga pages in December 2026):

- The main button in the Translation panel only reads and sends texts that have no translation yet, such as a bubble you added later, or whose Japanese you corrected. Your own Japanese and English are left alone. **Translate all again** sends the whole page, after you confirm.
- **Translate this one**, next to a text, reads and sends only that text. Once it has English, **Translate again** asks for a better one.
- Answers are saved with the chapter, so undoing or detecting the bubbles again does not mean paying again.
- Texts with only punctuation are filled in without Gemini. Only the terms that a page may need are sent, and page images are no more detailed than needed.

The server only answers the editor on the same computer, so other websites cannot use your key.

<details>
<summary><b>Build the Windows installer</b></summary>

Run `npm run installer` from the repository root on Windows x64 with Git, Python, Node.js 20 and npm. The build makes `dist/Bubblewright-Setup.exe` in a few minutes. It downloads [uv](https://github.com/astral-sh/uv) and [Inno Setup](https://jrsoftware.org/isinfo.php) into `dist/build-tools`, checks their hashes, and installs neither. Only files that Git has are packaged, so commit new ones first. Workspaces, API keys and model weights are never included.

The version comes from `package.json`. To try the installer beside an installed Bubblewright, build it under another name: `python desktop/build_windows.py --name "Bubblewright Test"`.

Before sharing a new build, test on a Windows account without developer tools.
</details>

<details>
<summary><b>Run the Electron app from source</b></summary>

From the repository root, with the virtual environment active:

```bash
npm install
npm run frontend:build
npm start          # starts the backend and the Electron window
```
</details>

<details>
<summary><b>Use the pipeline from the command line</b></summary>

```bash
cd Backend

# Detect and erase bubble text
python -m inpainting.pipeline --image page.jpg --inpaint-model none

# Detect, erase and OCR
python pipeline.py --image page.jpg --inpaint-model none --output-dir output
```

`--conf` sets the detection threshold (default 0.2) and `--border-erosion` controls how far the fill stays from the bubble outline (default 2). To use Stable Diffusion for textured bubbles, install `diffusers`, `torch` and `transformers`, and pass a model ID to `--inpaint-model`.
</details>

### Model weights

| File in `Backend/models/` | Purpose | Source |
|---|---|---|
| `speech_bubble_detector.onnx` | Bubble segmentation | [Trained for this project](https://huggingface.co/bubblewright/manga-speech-bubble-segmentation) |
| `text_detector.onnx` | Text in artwork | [deepghs/AnimeText_yolo](https://huggingface.co/deepghs/AnimeText_yolo) (YOLO12m) |
| `letter_segmentation.onnx` | Finding the letters to erase | [Trained for this project](https://huggingface.co/bubblewright/manga-letter-segmentation) |
| `lama_manga_dynamic.onnx` | Redrawing artwork behind lettering | [ogkalu/lama-manga-onnx-dynamic](https://huggingface.co/ogkalu/lama-manga-onnx-dynamic) |
| `manga_ocr_*` (3 files) | Reading Japanese text | [kha-white/manga-ocr-base](https://huggingface.co/kha-white/manga-ocr-base), converted with `huggingface/build_reader.py` |

One more model is optional and not in the table: [Magi v2](https://huggingface.co/ragavsachdeva/magiv2), which finds characters and speakers. **Characters > Find on the pages** shows its licence and downloads it from its author's page (522 MB, kept as 263 MB). It is for personal, research, non-commercial and not-for-profit use, so don't use it for paid work. On 39 test pages, 89% of the speakers it named were right. Bubbles without a tail are left for you.

`python Backend/download_models.py --check` verifies the files against their expected checksums.

All models run with ONNX Runtime, so PyTorch is not needed. To use an NVIDIA graphics card, install `onnxruntime-gpu` instead of `onnxruntime`.

## Tests

The tests don't need model weights or a GPU, and run on every push.

```bash
pip install -r Backend/requirements-test.txt && pytest    # from the repository root
cd Frontend && npm test && npm run check
```

They cover reading order, separating sound effects from dialogue, inpainting, the healing brush, text fitting and the API workflow.

## Project structure

```
Backend/
  Server/                    FastAPI app
    routers/                 Detection, text, inpainting, page, chapter and series endpoints
    services/                Chapter and series storage, and page cleaning
  speech_bubble_detection/   YOLOv8 bubble segmentation
  sfx_detection/             Sound effect masks
  characters/                Finding characters and speakers with Magi v2 (optional)
  letter_segmentation/       Training code for the letter-finding model
  inpainting/  ocr/  translation/
  pipeline.py                Command-line pipeline
Frontend/src/lib/
  components/                Editor interface
  stores/                    Editor state, undo history and the healing engine
  layers/                    The panels and layers of a page
  export/                    Full-resolution pages, Photoshop and zip files
tests/                       Backend tests
main.js                      Electron entry point
```

## Known limits and roadmap

Photoshop may ask to update editable text. Check line breaks and placement after updating. In our test, Photoshop turned vertical text sideways and moved it up. Vertical dialogue exports as a picture until we can keep the letters upright and centred.

- [ ] Split joined bubbles automatically (currently a manual tool)
- [ ] Filter out background signs that are detected as sound effects
- [ ] Automatic checks for text overflow and missing translations ([ideas](docs/qc-tab-ideas.md))
- [ ] Train on webtoons and coloured manga

## Licence and credits

The code is released under the [GNU AGPL v3.0](LICENSE). Models, data, fonts and artwork have their own terms, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Built with [Ultralytics YOLO](https://github.com/ultralytics/ultralytics), [MangaOCR](https://github.com/kha-white/manga-ocr), [LaMa](https://github.com/advimman/lama) and [Bits UI](https://www.bits-ui.com/). The bubble and letter models were trained using [Manga109-s](http://www.manga109.org/), with bubble masks from [MangaSegmentation](https://huggingface.co/datasets/MS92/MangaSegmentation) and letter masks from [Manga Layout](https://huggingface.co/datasets/mayocream/manga-layout).
