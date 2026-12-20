"""QSS generated from Snok tokens. Usage: app.setStyleSheet(qss("dark"))"""
TOKENS = {
 "dark":  dict(bg="#1A1F2E", sidebar="#0A0B0F", surface="#101319", surface2="#14171F", border="#1E2230", text="#E6E9F2", muted="#7C8499", track="#1C2130", success="#22C55E", danger="#EF4444", warning="#F5B31B"),
 "light": dict(bg="#EEF0F8", sidebar="#FFFFFF", surface="#FFFFFF", surface2="#F4F6FB", border="#E6E9F2", text="#1B2238", muted="#8B93A7", track="#E6E9F2", success="#16A34A", danger="#DC2626", warning="#E59F0B"),
}
PRIMARY = "#3B6EF5"

def tokens(mode): return {**TOKENS[mode], "primary": PRIMARY}

def qss(mode="dark"):
    t = tokens(mode)
    return f"""
QMainWindow, #root {{ background:{t['bg']}; }}
QWidget {{ color:{t['text']}; }}
QLabel {{ background:transparent; }}
#Sidebar {{ background:{t['sidebar']}; border:1px solid {t['border']}; border-radius:18px; }}
#Sidebar QPushButton {{ background:transparent; color:{t['muted']}; border:none; border-radius:20px; height:40px; padding:0 13px; text-align:left; }}
#Sidebar QPushButton:hover {{ background:{t['surface2']}; color:{t['text']}; }}
#Sidebar QPushButton[active="true"] {{ background:{t['primary']}; color:#FFFFFF; }}
#Sidebar QLineEdit {{ background:{t['surface2']}; border:none; border-radius:20px; height:40px; padding:0 12px; color:{t['text']}; }}
.Card, #card {{ background:{t['surface']}; border:1px solid {t['border']}; border-radius:18px; }}
QScrollBar:vertical {{ background:transparent; width:8px; }} QScrollBar::handle:vertical {{ background:{t['track']}; border-radius:4px; }}
"""

def font_families(lang):
    """Return (display, body, ui) family lists; Qt picks first installed."""
    if lang == "ar":
        return (["Kufyan", "Noto Kufi Arabic"], ["Frutiger Arabic", "IBM Plex Sans Arabic"], ["Nawar", "Tajawal"])
    return (["Nova Square"], ["Nova Flat", "Nova Round"], ["Nova Round"])
