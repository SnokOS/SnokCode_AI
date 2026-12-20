# Qt Designer route (desktop programs)

Mandatory: desktop UI is designed with **Qt Designer** → `.ui` files, used by PySide6 (`pyside6-uic` or `QUiLoader`).

1. Create `main_window.ui` (QMainWindow). Central widget = horizontal layout: left sidebar placeholder (QWidget) + `QStackedWidget` for pages.
2. **Promote** placeholders (right-click → *Promote to…*) to classes from `assets/qt/widgets.py`: `ExpandableSidebar`, `RingGauge`, `NetworkRing`, `DiskBar`; header file name = `widgets`.
3. No hard-coded colours in `.ui`; styles come from `theme.py` (`app.setStyleSheet(theme.qss("dark"))`).
4. Compile: `pyside6-uic main_window.ui -o ui_main_window.py`; `main_example.py` shows the pattern (works without a .ui too).
5. i18n: dictionary `widgets.I18N`; AR ⇒ `setLayoutDirection(Qt.RightToLeft)` for pages, the sidebar stays docked on the left, its inner items follow the language direction.
6. Fonts: bundle in `assets/fonts/`, `QFontDatabase.addApplicationFont`; family per language (fonts.md).
7. Persist language/theme with `QSettings("Snok","App")`.
8. Frameless is optional; if used keep rounded corners (translucent window + root frame radius 18).
9. Data: `QTimer(1000)` → worker thread → `sysstats.collect()` → signal → widgets. Disks every 5 s.
