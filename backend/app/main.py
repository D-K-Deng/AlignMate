from fastapi import status
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from .database import db, settings
from datetime import datetime
from .routers import auth, chat, checkpoint, milestone, consulter, data

app = FastAPI(title="AlignMate Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/", status_code=status.HTTP_200_OK)
async def root():
    return {"status": "ok"}

@app.get("/readiness", status_code=status.HTTP_200_OK)
async def readiness():
    try:
        await db.command("ping")
        return {
            "status": "ready",
            "mongo": "ok",
            "time": datetime.utcnow().isoformat() + "Z"
        }
    except Exception as e:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "status": "degraded",
                "mongo": "error",
                "error": str(e)[:200],
                "time": datetime.utcnow().isoformat() + "Z"
            }
        )

app.include_router(auth.router, prefix=settings.api_prefix)
app.include_router(chat.router, prefix=settings.api_prefix)
app.include_router(checkpoint.router, prefix=settings.api_prefix)
app.include_router(milestone.router, prefix=settings.api_prefix)
app.include_router(consulter.router, prefix=settings.api_prefix)
app.include_router(data.router, prefix=settings.api_prefix)

