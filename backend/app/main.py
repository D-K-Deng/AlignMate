from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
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


app.include_router(auth.router, prefix=settings.api_prefix)
app.include_router(chat.router, prefix=settings.api_prefix)
app.include_router(checkpoint.router, prefix=settings.api_prefix)
app.include_router(milestone.router, prefix=settings.api_prefix)
app.include_router(consulter.router, prefix=settings.api_prefix)
app.include_router(data.router, prefix=settings.api_prefix)

