# Third-party notices

The [LICENSE](LICENSE) covers this project's own source code. The items below belong to others and keep their own terms.

## Software and models

| Item | Used for | Licence |
|---|---|---|
| [Ultralytics YOLO](https://github.com/ultralytics/ultralytics) | Training the detectors | AGPL-3.0, or a commercial licence from Ultralytics |
| `speech_bubble_detector.pt` and `.onnx` | Bubble segmentation; YOLOv8m-seg fine-tuned for this project | AGPL-3.0 by default under [Ultralytics' terms](https://www.ultralytics.com/license) |
| `text_detector.onnx` | Text detection; YOLO12m from [deepghs/AnimeText_yolo](https://huggingface.co/deepghs/AnimeText_yolo) | GPL-3.0 on its model page; the file's metadata says AGPL-3.0 |
| `letter_segmentation.onnx` | Finding letters; [trained for this project](https://huggingface.co/bubblewright/manga-letter-segmentation), starting from torchvision's MobileNetV3 | AGPL-3.0; see the training data below |
| `lama_manga_dynamic.onnx` | Inpainting; from [ogkalu/lama-manga-onnx-dynamic](https://huggingface.co/ogkalu/lama-manga-onnx-dynamic) | Apache-2.0 |
| `page_enlarger.onnx` | Enlarging pages; [waifu2x](https://github.com/nagadomi/nunif) (`swin_unet/art`), from [deepghs/waifu2x_onnx](https://huggingface.co/deepghs/waifu2x_onnx) | MIT, Copyright (C) 2019-2023 nagadomi |
| [CharSpot](https://github.com/muscgab/manga-ocr-charspot) v2-base, by muscgab | Reading Japanese text; the two `japanese_reader*` files | Apache-2.0. Its [notices](https://huggingface.co/muscgab/manga-ocr-charspot-v2-base/blob/main/NOTICE.md) name part of its training pictures as CC BY-NC-SA 4.0, which is non-commercial. Check with its author before commercial use |
| [ag-psd](https://github.com/Agamnentzar/ag-psd), with [pako](https://github.com/nodeca/pako) and [base64-js](https://github.com/beatgammit/base64-js) | Writing Photoshop files | MIT; pako also Zlib |

[Magi v2](https://huggingface.co/ragavsachdeva/magiv2) by Ragav Sachdeva, Gyungin Shin and Andrew Zisserman finds characters and speakers. It is **not included**: users who agree to its licence download it from its authors. That licence allows personal, research, non-commercial and not-for-profit use; ask its authors about anything else. `Backend/characters/page.onnx`, `looks.onnx` and `weights.json` describe the layout of its networks, without any of its weights.

The built-in translator is **not included** either. If you choose it, the app downloads [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT) and the model you pick, all under Apache-2.0: Gemma 4 by Google in [12B](https://huggingface.co/google/gemma-4-12B-it-qat-q4_0-gguf), [26B](https://huggingface.co/google/gemma-4-26B-A4B-it-qat-q4_0-gguf) and [31B](https://huggingface.co/google/gemma-4-31B-it-qat-q4_0-gguf), [E4B converted by Unsloth](https://huggingface.co/unsloth/gemma-4-E4B-it-GGUF), and [an uncensored 12B by huihui-ai](https://huggingface.co/huihui-ai/Huihui-gemma-4-12B-it-qat-q4_0-unquantized-abliterated-GGUF).

The installed app also has the licences of the packages it uses: `EDITOR_LICENCES.txt` for the editor, and the `site-packages` folder in `python` for Python. On macOS and Linux, its window uses [Tcl/Tk](https://www.tcl-lang.org/software/tcltk/license.html). The Linux file starts with the [AppImage runtime](https://github.com/AppImage/type2-runtime) (MIT).

If you offer a modified version of this app over a network, AGPL-3.0 requires you to make its source available to the users.

## Training data

The bubble detector and the letter model were trained using the Manga109-s dataset. The dataset may not be passed on to third parties, so no pages from it are included here. Request access from [manga109.org](http://www.manga109.org/).

The bubble masks come from [MangaSegmentation](https://huggingface.co/datasets/MS92/MangaSegmentation), Copyrighted by Minshan Xie. That page allows academic and commercial use with credit, but the annotation files name CC BY-NC 4.0, which is non-commercial. Check with its authors before commercial use.

The letter masks come from [Manga Layout](https://huggingface.co/datasets/mayocream/manga-layout), which partly builds on MangaSegmentation, so the same question applies to the letter model. Its other sources are [COO](https://github.com/ku21fan/COO-Comic-Onomatopoeia), the [manga text masks](https://doi.org/10.5281/zenodo.4511796) of Julián Del Gobbo and Rosana Matuk Herrera, and *Pepper&Carrot* by David Revoy (all CC BY 4.0), and public domain comics.

## Demo artwork

The pictures and the film in `docs/images/` show pages from volume 1 of "Give My Regards to Black Jack" by SHUHO SATO. They come from <https://densho810.com/free/> and may be used under the terms there. The Japanese lettering was replaced in Bubblewright with an English translation by Google Gemini, and the images were cropped and resized.

The example pages in `huggingface/` are from the same volume and under the same terms. They were made smaller, and two of them are also shown with the bubbles or letters marked in colour.

`desktop/test-page.jpg`, which the apps are tested with, is a page from volume 1 of "Give My Regards to Black Jack" by SHUHO SATO, made smaller. It comes from <https://densho810.com/free/> and may be used under the terms there. It is not part of the installed app.

## Fonts

The fonts in `Frontend/static/fonts/` keep their own licences, which allow passing them on:

| Font | Licence |
|---|---|
| Bangers | [SIL Open Font License 1.1](Frontend/static/fonts/Bangers-OFL.txt) |
| Comic Neue | [SIL Open Font License 1.1](Frontend/static/fonts/ComicNeue-OFL.txt) |
| Covered By Your Grace, by Kimberly Geswein | [SIL Open Font License 1.1](Frontend/static/fonts/CoveredByYourGrace-OFL.txt) |
| Patrick Hand, by Patrick Wagesreiter | [SIL Open Font License 1.1](Frontend/static/fonts/PatrickHand-OFL.txt) |
| Caveat Brush | [SIL Open Font License 1.1](Frontend/static/fonts/CaveatBrush-OFL.txt) |
| Creepster, by Font Diner | [SIL Open Font License 1.1](Frontend/static/fonts/Creepster-OFL.txt) |
| East Sea Dokdo, by YoonDesign, without its Korean letters | [SIL Open Font License 1.1](Frontend/static/fonts/EastSeaDokdo-OFL.txt) |
| Finger Paint, by Ralph du Carrois | [SIL Open Font License 1.1](Frontend/static/fonts/FingerPaint-OFL.txt) |
| Gochi Hand, by Juan Pablo del Peral | [SIL Open Font License 1.1](Frontend/static/fonts/GochiHand-OFL.txt) |
| Knewave, by Tyler Finck | [SIL Open Font License 1.1](Frontend/static/fonts/Knewave-OFL.txt) |
| Londrina Solid | [SIL Open Font License 1.1](Frontend/static/fonts/LondrinaSolid-OFL.txt) |
| Protest Revolution | [SIL Open Font License 1.1](Frontend/static/fonts/ProtestRevolution-OFL.txt) |
| Reenie Beanie, by James Grieshaber | [SIL Open Font License 1.1](Frontend/static/fonts/ReenieBeanie-OFL.txt) |
| Sedgwick Ave Display | [SIL Open Font License 1.1](Frontend/static/fonts/SedgwickAveDisplay-OFL.txt) |
| Shojumaru, by Astigmatic | [SIL Open Font License 1.1](Frontend/static/fonts/Shojumaru-OFL.txt) |
| Sniglet, by Haley Fiege, Brenda Gallo and Pablo Impallari | [SIL Open Font License 1.1](Frontend/static/fonts/Sniglet-OFL.txt) |
| Titan One, by Rodrigo Fuenzalida | [SIL Open Font License 1.1](Frontend/static/fonts/TitanOne-OFL.txt) |
| Chewy, Luckiest Guy and Permanent Marker | [Apache License 2.0](Frontend/static/fonts/PermanentMarker-LuckiestGuy-LICENSE.txt) |

Please don't add fonts here that may not be passed on. Users add those themselves, and they are kept outside the project.
