import os

import httpx

STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
APP_NAME = "r9"
_storage_key = None


async def init_storage(force: bool = False) -> str:
    global _storage_key
    if _storage_key and not force:
        return _storage_key
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(f"{STORAGE_URL}/init", json={"emergent_key": os.environ["EMERGENT_LLM_KEY"]})
    resp.raise_for_status()
    _storage_key = resp.json()["storage_key"]
    return _storage_key


async def _request(method: str, path: str, **kwargs) -> httpx.Response:
    for attempt in range(2):
        key = await init_storage(force=attempt == 1)
        headers = {"X-Storage-Key": key, **kwargs.pop("headers", {})}
        async with httpx.AsyncClient(timeout=120) as client:
            resp = await client.request(method, f"{STORAGE_URL}/objects/{path}", headers=headers, **kwargs)
        if resp.status_code == 404 and attempt == 0 and method == "PUT":
            kwargs["headers"] = {k: v for k, v in headers.items() if k != "X-Storage-Key"}
            continue
        resp.raise_for_status()
        return resp
    raise RuntimeError("storage unavailable")


async def put_object(path: str, data: bytes, content_type: str) -> dict:
    resp = await _request("PUT", path, content=data, headers={"Content-Type": content_type})
    return resp.json()


async def get_object(path: str) -> bytes:
    resp = await _request("GET", path)
    return resp.content
