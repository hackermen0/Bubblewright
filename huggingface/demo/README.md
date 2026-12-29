---
title: Bubblewright Manga Models
emoji: 💬
colorFrom: purple
colorTo: indigo
sdk: static
app_file: index.html
pinned: true
license: agpl-3.0
short_description: Find bubbles, mark letters and read Japanese on manga
models:
  - bubblewright/manga-speech-bubble-segmentation
  - bubblewright/manga-letter-segmentation
  - bubblewright/manga-ocr-onnx
  - muscgab/manga-ocr-charspot-v2-small
tags:
  - manga
  - comics
  - speech-bubble-detection
  - text-segmentation
  - ocr
  - onnx
---

# Try the manga models of Bubblewright

Open a manga page and see what the models find on it: the speech bubbles, the letters and the Japanese text. They run in your browser with [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/), so your page is never uploaded. They are part of [**Bubblewright**](https://github.com/hackermen0/Bubblewright), a free, open source app for translating manga by hand.

| Step | Model | Download |
|---|---|---|
| Find the bubbles | [manga-speech-bubble-segmentation](https://huggingface.co/bubblewright/manga-speech-bubble-segmentation) | 55 MB |
| Mark the letters | [manga-letter-segmentation](https://huggingface.co/bubblewright/manga-letter-segmentation) | 10 MB |
| Read the Japanese | [CharSpot v2 small](https://huggingface.co/muscgab/manga-ocr-charspot-v2-small) by muscgab | 42 MB |
| Read the Japanese, older | [manga-ocr-onnx](https://huggingface.co/bubblewright/manga-ocr-onnx), converted from [kha-white's MangaOCR](https://huggingface.co/kha-white/manga-ocr-base) | 230 MB |

Each model is downloaded when you first use it, and your browser keeps it for the next visit.

## Good to know

- Finding the bubbles takes a second or so with a graphics card that the browser can use (WebGPU), and about 10 seconds without. Add `?gpu=off` to the address to use only the processor.
- The bubble and letter models are the ones from their model pages, stored as 16-bit numbers to halve the download. On the example pages they gave practically the same results.
- The app reads with the larger [CharSpot v2 base](https://huggingface.co/muscgab/manga-ocr-charspot-v2-base), which is too slow for a browser.
- "Covered" paints over letters in one colour, so it only works on plain paper. The app redraws the art behind lettering with another model.

## Licence and credits

The code of this demo and the bubble and letter models are under AGPL-3.0. CharSpot and MangaOCR are under Apache-2.0, and ONNX Runtime Web is under the MIT licence.

The example pages are from [*Pepper&Carrot*](https://www.peppercarrot.com) by David Revoy, episodes 24 and 34, with Japanese translations by guruguru, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The headline is set in Comic Neue, under the [SIL Open Font License](ComicNeue-OFL.txt).
