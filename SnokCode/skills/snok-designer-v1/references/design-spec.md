# Design spec (tokens) — derived from the reference image (Eden sidebar)

## Colour tokens
| Token | Dark (default) | Light |
|---|---|---|
| --bg (page) | #1A1F2E | #EEF0F8 |
| --sidebar | #0A0B0F | #FFFFFF |
| --surface (cards) | #101319 | #FFFFFF |
| --surface-2 (hover/search) | #14171F | #F4F6FB |
| --border | #1E2230 | #E6E9F2 |
| --text | #E6E9F2 | #1B2238 |
| --muted | #7C8499 | #8B93A7 |
| --primary | #3B6EF5 | #3B6EF5 |
| --on-primary | #FFFFFF | #FFFFFF |
| --success (download, ok) | #22C55E | #16A34A |
| --danger (upload, ≥80%) | #EF4444 | #DC2626 |
| --warning (≥50%) | #F5B31B | #E59F0B |
| --track (ring/bar background) | #1C2130 | #E6E9F2 |

Disk/progress colour rule: `<50% = --primary`, `50–79.99% = --warning`, `>=80% = --danger`.

## Shape
- Panel radius **18px**; cards **18px**; search/menu items/buttons **999px (pill)**; avatar circle.
- Sidebar floats: 12px margin from window edges, full height minus margins.
- Rail width **64px**, expanded **232px**. Item height 40px, icon 20px stroke 1.7, gap 12px, item side padding 12px.
- Shadow light: `0 6px 24px rgba(30,40,80,.08)`; dark: none (use border).

## Motion
Width 220ms `cubic-bezier(.2,.8,.2,1)`; label opacity 140ms (delay 60ms); ring value transition 600ms ease; theme switch 200ms colour transition.

## Sidebar anatomy (top → bottom)
1. Logo mark (blue) + "Snok" wordmark (expanded only)
2. Search pill (rail: only magnifier circle button)
3. Items: Dashboard (active pill), Conversations, Customers, Projects
4. Group: Resources ▾, Help ▾ (chevron appears only when expanded), Settings
5. Spacer
6. Footer controls: language (globe + EN/FR/AR), theme toggle (sun/moon)
7. Profile: blue avatar circle, name, role (expanded only)

Rename items to fit the project, keep the order/structure and icon style (outline, rounded caps).

## Layout of content
Content area has `margin-left = rail width + 24px` (physical, even in RTL). Page padding 24px. Cards in CSS grid with 16px gap.
