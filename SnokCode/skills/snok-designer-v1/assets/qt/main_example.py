"""Pattern: Qt Designer .ui (promoted widgets) + live data. Run: pip install PySide6 psutil ; python main_example.py"""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "shared"))
from PySide6.QtCore import Qt, QTimer, QSettings
from PySide6.QtWidgets import QApplication, QMainWindow, QWidget, QHBoxLayout, QVBoxLayout, QGridLayout, QFrame
import sysstats, theme
from widgets import ExpandableSidebar, RingGauge, NetworkRing, DiskBar

class Main(QMainWindow):
    def __init__(self):
        super().__init__(); self.s = QSettings("Snok", "App")
        self.mode = self.s.value("theme", "dark"); self.lang = self.s.value("lang", "en")
        root = QWidget(); root.setObjectName("root"); self.setCentralWidget(root)
        h = QHBoxLayout(root); h.setContentsMargins(12, 12, 12, 12); h.setSpacing(24)
        self.side = ExpandableSidebar(mode=self.mode, lang=self.lang); h.addWidget(self.side)   # left, always
        page = QWidget(); h.addWidget(page, 1); v = QVBoxLayout(page); g = QGridLayout(); v.addLayout(g)
        self.cpu, self.ram, self.gpu, self.net = RingGauge(title="CPU"), RingGauge(title="RAM"), RingGauge(title="GPU"), NetworkRing()
        for i, w in enumerate((self.cpu, self.ram, self.gpu, self.net)): g.addWidget(w, 0, i)
        self.disk_box = QVBoxLayout(); v.addLayout(self.disk_box); v.addStretch(1)
        self.side.themeChanged.connect(self.set_theme); self.side.languageChanged.connect(self.set_lang)
        self.set_theme(self.mode); self.set_lang(self.lang)
        sysstats.collect(); self.t = QTimer(self); self.t.timeout.connect(self.refresh); self.t.start(1000)
    def set_theme(self, m):
        self.mode = m; self.s.setValue("theme", m); QApplication.instance().setStyleSheet(theme.qss(m))
        for w in (self.cpu, self.ram, self.gpu, self.net): w.setMode(m)
    def set_lang(self, l):
        self.lang = l; self.s.setValue("lang", l)
        QApplication.instance().setLayoutDirection(Qt.RightToLeft if l == "ar" else Qt.LeftToRight)
        self.side.setLayoutDirection(Qt.LeftToRight)   # sidebar stays on the left
    def refresh(self):                                  # for GPU-heavy setups move to a QThread worker
        d = sysstats.collect()
        self.cpu.setValue(d["cpu"]["percent"]); self.ram.setValue(d["ram"]["percent"])
        self.gpu.setValue(d["gpu"]["percent"] if d["gpu"] else None); self.net.setValues(d["net"]["down_pct"], d["net"]["up_pct"])
        while self.disk_box.count(): self.disk_box.takeAt(0).widget().deleteLater()
        for k in d["disks"]: self.disk_box.addWidget(DiskBar(name=k["mount"], kind=k["kind"], percent=k["percent"], mode=self.mode))

if __name__ == "__main__":
    app = QApplication(sys.argv); w = Main(); w.resize(1100, 700); w.show(); sys.exit(app.exec())
