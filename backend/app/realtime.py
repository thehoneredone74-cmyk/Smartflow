from __future__ import annotations

import asyncio
import json
import weakref
from collections import defaultdict

from fastapi import WebSocket


class ConnectionHub:
    """In-process pub/sub for queue updates.

    A multi-worker deployment should replace this with Redis pub/sub; the
    interface is intentionally narrow so the transport can be swapped.
    """

    def __init__(self) -> None:
        self._org: dict[str, set[WebSocket]] = defaultdict(set)
        self._display: dict[str, set[WebSocket]] = defaultdict(set)
        self._tickets: dict[str, set[WebSocket]] = defaultdict(set)
        self._locks: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Lock]" = (
            weakref.WeakKeyDictionary()
        )

    def _lock_for_loop(self) -> asyncio.Lock:
        loop = asyncio.get_running_loop()
        lock = self._locks.get(loop)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[loop] = lock
        return lock

    async def connect(self, kind: str, key: str, ws: WebSocket) -> None:
        async with self._lock_for_loop():
            self._channel(kind)[key].add(ws)

    async def disconnect(self, kind: str, key: str, ws: WebSocket) -> None:
        async with self._lock_for_loop():
            channel = self._channel(kind)
            channel.get(key, set()).discard(ws)
            if not channel.get(key):
                channel.pop(key, None)

    def _channel(self, kind: str) -> dict[str, set[WebSocket]]:
        if kind == "org":
            return self._org
        if kind == "display":
            return self._display
        if kind == "ticket":
            return self._tickets
        raise ValueError(f"Unknown channel kind: {kind}")

    async def _send_many(self, sockets: set[WebSocket], payload: dict) -> None:
        if not sockets:
            return
        message = json.dumps(payload)
        stale: list[WebSocket] = []
        for ws in list(sockets):
            try:
                await ws.send_text(message)
            except Exception:
                stale.append(ws)
        if stale:
            async with self._lock_for_loop():
                for channel in (self._org, self._display, self._tickets):
                    for key in list(channel):
                        channel[key].difference_update(stale)
                        if not channel[key]:
                            channel.pop(key, None)

    async def publish_org(self, org_id, payload: dict) -> None:
        await self._send_many(set(self._org.get(str(org_id), ())), payload)

    async def publish_display(self, org_id, payload: dict) -> None:
        await self._send_many(set(self._display.get(str(org_id), ())), payload)

    async def publish_ticket(self, ticket_id, payload: dict) -> None:
        await self._send_many(set(self._tickets.get(str(ticket_id), ())), payload)

    async def publish_ticket_many(self, ticket_ids: list[str], payload_by_ticket: dict[str, dict]) -> None:
        for ticket_id in ticket_ids:
            payload = payload_by_ticket.get(ticket_id)
            if payload:
                await self.publish_ticket(ticket_id, payload)

    def watched_ticket_ids(self) -> set[str]:
        return set(self._tickets.keys())

    def counts(self) -> dict[str, int]:
        return {
            "org": sum(len(v) for v in self._org.values()),
            "display": sum(len(v) for v in self._display.values()),
            "ticket": sum(len(v) for v in self._tickets.values()),
        }


hub = ConnectionHub()
