"""Authenticated panel API and one-time pairing callback."""

from __future__ import annotations

import base64
import secrets
import time
import uuid
from urllib.parse import urlencode

from aiohttp import web
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from homeassistant.components.http import HomeAssistantView, require_admin

from .const import DOMAIN, PAIRING_CHALLENGE_TTL
from .manager import Manager
from .models import Profile, SECRET_FIELDS, validate_callback_profile, validate_stored_profile
from .voice import VoiceConfigurationError, VoiceController, VoiceSetupRequired

KDF_INFO_STRING = b"PC_REMOTE_PAIRING_KEY_EXCHANGE_V2"


def _compute_legacy_pairing_code(challenge: str, pub_b64: str, ecdh_pub_b64: str) -> str:
    """Temporary URI compatibility for Windows clients that still require a SAS."""
    raw = f"{challenge}:{pub_b64}:{ecdh_pub_b64}".encode("utf-8")
    digest = hashes.Hash(hashes.SHA256())
    digest.update(raw)
    value = digest.finalize()[:4].hex().upper()
    return f"{value[:4]}-{value[4:]}"


def _generate_identity_keypair() -> tuple[str, str]:
    """Генерирует постоянную ключевую пару ECDSA P-256 для Home Assistant."""
    key = ec.generate_private_key(ec.SECP256R1())
    priv_der = key.private_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )
    pub_der = key.public_key().public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    return base64.b64encode(priv_der).decode("ascii"), base64.b64encode(pub_der).decode("ascii")


def _generate_ephemeral_ecdh() -> tuple[ec.EllipticCurvePrivateKey, str]:
    """Генерирует одноразовый ключ ECDH P-256 для защиты передачи транспортного ключа."""
    key = ec.generate_private_key(ec.SECP256R1())
    pub_der = key.public_key().public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    return key, base64.b64encode(pub_der).decode("ascii")


def _decrypt_transport_key(
    ecdh_private_key: ec.EllipticCurvePrivateKey,
    win_ecdh_pub_b64: str,
    challenge: str,
    encrypted_key_b64: str,
    iv_b64: str,
    tag_b64: str,
) -> str:
    """Расшифровывает транспортный ключ с помощью ECDH + HKDF-SHA256 + AES-256-GCM."""
    win_pub_der = base64.b64decode(win_ecdh_pub_b64)
    win_pub_key = serialization.load_der_public_key(win_pub_der)
    if not isinstance(win_pub_key, ec.EllipticCurvePublicKey):
        raise ValueError("Открытый ключ Windows должен быть эллиптической кривой")

    shared_secret = ecdh_private_key.exchange(ec.ECDH(), win_pub_key)
    salt = challenge.encode("utf-8")
    hkdf = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        info=KDF_INFO_STRING,
    )
    aes_key = hkdf.derive(shared_secret)

    iv = base64.b64decode(iv_b64)
    ciphertext = base64.b64decode(encrypted_key_b64)
    tag = base64.b64decode(tag_b64)

    aesgcm = AESGCM(aes_key)
    raw_key = aesgcm.decrypt(iv, ciphertext + tag, None)
    return base64.b64encode(raw_key).decode("ascii")


def _error(message: str, status: int = 400) -> web.Response:
    return web.json_response({"error": message, "message": message}, status=status)


async def _json_body(request: web.Request) -> dict:
    try:
        body = await request.json()
    except (TypeError, ValueError, web.HTTPException) as exc:
        raise ValueError("Ожидается JSON-объект") from exc
    if not isinstance(body, dict):
        raise ValueError("Ожидается JSON-объект")
    return body


class PCRemoteView(HomeAssistantView):
    """API consumed by the local Home Assistant panel."""

    requires_auth = True
    url = "/api/pc_remote/{path:.*}"
    name = "api:pc_remote"

    @staticmethod
    def _data(request: web.Request) -> dict:
        return request.app["hass"].data[DOMAIN]

    @require_admin
    async def get(self, request: web.Request, path: str = "", **kwargs) -> web.Response:
        data = self._data(request)
        store = data["store"]
        path = path.strip("/")
        if path == "profiles":
            return self.json(
                {
                    "profiles": [profile.as_dict(False) for profile in store.profiles.values()],
                    "default_profile_id": store.default_id,
                }
            )
        if path == "export":
            return self.json(
                {
                    "profiles": [profile.as_dict(False) for profile in store.profiles.values()],
                    "default_profile_id": store.default_id,
                    "includes_secrets": False,
                }
            )
        if path == "voice":
            try:
                return self.json(await data["voice"].async_get_public_config())
            except VoiceConfigurationError as exc:
                return _error(str(exc))
        if path == "voice/preview":
            try:
                return self.json(await data["voice"].async_preview())
            except VoiceConfigurationError as exc:
                return _error(str(exc))
        if path == "voice/setup":
            return self.json(await data["voice"].async_get_setup_state())
        return _error("Маршрут не найден", 404)

    @require_admin
    async def post(self, request: web.Request, path: str = "", **kwargs) -> web.Response:
        hass = request.app["hass"]
        data = hass.data[DOMAIN]
        store = data["store"]
        manager: Manager = data["manager"]
        voice: VoiceController = data["voice"]
        path = path.strip("/")
        try:
            body = await _json_body(request)
        except ValueError as exc:
            return _error(str(exc))

        if path == "voice/settings":
            if set(body) - {"profiles", "mode", "accounts"}:
                return _error("voice/settings принимает только profiles, mode и accounts")
            try:
                return self.json(await voice.async_update_settings(body))
            except VoiceConfigurationError as exc:
                return _error(str(exc))

        if path == "voice/preview":
            if set(body) - {"profiles", "mode", "manual_yaml", "yaml", "accounts"}:
                return _error(
                    "voice/preview принимает только profiles, mode, manual_yaml и accounts"
                )
            if "yaml" in body:
                if "manual_yaml" in body:
                    return _error("Передайте только одно из полей yaml или manual_yaml")
                body = {**body, "manual_yaml": body["yaml"]}
                body.pop("yaml")
            try:
                return self.json(await voice.async_preview(body))
            except VoiceConfigurationError as exc:
                return _error(str(exc))

        if path == "voice/manual":
            if set(body) != {"yaml"}:
                return _error("voice/manual принимает только поле yaml")
            try:
                return self.json(await voice.async_set_manual_yaml(body["yaml"]))
            except VoiceConfigurationError as exc:
                return _error(str(exc))

        if path == "voice/setup":
            if set(body) != {"confirm"}:
                return _error("voice/setup требует только confirm=true")
            try:
                return self.json(await voice.async_setup_packages(body.get("confirm")))
            except VoiceConfigurationError as exc:
                return _error(str(exc))

        if path == "voice/apply":
            if set(body) - {"mode"}:
                return _error("voice/apply принимает только необязательное поле mode")
            try:
                if body.get("mode") is not None:
                    current = await voice.async_get_public_config()
                    if body["mode"] != current["mode"]:
                        return _error(
                            "Сначала сохраните настройки выбранного режима перед применением"
                        )
                return self.json(await voice.async_apply())
            except VoiceSetupRequired as exc:
                return _error(str(exc), 409)
            except VoiceConfigurationError as exc:
                return _error(str(exc))

        if path == "challenge":
            now = time.time()
            challenges = data.setdefault("challenges", {})
            for old, rec in list(challenges.items()):
                expiry_time = rec["expires_at"] if isinstance(rec, dict) else rec
                if expiry_time <= now:
                    challenges.pop(old, None)
            challenge = secrets.token_urlsafe(32)
            requested_profile_id = body.get("pc_id")
            if requested_profile_id is not None and str(requested_profile_id) not in store.profiles:
                return _error("Профиль для повторной привязки не найден", 404)

            existing_profile = (
                store.profiles.get(str(requested_profile_id))
                if requested_profile_id is not None
                else None
            )

            if (
                existing_profile
                and existing_profile.device_private_key
                and existing_profile.device_public_key
            ):
                dev_priv_b64 = existing_profile.device_private_key
                dev_pub_b64 = existing_profile.device_public_key
                dev_id = existing_profile.device_id or f"ha_{secrets.token_hex(8)}"
            else:
                dev_priv_b64, dev_pub_b64 = _generate_identity_keypair()
                dev_id = f"ha_{secrets.token_hex(8)}"

            ecdh_priv, ecdh_pub_b64 = _generate_ephemeral_ecdh()
            legacy_pairing_code = _compute_legacy_pairing_code(
                challenge, dev_pub_b64, ecdh_pub_b64
            )
            challenges[challenge] = {
                "expires_at": now + PAIRING_CHALLENGE_TTL,
                "profile_id": str(requested_profile_id) if requested_profile_id else None,
                "device_id": dev_id,
                "device_private_key": dev_priv_b64,
                "device_public_key": dev_pub_b64,
                "ecdh_private_key": ecdh_priv,
            }
            origin = f"{request.scheme}://{request.host}"
            callback = f"{origin}/api/pc_remote/callback/{challenge}"
            pairing_params = {
                "callback": callback,
                "challenge": challenge,
                "public_key": dev_pub_b64,
                "ecdh_key": ecdh_pub_b64,
                "device_id": dev_id,
                "device_name": "Home Assistant",
                "origin": origin,
                # Keep older Windows builds pairable; the web panel never shows this.
                "sas": legacy_pairing_code,
            }
            pairing_uri = "pcremote://pair?" + urlencode(pairing_params)
            return self.json(
                {
                    "challenge": challenge,
                    "expires_in": PAIRING_CHALLENGE_TTL,
                    "pairing_uri": pairing_uri,
                }
            )

        if path == "export":
            include_secrets = body.get("include_secrets") is True
            if include_secrets and body.get("confirm") is not True:
                return _error(
                    "Для экспорта ключей требуется явное подтверждение (confirm=true)"
                )
            return self.json(
                {
                    "profiles": [
                        profile.as_dict(include_secrets)
                        for profile in store.profiles.values()
                    ],
                    "default_profile_id": store.default_id,
                    "includes_secrets": include_secrets,
                }
            )

        if path == "import":
            raw_profiles = body.get("profiles")
            if not isinstance(raw_profiles, list):
                return _error("Поле profiles должно быть массивом")
            prepared: list[tuple[Profile, bool]] = []
            try:
                for raw in raw_profiles:
                    if not isinstance(raw, dict):
                        raise ValueError("Некорректный профиль")
                    present_secrets = [
                        bool(str(raw.get(field) or "").strip()) for field in SECRET_FIELDS
                    ]
                    if any(present_secrets) and not all(present_secrets):
                        raise ValueError("Экспорт содержит неполный набор ключей")
                    if all(present_secrets):
                        validate_stored_profile(raw)
                        prepared.append((Profile.from_dict(raw), True))
                        continue

                    profile_id = str(raw.get("id") or "").strip()
                    existing = store.profiles.get(profile_id)
                    if existing is not None:
                        copied = Profile.from_dict(existing.as_dict(True))
                        copied.update_editable(raw)
                        prepared.append((copied, False))
                    else:
                        if not profile_id or len(profile_id) > 128:
                            raise ValueError("У профиля отсутствует корректный id")
                        prepared.append((Profile.from_dict(raw), False))
            except (TypeError, ValueError) as exc:
                return _error(f"Импорт отменён: {exc}")
            for profile, _has_secrets in prepared:
                await store.upsert(profile)
            requested_default = body.get("default_profile_id")
            if requested_default and str(requested_default) in store.profiles:
                await store.set_default(str(requested_default))
            return self.json({"ok": True, "imported": len(prepared)})

        if path == "execute":
            command = body.get("command")
            try:
                result = await manager.execute(body.get("pc_id"), command)
            except (ValueError, KeyError) as exc:
                return _error(str(exc))
            except Exception as exc:
                return _error(str(exc) or "Не удалось выполнить команду", 502)
            return self.json({"ok": True, "response": result})

        if path == "wake":
            try:
                await manager.wake(body.get("pc_id"))
            except (ValueError, KeyError) as exc:
                return _error(str(exc))
            except Exception as exc:
                return _error(str(exc) or "Не удалось отправить Wake-on-LAN", 502)
            return self.json({"ok": True})

        if path.startswith("default/"):
            profile_id = path.split("/", 1)[1]
            try:
                await store.set_default(profile_id)
            except KeyError:
                return _error("Профиль не найден", 404)
            return self.json({"ok": True, "default_profile_id": profile_id})

        if path.startswith("profile/"):
            profile_id = path.split("/", 1)[1]
            profile = store.profiles.get(profile_id)
            if profile is None:
                return _error("Профиль не найден", 404)
            try:
                profile.update_editable(body)
            except (TypeError, ValueError) as exc:
                return _error(f"Некорректные настройки профиля: {exc}")
            await store.upsert(profile)
            return self.json(profile.as_dict(False))

        return _error("Маршрут не найден", 404)

    @require_admin
    async def delete(self, request: web.Request, path: str = "", **kwargs) -> web.Response:
        data = self._data(request)
        path = path.strip("/")
        if not path.startswith("profile/"):
            return _error("Маршрут не найден", 404)
        profile_id = path.split("/", 1)[1]
        try:
            await data["store"].remove(profile_id)
        except KeyError:
            return _error("Профиль не найден", 404)
        try:
            voice_refresh = await data["voice"].async_refresh_after_profile_removal()
        except Exception:
            voice_refresh = {
                "ok": False,
                "message": "Профиль удалён, но голосовые сценарии не обновились. Примените их в панели PC Remote.",
            }
        return self.json({"ok": True, "voice_refresh": voice_refresh})


class PairCallbackView(HomeAssistantView):
    """Unauthenticated, single-use callback used only during pairing."""

    requires_auth = False
    url = "/api/pc_remote/callback/{challenge}"
    name = "api:pc_remote_callback"

    async def post(
        self, request: web.Request, challenge: str = "", **kwargs
    ) -> web.Response:
        if request.content_length and request.content_length > 16384:
            return _error("Тело запроса слишком большое", 413)

        data = request.app["hass"].data[DOMAIN]
        # Однократное атомарное потребление challenge
        record = data.setdefault("challenges", {}).pop(challenge, None)
        if not record or not isinstance(record, dict):
            return _error("Ссылка привязки недействительна, истекла или уже использована", 410)

        expires_at = record.get("expires_at", 0)
        if expires_at < time.time():
            return _error("Ссылка привязки истекла", 410)

        try:
            body = await _json_body(request)
            if str(body.get("challenge") or "").strip() != challenge:
                raise ValueError("challenge в callback не совпадает")

            raw_profile = body.get("profile")
            validate_callback_profile(raw_profile)
            profile_data = dict(raw_profile)

            if "ecdh_private_key" not in record:
                raise ValueError("Отсутствует ключ расшифровки для текущего challenge")

            decrypted_transport_key = _decrypt_transport_key(
                record["ecdh_private_key"],
                profile_data["ephemeral_public_key"],
                challenge,
                profile_data["encrypted_transport_key"],
                profile_data["iv"],
                profile_data["tag"],
            )

            # Привязываем параметры безопасности строго из сохранённой записи challenge
            profile_data["transport_key"] = decrypted_transport_key
            profile_data["device_id"] = record["device_id"]
            profile_data["device_private_key"] = record["device_private_key"]
            profile_data["device_public_key"] = record["device_public_key"]
            for temp_key in ("encrypted_transport_key", "iv", "tag", "ephemeral_public_key"):
                profile_data.pop(temp_key, None)

            target_profile_id = record.get("profile_id")
            if target_profile_id:
                existing = data["store"].profiles.get(str(target_profile_id))
                if existing is None:
                    return _error("Профиль для повторной привязки не найден", 404)
                profile = Profile.from_dict(existing.as_dict(True))
                for field in (
                    "tls_fingerprint",
                    "device_id",
                    "device_name",
                    "device_private_key",
                    "device_public_key",
                    "transport_key",
                ):
                    setattr(profile, field, profile_data[field])
                if profile_data.get("local_ip"):
                    profile.local_ip = str(profile_data["local_ip"]).strip()
                if profile_data.get("mac"):
                    profile.mac = str(profile_data["mac"]).strip()
                if profile_data.get("port"):
                    profile.port = int(profile_data["port"])
            else:
                profile_data.setdefault("display_name", "Компьютер")
                profile_data.setdefault("external_ip", "")
                profile = Profile.from_dict(profile_data)
                profile.id = str(uuid.uuid4())

            await data["store"].upsert(profile)
            return self.json({"ok": True, "id": profile.id})
        except (TypeError, ValueError) as exc:
            return _error(str(exc))



async def async_setup_http(hass) -> None:
    hass.http.register_view(PCRemoteView)
    hass.http.register_view(PairCallbackView)
