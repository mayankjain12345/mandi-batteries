import ipaddress
import logging
import os
import re
from html import escape
from html.parser import HTMLParser
from urllib.parse import urlparse

import httpx
from fastapi import HTTPException

import core  # noqa: F401  (loads .env)

logger = logging.getLogger(__name__)

EMAIL_BASE_URL = "https://integrations.emergentagent.com"
EMAIL_KEY = os.environ["EMERGENT_EMAIL_KEY"]
EMAIL_FROM_NAME = os.environ["EMAIL_FROM_NAME"]
EMAIL_REPLY_TO = os.environ.get("EMAIL_REPLY_TO")

_SHORTENERS = ("bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "goo.gl", "rebrand.ly")
_CRED_ASK = ("reply with your password", "reply with the code", "send your password", "cvv",
             "send us your password", "enter your password below", "confirm your card number",
             "your full card number", "seed phrase", "recovery phrase", "verify your card",
             "social security number", "confirm your bank details")
_HOSTISH = re.compile(r"\b(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})", re.I)


def _host_ok(host: str) -> bool:
    if not host or "xn--" in host:
        return False
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    return not any(host == s or host.endswith("." + s) for s in _SHORTENERS)


def _same_site(shown: str, real: str) -> bool:
    return shown == real or real.endswith("." + shown) or shown.endswith("." + real)


class _EmailScan(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags, self.urls, self.anchors = set(), [], []
        self._href, self._text = None, []

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag.lower())
        self.urls += [v for k, v in attrs if k.lower() in ("href", "src") and v]
        if tag.lower() == "a":
            self._href = dict((k.lower(), v) for k, v in attrs).get("href")
            self._text = []

    def handle_data(self, data):
        if self._href is not None:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._href is not None:
            self.anchors.append((self._href, "".join(self._text)))
            self._href, self._text = None, []


def _assert_safe_email(subject: str, html: str) -> None:
    scan = _EmailScan()
    scan.feed(html)
    if scan.tags & {"form", "input", "textarea", "select"}:
        raise ValueError("No forms or input fields in email (G2)")
    body = f"{subject}\n{html}".lower()
    for p in _CRED_ASK:
        if p in body:
            raise ValueError(f"Email asks the recipient for credentials: {p!r} (G2)")
    for url in scan.urls:
        low = url.strip().lower()
        if low.startswith(("mailto:", "tel:", "cid:", "#")):
            continue
        if not low.startswith("https://"):
            raise ValueError(f"Email links/assets must be absolute https: {url!r} (G3)")
        host = urlparse(low).hostname or ""
        if not _host_ok(host) or urlparse(low).username is not None:
            raise ValueError(f"Shortened, numeric-host or credential-bearing URL: {url!r} (G3)")
    for href, text in scan.anchors:
        real = urlparse(href.strip().lower()).hostname or ""
        if not real:
            continue
        for m in _HOSTISH.finditer(text):
            if not _same_site(m.group(1).lower(), real):
                raise ValueError(f"Anchor text {m.group(1)!r} != real link host {real!r} (G3)")


def mask_email(email: str) -> str:
    local, _, domain = email.partition("@")
    return f"{local[:2]}***@{domain}"


async def send_email(*, to: str, subject: str, html: str, text: str | None = None) -> str | None:
    _assert_safe_email(subject, html)
    payload = {"to": [to], "subject": subject, "html": html, "from_name": EMAIL_FROM_NAME}
    if text:
        payload["text"] = text
    if EMAIL_REPLY_TO:
        payload["contact_email"] = EMAIL_REPLY_TO
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(f"{EMAIL_BASE_URL}/api/v1/email/send", headers={"X-Email-Key": EMAIL_KEY}, json=payload)
        resp.raise_for_status()
        email_id = resp.json().get("id")
        logger.info("Email accepted: to=%s status=%s id=%s", mask_email(to), resp.status_code, email_id)
        return email_id
    except httpx.HTTPStatusError as e:
        try:
            body = e.response.json()
        except ValueError:
            body = {}
        if body.get("code") == "undeliverable_recipient":
            logger.warning("Email blocked as undeliverable: to=%s", mask_email(to))
            raise HTTPException(status_code=422, detail="We could not send a code to this email address. Please check the spelling and try again.")
        if body.get("code") in ("insufficient_credits", "integration_disabled", "daily_limit_reached"):
            logger.warning("Email paused: %s (%s): %s", body.get("code"), e.response.status_code, body.get("message", ""))
            raise HTTPException(status_code=503, detail="We could not send the email right now. Please try again later.")
        logger.error("Email send failed: to=%s %s %s", mask_email(to), e.response.status_code, e.response.text)
        raise HTTPException(status_code=502, detail="We could not send the email. Please try again.")
    except Exception as e:
        logger.error("Email send error: to=%s %s", mask_email(to), e)
        raise HTTPException(status_code=502, detail="We could not send the email. Please try again.")


async def send_login_code(to: str, code: str) -> str | None:
    brand = escape(EMAIL_FROM_NAME)
    html = (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'
        '<td style="padding:24px;font-family:Arial,sans-serif;color:#132A1C">'
        f'<p style="font-size:20px;font-weight:bold;margin:0 0 16px">{brand}</p>'
        f'<p style="font-size:16px;margin:0 0 12px">Your sign-in code is:</p>'
        f'<p style="font-size:34px;font-weight:bold;letter-spacing:8px;margin:0 0 16px;color:#047857">{escape(code)}</p>'
        '<p style="font-size:15px;margin:0 0 12px">Type this code on the sign-in screen. It works once and stops working after 10 minutes.</p>'
        '<p style="font-size:13px;color:#64748b;margin:0 0 12px">If you did not try to sign in, you can ignore this email.</p>'
        f'<p style="font-size:12px;color:#94a3b8;margin:0">Sent by {brand}, the battery recycling mandi. '
        'Our team will never ask you for this code.</p>'
        '</td></tr></table>'
    )
    text = (f"Your {EMAIL_FROM_NAME} sign-in code is: {code}\n\nType this code on the sign-in screen. It works once and stops working after 10 minutes.\n\n"
            f"If you did not try to sign in, you can ignore this email.\n\nSent by {EMAIL_FROM_NAME}, the battery recycling mandi. Our team will never ask you for this code.")
    return await send_email(to=to, subject=f"Your {EMAIL_FROM_NAME} sign-in code", html=html, text=text)
