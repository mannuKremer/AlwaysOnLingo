"""Runs the service locally with auto reload. In PyCharm: right click this file, then Run or Debug.

Listens on the local network too (0.0.0.0), so Lingo Dev on the iPhone can reach it through the Mac's
name, for example http://my-mac.local:8001. Only on a trusted network: there is no API key locally.

Same as: uv run uvicorn packs.main:app --reload --port 8001
"""

import uvicorn

if __name__ == "__main__":
    uvicorn.run("packs.main:app", host="0.0.0.0", port=8001, reload=True, reload_dirs=["src"])
