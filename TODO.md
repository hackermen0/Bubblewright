# To do

Started 24 December 2026, from comparing a finished 7-page chapter with its original.
Tick items with `[x]` when they are done **and checked on a real page**.

### Original chapter review (24 December 2026)

An AI assistant (Claude) gave these scores before the changes below. See the [follow-up quality checks](README.md#quality-checks) for newer results. The full six-area review hasn't been repeated.

| Area | Score |
| --- | --- |
| Finding text | 7/10 |
| Speech and thoughts, meaning | 7/10 (about 37 of 43 right) |
| Sound effects, meaning | 3/10 (about 4 of 15 right) |
| Sound effects, look | 7/10 |
| Cleaning | 8/10 |
| Lettering | 5/10 |

## Top priority

- [ ] **Sign the Windows installer**, so that Edge and Windows stop warning about it. Unsigned files have to earn Microsoft's trust again with every version; with a signature, trust can carry over to the next one, though it still builds up slowly
  - [x] Check whether Bubblewright qualifies for free signing by [SignPath Foundation](https://signpath.org), which signs open source projects, and what it asks for. The licences of what is in the installer look fine, but it also wants proof that people use and write about the project. It has turned down small projects for that, and on 31 December 2026 we had 4 stars and a release two days old
  - [ ] Build the Windows installer on GitHub instead of this computer (**Actions > Release**)
  - [ ] Before applying: give the setup file the same product name and version as the app, and add a "Code signing policy" and a privacy statement to the README. Two-step sign-in must be on for GitHub
  - [ ] Apply, then sign the setup file and the app inside it as part of each release
  - [ ] Until then, report the warning as wrong to Microsoft after each release, starting with 0.1.2
  - [ ] Download the signed setup file in Edge on another PC, and update the note about the unknown publisher in the README

## 1. Quick fixes

- [x] **Apostrophes:** Komika Hands (regular and bold) draws `'` as a double quote, giving `IT"S`. Use the curly `’` instead, in the editor and the export.
- [x] **Sliced text:** in the export, each line's border is painted over the line above it. Draw all borders first, then all letters.
- [x] **Hidden translation failures:** when Gemini fails, the server still reports success and leaves the text as it was. Show an error instead.
- [x] **Long words:** a word too long for its line wraps in the editor but runs off the side in the export ("SO HAPPY~~~..." on page 7)

## 2. Reading and translation

Most wrong meanings start as misread Japanese. The translator only gets the text, so it cannot notice.

- [ ] **Proofread chapter** — Add an optional final review in [Quality check](docs/qc-tab-ideas.md#4-linguistic-review-lqa) before export.
  - [ ] Show which images and text will be sent, the selected provider and the estimated cost before starting. Send all original page images in reading order, the current translations and series notes to Gemini or another model that can read images.
  - [ ] Give the model time to review the whole chapter. Use expressions, speaker cues and later scenes to catch misread lines, missed jokes, inconsistent voices and awkward dialogue.
  - [ ] Link each suggestion to its page and bubble. Show the original, current translation, suggested wording and a short explanation. Let the translator accept, edit or dismiss each suggestion. Leave the chapter unchanged until they approve a change.

- [x] **Replace the retired Gemini model.** The app asked for `gemini-2.5-flash`, which Google has redirected to the smaller `gemini-3.5-flash-lite` since 1 December 2026. Use `gemini-helium` (has a free tier and accepts images), with the least thinking: the default took 80 seconds for one page and cost far more
- [ ] **Let Gemini see the page along with the text**, so it can correct misread words. Tested on 25 December 2026 with Gemini Helium: of the 19 lines that were wrong, text only fixed 4 and text plus the page fixed all 19.
  - [x] Try it on the 7 pages
  - [x] Add it to the app, off until turned on in Settings
  - [ ] Keep names spelled the same on every page (the test gave both "Akkun" and "Ak-kun"). Part of section 8
- [x] **Check the cheaper requests on a whole chapter.** Compared on 25 December 2026, one run each, 57 lines judged by an AI assistant (Claude) against the art:

  | Version | Right | Weak | Wrong | Cost of 7 pages |
  | --- | --- | --- | --- | --- |
  | Old Flash model, text only | 36 | 7 | 14 | unknown |
  | Gemini Helium, text only | 36 | 9 | 12 | 0.36¢ |
  | Gemini Helium, text and page image | 54 | 3 | 0 | 0.92¢ |

  Decided: the page image stays off by default, because cost comes first. Users can turn it on in Settings.

- [x] **Read the Japanese with a better model.** Suggested on Hugging Face. [CharSpot v2-base](https://huggingface.co/muscgab/manga-ocr-charspot-v2-base) replaces MangaOCR. On the 861 texts of the test chapters the two read other letters in 372. Of 48 of those in bubbles CharSpot was better in about 43 and worse in 3, and of 24 sound effects it was better in all, judged by an AI assistant (Claude) against the art
  - [x] Leave out pieces of a bubble's outline that look like dashes, dots or brackets
  - [ ] Show which letters the reader is unsure of. It gives a score for each
  - [ ] Compare the cost and quality of translations again, now that fewer lines are misread
- [ ] Check the sound effect wording: the translator should give short sound words, and full sentences for thoughts and captions
- [x] Send bubbles in reading order, so sentences split over several bubbles keep their meaning (page 5: き / きれーだから)
- [x] **Read joined bubbles one by one.** They were read as one small picture, and lines went missing: 先輩と同じ所で降ります on page 31 of the test chapter was never translated
- [x] Clean up reading noise before translating: stray quotes and brackets, and wavy lines read as `...!!...???`. Solved by the new reader

## 3. Finding text

- [ ] Tell background signs from sound effects. 中央口 (page 4) and 東口 (page 5) were erased, which also damaged the ear next to the sign on page 4. Gemini recognised 中央口 as a sign when it saw the page
- [ ] Find faint, outlined and split sound effects (missed: にぱっ on page 3, the ズ of ズイ on page 6)
- [ ] Match the look of letters with a double outline (ガッ in chapter 5 of the see-through examples, page 2), which are read as thin black lines, and of letters with a grey outline
- [ ] Find small text outside bubbles (missed: し…… and the line at the bottom of page 7)
- [ ] Split joined bubbles automatically (currently a manual tool)

## 4. Cleaning

- [x] **Magic Eraser** — Brush over a sound effect that automatic removal missed. Use the letter segmentation model to isolate the lettering within the brushed area. Keep the surrounding artwork intact and use LaMa to reconstruct the background behind the letters.
- [x] **Magic Restore** — Brush over artwork that cleaning removed by mistake. Use letter segmentation on the original page to restore only the artwork, leaving the sound effect out. Keep the cleaned background under the letters or use LaMa to fill any gaps.
- [x] **Train the letter-finding model** on Kaggle or Colab ([instructions](Backend/letter_segmentation/README.md)), for lettering over busy artwork
  - [x] Rehearse the whole notebook on stand-in pages, and let it fetch the code, pages and fonts by itself
  - [x] Ask for access to [Manga109-s](https://huggingface.co/datasets/hal-utokyo/Manga109-s) on Hugging Face (the 2026 release; masks do not fit older ones)
  - [x] Full run, with checked masks and more comics from [Manga Layout](https://huggingface.co/datasets/mayocream/manga-layout) (`layout`)
  - [x] Bring back `letter_segmentation.onnx` and `report.json`
  - [x] Compare with the rules: overlap with the checked masks went from 0.75 to 0.92 for text and from 0.59 to 0.81 for sound effects. The app uses the model, and the rules complete letters it marked only partly
  - [x] Let the app and `download_models.py` fetch it
- [x] Keep drawn caption boxes when clearing their text (the box around ずっと裏にいた on page 7 was lost)
- [ ] White letters on black are still partly missed when thin or packed closely (距離 and …… in the black burst on page 20)

## 5. Lettering

- [x] Better automatic text sizing: one normal size for the page, smaller only where the text doesn't fit. On the 7 finished pages it is 1.6 px from the sizes set by hand on average, and was 4.2
- [x] Keep text inside the bubble's real shape, not its bounding box ("BECAUSE" touches both sides on page 4)
- [x] Break long words between syllables, and only when that makes the text much larger ("BECAU-SE" and "PRETT-Y" on page 5)
- [ ] Warn when text is too small to read (some was 6 px) and suggest larger scans
- [ ] **Quality check** — Find problems on the pages before exporting ([ideas](docs/qc-tab-ideas.md))
  - [ ] Warn about text overflow and missing translations
  - [ ] **Contrast detection** — Flag dark lettering against dark artwork.
  - [ ] **Hyphenation detection** — Flag unnecessarily split words when alternative layouts are possible.
- [x] **Tilt the text in speech bubbles**, with a slider. It is laid out again for its angle, so it stays inside the bubble, and it stays editable in Photoshop
- [x] Match original recognises white letters on coloured and dark art, also with a heavy shadow, without turning black, grey or see-through ones white
- [ ] **Rough and brush lettering for sound effects.** Asked for on Reddit: the tilt, curve and outline match the original, but the letters come from a clean font, so a drawn look is lost
  - [x] Torn and brushed edges, as strong as the user wants. No AI needed
  - [x] Two more free brush fonts: East Sea Dokdo and Finger Paint
  - [x] It looks the same in the editor, PNG and Photoshop files
  - [x] Compared with 8 originals
  - [ ] Recognise torn and brushed originals. Three ways of measuring their edges rated clean, angular letters as rough as torn ones, so the user chooses for now
  - [ ] A shadow to one side, which many originals have and ours lack
- [ ] "Match all on page" leaves sound effects it is unsure about as plain text without saying so (2 of 9 on a test page). Say how many were left, and let the user match those anyway
- [ ] **Shape sound effects on the page itself.** Today they can only be dragged there, and everything else is a slider. In this order:
  - [x] **Handles:** drag an end to turn and stretch the word, the middle to bend it, and a corner to resize it. The Growing slider makes one end larger. All handles are visible, with no keys to remember. Start from the place and style of the Japanese, and keep the sliders for exact values
  - [x] **Single letters:** click one to move, turn or resize it, and reset it. They keep their place when the word is edited around them
  - [ ] **Perspective by hand:** mark a surface such as a wall or sign with four corners. Text put on it lies flat, and gets smaller as it moves away. Allow taking a text off the surface. It must look the same in the editor, PNG and Photoshop files
  - [ ] **Automatic perspective:** find the four corners from the lines in the drawing, and let the user correct them. Test it on real pages before building it in, because backgrounds in manga are often sketchy or missing

## 6. Panels, layers and Photoshop export

- [x] **Panels**, found by themselves from the gutters, slanted ones too. They can be drawn, reshaped, cut and deleted
- [x] **Layers as a tree:** panels, the bubbles and sound effects in each, the redrawing, the cleaned page and the original. Hide, lock, rename and reorder with undo, saved with the chapter
- [x] **Export** of finished pages, cleaned pages, lettering on its own and Photoshop files, for one page or the whole chapter
- [x] **Photoshop files** with the same layers, and dialogue as text that can be edited. Checked in GIMP and against the PNG export
- [x] Prepare five Photoshop samples, reference images and a checklist for comparing editable text with text added by a Photoshop script
- [x] Test all five samples in desktop Photoshop. Horizontal text survived Update. Photoshop rotated the vertical sample sideways and moved it up, so keep vertical dialogue as a picture.
- [x] Remember Simple or By panel and the target program. Keep editable horizontal text for Photoshop and Photopea, or draw borders into picture layers for Clip Studio, Krita and GIMP.
- [x] Add a hidden folder with the Japanese of every bubble, sound effects as smart objects with an editable copy, bubble outlines, and a choice of text boxes. Checked in Photopea by typing into every text: it stays within 2 pixels
- [ ] Open these new layers in desktop Photoshop, and compare the same pages with an export from Koharu
- [ ] Revisit editable vertical text later. The first sample failed visually after Update. Test upright letters and centring after editing and reopening before enabling it.
- [ ] Open a PSD or import a page cleaned in another program
- [x] **Export pages at twice the size**, as PNG and Photoshop files. Original size stays the default, and the choice is remembered
  - [x] Lay out dialogue and sound effects as in the editor, then draw them at the larger size. Line breaks and places stay the same
  - [x] **AI upscaling of the art** with waifu2x (`swin_unet/art`, light noise removal, MIT, 17 MB) on this computer, or an ordinary resize. Shrunken pages came out much closer to the real ones than with a resize: 25 to 30 against 20 to 22 dB on 5 manga pages, 35.0 against 34.2 on a coloured one
  - [x] Overlap the pieces a page is enlarged in by 20 pixels. With 8, dotted strips showed on black where they met
  - [x] Keep the larger pages, so that exporting again takes under a second a page. Show the time left, and stop the work when the user stops the export
  - [x] Leave pages alone that are over 2400 pixels already
  - [ ] Make the first time faster than the 20 seconds a small page takes on the processor, for example with the graphics card
  - [ ] Try more art: fine grain, thin dark lines (a little jagged very close up), and noisy scans
  - [ ] Open a larger Photoshop file in desktop Photoshop
  - [ ] Try waifu2x's newer model from August 2026. MangaJaNai is made for manga, but its licence forbids commercial use, so don't include it
- [ ] Find panels better on pages without clear borders, for example with a model of our own from Manga109-s
- [ ] Use the panels elsewhere too: a better reading order, captions that stop at a panel's edge, and working out who is speaking (section 8)

## 7. Later

- [x] **Dark mode.** System, Light and Dark in Settings now work on every screen, with each of the six themes
  - [x] Dark colours for each of the six themes
  - [x] Replace the colours written straight into the components (over 400 places) with the theme's own
  - [x] Keep the page itself unchanged, and check that text, bubble outlines and tools are easy to see on the dark background
- [ ] **Other AI providers** alongside Gemini, starting with OpenAI and Anthropic (Claude). Prioritize models that can use page images, speaker information and series notes together.
  - [ ] Let users choose a provider and model in Settings and add, test or remove their own API key for each provider. Keep keys on this computer and send each key only to its provider.
  - [ ] Use the selected provider for translation and proofreading. Offer page images only for models that support them and never switch providers without asking.
- [ ] **Translate with a local LLM**, on the user's own computer: free, private and offline, with no key
  - [x] Connect to a program that runs the model, such as Ollama or LM Studio, so the app doesn't have to include one. Choose the address and model in Settings
  - [x] Send it the same characters, terms and story as Gemini
  - [x] Compare a few models with Gemini on the same pages before recommending any: how good the English is, seconds a page, and the graphics memory each needs. Gemma 4 12B was the best of three on 31 December 2026
  - [x] Backend: translate with Ollama, LM Studio or llama.cpp, with or without the page image, and switch between translators
  - [x] Settings window and a switch in the Translation panel
  - [ ] Try it with the real Ollama and LM Studio. So far only stand-ins and llama.cpp were used
  - [x] Built-in translator, so that no other program is needed: "On this computer" in Settings > Translators downloads llama.cpp and a model, or uses a model file the user has
  - [ ] Try the built-in translator on Linux and on a Mac with an Apple chip, with a real model. GitHub runs it there with a tiny one. There is no ready llama.cpp for Macs with an Intel processor
  - [ ] Try the larger models and the uncensored one. The window says that they aren't tested
  - [ ] Offer Qwen models for download too, next to Gemma. In our first test, Qwen3.5 9B put some lines in the wrong bubble and changed meanings, so check how it is asked and try newer versions
  - [ ] Choose what to download, and into which folder, at the first start
- [ ] **Use the graphics card for finding, reading and cleaning.** These run only on the processor, unless someone installs the package for NVIDIA cards. Try AMD, Intel and NVIDIA graphics, built-in ones too, and measure the speed and whether the results stay the same. NPUs are left out on purpose (decided on 31 December 2026): they save power more than time, and each brand needs its own version of every model
- [ ] **Recognise characters with a local vision-language model** — Let users choose an image-capable model in Ollama or LM Studio for character recognition, independently of their translation model. Keep page images and character references on the user's computer.
  - [ ] Compare characters in each panel with the series' saved reference images. Suggest matches for people Magi v2 misses or confuses, and let the user confirm or correct them.
  - [ ] Test recognition across chapters, changes of outfit and flashbacks. Compare accuracy, speed and memory use with Magi v2.
- [x] Encrypt saved API keys on Windows, for the user's account only
- [ ] Encrypt them on macOS (Keychain) and Linux (Secret Service) too, where only the file's permissions protect them today
- [ ] Monthly spending limit in Settings, which stops requests when it is reached
- [ ] **Work through a chapter one step at a time.** Asked for on Reddit. The AI does one step on all pages, a person checks it, and then the next step starts. Today every step runs on one page only. Replaces the idea of translating a whole chapter with one press
  - [ ] Run a step on all pages: find text, read, clean or translate. Skip what is done, leave locked and edited bubbles alone, let the user stop it, and show the cost before translating
  - [ ] Mark pages as checked, and show what is left
- [ ] **Hand over a chapter to the next person**, for groups where one person finds and cleans the text, another translates and another letters
  - [ ] Save a chapter as one file with its pages, bubbles, cleaning, translations and series notes, and open it on another computer. Never include API keys. Say which fonts are missing there
  - [ ] One person at a time. Merging the changes of two people is much harder, so leave it out at first
- [ ] **Plan MCP support, for real automation.** An AI assistant such as Claude could then work in Bubblewright itself: open a chapter, detect, clean, translate, letter and export
  - [ ] Decide which actions it gets, starting from what the server can already do
  - [ ] Decide what needs the user's yes first: paid Gemini requests, deleting, and replacing edits made by hand
  - [ ] Decide how it sees the result, so that it can check and correct pages. Lettering and export are drawn in the browser today, so the server can't show a finished page by itself
  - [ ] Keep it optional and on this computer only, and never give it the API key
- [ ] Show Gemini's corrected Japanese when it disagrees with the text that was read
- [ ] Trial a free AI redraw of sound effects: a Kaggle or Colab notebook with FLUX.2 klein 4B on about 10 of them. Continue only if most look better and at least 7 of 10 are spelled right
- [ ] Paid image models for redrawing sound effects, as an option in Settings: off by default, showing the price and what is sent
- [ ] Train on webtoons and coloured manga
- [ ] **Decide whether an Android app makes sense.** Asked for on Reddit. Only an idea so far, and nothing was tried on a phone
  - [ ] Time the three models of the online demo on a phone. They already run in the browser, in smaller versions (55, 10 and 42 MB)
  - [ ] Then try the cleaning model (206 MB) in a phone's browser. It decides the question: a few seconds for each spot is fine, a crash or a minute is not
  - [ ] Weigh the cost: Android doesn't run Python by itself, so the backend has to be packed in or rewritten, and two versions have to be kept the same
  - [ ] Compare it with a phone or tablet as a second screen: the PC does the work, and the editor opens in the phone's browser on the same Wi-Fi. Needs a pairing code, because the app only accepts its own computer today

## 8. Series: everything the translator knows

A series holds what its chapters share, and the translator gets the parts it needs for each page: who is speaking, to whom, and what happened before. Before, each page was translated alone with an empty glossary, so names drifted ("Tsudzura", "Tsuzura") and speakers got swapped. Gemini Helium got all 19 wrong lines right when it saw the page and had room to think, so what it is given matters more than the model.

- [x] **1. Try Magi v2** on the 39 pages of a chapter. It runs without PyTorch with the same results as the original, takes about 1 second a page and is 259 MB
  - [x] It grouped both main characters across the whole chapter, even in flashbacks. Bystanders, hands and feet get mixed up
  - [x] Speakers: right for 90% of bubbles with a tail, but only 60% of thoughts and narration without one. So trust it only when there is a tail
- [x] **2. Series and chapters**
  - [x] Today's workspaces become chapters, each in a series. Nothing on their pages changes
  - [x] Start screen with series, a screen for one series with its chapters, and moving chapters between series
  - [x] New series get a name and the language of their raw pages first, then their chapters. Edit and delete them from the start screen, and chapters from their series
- [x] **3. Series manager**
  - [x] Characters as a graph: a face from the manga for each, and lines for how they are related and what they call each other
  - [x] A sheet for each character: names, pronouns, role, looks, way of speaking and notes
  - [x] Terms and running jokes, story notes, a summary for each chapter, and honorifics (kept by default)
  - [x] "What the translator sees": the exact text for a page, with its cost
  - [x] Change a name on pages that are already translated
  - [x] Export and import a series
- [x] **4. Send it to Gemini**
  - [x] Only what a page needs, plus the last lines before it. Nothing extra for pages with only sound effects
  - [x] "Fill in from a chapter": suggest characters, relationships, terms, jokes and a summary in one request (1.1¢ at full price for 39 pages, half of that at half price). The user ticks what to keep; nothing they wrote is replaced, and what they skip or delete is not suggested again
  - [x] Compare 18 pages with and without it: every name is right with it, some speakers too, and the tone is steadier. Two short lines got worse. It adds about 430 tokens a page, or 0.03¢ at half price. More thinking made no real difference for 3 to 4 times the price
- [ ] **5. Recognise characters and speakers** with Magi v2
  - [x] Group the same person across pages and chapters. Name, merge and split them, and use corrections for later pages. Named in chapter 2, both main characters were found in all of chapter 1
  - [x] Link each bubble that has a tail to its speaker, and let the user change it. The others stay empty: a wrong speaker is worse than none. 40 of 45 were right (89%), for 155 lines in all
  - [x] Tell Gemini who says a line where that is known
  - [x] Compare 10 pages with and without speakers, text only: no clear difference. 8 wrong names out of 31 did hardly any harm, and on 3 pages all the right names didn't help either. They add 1.5% to the cost. The wrong meanings that stayed came from misread Japanese (村八分 read as 村人分)
  - [ ] Let "Fill in from a chapter" work out the speakers of thoughts and narration from their words. Probably not worth it: speakers made no clear difference to the translation
  - [x] An optional download that shows its licence first. The app works without it
- [ ] **6. Nicknames that change with the story.** Asked for on Reddit. Two characters can start on last names, move to first names in chapter 50 and use nicknames later. Today each pair has one form for the whole series, and "Fill in from a chapter" says nothing when it finds a different one
  - [ ] Test first, on a few chapters where a nickname really changes: does one request find the change, and who says it? Build the rest only if it does. The text is sent without speakers, so mixing them up is the biggest risk; speakers that are already known could be sent along
  - [ ] Remember what each pair calls each other per chapter, so that every chapter is translated with its own form
  - [ ] Tell a joke from a real change: count how often the new form is in the chapter, and use it for later chapters only once another chapter has it too. Until then they keep the old form
  - [ ] Show it as a suggestion with that count, and let the user choose "From now on" or "Only this chapter"

Keeping it cheap: characters and speakers are worked out on the user's computer, so they use no tokens. Only a few short lines are sent, never whole chapters or pictures of faces.

About Magi v2:

- [Its licence](https://huggingface.co/ragavsachdeva/magiv2) allows personal, research, non-commercial and not-for-profit use. That covers Bubblewright, but not someone who uses it for paid work
- [ ] Ask the author whether we may host the converted model. Until there is an answer it is not published: the app fetches the original from the author's page and converts it on the user's computer. Hosting it would halve the download
- It has no code licence that fits AGPL-3.0, so none of its code is copied
- Its training pages include 1.5 million from MangaDex, with no sign that the artists agreed. Do not train on its output
- To replace it one day: train our own on Manga109-s, whose annotations mark faces and bodies with each character's name. [Manga109Dialog](https://github.com/manga109/public-annotations) has 132,692 pairs of speaker and text, under CC BY 4.0

## 9. Publish the models on Hugging Face

Under a Bubblewright organisation, so people who find the models find the app too.

- [x] Create the [`bubblewright`](https://huggingface.co/bubblewright) organisation
- [ ] Make a Bubblewright logo for it, and for the app, whose icon is still the default Svelte one
- [ ] **Speech bubble model.** Does not need to wait for the letter model. `python huggingface/build.py FOLDER` makes the files to upload
  - [x] Licence: AGPL-3.0, because it was trained with Ultralytics YOLO
  - [x] Test pages: 13 volumes, none of them among the 72 it was trained on (mask mAP50 0.981, mAP50-95 0.904)
  - [x] Take the Kaggle folder name out of the file's training record
  - [x] Model page, example picture and ONNX version
  - [ ] Ask the authors of [MangaSegmentation](https://huggingface.co/datasets/MS92/MangaSegmentation) which licence counts: their page allows commercial use with credit, but the files say non-commercial. Left for now, as their page looks inactive; our page warns about it
  - [x] [Published](https://huggingface.co/bubblewright/manga-speech-bubble-segmentation) on 25 December 2026
- [x] **Letter model.** [Published](https://huggingface.co/bubblewright/manga-letter-segmentation) on 26 December 2026, with its scores and the sources of its masks
  - [ ] Licence: AGPL-3.0 for now, like the app. It is our own network and code, so a freer one such as Apache-2.0 is possible once the MangaSegmentation question is settled
- [x] For both: state clearly that Manga109-s was used (its terms require it), never include its pages, and show examples on Pepper&Carrot pages (CC BY 4.0)
- [x] For both: an ONNX version, a short example to copy, known limits, and a link to the app
- [ ] **A free online demo** where people can try a page. The models run in the visitor's browser, so it costs nothing and no page is uploaded. `python huggingface/build_demo.py FOLDER` makes the files to upload
  - [x] Bubbles, letters, sound effects and both Japanese readers, checked against the app's results on three Pepper&Carrot pages
  - [x] Upload it as a private Space, `bubblewright/manga-models`, and try it there
  - [ ] Make it public, and link to it from the README and the model pages
- [x] Upload the converted [Japanese reader](https://huggingface.co/bubblewright/manga-ocr-onnx), crediting kha-white (Apache-2.0), and a bubble model that takes any page size. `download_models.py` fetches both from there, with checksums

## 10. Reach more people

From comparing Bubblewright with other tools on 25 December 2026. Feature lists only.

- [ ] **Read French, Italian and Spanish comics.** Asked for on Reddit. The reader only knows Japanese
  - [ ] Compare free readers for these languages, and add the best one, used by the language of the series
  - [ ] Tell the translation prompt which language it gets, instead of always Japanese
  - [ ] Test the bubble and letter models on European comics. They were trained on Japanese manga
- [ ] **Translate into more languages.** Gemini already knows them, so the prompt is the small part
  - [ ] A language for each project, passed to the prompt, with sound effect examples that fit it
  - [ ] Keep saved translations separate for each language
  - [ ] Offer only fonts that have the letters. Of our 24 font files, 5 or 6 cover French, Spanish, Portuguese, German and Italian, all cover Indonesian, and none cover Polish, Turkish, Vietnamese or Russian
  - [ ] Replace "English" in the app's labels
- [ ] **Windows installer** for testers without Python, Node or a terminal
  - [x] Run without PyTorch: packages went from 1,672 to 282 MB, and all models from 786 to 626 MB
  - [x] Build a single per-user Windows x64 setup file with `npm run installer`. It holds Python and all packages, and uses the existing model download screen and the default browser for the local editor.
  - [x] A normal setup wizard (Inno Setup) with an entry in Windows' list of apps, updates over an older version, and an uninstaller that keeps projects
  - [ ] Test on a clean Windows PC
  - [x] An app icon, also used for the browser tab
  - [ ] Revisit a dedicated WebView2 window after feedback on the browser launcher. Keep Electron for source users for now.
- [ ] **A release with one button:** **Actions > Release** on GitHub builds and tries the apps for every system and puts them into a draft
- [ ] **macOS and Linux apps**, built and tried on GitHub (`.github/workflows/packages.yml`)
  - [x] A Linux package (AppImage) with its own Python and window, for 64-bit Intel/AMD and ARM computers
  - [x] Mac packages (DMG) for Apple and Intel chips. Both opened and cleaned a page on GitHub's Macs
  - [ ] Try the Intel one by hand on a real Mac. Until then, both are called a beta in the release
  - [x] The editor in Firefox and in Safari's engine: same pages, zoom, brushes and undo as in Chrome
  - [x] How to install the Linux app in the README
  - [x] The same for Macs
  - [ ] Test on more real computers. Apple warns about apps that aren't signed, and signing needs a paid developer account
- [ ] Read Korean and Chinese comics (the reader only knows Japanese; Hayai v2.7, Apache-2.0, also reads Chinese, Korean and English). Each series already stores the language of its raw pages; the reader and the prompt have to use it

## Done

- [x] Translation settings: own Gemini key kept on this computer, key test and delete, choice of model, page image on or off with a cost warning
- [x] Lower Gemini costs: half-price requests, nothing paid for twice, smaller requests and images, and a list of what each translation used in Settings
- [x] Other websites can no longer send requests to the local server
- [x] Working download links for the two detection models (the old ones pointed to a release that does not exist)
- [x] Start screen with saved workspaces
- [x] Setup screen that downloads missing models with progress, time left and a retry button, and percentages in the terminal
- [x] All models run without PyTorch, with the same results on 47 test pages
- [x] Cleaning that erases only the letters and keeps see-through bubbles and screentone
- [x] Auto Clear SFX finds sound effects by itself
- [x] Zooming keeps the page and its annotations together
- [x] A page that is zoomed in can be scrolled out from behind the floating toolbar
- [x] Keyboard shortcuts for all tools, which can be changed, exported and imported in Settings
- [x] One loader and one progress bar for the whole app, in the colour of the theme
- [x] Messages and questions in the look of the app instead of the browser's own windows
- [x] A message with "Save again" when changes could not be saved, which happened silently before
- [x] English sound effects in the style of the original, with controls
- [x] See-through sound effects, recognised by Match original, with a tint that makes the art inside lighter or darker
- [x] 12 more free fonts for sound effects, chosen by the thickness and roughness of the original, with a sample of each in the panel
- [x] Separate pens for bubbles and for sound effects or other text
- [x] Only free fonts in the project. Users add their own from the Typesetting panel, and those stay on their computer
- [x] Gemini key found when the server runs with `--reload`
- [x] Brush strokes look the same in every tab and in the export (not committed yet)
