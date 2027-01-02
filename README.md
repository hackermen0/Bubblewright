<img src="desktop/icon.png" alt="" width="96">

# Bubblewright

[![CI](https://github.com/hackermen0/Bubblewright/actions/workflows/ci.yml/badge.svg)](https://github.com/hackermen0/Bubblewright/actions/workflows/ci.yml)

**Take manga from raw page to finished page in one simple app. Free, open source, and no Photoshop skills needed.**

Open a Japanese page, and Bubblewright finds the speech bubbles and sound effects, reads and translates the text, erases the lettering and typesets the English. AI does the tedious parts, and you check and correct every step. Export finished pages, or layered Photoshop files if someone else does the final touches. It runs on your own computer, and the translation can too: use Google Gemini, or a [free local model](#translate-on-your-own-computer) without any key.

**[Download for Windows, Linux and Mac (beta)](https://github.com/hackermen0/Bubblewright/releases/latest)** | [What it does](#what-it-does) | [Coming soon](#coming-soon) | [Get started](#getting-started) | [How it works](#how-it-works) | [Models on Hugging Face](https://huggingface.co/bubblewright)

![A screen recording of one page in the app: finding the bubbles, translating, erasing the Japanese, lettering the English and comparing with the original](docs/images/demo.webp)

<sub>Recorded while working by hand, played at about 2.5 times the speed, with some parts cut.</sub>

**Before and after.** The app read, translated, cleaned and lettered the page, and matched the sound effect to the drawn one. By hand, the large sound effect was marked because the app had missed it, its lettering was adjusted, the font was made bold, and one text got another size.

![The editor with the original Japanese page, next to the editor with the finished English page](docs/images/before-after.webp)

<sub>Manga in all pictures: "Give My Regards to Black Jack" by SHUHO SATO, volume 1, from <https://densho810.com/free/>, where its author lets everyone use it. The English is what Google Gemini answered in the app. For the still pictures, that was Gemini Helium with the page image, at about 0.2¢ a page.</sub>

## What it does

### Clean and letter a page

![The editor with a lettered page in the middle and a sound effect selected, with handles around it. On the right are the layers of the page and the settings of the lettering](docs/images/editor.webp)

- **Erases letters, not artwork.** A model trained for this project marks the exact pixels of the lettering. Plain paper is filled with its own colour, and artwork behind the letters is redrawn with LaMa.
- **Letters sound effects like the original.** The fill, outline, tilt and curve are measured from the page, and a font is chosen to match. Edges can be torn or brushed. Shape the word on the page: drag its handles to turn, stretch, bend or resize it, or move single letters. Letters can also be see-through, so that the art shows inside them.
- **Fits the text to the bubble.** Lines are shaped to each bubble and sized to fill it. There are 20 free fonts, or add your own, plus vertical and tilted text, outlines and dragging to reposition.
- **Retouches by hand.** The magic eraser takes out lettering that was missed and keeps the art around it. Magic restore brings back art that was erased, without the lettering. There are healing, clone, restore and eraser brushes too, and every stroke can be undone.
- **Keeps your work.** Running detection again only adds what is missing. Your outlines and texts stay.
- **Shows every page as layers.** Panels are found by themselves, with their bubbles and sound effects inside. Hide, lock, rename or move any of them.

### Translate with the story in mind

![A map of five characters with their faces and relationships, and what two of them call each other](docs/images/characters.webp)

- **A map of the characters** with faces from the manga, how they are related and how they speak. Add terms, running jokes, notes and chapter summaries.
- **The whole page at once.** The translator gets all the texts of a page together with the parts of the story that matter for it. You can see exactly what is sent.
- **Fill in from a chapter.** The translator suggests characters, terms and a summary from a chapter's text, and you choose what to keep.
- **Rename once.** Change a name on every translated page, free of charge.
- **Finds characters and speakers (optional).** Say once who is who, and Bubblewright recognises them on later pages and works out who says each bubble with a tail. This uses a model with [its own licence](#model-weights).
- **Cheap or free.** About 0.05¢ a page by estimate with Gemini Helium at half price. Free keys work too, and a model on your own computer costs nothing.

### Translate on your own computer

![The translator settings, with five models to download and how much space and memory each one needs](docs/images/local-models.webp)

- **No key, no account, no cost.** Pick a model in **Settings > Translators**, and Bubblewright downloads it and runs it for you. Nothing else has to be installed.
- **Private and offline.** Your text and pages never leave your computer, and once the model is there, you don't need the internet.
- **Five models to choose from**, all versions of Gemma 4. They are downloads of 6 to 19 GB and need about 8 to 22 GB of memory. You can also use a `.gguf` file you already have.
- **It can look at the page**, if you want, to correct misread Japanese. That takes about twice as long.
- **Already using Ollama or LM Studio?** Use the models you have there.
- **Switch at any time** between Gemini and your own models. Finished lines stay.

Local models are slower than Gemini and make more mistakes, so check their lines more closely. The built-in one isn't available on Macs with an Intel processor.

### Hand over real Photoshop files

![An exported page open in Photopea, with each line of dialogue as its own text layer](docs/images/photoshop-file.webp)

<sub>An exported file opened in [Photopea](https://www.photopea.com).</sub>

- **Dialogue stays editable** in Photoshop and Photopea, in layers named by panel and text, such as `P1 - Huh?`.
- **Sound effects are smart objects** that stay sharp when enlarged, with a plain copy you can type over.
- **The original Japanese comes along** in a hidden folder, so a checker can compare.
- **For Clip Studio, Krita or GIMP**, the lettering is exported as pictures with the borders drawn in, so nothing gets lost.

<details>
<summary><b>All Photoshop export choices</b></summary>

Select **Photoshop files** in Export. Bubblewright remembers your choices for next time.

- **Simple** is the default. Text and sound effects sit in separate folders above the cleaned page. If separating them would change which letters cover others, they share a folder in their original order.
- **By panel** keeps the editor's folders and individual bubble layers. Hide a bubble group to reveal the original lettering, or hide just its text to leave an empty bubble. Each bubble also has a hidden **Outline** shape.
- **Fixed lines** lets you shape lines by hand. **Text boxes** lets added words wrap at the edge of the bubble.

Install the fonts listed in the export window before you open an editable file. Vertical dialogue is exported as a picture. The plain copy of a sound effect has the same font, size, colour and tilt, but no bends, and no letters that were moved one by one.
</details>

### And the rest

- **Compare with the original** by split screen or onion skin.
- **Export** a page or a whole chapter as finished pages, cleaned pages, lettering on its own, or Photoshop files. Small pages can come out at twice the size: the lettering is drawn again, and waifu2x sharpens the art on your computer.
- **Keyboard shortcuts** for every tool, which you can change, export and import.
- **Light and dark mode**, and six colour themes.

### Coming soon

Today, Bubblewright translates Japanese into English with Google Gemini or a model on your own computer. Next up:

- **More AI providers**, starting with OpenAI and Anthropic (Claude), each with your own key.
- **More languages** to translate Japanese into, besides English.

## Getting started

### Windows

Download **`Bubblewright-Setup.exe`** from the [latest release](https://github.com/hackermen0/Bubblewright/releases/latest). It has everything inside, Python included, and needs no administrator password. You need 64-bit Windows 10 or 11 and 1.5 GB of free space.

1. Run the installer. Windows may warn about an unknown publisher, because the installer isn't signed yet. Choose **More info**, then **Run anyway**.
2. Bubblewright opens a small window, and the editor in your default browser. Leave the window open while you work. The first time, the editor downloads about 626 MB of models.
3. To translate, choose Gemini with your own key or a model on your computer in **Settings > Translators**. When you are done, close the editor tab and choose **Quit** in the window.

Open **Bubblewright** from the Start menu next time. To update, run a newer installer. To remove it, use **Installed apps** in Windows Settings, or **Programs and Features** in Control Panel. It asks whether to delete the models, and your projects and settings, too. What you keep stays in `%LOCALAPPDATA%\Bubblewright`. If the editor doesn't start, choose **Show the log**. Remove any personal information before sharing it.

### Mac (beta)

Download the file for your Mac from the [latest release](https://github.com/hackermen0/Bubblewright/releases/latest): **`Bubblewright-Mac-Apple-Silicon.dmg`** for an Apple chip (M1 or newer), or **`Bubblewright-Mac-Intel.dmg`** for an Intel processor. **About This Mac** in the Apple menu says which one you have. You need macOS 14 or newer and 1.5 GB of free space.

1. Open the file and drag Bubblewright into **Applications**.
2. Open it. The first time, macOS blocks it, because the app isn't signed with a paid Apple account. Close the message, go to **System Settings > Privacy & Security**, scroll down and choose **Open Anyway**.
3. As on Windows, a small window appears and the editor opens in your browser. The first time, it downloads about 626 MB of models.

GitHub tries the app on both kinds of Mac, but nobody has used it by hand yet, so please [say](https://github.com/hackermen0/Bubblewright/issues) if something doesn't work. To update, replace the app with a newer one. Your projects, settings and models are in `~/Library/Application Support/Bubblewright`, and stay there until you delete that folder.

### Linux

Download the file for your computer from the [latest release](https://github.com/hackermen0/Bubblewright/releases/latest): **`Bubblewright-Linux-x86_64.AppImage`** for most, or **`Bubblewright-Linux-aarch64.AppImage`** for ARM. It has everything inside. You need 1.5 GB of free space.

1. Allow it to run: in the file's properties, or with `chmod +x Bubblewright-Linux-*.AppImage`.
2. Open it. As on Windows, a small window appears and the editor opens in your browser. The first time, it downloads about 626 MB of models.

If your system says that FUSE is missing, install `fuse3`. To update, replace the file with a newer one. Your projects, settings and models are in `~/.local/share/Bubblewright`, and stay there until you delete that folder.

### Run from source

You need **Python 3.11 to 3.13** and **Node.js 18+**. To translate, use a free [Gemini API key](https://aistudio.google.com/apikey) or a model on your computer. A GPU is optional.

```bash
git clone https://github.com/hackermen0/Bubblewright.git
cd Bubblewright

# Backend
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python Backend/download_models.py    # fetches any missing models (626 MB in all)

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

Bubblewright comes with 20 free fonts, 18 of them suited to sound effects. The usual manga lettering fonts, such as Wild Words, Anime Ace and Komika, may not be passed on with the app, so get those from their makers and add them yourself: in the Typesetting panel, choose **Add Fonts** and pick your `.ttf` or `.otf` files. They are copied to your user settings folder, outside the project, and stay on your computer. **Load System Fonts** lists the ones already installed (Chrome and Edge only).

If a chapter uses a font that isn't there, the panel says so and the text is shown in another font until you add it.

### Translation settings

Open **Settings > Translators** to choose who translates. You can set up several and switch between them at any time:

- **Google Gemini**, with your own key.
- **On this computer**, with a model that Bubblewright downloads and runs ([more about it](#translate-on-your-own-computer)).
- **Ollama or LM Studio**, if you already use one of them.

For Gemini, add your key there. It is only sent to Google, and the server only answers the editor on the same computer, so other websites cannot use it. On Windows, it is saved encrypted.

<details>
<summary><b>Models, page images, prices and what is saved</b></summary>

The same page lets you:

- **Add your Gemini API key.** It is saved in your user settings folder, outside the project, and is only sent to Google. On Windows, it is encrypted for your account, so a copy of the file is useless on another computer. That can't stop a harmful program that runs under your own account, so on a paid key, also [set a monthly spend cap](https://ai.google.dev/gemini-api/docs/billing). On macOS and Linux, the file isn't encrypted yet, but only your account can read it. The app never shows the key again, apart from its last four characters. A `GEMINI_API_KEY` in a `.env` file (see `.env.example`) also works, unencrypted, and is used when no key is saved in the app.
- **Choose the model.** Gemini Helium is the default and has a free tier.
- **Send the page image for better translation.** Off by default. Gemini can then correct misread Japanese, but each page costs about two to three times as much on a paid key and the whole page is sent to Google.
- **Translate at half price.** On by default. Google does the work when it has room, usually within a minute or two but sometimes up to 15. Free keys do not have this and work as usual.

**Settings > Usage and costs** shows what you have used this month and what each of the latest translations cost.

Bubblewright keeps the cost low by itself. With Gemini Helium at half price, a page averages about 0.05¢ (an estimate), or 0.13¢ with its image (measured on five manga pages in December 2026):

- The main button in the Translation panel only reads and sends texts that have no translation yet, such as a bubble you added later, or whose Japanese you corrected. Your own Japanese and English are left alone. **Translate all again** sends the whole page, after you confirm.
- **Translate this one**, next to a text, reads and sends only that text. Once it has English, **Translate again** asks for a better one.
- Answers are saved with the chapter, so undoing or detecting the bubbles again does not mean paying again.
- Texts with only punctuation are filled in without Gemini. Only the terms that a page may need are sent, and page images are no more detailed than needed.
</details>

<details>
<summary><b>Build the Windows installer</b></summary>

Run `npm run installer` from the repository root on Windows x64 with Git, Python, Node.js 20 and npm. The build makes `dist/Bubblewright-Setup.exe` in a few minutes. It downloads [uv](https://github.com/astral-sh/uv) and [Inno Setup](https://jrsoftware.org/isinfo.php) into `dist/build-tools`, checks their hashes, and installs neither. Only files that Git has are packaged, so commit new ones first. Workspaces, API keys and model weights are never included.

The version comes from `package.json`. To try the installer beside an installed Bubblewright, build it under another name: `python desktop/build_windows.py --name "Bubblewright Test"`.

Before sharing a new build, test on a Windows account without developer tools.
</details>

<details>
<summary><b>Build the Mac and Linux apps</b></summary>

`python desktop/build_unix.py` makes a DMG on a Mac, or an AppImage on Linux, for the kind of processor it runs on. It needs Git, Python, Node.js 20 and npm, and Xcode's command line tools on a Mac.

GitHub can build these and the Windows installer: open **Actions > Desktop apps** and choose **Run workflow**. It also opens each app, downloads the models and cleans a page with it. The files are at the bottom of the run's page.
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
    TXT --> OCR[CharSpot]
    TXT --> GEM[Gemini, or a local model]
    INP --> FILL[Colour fill: plain backgrounds]
    INP --> LAMA[LaMa: artwork and screentone]
```

1. **Detect.** The segmentation model returns a mask for each bubble, which becomes an editable polygon. For sound effects, bubbles are painted white first so the text detector only sees the artwork. Running it again only adds what is missing: your shapes and texts stay, and what you deleted stays deleted. **Reset to AI Detection** starts the page over.
2. **Read and translate.** Each bubble is masked, cropped and read with CharSpot, then the texts still without a translation are sent to the translator in one request, in reading order.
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

On 25 December 2026, an AI assistant (Claude) compared 57 translated lines against the artwork in a seven-page chapter. No human translator has checked its judgement. Each setting was tested once with Gemini Helium, before CharSpot replaced the older Japanese reader.

| Translation input | Right | Weak | Wrong |
| --- | ---: | ---: | ---: |
| Text only | 36 | 9 | 12 |
| Text and page image | 54 | 3 | 0 |

Sending the page image helped on this chapter. It costs more and is off by default. You can turn it on in Settings. The counts combine dialogue and sound effects, so they don't tell us how well sound effects translated on their own.

- **Reading Japanese.** CharSpot and the older MangaOCR read 861 texts from test chapters, and 372 came out differently. Claude checked 72 of those against the art. In bubbles, CharSpot was better in about 43 of 48 and worse in 3. In sound effects, it was better in all 24.
- **Cleaning.** The new letter detector matched hand-checked masks more closely. Overlap rose from 0.75 to 0.92 for regular text and from 0.59 to 0.81 for sound effects. This measures which pixels the app selects for removal. It doesn't measure how well the background is redrawn.
- **Lettering.** On seven finished pages, the average difference between automatic and hand-picked font sizes fell from 4.2 px to 1.6 px.

See the [original chapter review and remaining issues](TODO.md) for details.

## Model weights

| File in `Backend/models/` | Purpose | Source |
|---|---|---|
| `speech_bubble_detector.onnx` | Bubble segmentation | [Trained for this project](https://huggingface.co/bubblewright/manga-speech-bubble-segmentation) |
| `text_detector.onnx` | Text in artwork | [deepghs/AnimeText_yolo](https://huggingface.co/deepghs/AnimeText_yolo) (YOLO12m) |
| `letter_segmentation.onnx` | Finding the letters to erase | [Trained for this project](https://huggingface.co/bubblewright/manga-letter-segmentation) |
| `lama_manga_dynamic.onnx` | Redrawing artwork behind lettering | [ogkalu/lama-manga-onnx-dynamic](https://huggingface.co/ogkalu/lama-manga-onnx-dynamic) |
| `japanese_reader*` (2 files) | Reading Japanese text | [muscgab/manga-ocr-charspot-v2-base](https://huggingface.co/muscgab/manga-ocr-charspot-v2-base) |
| `page_enlarger.onnx` | Enlarging the art for exports at twice the size | [waifu2x](https://github.com/nagadomi/nunif) by nagadomi, from [deepghs/waifu2x_onnx](https://huggingface.co/deepghs/waifu2x_onnx) |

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

Built with [Ultralytics YOLO](https://github.com/ultralytics/ultralytics), [CharSpot](https://github.com/muscgab/manga-ocr-charspot), [LaMa](https://github.com/advimman/lama) and [Bits UI](https://www.bits-ui.com/). The bubble and letter models were trained using [Manga109-s](http://www.manga109.org/), with bubble masks from [MangaSegmentation](https://huggingface.co/datasets/MS92/MangaSegmentation) and letter masks from [Manga Layout](https://huggingface.co/datasets/mayocream/manga-layout).
