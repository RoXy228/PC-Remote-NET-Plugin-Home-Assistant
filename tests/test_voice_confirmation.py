"""Голосовое подтверждение команд PC Remote."""

from __future__ import annotations

import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
import yaml

from custom_components.pc_remote.models import Profile
from custom_components.pc_remote.voice import (
    VoiceConfigurationError,
    VoiceController,
    _confirmation_phrase,
    _decline_phrase,
)


class _Store:
    def __init__(self, profiles: list[Profile], voice_settings: dict) -> None:
        self.profiles = {profile.id: profile for profile in profiles}
        self.voice_settings = voice_settings

    def get(self, profile_id: str | None) -> Profile:
        selected = profile_id or next(iter(self.profiles))
        return self.profiles[selected]

    def get_voice_settings(self) -> dict:
        return self.voice_settings


class _Manager:
    def __init__(self) -> None:
        self.executed: list[tuple[str, str]] = []

    async def execute(self, profile_id: str, command: str) -> dict:
        self.executed.append((profile_id, command))
        return {"Ok": True}


def _controller(profiles: list[Profile]) -> tuple[VoiceController, _Manager]:
    settings = {
        "profiles": [
            {"id": profile.id, "alias": profile.id, "enabled": True}
            for profile in profiles
        ]
    }
    manager = _Manager()
    controller = VoiceController.__new__(VoiceController)
    controller.hass = SimpleNamespace(
        config_entries=SimpleNamespace(
            async_entries=lambda _domain: [
                SimpleNamespace(unique_id="account-1", disabled_by=None, title="Аккаунт")
            ]
        )
    )
    controller.store = _Store(profiles, settings)
    controller.manager = manager
    controller._pending = {}
    controller._pending_lock = asyncio.Lock()
    controller._alias_for_profile = lambda profile: profile.id
    controller._async_say = AsyncMock()
    return controller, manager


def test_confirmation_and_cancel_phrases_are_bound_to_profile() -> None:
    profiles = [
        Profile(id="main", display_name="Основной компьютер"),
        Profile(id="vm", display_name="Виртуалка"),
    ]
    controller, manager = _controller(profiles)

    async def exercise() -> None:
        result = await controller.async_command(
            "main", "SHUTDOWN:15", "media_player.living_room", "account-1"
        )
        assert result["pending"] is True
        assert not manager.executed
        prompt = controller._async_say.await_args.args[1]
        assert "выключение компьютера «Основной компьютер» через 15 минут" in prompt
        assert f"«{_confirmation_phrase('main')}»" in prompt
        assert f"«{_decline_phrase('main')}»" in prompt
        assert "15 секунд" in prompt

        mismatch = await controller.async_confirm(
            "vm", "media_player.living_room", "account-1"
        )
        assert mismatch["confirmed"] is False
        assert not manager.executed

        cancelled = await controller.async_cancel(
            "main", "media_player.living_room", "account-1"
        )
        assert cancelled["cancelled"] is True
        assert not manager.executed

        await controller.async_command(
            "main", "REBOOT", "media_player.living_room", "account-1"
        )
        wrong_station = await controller.async_confirm(
            "main", "media_player.kitchen", "account-1"
        )
        assert wrong_station["confirmed"] is False
        assert not manager.executed

        confirmed = await controller.async_confirm(
            "main", "media_player.living_room", "account-1"
        )
        assert confirmed["confirmed"] is True
        assert manager.executed == [("main", "REBOOT")]

    asyncio.run(exercise())


def test_expired_confirmation_cannot_execute() -> None:
    controller, manager = _controller([Profile(id="main")])

    async def exercise() -> None:
        await controller.async_command(
            "main", "SHUTDOWN", "media_player.living_room", "account-1"
        )
        next(iter(controller._pending.values())).expires_at = 0
        result = await controller.async_confirm(
            "main", "media_player.living_room", "account-1"
        )
        assert result["confirmed"] is False
        assert not manager.executed

    asyncio.run(exercise())


def test_generated_confirmation_intents_include_profile_id_and_skip_disabled_vm() -> None:
    profiles = [
        Profile(id="main", display_name="Основной компьютер"),
        Profile(id="vm", display_name="Виртуалка"),
    ]
    settings = {
        "accounts": ["account-1"],
        "profiles": [
            {
                "id": "main",
                "alias": "основной компьютер",
                "enabled": True,
                "confirmation_phrases": ["да подтверждаю", "точно выключай"],
                "decline_phrases": ["нет отмена", "оставь включённым"],
            },
            {"id": "vm", "alias": "виртуалка", "enabled": False},
        ],
    }
    hass = SimpleNamespace(
        config_entries=SimpleNamespace(
            async_entries=lambda _domain: [
                SimpleNamespace(unique_id="account-1", disabled_by=None, title="Аккаунт")
            ]
        )
    )
    controller = VoiceController(hass, _Store(profiles, settings), _Manager())
    package = yaml.safe_load(controller._managed_yaml(controller._settings_from_raw()))
    intents = package["yandex_station_intents"]["intents"]

    for phrase, service, extras in (
        ("да подтверждаю", "pc_remote.voice_confirm", ["точно выключай"]),
        ("нет отмена", "pc_remote.voice_cancel", ["оставь включённым"]),
    ):
        intent = intents[phrase]
        action = intent["action"]
        assert action["action"] == service
        assert action["data"]["pc_id"] == "main"
        assert action["data"]["source_entity_id"] == "{{ entity_id | default('') }}"
        assert action["data"]["source_account"] == "{{ account | default('') }}"
        assert intent["extra_phrases"] == extras

    assert all("виртуалка" not in phrase for phrase in intents)
    assert all(
        config["action"]["data"].get("command") != "STATUS"
        for config in intents.values()
        if config.get("action", {}).get("action") == "pc_remote.voice_command"
    )


def test_confirmation_prompt_uses_saved_phrases_and_legacy_profiles_keep_defaults() -> None:
    profile = Profile(id="main", display_name="Основной компьютер")
    controller, _manager = _controller([profile])
    saved_profile = controller.store.voice_settings["profiles"][0]
    saved_profile["confirmation_phrases"] = ["я согласен", "да подтверждаю"]
    saved_profile["decline_phrases"] = ["передумал"]

    async def exercise() -> None:
        result = await controller.async_command(
            "main", "SHUTDOWN", "media_player.living_room", "account-1"
        )
        assert result["pending"] is True
        prompt = controller._async_say.await_args.args[1]
        assert "«я согласен»" in prompt
        assert "«да подтверждаю»" in prompt
        assert "«передумал»" in prompt

    asyncio.run(exercise())

    controller.store.voice_settings["profiles"][0].pop("confirmation_phrases")
    controller.store.voice_settings["profiles"][0].pop("decline_phrases")
    normalized = controller._settings_from_raw()
    assert normalized["profiles"][0]["confirmation_phrases"] == [
        _confirmation_phrase("main")
    ]
    assert normalized["profiles"][0]["decline_phrases"] == [_decline_phrase("main")]


def test_confirmation_phrases_cannot_be_empty_for_enabled_destructive_commands() -> None:
    controller, _manager = _controller([Profile(id="main")])
    saved_profile = controller.store.voice_settings["profiles"][0]
    saved_profile["confirmation_phrases"] = []

    with pytest.raises(VoiceConfigurationError, match="хотя бы одну фразу"):
        controller._settings_from_raw()


def test_unowned_yaml_package_is_left_untouched() -> None:
    with TemporaryDirectory() as directory:
        content = "other_integration:\n  keep: true\n"
        path = Path(directory) / "packages" / "pc_remote_voice.yaml"
        path.parent.mkdir()
        path.write_text(content, encoding="utf-8")
        controller = VoiceController(
            SimpleNamespace(config=SimpleNamespace(config_dir=directory)),
            _Store([Profile(id="main")], {}),
            _Manager(),
        )

        with pytest.raises(VoiceConfigurationError):
            controller._validate_package_replace_target_sync()

        assert path.read_text(encoding="utf-8") == content
