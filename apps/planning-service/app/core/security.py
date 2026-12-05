import hmac
from fastapi import Header, HTTPException, status
from app.core.config import settings


async def verify_internal_service_key(
    x_internal_service_key: str | None = Header(default=None, alias="X-Internal-Service-Key"),
) -> None:
    if not x_internal_service_key or not hmac.compare_digest(
        x_internal_service_key, settings.internal_service_secret
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "INVALID_SERVICE_KEY",
                "message": "Valid X-Internal-Service-Key header is required",
            },
        )
