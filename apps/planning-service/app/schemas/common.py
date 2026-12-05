from typing import Generic, TypeVar
from pydantic import BaseModel

T = TypeVar("T")


class ApiMeta(BaseModel):
    request_id: str | None = None


class ApiResponse(BaseModel, Generic[T]):
    success: bool = True
    message: str
    data: T
    meta: ApiMeta = ApiMeta()
