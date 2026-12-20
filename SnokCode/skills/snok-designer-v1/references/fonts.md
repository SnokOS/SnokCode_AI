# Fonts

## Latin — Nova family (EN / FR)
Google Fonts families: `Nova Cut, Nova Flat, Nova Mono, Nova Oval, Nova Round, Nova Script, Nova Slim, Nova Square`.
(Names such as NovaCut / "Nova Cut" are the same family — always register both spellings in font stacks.)

| Role | Font | Why |
|---|---|---|
| Brand wordmark / big titles | Nova Square | geometric, techy |
| Numbers inside rings, metrics | Nova Square / Nova Mono for tables | stable width |
| UI body, menu items, labels | Nova Flat → fallback Nova Round | soft, readable at 13–14px |
| Buttons / chips | Nova Round | friendly rounded matches pill shapes |
| Compact tables, long labels | Nova Slim | saves width |
| Decorative headings (rare) | Nova Oval / Nova Cut | accent only |
| Handwritten accent (rare, e.g. empty states) | Nova Script | never for UI text |

Nova is Latin-only (no Arabic glyphs; French accents are OK). Never rely on it for Arabic.

Web: `@import url("https://fonts.googleapis.com/css2?family=Nova+Cut&family=Nova+Flat&family=Nova+Mono&family=Nova+Oval&family=Nova+Round&family=Nova+Script&family=Nova+Slim&family=Nova+Square&display=swap")`.
Qt/desktop: bundle the .ttf files in `assets/fonts/` and load with `QFontDatabase.addApplicationFont` (offline-safe).

## Arabic — chosen by design type
| Font | Character | Use in Snok designs |
|---|---|---|
| **Frutiger Arabic** | neutral, highly legible humanist | **Default UI body** for dashboards/admin/desktop apps (pairs with Nova Flat) |
| **Kufyan (الكوفيان)** | geometric kufi | **Titles, numbers, wordmark** in tech/dashboards (pairs with Nova Square) |
| **Flat (فلات)** | modern flat, clean | Alternative body for minimal/web landing designs |
| **Nawar (نوار)** | modern rounded-friendly | Buttons, chips, friendly/consumer apps (pairs with Nova Round) |
| **Salim (سليم) v2.09** | clean modern text face | Long text, articles, documentation |
| **Khawaja (خواجة)** | Arabic companion to Myriad Pro | Corporate/business UIs |
| **Falak (الفلك)** | display, expressive | Hero headings/posters only, never body |

**Default pairing (dashboard/admin/desktop):** headings & numbers = Nova Square + Kufyan; body = Nova Flat + Frutiger Arabic; buttons = Nova Round + Nawar.

These Arabic fonts are not on Google Fonts and are licensed by their authors: the user must place the font files (`.ttf/.otf`) in `assets/fonts/` (or `./fonts/` in the project). Until then use fallbacks in this order: **Noto Kufi Arabic** (≈Kufyan), **IBM Plex Sans Arabic** (≈Frutiger), **Tajawal**, **Cairo**. Tell the user which fallback is active.

## CSS stacks
```css
:root{
  --font-display: "Nova Square","NovaSquare","Kufyan","Noto Kufi Arabic",system-ui,sans-serif;
  --font-body:    "Nova Flat","NovaFlat","Frutiger Arabic","IBM Plex Sans Arabic",system-ui,sans-serif;
  --font-ui:      "Nova Round","NovaRound","Nawar","Tajawal",system-ui,sans-serif;
  --font-mono:    "Nova Mono","NovaMono",ui-monospace,monospace;
}
:lang(ar){ --font-display:"Kufyan","Noto Kufi Arabic","Nova Square",sans-serif;
           --font-body:"Frutiger Arabic","IBM Plex Sans Arabic","Nova Flat",sans-serif;
           --font-ui:"Nawar","Tajawal","Nova Round",sans-serif; }
```
Local Arabic files:
```css
@font-face{font-family:"Kufyan";src:local("Kufyan"),url("fonts/Kufyan.otf") format("opentype");font-display:swap}
```

## Direction rules
- `lang="ar" dir="rtl"`; `lang="en|fr" dir="ltr"`. Set both on `<html>` when switching.
- Use logical properties (`text-align:start`, `margin-inline-*`) EXCEPT the sidebar's physical position (always left) and the content's rail offset (physical `margin-left`).
- Arabic needs +8–10% line-height and ~1px larger size than Latin; no letter-spacing on Arabic.
- Numbers/percent stay LTR inside RTL text (`<bdi>` / `unicode-bidi:isolate`) so "45%" never flips to "%45".
- Mirror directional icons (chevrons, arrows) in RTL, not logos/hardware icons.
