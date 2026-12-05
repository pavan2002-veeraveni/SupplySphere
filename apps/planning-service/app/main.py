from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from app.api.routes import analytics, forecasting, mrp
from app.core.logging import configure_logging, logger
from app.repositories.operational_reader import OperationalReadRepository

configure_logging()

app = FastAPI(
    title="SupplySphere Planning & Analytics Service",
    version="1.0.0",
    description="Deterministic MRP, capacity planning, baseline forecasting, and operations analytics.",
)


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    detail = exc.detail if isinstance(exc.detail, dict) else {"code": "HTTP_ERROR", "message": str(exc.detail)}
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "success": False,
            "message": detail.get("message", "Request failed"),
            "error": {
                "code": detail.get("code", "HTTP_ERROR"),
                "details": [],
            },
            "meta": {"request_id": request.headers.get("X-Request-Id")},
        },
    )


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "supplysphere-planning"}


@app.get("/ready")
def readiness_check():
    db_ok = OperationalReadRepository().check_ready()
    logger.info("readiness_check", db_ok=db_ok)
    return {
        "status": "ready" if db_ok else "degraded",
        "database": "connected" if db_ok else "unavailable",
    }


app.include_router(mrp.router)
app.include_router(forecasting.router)
app.include_router(analytics.router)
