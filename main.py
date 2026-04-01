from fastapi import FastAPI
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Synfluencer", docs_url=None, redoc_url=None)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def serve_home():
    return FileResponse("/app/synfluencer.html")

@app.get("/logo.svg")
def serve_logo_svg():
    return FileResponse("/app/logo.svg", media_type="image/svg+xml")

@app.get("/logo.jpg")
def serve_logo_jpg():
    return FileResponse("/app/logo.jpg", media_type="image/jpeg")

@app.get("/health")
def health():
    return {"status": "ok", "service": "Synfluencer"}
