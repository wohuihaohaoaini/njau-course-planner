from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.analysis import router as analysis_router
from app.api.routes.health import router as health_router
from app.api.routes.programs import router as programs_router


def create_app() -> FastAPI:
    application = FastAPI(title="NJAU Course Planner API", version="0.1.0")
    application.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:3000",
            "http://127.0.0.1:3200",
        ],
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["content-type"],
    )
    application.include_router(health_router, prefix="/api/v1")
    application.include_router(programs_router, prefix="/api/v1")
    application.include_router(analysis_router, prefix="/api/v1")
    return application


app = create_app()
