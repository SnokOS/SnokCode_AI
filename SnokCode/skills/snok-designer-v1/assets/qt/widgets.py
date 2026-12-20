"""Snok custom widgets for Qt Designer promotion (PySide6).
Promote placeholders to: ExpandableSidebar, RingGauge, NetworkRing, DiskBar  (header file: widgets)."""
from PySide6.QtCore import Qt, QRectF, QPropertyAnimation, QEasingCurve, Signal, QByteArray, QSize
from PySide6.QtGui import QPainter, QPen, QColor, QFont, QIcon, QPixmap
from PySide6.QtSvg import QSvgRenderer
from PySide6.QtWidgets import QWidget, QFrame, QVBoxLayout, QPushButton, QLineEdit, QSizePolicy
import theme

RAIL, WIDE = 64, 232
PATHS = {  # same outline icons as the web template (24x24, stroke)
 "search": '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
 "home": '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
 "chat": '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
 "user": '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
 "folder": '<path d="M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
 "book": '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M9 8h6M9 12h6"/>',
 "help": '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>',
 "gear": '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
 "globe": '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
 "sun": '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5"/>',
 "moon": '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
 "hdd": '<rect x="3" y="13" width="18" height="7" rx="2"/><path d="m5 13 2-8h10l2 8M7 16.5h.01M11 16.5h6"/>',
 "usb": '<rect x="8" y="2" width="8" height="8" rx="1"/><path d="M10.5 5h.01M13.5 5h.01M7 10h10v7a5 5 0 0 1-10 0z"/>',
 "sd": '<path d="M8 2h8l4 4v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><path d="M9 6v3M12 6v3M15 6v3"/>',
}
I18N = {
 "en": dict(dashboard="Dashboard", conversations="Conversations", customers="Customers", projects="Projects", resources="Resources", help="Help", settings="Settings", search="Search..."),
 "fr": dict(dashboard="Tableau de bord", conversations="Conversations", customers="Clients", projects="Projets", resources="Ressources", help="Aide", settings="Paramètres", search="Rechercher..."),
 "ar": dict(dashboard="لوحة التحكم", conversations="المحادثات", customers="العملاء", projects="المشاريع", resources="الموارد", help="المساعدة", settings="الإعدادات", search="بحث..."),
}

def svg_icon(name, color, size=20):
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">{PATHS[name]}</svg>'
    pm = QPixmap(size * 2, size * 2); pm.fill(Qt.transparent)
    p = QPainter(pm); QSvgRenderer(QByteArray(svg.encode())).render(p); p.end()
    return QIcon(pm)


class ExpandableSidebar(QFrame):
    """Rail (64px) that expands to 232px on hover. Dock it on the LEFT of the window layout."""
    navigate = Signal(str); languageChanged = Signal(str); themeChanged = Signal(str)
    ITEMS = [("dashboard", "home"), ("conversations", "chat"), ("customers", "user"), ("projects", "folder"),
             None, ("resources", "book"), ("help", "help"), ("settings", "gear")]

    def __init__(self, parent=None, mode="dark", lang="en"):
        super().__init__(parent)
        self.setObjectName("Sidebar"); self.mode, self.lang = mode, lang
        self.setLayoutDirection(Qt.LeftToRight)          # physical position stays left
        self.setMinimumWidth(RAIL); self.setMaximumWidth(RAIL)
        self._anim = QPropertyAnimation(self, b"maximumWidth", self)
        self._anim.setDuration(220); self._anim.setEasingCurve(QEasingCurve.OutCubic)
        self._anim.valueChanged.connect(lambda v: self.setMinimumWidth(int(v)))
        self.setSizePolicy(QSizePolicy.Fixed, QSizePolicy.Expanding)
        lay = QVBoxLayout(self); lay.setContentsMargins(10, 14, 10, 14); lay.setSpacing(6)
        self.search = QLineEdit(); self.search.setVisible(False); self.btn = {}
        self._search_btn = self._mk("search", "search"); lay.addWidget(self._search_btn); lay.addWidget(self.search)
        for it in self.ITEMS:
            if it is None: lay.addSpacing(14); continue
            key, ico = it; b = self._mk(key, ico); lay.addWidget(b)
            b.clicked.connect(lambda _=False, k=key: self._select(k))
        lay.addStretch(1)
        self.lang_btn = self._mk(None, "globe"); self.lang_btn.clicked.connect(self._cycle_lang); lay.addWidget(self.lang_btn)
        self.theme_btn = self._mk(None, "sun"); self.theme_btn.clicked.connect(self._toggle_theme); lay.addWidget(self.theme_btn)
        self._select("dashboard"); self.retranslate()

    def _mk(self, key, ico):
        b = QPushButton(); b.setCursor(Qt.PointingHandCursor); b.setProperty("key", key); b.setProperty("ico", ico)
        b.setIconSize(QSize(20, 20)); b.setFocusPolicy(Qt.StrongFocus); self.btn[key or ico] = b; return b

    def _select(self, key):
        for k, b in self.btn.items():
            if b.property("key") in (k,) and k in dict(i for i in self.ITEMS if i):
                b.setProperty("active", k == key); b.style().unpolish(b); b.style().polish(b)
        self.navigate.emit(key); self.refresh_icons()

    def refresh_icons(self):
        t = theme.tokens(self.mode)
        for b in self.btn.values():
            col = "#FFFFFF" if b.property("active") else t["muted"]; b.setIcon(svg_icon(b.property("ico"), col))
        self.theme_btn.setProperty("ico", "sun" if self.mode == "dark" else "moon")
        self.theme_btn.setIcon(svg_icon(self.theme_btn.property("ico"), t["muted"]))

    def retranslate(self, lang=None):
        self.lang = lang or self.lang; t = I18N[self.lang]; self.search.setPlaceholderText(t["search"])
        self._expanded_text = {k: t[k] for k in t if k in self.btn}
        self._set_text(self.maximumWidth() > RAIL + 20)

    def _set_text(self, show):
        for k, b in self.btn.items():
            b.setText(("  " + self._expanded_text[k]) if show and k in self._expanded_text else "")
        self.lang_btn.setText(f"  {self.lang.upper()}" if show else ""); self.search.setVisible(show); self._search_btn.setVisible(not show)
        self.refresh_icons()

    def _go(self, w):
        self._anim.stop(); self._anim.setStartValue(self.maximumWidth()); self._anim.setEndValue(w); self._anim.start()
    def enterEvent(self, e): self._set_text(True); self._go(WIDE); super().enterEvent(e)
    def leaveEvent(self, e): self._set_text(False); self._go(RAIL); super().leaveEvent(e)

    def _cycle_lang(self):
        order = ["en", "fr", "ar"]; self.lang = order[(order.index(self.lang) + 1) % 3]
        self.retranslate(); self.languageChanged.emit(self.lang)
    def _toggle_theme(self):
        self.mode = "light" if self.mode == "dark" else "dark"; self.refresh_icons(); self.themeChanged.emit(self.mode)


class RingGauge(QWidget):
    """Single blue ring (CPU/RAM/GPU). setValue(0..100), setSubtitle(text); value None => N/A."""
    def __init__(self, parent=None, title="CPU", mode="dark"):
        super().__init__(parent); self.title, self.mode, self.value = title, mode, 0.0; self.setMinimumSize(128, 128)
    def setValue(self, v): self.value = v; self.update()
    def setMode(self, m): self.mode = m; self.update()
    def paintEvent(self, _):
        t = theme.tokens(self.mode); p = QPainter(self); p.setRenderHint(QPainter.Antialiasing)
        s = min(self.width(), self.height()); r = QRectF((self.width() - s) / 2 + 8, (self.height() - s) / 2 + 8, s - 16, s - 16)
        pen = QPen(QColor(t["track"]), 10, Qt.SolidLine, Qt.RoundCap); p.setPen(pen); p.drawArc(r, 0, 360 * 16)
        if self.value is not None:
            pen.setColor(QColor(t["primary"])); p.setPen(pen); p.drawArc(r, 90 * 16, int(-360 * 16 * self.value / 100))
        p.setPen(QColor(t["text"])); f = QFont("Nova Square", 16, QFont.Bold); p.setFont(f)
        p.drawText(r, Qt.AlignCenter, "–" if self.value is None else f"{self.value:.0f}%")
        f2 = QFont("Nova Round", 8); p.setFont(f2); p.setPen(QColor(t["muted"]))
        p.drawText(r.adjusted(0, 0, 0, -6), Qt.AlignHCenter | Qt.AlignBottom, self.title)


class NetworkRing(QWidget):
    """Outer green ring = download, inner smaller red ring = upload; % stacked in the centre."""
    def __init__(self, parent=None, mode="dark"):
        super().__init__(parent); self.mode, self.d, self.u = mode, 0.0, 0.0; self.setMinimumSize(128, 128)
    def setValues(self, down_pct, up_pct): self.d, self.u = down_pct, up_pct; self.update()
    def setMode(self, m): self.mode = m; self.update()
    def paintEvent(self, _):
        t = theme.tokens(self.mode); p = QPainter(self); p.setRenderHint(QPainter.Antialiasing)
        s = min(self.width(), self.height()); cx, cy = self.width() / 2, self.height() / 2
        for rad, val, col in ((s / 2 - 6, self.d, t["success"]), (s / 2 - 20, self.u, t["danger"])):
            r = QRectF(cx - rad, cy - rad, 2 * rad, 2 * rad); pen = QPen(QColor(t["track"]), 8, Qt.SolidLine, Qt.RoundCap)
            p.setPen(pen); p.drawArc(r, 0, 360 * 16); pen.setColor(QColor(col)); p.setPen(pen)
            p.drawArc(r, 90 * 16, int(-360 * 16 * min(val, 100) / 100))
        p.setFont(QFont("Nova Square", 10, QFont.Bold)); h = s / 5
        p.setPen(QColor(t["success"])); p.drawText(QRectF(cx - s / 3, cy - h, 2 * s / 3, h), Qt.AlignCenter, f"↓ {self.d:.0f}%")
        p.setPen(QColor(t["danger"])); p.drawText(QRectF(cx - s / 3, cy, 2 * s / 3, h), Qt.AlignCenter, f"↑ {self.u:.0f}%")


class DiskBar(QWidget):
    """Disk row: icon + name + progress bar (blue <50, yellow >=50, red >=80) with centred %."""
    def __init__(self, parent=None, name="C:", kind="hdd", percent=0, mode="dark"):
        super().__init__(parent); self.name, self.kind, self.percent, self.mode = name, kind, percent, mode; self.setMinimumHeight(34)
    def setDisk(self, name, kind, percent): self.name, self.kind, self.percent = name, kind, percent; self.update()
    def setMode(self, m): self.mode = m; self.update()
    @staticmethod
    def colour(pct, t): return t["danger"] if pct >= 80 else t["warning"] if pct >= 50 else t["primary"]
    def paintEvent(self, _):
        t = theme.tokens(self.mode); p = QPainter(self); p.setRenderHint(QPainter.Antialiasing)
        ico = svg_icon({"usb": "usb", "sd": "sd"}.get(self.kind, "hdd"), t["muted"]); ico.paint(p, 0, (self.height() - 22) // 2, 22, 22)
        p.setPen(QColor(t["text"])); p.setFont(QFont("Nova Round", 9)); p.drawText(QRectF(30, 0, 90, self.height()), Qt.AlignVCenter | Qt.AlignLeft, self.name)
        bar = QRectF(124, (self.height() - 22) / 2, self.width() - 130, 22)
        p.setPen(Qt.NoPen); p.setBrush(QColor(t["track"])); p.drawRoundedRect(bar, 11, 11)
        fill = QRectF(bar.x(), bar.y(), max(22, bar.width() * self.percent / 100), 22) if self.percent > 0 else None
        if fill: p.setBrush(QColor(self.colour(self.percent, t))); p.drawRoundedRect(fill, 11, 11)
        p.setPen(QColor("#FFFFFF")); p.setFont(QFont("Nova Square", 9, QFont.Bold)); p.drawText(bar, Qt.AlignCenter, f"{self.percent:.0f}%")
