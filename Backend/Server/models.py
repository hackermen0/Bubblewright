from __future__ import annotations
from typing import Annotated, List, Literal
# pyrefly: ignore [missing-import]
from pydantic import BaseModel, Field, StringConstraints, model_validator

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Short = Annotated[str, StringConstraints(max_length=300)]
Long = Annotated[str, StringConstraints(max_length=5000)]


class PointModel(BaseModel):
    x: float
    y: float


class SfxSpinePointModel(PointModel):
    size: float


class SfxLetterChangeModel(PointModel):
    at: int
    turn: float = 0
    scale: float = 1


class SfxLettersModel(BaseModel):
    word: List[str]
    changes: List[SfxLetterChangeModel]


class SfxStyleModel(BaseModel):
    """How a sound effect is drawn; see SfxStyle in the editor's EditorTypes.ts."""

    fill: str = "solid"
    tone: float = 0
    dotPitch: float = 0
    tint: float | None = 0
    outline: float = 0
    edge: float = 2
    stroke: float = 6
    roughness: float = 0
    edges: str | None = None
    tilt: float = 0
    vertical: bool = True
    spine: List[SfxSpinePointModel] = []
    arrange: str | None = "auto"
    scale: float | None = 1
    spacing: float | None = 0
    turn: float | None = 0
    curve: float | None = 0
    stretch: float | None = None
    grow: float | None = None
    letters: SfxLettersModel | None = None
    capitals: str | None = "all"


class TypesetStyleModel(BaseModel):
    fontSize: float = 16
    fontFamily: str = "Bangers"
    fontWeight: str | int = "normal"
    fontColor: str = "#000000"
    offsetX: float = 0
    offsetY: float = 0
    lineHeight: float = 1.2
    textAlign: str = "center"
    letterSpacing: float = 0.5
    autoFit: bool = True
    fontStyle: str | None = "normal"
    writingMode: str | None = "horizontal"
    tilt: float | None = None
    outline: bool | None = False
    outlineColor: str | None = "#ffffff"
    outlineWidth: float | None = 2.0
    spread: bool | None = None
    sfx: SfxStyleModel | None = None


class BubbleUpdateModel(BaseModel):
    id: int
    points: List[PointModel]
    ja_text: str = ""
    en_text: str = ""
    typeset: TypesetStyleModel | None = None
    is_sfx: bool = False
    # The character the user chose, or "" for none of them. None leaves it to what was found
    speaker: Annotated[str, StringConstraints(max_length=40)] | None = None


class BubblesPayload(BaseModel):
    bubbles: List[BubbleUpdateModel]
    # Outline of one that was just deleted, so that detection doesn't bring it back
    deleted: List[PointModel] | None = None


class PanelModel(BaseModel):
    id: int = Field(gt=0)
    points: List[PointModel] = Field(min_length=3, max_length=200)


LayerKey = Annotated[str, StringConstraints(pattern=r"^[a-z]+(-\d+)?$", max_length=40)]


class LayerSettings(BaseModel):
    """What the user changed in the Layers panel; see LayerSettings in the editor's tree.ts."""

    hidden: List[LayerKey] = Field([], max_length=5000)
    locked: List[LayerKey] = Field([], max_length=5000)
    names: dict[LayerKey, Short] = {}
    # The panel of each bubble that was moved by hand, or 0 for none
    panelOf: dict[int, int] = {}
    order: List[int] = Field([], max_length=5000)


class LayersPayload(BaseModel):
    panels: List[PanelModel] | None = Field(None, max_length=500)
    layers: LayerSettings


class Keep(BaseModel):
    """`keep` are the ids of locked bubbles, which must stay as they are."""

    keep: List[int] = []


# What the raw pages of a series are in. The app can only read Japanese so far.
Language = Literal["ja", "ko", "zh-Hans", "zh-Hant"]


class NewSeries(BaseModel):
    name: Name
    language: Language = "ja"


class SeriesUpdate(BaseModel):
    name: Name | None = None
    language: Language | None = None


class ChapterUpdate(BaseModel):
    name: Name | None = None
    series_id: str | None = None
    summary: Long | None = None


Id = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9-]{1,40}$")]


class Character(BaseModel):
    id: Id
    ja: Short = ""
    en: Short = ""
    pronouns: Short = ""
    role: Short = ""
    voice: Short = ""
    looks: Short = ""
    notes: Long = ""
    face: Annotated[str, StringConstraints(pattern=r"^face_[0-9a-f]{8}\.jpg$")] | None = None
    # Where it is on the map of characters
    x: float = Field(0, allow_inf_nan=False)
    y: float = Field(0, allow_inf_nan=False)
    # Characters that turned out to be this one. People on the pages still have their ids
    also: List[Id] = Field([], max_length=500)


class Relationship(BaseModel):
    id: Id
    a: Id
    b: Id
    label: Short = ""
    a_calls_b: Short = ""
    b_calls_a: Short = ""


class Term(BaseModel):
    """Also a running joke. Either side can still be empty while the user is typing."""

    source: Short = ""
    target: Short = ""
    note: Short = ""


class Knowledge(BaseModel):
    """What a series knows about its story. All of it is for the translator."""

    honorifics: bool = True
    notes: Long = ""
    characters: List[Character] = Field([], max_length=500)
    relationships: List[Relationship] = Field([], max_length=2000)
    terms: List[Term] = Field([], max_length=2000)
    jokes: List[Term] = Field([], max_length=500)
    # Suggestions the user did not want, and what they deleted, so that neither comes back
    declined: List[Annotated[str, StringConstraints(max_length=700)]] = Field([], max_length=5000)

    @model_validator(mode="after")
    def drop_loose_ends(self):
        ids = {c.id for c in self.characters}
        self.relationships = [r for r in self.relationships if {r.a, r.b} <= ids and r.a != r.b]
        return self


class SeriesFile(Knowledge):
    """A series as it is exported, to use on another computer."""

    bubblewright_series: Literal[1]
    faces: dict[str, str] = {}


class FaceRequest(BaseModel):
    """A square on a page, in its pixels."""

    workspace_id: str
    page_id: str
    x: float = Field(allow_inf_nan=False)
    y: float = Field(allow_inf_nan=False)
    size: float = Field(gt=0, allow_inf_nan=False)


class PersonOnPage(BaseModel):
    workspace_id: str
    page_id: str
    index: int = Field(ge=0)


class WhoRequest(BaseModel):
    """`who` is the id of a character, or "nobody" for someone who doesn't matter."""

    people: List[PersonOnPage] = Field(min_length=1)
    who: Id


class LookRequest(BaseModel):
    """For a whole chapter, recognising is left until all its pages were looked at."""

    recognise: bool = True


class TextChange(BaseModel):
    workspace_id: str
    page_id: str
    bubble_id: int
    before: str
    after: str


class TextChanges(BaseModel):
    changes: List[TextChange]


class TranslationPreferencesPayload(BaseModel):
    model: str
    send_image: bool
    half_price: bool = True


class ReadRequest(Keep):
    """By default only bubbles without any text are read."""

    again: bool = False
    bubble_id: int | None = None


class TranslateRequest(Keep):
    """By default only bubbles without a translation are sent to Gemini."""

    again: bool = False
    bubble_id: int | None = None


class ApiKeyPayload(BaseModel):
    api_key: str


class TranslatorsPayload(BaseModel):
    translators: List[str]
    translator: str


class LocalModelPayload(BaseModel):
    address: str
    model: str
    send_image: bool = False


class BuiltInModelPayload(BaseModel):
    model: str
    file: str = ""
    send_image: bool = True


class TranslatorToTest(BaseModel):
    translator: Literal["gemini", "built_in", "local"] | None = None


class ServerAddress(BaseModel):
    address: str = ""


class ReorderRequest(BaseModel):
    new_order: List[str]


class PatchModel(BaseModel):
    """A picture that a magic brush made, and where it goes on the page."""

    url: str
    x: int
    y: int


class StrokeModel(BaseModel):
    points: List[PointModel]
    brushSize: float
    brushColor: str = "#ffffff"
    type: str = "eraser"
    hardness: float | None = None
    sourceMode: str | None = None
    sourceAnchor: PointModel | None = None
    deltaX: float | None = None
    deltaY: float | None = None
    patch: PatchModel | None = None


class MagicStroke(BaseModel):
    type: Literal["magic-eraser", "magic-restore"]
    points: List[PointModel] = Field(min_length=1)
    brushSize: float = Field(gt=0)
    letters_only: bool = True  # or everything under the eraser


class StrokesPayload(BaseModel):
    strokes: List[StrokeModel]


class InpaintPayload(BaseModel):
    bubbles: List[BubbleUpdateModel]
    border_erosion: int = 2
