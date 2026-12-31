from fastapi import HTTPException
from redis import Redis


def count_attempt(redis: Redis, key: str, maximum: int, seconds: int) -> None:
    """Apply a fixed window atomically, shared by every API worker."""
    with redis.pipeline(transaction=True) as pipe:
        pipe.incr(key)
        pipe.expire(key, seconds, nx=True)
        pipe.ttl(key)
        count, _, ttl = pipe.execute()
    if count > maximum:
        raise HTTPException(
            429, "Trop de tentatives. Réessayez plus tard.", {"Retry-After": str(max(1, ttl))}
        )
