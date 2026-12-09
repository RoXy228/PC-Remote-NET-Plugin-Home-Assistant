/**
 * PC Remote panel. hass.callApi receives a path relative to /api.
 */
class PcRemotePanel extends HTMLElement {
  constructor() {
    super();
    this._root = this.attachShadow({ mode: "open" });
    this._hass = undefined;
    this._mounted = false;
    this._profiles = [];
    this._pairingTimer = undefined;
    this._pairingInitialIds = new Set();
    this._pairingTargetId = undefined;
    this._pairingTargetMarker = undefined;
    this._pairingExpiresAt = 0;
    this._voice = undefined;
    this._voiceMode = "managed";
    this._onClick = this._onClick.bind(this);
    this._onImportChange = this._onImportChange.bind(this);
  }

  set hass(hass) {
    this._hass = hass;
    if (this.isConnected) {
      this._mount();
      if (!this._profiles.length) {
        void this._loadProfiles();
      }
    }
  }

  get hass() {
    return this._hass;
  }

  connectedCallback() {
    const wasMounted = this._mounted;
    this._mount();
    if (wasMounted && this._hass) {
      void this._loadProfiles();
    }
  }

  disconnectedCallback() {
    this._stopPairingPoll();
  }

  _mount() {
    if (this._mounted) {
      return;
    }

    this._mounted = true;
    this._root.innerHTML =
      '<style>' +
      ':host{display:block;color:var(--primary-text-color);font-family:var(--primary-font-family,Roboto,Noto,sans-serif)}' +
      '*,*:before,*:after{box-sizing:border-box}' +
      'main{max-width:1320px;margin:0 auto;padding:28px}' +
      'h1,h2,h3,h4,p{margin-top:0}h1{margin-bottom:8px;font-size:28px;font-weight:500;line-height:1.2}h2{margin:0;font-size:20px;font-weight:500}h3{margin-bottom:8px;font-size:16px;font-weight:500}h4{margin:0;font-size:14px;font-weight:500}' +
      '.muted{color:var(--secondary-text-color);line-height:1.5}.intro{max-width:820px;margin-bottom:20px;line-height:1.55}' +
      '.toolbar,.button-row,.timer-row,.profile-header,.fields-grid{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.toolbar{margin-bottom:16px}.toolbar .spacer{flex:1 1 8px}' +
      'button{min-height:40px;border:1px solid var(--divider-color);border-radius:8px;padding:0 16px;color:var(--primary-text-color);background:var(--secondary-background-color);font:inherit;cursor:pointer;transition:background-color 140ms ease,border-color 140ms ease}button:hover:not(:disabled){background:var(--divider-color)}button:disabled{cursor:not-allowed;opacity:.55}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,summary:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}button.primary{border-color:var(--primary-color);color:var(--text-primary-color,#fff);background:var(--primary-color)}button.primary:hover:not(:disabled){filter:brightness(1.06)}button.danger{border-color:var(--error-color);color:var(--text-primary-color,#fff);background:var(--error-color)}button.warning{border-color:var(--warning-color,#f4a000);color:var(--text-primary-color,#fff);background:var(--warning-color,#f4a000)}' +
      '.notice{display:flex;align-items:flex-start;gap:12px;margin:0 0 16px;padding:14px 16px;border:1px solid var(--divider-color);border-left:4px solid var(--primary-color);border-radius:10px;background:var(--card-background-color,var(--primary-background-color));line-height:1.5}.notice[data-level="success"]{border-left-color:var(--success-color,#43a047)}.notice[data-level="error"]{border-left-color:var(--error-color)}.notice[data-level="warning"]{border-left-color:var(--warning-color,#f4a000)}.notice .pairing-link{display:inline-flex;align-items:center;min-height:36px;padding:0 14px;border-radius:8px;color:var(--text-primary-color,#fff);background:var(--primary-color);font-weight:500;text-decoration:none;white-space:nowrap}.notice[hidden],.voice-panel[hidden],.voice-accounts[hidden]{display:none}' +
      '.windows-note{margin-bottom:16px;padding:16px;border:1px solid var(--divider-color);border-radius:10px;background:var(--card-background-color,var(--primary-background-color));line-height:1.5}.profiles{display:grid;gap:16px}.profile-card,.empty-state,.voice-panel{border:1px solid var(--divider-color);border-radius:14px;background:var(--card-background-color,var(--primary-background-color))}.profile-card{overflow:hidden}.profile-content{padding:20px}.profile-header{justify-content:space-between;gap:16px;margin-bottom:12px}.badges{display:flex;flex-wrap:wrap;gap:8px}.badge{display:inline-flex;align-items:center;gap:8px;border-radius:8px;padding:6px 10px;background:var(--secondary-background-color);color:var(--secondary-text-color);font-size:12px;white-space:nowrap}.badge.primary{color:var(--text-primary-color,#fff);background:var(--primary-color)}.badge.ok{color:var(--primary-text-color);background:var(--secondary-background-color)}.badge.error{color:var(--error-color);background:var(--secondary-background-color)}.badge.ok:before,.badge.error:before,.badge.connection:before{width:8px;height:8px;border-radius:50%;background:var(--success-color,#43a047);content:""}.badge.error:before{background:var(--error-color)}.badge.connection:before{background:var(--secondary-text-color)}.profile-status{margin:0 0 12px;color:var(--secondary-text-color);font-size:14px;line-height:1.5}' +
      'details{margin:16px 0;border-top:1px solid var(--divider-color);border-bottom:1px solid var(--divider-color)}summary{padding:14px 0;cursor:pointer;font-weight:500}.fields-grid{align-items:stretch;padding:0 0 16px}label.field{display:grid;flex:1 1 220px;gap:8px;color:var(--secondary-text-color);font-size:13px}label.field.checkbox-field{display:flex;align-items:center;gap:10px;padding-top:22px}input,select,textarea{width:100%;min-height:40px;padding:8px 12px;border:1px solid var(--divider-color);border-radius:8px;color:var(--primary-text-color);background:var(--primary-background-color);font:inherit}input[type="checkbox"],input[type="radio"]{width:auto;min-height:auto;accent-color:var(--primary-color)}input[readonly]{opacity:.75}.command-section{display:grid;gap:12px;margin-top:20px}.command-section+.command-section{padding-top:20px;border-top:1px solid var(--divider-color)}.command-section h3{margin:0}.timer-row select{width:auto;min-width:112px}.empty-state{padding:32px;text-align:left}.empty-state h2{margin-bottom:8px}.voice-panel{margin-top:16px;overflow:hidden}.voice-panel pre,.voice-panel textarea{overflow:auto;max-height:420px;margin:12px 0;padding:12px;border:1px solid var(--divider-color);border-radius:8px;background:var(--code-editor-background-color,var(--secondary-background-color));color:var(--primary-text-color);white-space:pre-wrap}.voice-panel textarea{display:block;min-height:280px;resize:vertical;white-space:pre;font-family:var(--code-font-family,monospace)}.voice-panel>.profile-content{padding:24px}.voice-heading{margin-bottom:20px}.voice-heading p{max-width:780px;margin:8px 0 0}.voice-status{display:flex;align-items:center;gap:10px;margin:0 0 20px;padding:12px 16px;border:1px solid var(--divider-color);border-radius:10px;background:var(--secondary-background-color)}.voice-status-dot{width:10px;height:10px;flex:0 0 10px;border-radius:50%;background:var(--warning-color,#f4a000)}.voice-status-dot.ready{background:var(--success-color,#43a047)}.voice-step{display:grid;grid-template-columns:36px minmax(0,1fr);gap:16px;padding:20px 0;border-top:1px solid var(--divider-color)}.step-index{display:grid;width:32px;height:32px;place-items:center;border:1px solid var(--primary-color);border-radius:50%;color:var(--primary-color);font-size:14px;font-variant-numeric:tabular-nums}.step-body>p{margin:0 0 16px}.voice-accounts,.voice-profile{margin:12px 0 0;padding:16px;border:1px solid var(--divider-color);border-radius:10px;background:var(--primary-background-color)}.voice-accounts h4{margin-bottom:6px}.voice-account-list{display:flex;flex-wrap:wrap;gap:8px}.voice-account-list label{display:flex;align-items:center;gap:10px;min-height:40px;padding:8px 12px;border:1px solid var(--divider-color);border-radius:8px;background:var(--secondary-background-color);cursor:pointer}.voice-account-list label:has(input:checked){border-color:var(--primary-color)}.voice-profile-heading{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}.voice-profile-heading h4{font-size:16px}.voice-profile-heading p{margin:4px 0 0}.voice-profile .fields-grid{padding:12px 0 4px}.voice-profile label.field{flex:1 1 240px}.voice-profile .checkbox-field{padding:0!important}.voice-actions{display:grid;gap:20px;margin-top:16px}.voice-action-group{display:grid;gap:10px}.voice-action-group>p{margin:0 0 2px}.voice-action-list{display:grid;gap:8px}.voice-action{display:grid;grid-template-columns:minmax(190px,.72fr) minmax(260px,1.28fr);gap:12px;align-items:start;padding:12px;border:1px solid var(--divider-color);border-radius:10px;background:var(--secondary-background-color)}.voice-action.confirmation{border-left:3px solid var(--warning-color,#f4a000)}.voice-action label{display:flex;gap:10px;align-items:center;min-height:40px;color:var(--primary-text-color);font-size:14px}.voice-action textarea{min-height:64px;margin:0}.voice-action-help{grid-column:2;color:var(--secondary-text-color);font-size:12px;line-height:1.4}.voice-advanced{margin:16px 0 0;border-bottom:0}.voice-advanced>summary{padding:16px 0}.voice-advanced .button-row{margin:12px 0}.voice-apply{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;margin:16px 0 0;padding:20px 0 0;border-top:1px solid var(--divider-color)}.voice-apply p{margin:0}.voice-apply button{min-height:44px}.setup-card{margin:12px 0;padding:16px;border:1px solid var(--warning-color,#f4a000);border-left-width:4px;border-radius:10px;background:var(--secondary-background-color)}.visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;clip-path:inset(50%)}' +
      '.voice-confirmation-settings{display:grid;gap:10px;margin-top:4px;padding:16px;border:1px solid var(--divider-color);border-radius:10px;background:var(--primary-background-color)}.voice-confirmation-settings h4,.voice-confirmation-settings>p{margin:0}' +
      '.step-body,.voice-profile,.voice-actions,.voice-action-group,.voice-action-list{min-width:0}.voice-action{grid-template-columns:minmax(160px,.72fr) minmax(0,1.28fr)}.voice-action textarea{min-width:0;white-space:pre-wrap;overflow-wrap:anywhere}' +
      '@media(max-width:720px){main{padding:16px}.toolbar .spacer{display:none}.toolbar>button{flex:1 1 144px}.profile-header{align-items:flex-start;flex-direction:column}.voice-panel>.profile-content{padding:16px}.voice-step{grid-template-columns:28px minmax(0,1fr);gap:12px;padding:16px 0}.step-index{width:28px;height:28px}.voice-action{grid-template-columns:1fr;gap:8px}.voice-action-help{grid-column:1}button{flex:1 1 auto}.voice-apply{align-items:stretch;flex-direction:column}.voice-apply button{width:100%}}' +
      '.utility-menu{flex:0 1 auto;margin:0;border:0}.utility-menu>summary{min-height:40px;padding:9px 14px;border:1px solid var(--divider-color);border-radius:8px;list-style:none;white-space:nowrap}.utility-menu>summary::-webkit-details-marker{display:none}.utility-menu[open]{flex-basis:100%;padding:12px;border:1px solid var(--divider-color);border-radius:10px;background:var(--card-background-color,var(--primary-background-color))}.utility-menu[open]>summary{display:inline-flex;align-items:center;min-height:auto;padding:0;border:0}.utility-menu>p{margin:10px 0}.danger-zone{margin-top:20px;border:1px solid var(--divider-color);border-radius:10px;padding:0 12px 12px}.danger-zone>summary{padding:12px 0;color:var(--error-color);list-style:none}.danger-zone>summary::-webkit-details-marker{display:none}.danger-zone>p{margin:0 0 12px}.danger-zone>button{border-color:var(--error-color)}' +
      '</style>' +
      '<main>' +
      '<h1>PC Remote</h1>' +
      '<p class="intro muted">Сначала интеграция добавляется в «Настройки → Устройства и службы». Сам компьютер привязывается здесь, в этой панели.</p>' +
      '<div class="toolbar">' +
      '<button type="button" data-action="refresh">Обновить</button>' +
      '<button id="pair-button" class="primary" type="button" data-action="pair">Связать с этим ПК</button>' +
      '<button type="button" data-action="show-voice">Настроить Алису</button>' +
      '<span class="spacer"></span>' +
      '<details class="utility-menu"><summary>Импорт и экспорт</summary><p class="muted">Экспорт с ключами содержит секреты доступа. Храните этот файл в безопасном месте.</p><div class="button-row"><button type="button" data-action="export">Экспорт без ключей</button><button type="button" data-action="export-secrets">Экспорт с ключами</button><button type="button" data-action="pick-import">Импорт профилей</button></div></details>' +
      '<input id="import-file" class="visually-hidden" type="file" accept="application/json,.json">' +
      '</div>' +
      '<div id="windows-note" class="windows-note" hidden></div>' +
      '<div id="notice" class="notice" role="status" aria-live="polite" hidden></div>' +
      '<section id="profiles" class="profiles" aria-live="polite"></section>' +
      '<section id="voice-panel" class="voice-panel profile-card" hidden>' +
      '<div class="profile-content">' +
      '<div class="profile-header voice-heading"><div><h2>Настройка Алисы</h2><p class="muted">Выберите аккаунт, настройте команды и примените их. Сценарии других интеграций останутся без изменений.</p></div><button type="button" data-action="hide-voice">Закрыть</button></div>' +
      '<div id="voice-setup" class="setup-card" hidden><strong>Нужна однократная подготовка Home Assistant.</strong><p id="voice-setup-text" class="muted"></p><button type="button" data-action="voice-setup" class="warning">Подготовить голосовую конфигурацию</button></div>' +
      '<div class="voice-status" role="status" aria-live="polite"><span id="voice-status-dot" class="voice-status-dot"></span><span id="voice-status"></span></div>' +
      '<section class="voice-step"><span class="step-index" aria-hidden="true">1</span><div class="step-body"><h3>Аккаунт Яндекса</h3><p class="muted">Отметьте аккаунт, через который Алиса должна принимать команды.</p><section id="voice-accounts" class="voice-accounts" hidden><h4>Доступные аккаунты</h4><div id="voice-account-list" class="voice-account-list"></div></section></div></section>' +
      '<section class="voice-step"><span class="step-index" aria-hidden="true">2</span><div class="step-body"><h3>Компьютер и команды</h3><p class="muted">Оставьте готовые фразы или замените их своими. Одна команда может иметь до четырёх фраз, по одной на строку.</p><div id="voice-managed"><div id="voice-profiles"></div></div><div id="voice-manual" hidden><label class="field">Сценарии только для PC Remote<textarea id="voice-manual-yaml" spellcheck="false" aria-label="Ручные сценарии PC Remote"></textarea></label><p class="muted">Укажите раздел yandex_station_intents. Этот файл относится только к PC Remote: не добавляйте сюда настройки других интеграций.</p></div></div></section>' +
      '<section class="voice-step"><span class="step-index" aria-hidden="true">3</span><div class="step-body"><h3>Сохранение</h3><p class="muted">Изменения попадут в сценарии PC Remote и будут отправлены Яндексу на синхронизацию.</p><div class="voice-apply"><p class="muted">Для выключения и перезагрузки Алиса попросит отдельную голосовую фразу.</p><button type="button" data-action="voice-apply" class="primary">Сохранить и применить сценарии</button></div></div></section>' +
      '<details class="voice-advanced" data-voice-advanced><summary>Дополнительные настройки</summary>' +
      '<div class="button-row" role="radiogroup" aria-label="Способ редактирования команд">' +
      '<label class="field checkbox-field"><input type="radio" name="voice-mode" value="managed" checked> Обычная настройка</label>' +
      '<label class="field checkbox-field"><input type="radio" name="voice-mode" value="manual"> Ручное редактирование сценариев</label>' +
      '</div>' +
      '<p class="muted">Ручной режим предназначен для пользователей, которые хотят самостоятельно менять структуру своих сценариев.</p>' +
      '<div class="button-row">' +
      '<button type="button" data-action="voice-preview">Посмотреть результат</button>' +
      '<button type="button" data-action="voice-copy">Скопировать сценарии</button>' +
      '<button type="button" data-action="voice-save">Сохранить без применения</button>' +
      '</div>' +
      '</details>' +
      '<pre id="voice-preview-output" hidden></pre>' +
      '</div>' +
      '</section>' +
      '</main>';

    this._root.addEventListener("click", this._onClick);
    this._root.addEventListener("change", (event) => {
      const input = event.target;
      if (input instanceof HTMLInputElement && input.name === "voice-mode") {
        // Preserve an unsaved draft when the user switches between the
        // graphical editor and the raw YAML editor.
        if (this._voice) {
          const draft = this._voicePayload();
          if (draft.mode === "manual") {
            this._voice.manual_yaml = draft.yaml;
          } else {
            this._voice.profiles = draft.profiles;
          }
          this._voice.accounts = draft.accounts;
        }
        this._voiceMode = input.value === "manual" ? "manual" : "managed";
        this._root.querySelector("[data-voice-advanced]").open = true;
        this._renderVoice();
      } else if (input instanceof HTMLInputElement && input.hasAttribute("data-voice-account")) {
        const accounts = this._root.querySelectorAll("[data-voice-account]");
        const selected = Array.from(accounts).filter((item) => item.checked).length;
        const ready = this._voice?.setup?.ready !== false;
        const status = this._root.querySelector("#voice-status");
        const dot = this._root.querySelector("#voice-status-dot");
        const button = this._root.querySelector('[data-action="voice-apply"]');
        if (selected) {
          status.textContent = selected === 1
            ? "Аккаунт выбран. Можно настроить команды."
            : "Выбрано аккаунтов: " + selected + ". Команды будут доступны в каждом из них.";
        } else {
          status.textContent = "Выберите хотя бы один аккаунт, чтобы продолжить.";
        }
        dot.classList.toggle("ready", ready && selected > 0);
        button.disabled = !ready || selected === 0 || !this._voice?.profiles?.length;
      }
    });
    this._root.querySelector("#import-file").addEventListener("change", this._onImportChange);

    if (!this._isWindows()) {
      const pairButton = this._root.querySelector("#pair-button");
      const note = this._root.querySelector("#windows-note");
      pairButton.disabled = true;
      note.hidden = false;
      note.textContent = "Привязку можно начать только в браузере на Windows-компьютере с установленным PC Remote.NET. Откройте эту панель на нужном компьютере.";
    }

    if (this._hass) {
      void this._loadProfiles();
    }
  }

  _isWindows() {
    // ``navigator.userAgentData`` is unavailable on an HTTP Home Assistant
    // instance in some browsers.  Those browsers commonly report ``Win32``
    // through navigator.platform, rather than the word "Windows".  Check all
    // available browser hints instead of letting the first incomplete hint
    // make a real Windows PC look unsupported.
    const platform = [
      navigator.userAgentData?.platform,
      navigator.platform,
      navigator.userAgent,
    ]
      .filter(Boolean)
      .join(" ");
    return /\b(?:windows|win32|win64)\b/i.test(platform);
  }

  async _api(method, path, body) {
    if (!this._hass) {
      throw new Error("Home Assistant ещё не подключён к панели.");
    }

    const relativePath = String(path).replace(/^\/?(?:api\/)?/, "");
    try {
      return await this._hass.callApi(method, relativePath, body);
    } catch (error) {
      throw new Error(this._apiErrorMessage(error));
    }
  }

  _apiErrorMessage(error) {
    if (!error) {
      return "Неизвестная ошибка.";
    }
    if (error.body && typeof error.body === "object") {
      if (error.body.error) {
        return String(error.body.error);
      }
      if (error.body.message) {
        return String(error.body.message);
      }
    }
    if (typeof error.body === "string" && error.body.trim()) {
      return error.body;
    }
    if (error.message) {
      return String(error.message);
    }
    if (error.error) {
      return String(error.error);
    }
    return "Не удалось выполнить запрос к Home Assistant.";
  }

  async _onClick(event) {
    const source = event.target;
    const button = source instanceof Element ? source.closest("button[data-action]") : undefined;
    if (!button || button.disabled) {
      return;
    }

    try {
      await this._withButtonDisabled(button, async () => {
        switch (button.dataset.action) {
          case "refresh":
            await this._loadProfiles(true);
            break;
          case "pair":
            await this._startPairing();
            break;
          case "repair-profile":
            await this._repairProfile(button);
            break;
          case "show-voice":
            await this._showVoice();
            break;
          case "hide-voice":
            this._root.querySelector("#voice-panel").hidden = true;
            break;
          case "voice-setup":
            await this._setupVoice();
            break;
          case "voice-preview":
            await this._previewVoice();
            break;
          case "voice-copy":
            await this._copyVoiceYaml();
            break;
          case "voice-save":
            await this._saveVoice(false);
            break;
          case "voice-apply":
            await this._saveVoice(true);
            break;
          case "export":
            await this._exportProfiles(false);
            break;
          case "export-secrets":
            await this._exportProfiles(true);
            break;
          case "pick-import":
            this._root.querySelector("#import-file").click();
            break;
          case "save-profile":
            await this._saveProfile(button);
            break;
          case "set-default":
            await this._setDefault(button);
            break;
          case "delete-profile":
            await this._deleteProfile(button);
            break;
          case "wake":
            await this._wake(button);
            break;
          case "command":
            await this._executeCommand(button, button.dataset.command);
            break;
          case "timer-shutdown":
            await this._executeTimer(button, "SHUTDOWN");
            break;
          case "timer-reboot":
            await this._executeTimer(button, "REBOOT");
            break;
          default:
            throw new Error("Неизвестное действие панели.");
        }
      });
    } catch (error) {
      this._setNotice(error.message || String(error), "error");
    }
  }

  async _withButtonDisabled(button, callback) {
    button.disabled = true;
    try {
      await callback();
    } finally {
      button.disabled = false;
    }
  }

  _setNotice(message, level) {
    const notice = this._root.querySelector("#notice");
    notice.textContent = message;
    notice.dataset.level = level || "info";
    notice.hidden = false;
  }

  _clearNotice() {
    const notice = this._root.querySelector("#notice");
    notice.hidden = true;
    notice.textContent = "";
    delete notice.dataset.level;
  }

  _showPairingNotice(message, pairingUri) {
    const notice = this._root.querySelector("#notice");
    notice.replaceChildren();

    const content = document.createElement("div");
    const text = document.createElement("span");
    text.textContent = message + " Если PC Remote.NET не открылся автоматически, нажмите кнопку справа.";
    content.append(text);
    const link = document.createElement("a");
    link.className = "pairing-link";
    link.href = pairingUri;
    link.textContent = "Открыть PC Remote";
    link.setAttribute("aria-label", "Открыть PC Remote.NET для подтверждения привязки");
    notice.append(content, link);
    notice.dataset.level = "info";
    notice.hidden = false;
  }

  async _loadProfiles(announce) {
    try {
      const response = await this._api("GET", "pc_remote/profiles");
      this._profiles = this._extractProfiles(response);
      this._renderProfiles();
      if (announce) {
        this._setNotice("Список компьютеров обновлён.", "success");
      }
    } catch (error) {
      this._setNotice(error.message || String(error), "error");
    }
  }

  _renderProfiles() {
    const container = this._root.querySelector("#profiles");
    container.replaceChildren();

    if (!this._profiles.length) {
      const empty = document.createElement("section");
      empty.className = "empty-state";
      const title = document.createElement("h2");
      title.textContent = "Компьютеры пока не привязаны";
      const text = document.createElement("p");
      text.className = "muted";
      text.textContent = "Откройте эту страницу в браузере на нужном Windows-компьютере и нажмите «Связать с этим ПК».";
      empty.append(title, text);
      container.append(empty);
      return;
    }

    for (const profile of this._profiles) {
      container.append(this._createProfileCard(profile));
    }
  }

  _extractProfiles(response) {
    if (Array.isArray(response)) {
      return response;
    }
    if (response && Array.isArray(response.profiles)) {
      return response.profiles;
    }
    throw new Error("Home Assistant вернул некорректный список компьютеров.");
  }

  _createProfileCard(profile) {
    const card = document.createElement("article");
    card.className = "profile-card";
    card.dataset.profileId = String(profile.id);

    const content = document.createElement("div");
    content.className = "profile-content";
    card.append(content);

    const header = document.createElement("div");
    header.className = "profile-header";
    const titleWrap = document.createElement("div");
    const title = document.createElement("h2");
    title.textContent = profile.display_name || "Компьютер";
    titleWrap.append(title);

    const badges = document.createElement("div");
    badges.className = "badges";
    if (profile.is_default) {
      badges.append(this._badge("Основной", "primary"));
    }
    if (profile.last_error) {
      badges.append(this._badge("Ошибка связи", "error"));
    } else if (profile.available) {
      badges.append(this._badge("Связь подтверждена", "ok"));
    } else {
      badges.append(this._badge("Связь не проверена", ""));
    }
    header.append(titleWrap, badges);
    content.append(header);

    const status = document.createElement("p");
    status.className = "profile-status";
    const actionLabels = {
      STATUS: "Проверка связи",
      WAKE: "Включение",
      LOCK: "Блокировка",
      SCREEN_OFF: "Выключение экрана",
      SHUTDOWN: "Выключение",
      REBOOT: "Перезагрузка",
      CANCEL: "Отмена таймера",
    };
    const lastAction = profile.last_action
      ? "Последнее действие: " + (actionLabels[profile.last_action] || profile.last_action) + "."
      : "Пока ещё не отправляли команды.";
    const lastError = profile.last_error ? " Последняя ошибка: " + profile.last_error : "";
    status.textContent = lastAction + lastError;
    content.append(status);

    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Имя и сетевые параметры";
    const fields = document.createElement("div");
    fields.className = "fields-grid";
    fields.append(
      this._textField("Название", "display_name", profile.display_name || "Компьютер", "", false),
      this._textField("Локальный IP-адрес", "local_ip", profile.local_ip || "", "например, 192.168.1.20", false),
      this._textField("Внешний IP-адрес", "external_ip", profile.external_ip || "", "", false),
      this._numberField("Порт PC Remote", "port", profile.port || 5055),
      this._textField("MAC-адрес", "mac", profile.mac || "", "AA:BB:CC:DD:EE:FF", false),
      this._textField("Broadcast-адрес", "broadcast_address", profile.broadcast_address || "255.255.255.255", "", false),
      this._numberField("Порт Wake-on-LAN", "wol_port", profile.wol_port || 9),
      this._checkboxField("Использовать Wake-on-LAN", "wol_enabled", Boolean(profile.wol_enabled))
    );
    if (profile.tls_fingerprint) {
      fields.append(this._textField("TLS fingerprint", "tls_fingerprint", profile.tls_fingerprint, "", true));
    }
    details.append(summary, fields);
    content.append(details);

    content.append(
      this._buttonRow(
        this._button("Сохранить параметры", "save-profile", "", "primary", false),
        this._button(profile.is_default ? "Основной компьютер" : "Сделать основным", "set-default", "", "", Boolean(profile.is_default)),
        this._button("Привязать заново", "repair-profile", "", "", !this._isWindows())
      )
    );

    const control = this._section("Управление");
    control.append(
      this._buttonRow(
        this._button("Проверить связь", "command", "STATUS", "", false),
        this._button("Включить (WOL)", "wake", "", "", !profile.wol_enabled || !profile.mac),
        this._button("Заблокировать", "command", "LOCK", "", false),
        this._button("Выключить экран", "command", "SCREEN_OFF", "", false)
      )
    );
    content.append(control);

    const power = this._section("Выключение и перезагрузка");
    const powerNote = document.createElement("p");
    powerNote.className = "muted";
    powerNote.textContent = "Немедленные действия требуют подтверждения. Для отложенных действий доступны фиксированные интервалы.";
    power.append(
      powerNote,
      this._buttonRow(
        this._button("Выключить сейчас", "command", "SHUTDOWN", "danger", false),
        this._button("Перезагрузить сейчас", "command", "REBOOT", "danger", false),
        this._button("Отменить таймер", "command", "CANCEL", "warning", false)
      )
    );

    const timerRow = document.createElement("div");
    timerRow.className = "timer-row";
    const timerSelect = document.createElement("select");
    timerSelect.dataset.field = "timer_minutes";
    timerSelect.setAttribute("aria-label", "Интервал таймера");
    for (const minutes of [15, 30, 60, 90, 120]) {
      const option = document.createElement("option");
      option.value = String(minutes);
      option.textContent = String(minutes) + " мин.";
      timerSelect.append(option);
    }
    timerRow.append(
      timerSelect,
      this._button("Выключить по таймеру", "timer-shutdown", "", "", false),
      this._button("Перезагрузить по таймеру", "timer-reboot", "", "", false)
    );
    power.append(timerRow);
    content.append(power);

    const deleteSection = document.createElement("details");
    deleteSection.className = "danger-zone";
    const deleteTitle = document.createElement("summary");
    deleteTitle.textContent = "Удалить компьютер";
    const deleteNote = document.createElement("p");
    deleteNote.className = "muted";
    deleteNote.textContent = "Профиль и его настройки будут удалены из Home Assistant. Для повторного подключения потребуется подтверждение на компьютере.";
    deleteSection.append(deleteTitle, deleteNote, this._button("Удалить профиль", "delete-profile", "", "danger", false));
    content.append(deleteSection);

    return card;
  }

  _section(titleText) {
    const section = document.createElement("section");
    section.className = "command-section";
    const title = document.createElement("h3");
    title.textContent = titleText;
    section.append(title);
    return section;
  }

  _badge(text, style) {
    const element = document.createElement("span");
    element.className = "badge" + (style ? " " + style : "");
    element.textContent = text;
    return element;
  }

  _textField(labelText, field, value, placeholder, readOnly) {
    const label = document.createElement("label");
    label.className = "field";
    label.append(document.createTextNode(labelText));
    const input = document.createElement("input");
    input.type = "text";
    input.dataset.field = field;
    input.value = String(value || "");
    input.placeholder = placeholder || "";
    input.readOnly = Boolean(readOnly);
    label.append(input);
    return label;
  }

  _numberField(labelText, field, value) {
    const label = document.createElement("label");
    label.className = "field";
    label.append(document.createTextNode(labelText));
    const input = document.createElement("input");
    input.type = "number";
    input.min = "1";
    input.max = "65535";
    input.step = "1";
    input.dataset.field = field;
    input.value = String(value || "");
    label.append(input);
    return label;
  }

  _checkboxField(labelText, field, checked) {
    const label = document.createElement("label");
    label.className = "field checkbox-field";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.dataset.field = field;
    input.checked = checked;
    const text = document.createElement("span");
    text.textContent = labelText;
    label.append(input, text);
    return label;
  }

  _button(text, action, command, className, disabled) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.dataset.action = action;
    if (command) {
      button.dataset.command = command;
    }
    if (className) {
      button.classList.add(className);
    }
    button.disabled = Boolean(disabled);
    return button;
  }

  _buttonRow() {
    const row = document.createElement("div");
    row.className = "button-row";
    row.append(...arguments);
    return row;
  }

  _profileForButton(button) {
    const card = button.closest(".profile-card");
    if (!card) {
      throw new Error("Не удалось определить компьютер.");
    }
    const id = card.dataset.profileId;
    const profile = this._profiles.find((item) => String(item.id) === String(id));
    if (!profile) {
      throw new Error("Профиль компьютера больше не найден. Обновите страницу.");
    }
    return { card, id, profile };
  }

  _readProfileChanges(card) {
    const read = (field) => {
      const input = card.querySelector('[data-field="' + field + '"]');
      return input ? input.value.trim() : "";
    };
    const readPort = (field, title) => {
      const value = Number.parseInt(read(field), 10);
      if (!Number.isInteger(value) || value < 1 || value > 65535) {
        throw new Error(title + ": введите число от 1 до 65535.");
      }
      return value;
    };

    const displayName = read("display_name");
    const localIp = read("local_ip");
    const externalIp = read("external_ip");
    if (!displayName) {
      throw new Error("Укажите название компьютера.");
    }
    if (!localIp && !externalIp) {
      throw new Error("Укажите хотя бы локальный или внешний IP-адрес.");
    }

    const wolInput = card.querySelector('[data-field="wol_enabled"]');
    return {
      display_name: displayName,
      local_ip: localIp,
      external_ip: externalIp,
      port: readPort("port", "Порт PC Remote"),
      mac: read("mac"),
      broadcast_address: read("broadcast_address"),
      wol_port: readPort("wol_port", "Порт Wake-on-LAN"),
      wol_enabled: Boolean(wolInput?.checked),
    };
  }

  async _saveProfile(button) {
    const target = this._profileForButton(button);
    const changes = this._readProfileChanges(target.card);
    await this._api("POST", "pc_remote/profile/" + encodeURIComponent(target.id), changes);
    await this._loadProfiles();
    this._setNotice("Параметры компьютера сохранены.", "success");
  }

  async _setDefault(button) {
    const target = this._profileForButton(button);
    if (target.profile.is_default) {
      return;
    }
    await this._api("POST", "pc_remote/default/" + encodeURIComponent(target.id), {});
    await this._loadProfiles();
    this._setNotice("Основным выбран компьютер «" + (target.profile.display_name || "Компьютер") + "».", "success");
  }

  async _deleteProfile(button) {
    const target = this._profileForButton(button);
    const name = target.profile.display_name || "Компьютер";
    if (!window.confirm("Удалить профиль «" + name + "» из Home Assistant?")) {
      return;
    }
    const result = await this._api("DELETE", "pc_remote/profile/" + encodeURIComponent(target.id));
    await this._loadProfiles();
    const voiceRefresh = result?.voice_refresh;
    if (voiceRefresh && voiceRefresh.ok === false) {
      this._setNotice(
        "Профиль «" + name + "» удалён. " + String(voiceRefresh.message || "Обновите голосовые сценарии PC Remote."),
        "warning",
      );
    } else {
      this._setNotice("Профиль «" + name + "» удалён.", "success");
    }
  }

  async _repairProfile(button) {
    if (!this._isWindows()) {
      this._setNotice("Откройте Home Assistant в браузере на Windows-компьютере с установленным PC Remote.NET.", "warning");
      return;
    }

    const target = this._profileForButton(button);
    const name = target.profile.display_name || "Компьютер";
    if (!window.confirm("Привязать «" + name + "» заново? Профиль останется в списке, а ключи связи будут заменены.")) {
      return;
    }
    await this._startPairing(target.id);
  }

  async _wake(button) {
    const target = this._profileForButton(button);
    if (!target.profile.mac) {
      throw new Error("Для Wake-on-LAN сначала укажите MAC-адрес и сохраните параметры.");
    }
    await this._api("POST", "pc_remote/wake", { pc_id: target.id });
    await this._loadProfiles();
    this._setNotice("Отправлен Wake-on-LAN для «" + (target.profile.display_name || "Компьютер") + "».", "success");
  }

  async _executeCommand(button, command) {
    const target = this._profileForButton(button);
    if (!command) {
      throw new Error("Команда не выбрана.");
    }
    if (command === "SHUTDOWN" || command === "REBOOT") {
      const action = command === "SHUTDOWN" ? "Выключить" : "Перезагрузить";
      if (!window.confirm(action + " «" + (target.profile.display_name || "Компьютер") + "» сейчас?")) {
        return;
      }
    }
    await this._api("POST", "pc_remote/execute", { pc_id: target.id, command });
    await this._loadProfiles();
    this._setNotice("Команда " + command + " отправлена компьютеру «" + (target.profile.display_name || "Компьютер") + "».", "success");
  }

  async _executeTimer(button, action) {
    const target = this._profileForButton(button);
    const timerSelect = target.card.querySelector('[data-field="timer_minutes"]');
    const minutes = Number.parseInt(timerSelect?.value, 10);
    if (![15, 30, 60, 90, 120].includes(minutes)) {
      throw new Error("Выберите допустимый интервал таймера.");
    }

    const title = action === "SHUTDOWN" ? "выключение" : "перезагрузка";
    if (!window.confirm("Запланировать " + title + " «" + (target.profile.display_name || "Компьютер") + "» через " + minutes + " мин.?")) {
      return;
    }

    await this._api("POST", "pc_remote/execute", {
      pc_id: target.id,
      command: action + ":" + minutes,
    });
    await this._loadProfiles();
    this._setNotice(title.charAt(0).toUpperCase() + title.slice(1) + " запланирована через " + minutes + " мин.", "success");
  }

  async _startPairing(profileId) {
    if (!this._isWindows()) {
      this._setNotice("Откройте Home Assistant в браузере на Windows-компьютере с установленным PC Remote.NET.", "warning");
      return;
    }

    const targetId = profileId ? String(profileId) : undefined;
    const targetProfile = targetId
      ? this._profiles.find((profile) => String(profile.id) === targetId)
      : undefined;
    if (targetId && !targetProfile) {
      throw new Error("Профиль компьютера больше не найден. Обновите страницу.");
    }

    this._clearNotice();
    const response = await this._api(
      "POST",
      "pc_remote/challenge",
      targetId ? { pc_id: targetId } : {}
    );
    if (!response || !response.pairing_uri) {
      throw new Error("Home Assistant не вернул ссылку для привязки.");
    }

    this._pairingInitialIds = new Set(this._profiles.map((profile) => String(profile.id)));
    this._pairingTargetId = targetId;
    this._pairingTargetMarker = targetProfile ? this._profilePairingMarker(targetProfile) : undefined;
    this._pairingExpiresAt = Date.now() + Number(response.expires_in || 120) * 1000;
    this._showPairingNotice(
      targetId
        ? "Подтвердите повторную привязку в PC Remote.NET. Этот профиль будет обновлён, новый компьютер создан не будет."
        : "Подтвердите открытие PC Remote.NET, затем подтвердите разрешение в его окне. Эта страница сама обновит список после успешной привязки.",
      response.pairing_uri,
    );
    this._beginPairingPoll();
    window.location.assign(response.pairing_uri);
  }

  _profilePairingMarker(profile) {
    return JSON.stringify({
      device_id: profile.device_id || "",
      tls_fingerprint: profile.tls_fingerprint || "",
      local_ip: profile.local_ip || "",
      external_ip: profile.external_ip || "",
      port: profile.port || "",
      mac: profile.mac || "",
      broadcast_address: profile.broadcast_address || "",
      wol_port: profile.wol_port || "",
      wol_enabled: Boolean(profile.wol_enabled),
    });
  }

  _beginPairingPoll() {
    this._stopPairingPoll();

    const poll = async () => {
      if (Date.now() >= this._pairingExpiresAt) {
        this._stopPairingPoll();
        this._setNotice("Время привязки истекло. Нажмите «Связать с этим ПК», чтобы создать новую ссылку.", "warning");
        return;
      }

      try {
        const response = await this._api("GET", "pc_remote/profiles");
        const profiles = this._extractProfiles(response);

        const hasNewProfile = profiles.some((profile) => !this._pairingInitialIds.has(String(profile.id)));
        const repairedProfile = this._pairingTargetId
          ? profiles.find((profile) => String(profile.id) === this._pairingTargetId)
          : undefined;
        const hasRepairedProfile = Boolean(
          repairedProfile && this._profilePairingMarker(repairedProfile) !== this._pairingTargetMarker
        );
        this._profiles = profiles;
        this._renderProfiles();

        if (hasNewProfile || hasRepairedProfile) {
          this._stopPairingPoll();
          this._setNotice(
            hasRepairedProfile
              ? "Компьютер успешно привязан заново. Проверьте название и сетевые параметры ниже."
              : "Компьютер успешно привязан. При необходимости измените его название и сетевые параметры ниже.",
            "success"
          );
        }
      } catch {
        // A temporary API error must not cancel a still-valid one-time challenge.
      }
    };

    this._pairingTimer = window.setInterval(() => {
      void poll();
    }, 2500);
    void poll();
  }

  _stopPairingPoll() {
    if (this._pairingTimer) {
      window.clearInterval(this._pairingTimer);
      this._pairingTimer = undefined;
    }
  }

  _voiceFromResponse(response) {
    const voice = response && typeof response === "object" && response.voice
      ? response.voice
      : response;
    if (!voice || typeof voice !== "object" || !Array.isArray(voice.profiles)) {
      throw new Error("Home Assistant вернул некорректные настройки Алисы.");
    }
    return voice;
  }

  async _refreshVoice() {
    this._voice = this._voiceFromResponse(await this._api("GET", "pc_remote/voice"));
    this._voiceMode = this._voice.mode === "manual" ? "manual" : "managed";
    this._renderVoice();
  }

  async _showVoice() {
    this._root.querySelector("#voice-panel").hidden = false;
    await this._refreshVoice();
  }

  _renderVoice() {
    if (!this._voice) {
      return;
    }
    const voice = this._voice;
    const setup = voice.setup && typeof voice.setup === "object" ? voice.setup : {};
    const setupBox = this._root.querySelector("#voice-setup");
    const setupText = this._root.querySelector("#voice-setup-text");
    const ready = setup.ready !== false;
    setupBox.hidden = ready;
    setupText.textContent = setup.message || (
      "Кнопка добавит подключение Home Assistant packages, создаст резервную " +
      "копию configuration.yaml и не будет менять существующие сценарии."
    );

    const status = this._root.querySelector("#voice-status");
    const availableAccounts = Array.isArray(voice.available_accounts) ? voice.available_accounts : [];
    const selectedAccounts = Array.isArray(voice.accounts) ? voice.accounts : [];
    const statusDot = this._root.querySelector("#voice-status-dot");
    statusDot.classList.toggle("ready", ready && availableAccounts.length > 0 && selectedAccounts.length > 0);
    if (!ready) {
      status.textContent = "Сначала подготовьте Home Assistant по инструкции ниже.";
    } else if (!availableAccounts.length) {
      status.textContent = "Аккаунт Яндекса не найден. Добавьте интеграцию Yandex.Station Intents.";
    } else if (!selectedAccounts.length) {
      status.textContent = "Выберите хотя бы один аккаунт, чтобы продолжить.";
    } else {
      status.textContent = selectedAccounts.length === 1
        ? "Аккаунт выбран. Можно настроить команды."
        : "Выбрано аккаунтов: " + selectedAccounts.length + ". Команды будут доступны в каждом из них.";
    }

    this._root.querySelectorAll('input[name="voice-mode"]').forEach((input) => {
      input.checked = input.value === this._voiceMode;
    });
    this._root.querySelector("#voice-managed").hidden = this._voiceMode !== "managed";
    this._root.querySelector("#voice-manual").hidden = this._voiceMode !== "manual";
    this._root.querySelector("[data-voice-advanced]").open = this._voiceMode === "manual";

    this._renderVoiceAccounts(voice);

    const profiles = this._root.querySelector("#voice-profiles");
    profiles.replaceChildren();
    for (const profile of voice.profiles) {
      profiles.append(this._createVoiceProfile(profile));
    }
    if (!voice.profiles.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "Сначала привяжите хотя бы один компьютер в основной части панели.";
      profiles.append(empty);
    }

    const manual = this._root.querySelector("#voice-manual-yaml");
    manual.value = typeof voice.manual_yaml === "string" ? voice.manual_yaml : "";
    const preview = this._root.querySelector("#voice-preview-output");
    if (typeof voice.preview_yaml === "string" && voice.preview_yaml) {
      preview.textContent = voice.preview_yaml;
      preview.hidden = false;
    } else {
      preview.textContent = "";
      preview.hidden = true;
    }
    const applyButton = this._root.querySelector('[data-action="voice-apply"]');
    applyButton.disabled = !ready || !availableAccounts.length || !selectedAccounts.length || !voice.profiles.length;
    applyButton.title = applyButton.disabled
      ? "Настройте packages, привяжите компьютер и выберите аккаунт Яндекса"
      : "Сохранить и отправить сценарии PC Remote на синхронизацию";
  }

  _renderVoiceAccounts(voice) {
    const container = this._root.querySelector("#voice-accounts");
    const list = this._root.querySelector("#voice-account-list");
    const available = Array.isArray(voice.available_accounts) ? voice.available_accounts : [];
    const selected = new Set(
      Array.isArray(voice.accounts) ? voice.accounts.map((value) => String(value)) : []
    );
    container.hidden = false;
    list.replaceChildren();

    if (!available.length) {
      const warning = document.createElement("p");
      warning.className = "muted";
      warning.textContent = "Подключённый аккаунт пока не найден. Добавьте интеграцию Yandex.Station Intents в Home Assistant и нажмите «Обновить».";
      list.append(warning);
      return;
    }

    for (const account of available) {
      if (!account || typeof account !== "object" || !account.id) {
        continue;
      }
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.dataset.voiceAccount = String(account.id);
      checkbox.checked = selected.has(String(account.id));
      const title = document.createElement("span");
      title.textContent = String(account.title || "Аккаунт Яндекса");
      label.append(checkbox, title);
      list.append(label);
    }
  }

  _createVoiceProfile(profile) {
    const card = document.createElement("section");
    card.className = "voice-profile";
    card.dataset.voiceProfileId = String(profile.id);

    const heading = document.createElement("div");
    heading.className = "voice-profile-heading";
    const title = document.createElement("h4");
    title.textContent = profile.display_name || "Компьютер";
    const connection = this._profiles.find((item) => String(item.id) === String(profile.id));
    if (connection) {
      const state = document.createElement("span");
      state.className = "badge " + (connection.last_error ? "error" : connection.available ? "ok" : "connection");
      state.textContent = connection.last_error
        ? "Нет связи"
        : connection.available
          ? "На связи"
          : "Связь не проверена";
      heading.append(title, state);
    } else {
      heading.append(title);
    }
    const description = document.createElement("p");
    description.className = "muted";
    description.textContent = "Имя и фразы действуют только для этого компьютера.";
    const headCopy = document.createElement("div");
    headCopy.append(title, description);
    heading.prepend(headCopy);
    card.append(heading);

    const fields = document.createElement("div");
    fields.className = "fields-grid";
    fields.append(
      this._textField(
        "Как называть компьютер Алисе",
        "voice_alias",
        profile.alias || profile.display_name || "Компьютер",
        "например, основной компьютер",
        false
      ),
      this._checkboxField(
        "Принимать команды для этого компьютера",
        "voice_enabled",
        profile.enabled !== false
      )
    );
    card.append(fields);

    const actions = document.createElement("div");
    actions.className = "voice-actions";
    const actionValues = profile.actions && typeof profile.actions === "object"
      ? profile.actions
      : {};
    const regular = [];
    const confirmed = [];
    const shutdownTimers = [];
    const rebootTimers = [];
    for (const [key, rawAction] of Object.entries(actionValues)) {
      const action = rawAction && typeof rawAction === "object"
        ? rawAction
        : { enabled: Boolean(rawAction), phrases: [] };
      const definition = this._voice?.action_definitions?.[key];
      const requiresConfirmation = Boolean(definition?.requires_confirmation);
      if (definition?.timer_minutes) {
        (key.startsWith("shutdown_") ? shutdownTimers : rebootTimers).push([key, action]);
      } else {
        (requiresConfirmation ? confirmed : regular).push([key, action]);
      }
    }
    const addGroup = (titleText, descriptionText, entries, dangerous, expandable = false) => {
      if (!entries.length) {
        return;
      }
      const group = document.createElement(expandable ? "details" : "section");
      group.className = "voice-action-group";
      const title = document.createElement(expandable ? "summary" : "h4");
      if (expandable) {
        group.open = entries === shutdownTimers;
      }
      title.textContent = titleText;
      const description = document.createElement("p");
      description.className = "muted";
      description.textContent = descriptionText;
      const list = document.createElement("div");
      list.className = "voice-action-list";
      for (const [key, action] of entries) {
        list.append(this._createVoiceAction(key, action, dangerous));
      }
      group.append(title, description, list);
      actions.append(group);
    };
    addGroup(
      "Обычные команды",
      "Они выполняются сразу после фразы, например блокировка или выключение экрана.",
      regular,
      false
    );
    addGroup(
      "Выключение и перезагрузка",
      "Эти команды выполняются без таймера. Сначала Алиса назовёт действие и попросит подтвердить его отдельной фразой в течение 15 секунд.",
      confirmed,
      true
    );
    addGroup(
      "Таймер выключения",
      "Включите нужные интервалы и задайте фразы для каждого. Например: «выключи компьютер через 30 минут». Алиса попросит подтверждение, затем запустит таймер. Для отмены используйте команду «Отменить таймер ПК».",
      shutdownTimers,
      true,
      true
    );
    addGroup(
      "Таймер перезагрузки",
      "Перезагрузка через 15, 30, 60, 90 или 120 минут. Для каждого интервала можно задать свои фразы. Запуск также требует подтверждения.",
      rebootTimers,
      true,
      true
    );
    if (confirmed.length || shutdownTimers.length || rebootTimers.length) {
      const phraseSettings = document.createElement("section");
      phraseSettings.className = "voice-confirmation-settings";
      const settingsTitle = document.createElement("h4");
      settingsTitle.textContent = "Фразы подтверждения и отмены";
      const settingsDescription = document.createElement("p");
      settingsDescription.className = "muted";
      settingsDescription.textContent = "Можно оставить готовый вариант или добавить свои. Алиса примет любую фразу из списка.";
      phraseSettings.append(settingsTitle, settingsDescription);
      phraseSettings.append(
        this._createConfirmationPhraseRow(
          "Подтвердить действие",
          "Скажите одну из этих фраз в течение 15 секунд.",
          "voiceConfirmationPhrases",
          profile.confirmation_phrases
        ),
        this._createConfirmationPhraseRow(
          "Отменить подтверждение",
          "Эти фразы отменяют ожидающее действие.",
          "voiceDeclinePhrases",
          profile.decline_phrases
        )
      );
      actions.append(phraseSettings);
    }
    if (!Object.keys(actionValues).length) {
      const text = document.createElement("p");
      text.className = "muted";
      text.textContent = "Для этого профиля пока нет доступных голосовых команд.";
      actions.append(text);
    }
    card.append(actions);
    return card;
  }

  _createConfirmationPhraseRow(labelText, helpText, dataAttribute, phrases) {
    const row = document.createElement("div");
    row.className = "voice-action";
    row.classList.add("confirmation");
    const label = document.createElement("label");
    const title = document.createElement("span");
    title.textContent = labelText;
    label.append(title);
    const textarea = document.createElement("textarea");
    textarea.rows = 2;
    textarea.dataset[dataAttribute] = "";
    textarea.value = Array.isArray(phrases) ? phrases.join("\n") : "";
    textarea.placeholder = "Одна фраза на строку";
    textarea.setAttribute("aria-label", labelText);
    row.append(label, textarea);
    const help = document.createElement("small");
    help.className = "voice-action-help";
    help.textContent = helpText + " До 4 вариантов, по одному на строку.";
    row.append(help);
    return row;
  }

  _createVoiceAction(key, action, dangerous = false) {
    const row = document.createElement("div");
    row.className = "voice-action";
    if (dangerous) {
      row.classList.add("confirmation");
    }
    row.dataset.voiceAction = key;

    const enabled = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.dataset.voiceActionEnabled = key;
    checkbox.checked = action.enabled !== false;
    checkbox.disabled = Boolean(action.unavailable_reason);
    const label = document.createElement("span");
    label.textContent = action.label || this._voiceActionLabel(key);
    enabled.append(checkbox, label);

    const phrases = document.createElement("textarea");
    phrases.dataset.voiceActionPhrases = key;
    phrases.rows = 2;
    phrases.placeholder = "Оставьте готовый вариант или впишите свой";
    phrases.setAttribute("aria-label", "Фразы для действия " + label.textContent);
    phrases.value = Array.isArray(action.phrases) ? action.phrases.join("\n") : "";
    phrases.disabled = Boolean(action.unavailable_reason);
    row.append(enabled, phrases);
    const help = document.createElement("small");
    help.className = "voice-action-help";
    help.textContent = "До 4 вариантов, по одному на строку.";
    row.append(help);
    if (action.unavailable_reason) {
      const reason = document.createElement("small");
      reason.className = "muted";
      reason.textContent = String(action.unavailable_reason);
      row.append(reason);
    }
    return row;
  }

  _voiceActionLabel(key) {
    const definitions = this._voice?.action_definitions || {};
    const definition = definitions[key];
    if (definition && typeof definition === "object" && definition.label) {
      return String(definition.label);
    }
    const labels = {
      wake: "Включить (WOL)",
      lock: "Заблокировать",
      screen_off: "Выключить экран",
      cancel: "Отменить таймер",
      shutdown: "Выключить",
      reboot: "Перезагрузить",
      confirm_shutdown: "Подтвердить выключение",
      cancel_shutdown: "Отменить выключение",
      confirm_reboot: "Подтвердить перезагрузку",
      cancel_reboot: "Отменить перезагрузку",
    };
    if (labels[key]) {
      return labels[key];
    }
    const timer = /^(shutdown|reboot)_(15|30|60|90|120)$/.exec(key);
    if (timer) {
      return (timer[1] === "shutdown" ? "Выключить" : "Перезагрузить") + " через " + timer[2] + " минут";
    }
    return String(key).replaceAll("_", " ");
  }

  _voicePayload() {
    const accounts = [];
    this._root.querySelectorAll("[data-voice-account]").forEach((checkbox) => {
      if (checkbox.checked) {
        accounts.push(String(checkbox.dataset.voiceAccount || ""));
      }
    });
    if (this._voiceMode === "manual") {
      return {
        mode: "manual",
        yaml: this._root.querySelector("#voice-manual-yaml").value,
        accounts,
      };
    }

    const profiles = [];
    this._root.querySelectorAll(".voice-profile").forEach((card) => {
      const id = String(card.dataset.voiceProfileId || "");
      if (!id) {
        return;
      }
      const aliasInput = card.querySelector('[data-field="voice_alias"]');
      const enabledInput = card.querySelector('[data-field="voice_enabled"]');
      const actions = {};
      card.querySelectorAll(".voice-action").forEach((row) => {
        const key = String(row.dataset.voiceAction || "");
        if (!key) {
          return;
        }
        const enabled = row.querySelector('[data-voice-action-enabled]');
        const phrases = row.querySelector('[data-voice-action-phrases]');
        actions[key] = {
          enabled: Boolean(enabled?.checked),
          phrases: String(phrases?.value || "")
            .split(/\r?\n/)
            .map((phrase) => phrase.trim())
            .filter(Boolean),
        };
      });
      profiles.push({
        id,
        alias: String(aliasInput?.value || "").trim(),
        enabled: Boolean(enabledInput?.checked),
        confirmation_phrases: String(card.querySelector("[data-voice-confirmation-phrases]")?.value || "")
          .split(/\r?\n/)
          .map((phrase) => phrase.trim())
          .filter(Boolean),
        decline_phrases: String(card.querySelector("[data-voice-decline-phrases]")?.value || "")
          .split(/\r?\n/)
          .map((phrase) => phrase.trim())
          .filter(Boolean),
        actions,
      });
    });
    return { mode: "managed", profiles, accounts };
  }

  async _setupVoice() {
    const accepted = window.confirm(
      "Подготовить голосовую конфигурацию? В configuration.yaml будет добавлено " +
      "подключение packages, а перед изменением создастся локальная резервная копия. " +
      "Существующие сценарии останутся без изменений."
    );
    if (!accepted) {
      return;
    }
    await this._api("POST", "pc_remote/voice/setup", { confirm: true });
    await this._refreshVoice();
    this._setNotice("Подготовка завершена. Выберите аккаунт и команды, затем нажмите «Сохранить и применить сценарии».", "success");
  }

  async _previewVoice() {
    const response = await this._api("POST", "pc_remote/voice/preview", this._voicePayload());
    if (!response || typeof response.yaml !== "string") {
      throw new Error("Home Assistant не вернул YAML-предпросмотр.");
    }
    const output = this._root.querySelector("#voice-preview-output");
    output.textContent = response.yaml;
    output.hidden = false;
  }

  async _saveVoice(apply) {
    const payload = this._voicePayload();
    if (payload.mode === "manual") {
      await this._api("POST", "pc_remote/voice/settings", {
        mode: "manual",
        accounts: payload.accounts,
      });
      await this._api("POST", "pc_remote/voice/manual", { yaml: payload.yaml });
    } else {
      await this._api("POST", "pc_remote/voice/settings", payload);
    }

    if (apply) {
      const accepted = window.confirm(
      "Сохранить изменения PC Remote и отправить сценарии на синхронизацию с Яндексом? Сценарии других интеграций не изменятся."
      );
      if (!accepted) {
        await this._refreshVoice();
        this._setNotice("Настройки сохранены, но сценарии в Яндексе пока не синхронизированы.", "success");
        return;
      }
      const applied = await this._api("POST", "pc_remote/voice/apply", { mode: payload.mode });
      if (!applied || applied.ok !== true) {
        throw new Error(
          (applied && (applied.message || applied.error)) ||
          "Yandex.Station Intents не смог применить голосовые сценарии."
        );
      }
      this._setNotice(
        applied.sync_started
          ? "Сценарии PC Remote сохранены. Home Assistant запустил синхронизацию с Яндексом."
          : "Сценарии PC Remote сохранены и перечитаны. Запуск синхронизации не подтверждён.",
        "success"
      );
    } else {
      this._setNotice("Настройки Алисы сохранены.", "success");
    }
    await this._refreshVoice();
  }

  async _copyVoiceYaml() {
    const output = this._root.querySelector("#voice-preview-output");
    // Do not copy an earlier preview after the user has edited a phrase.
    // Render from the form that is visible right now every time.
    const response = await this._api("POST", "pc_remote/voice/preview", this._voicePayload());
    const yaml = typeof response?.yaml === "string" ? response.yaml : "";
    output.textContent = yaml;
    output.hidden = !yaml;
    if (!yaml) {
      throw new Error("Не удалось получить YAML для копирования.");
    }
    await this._copyText(yaml);
    this._setNotice("YAML голосовых сценариев скопирован в буфер обмена.", "success");
  }

  async _copyText(value) {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return;
    }
    const helper = document.createElement("textarea");
    helper.value = value;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    this._root.append(helper);
    helper.select();
    const copied = document.execCommand("copy");
    helper.remove();
    if (!copied) {
      throw new Error("Не удалось скопировать текст. Выделите его вручную.");
    }
  }

  async _exportProfiles(includeSecrets) {
    if (includeSecrets) {
      const accepted = window.confirm("Этот файл будет содержать ключи, с помощью которых Home Assistant управляет компьютерами. Сохраните его только в защищённом месте и никогда не публикуйте. Продолжить?");
      if (!accepted) {
        return;
      }
    }

    const response = await this._api("POST", "pc_remote/export", {
      include_secrets: includeSecrets,
      confirm: includeSecrets,
    });
    if (!response || !Array.isArray(response.profiles)) {
      throw new Error("Home Assistant вернул некорректный файл экспорта.");
    }

    const suffix = includeSecrets ? "with-secrets" : "settings";
    this._downloadJson(response, "pc-remote-profiles-" + suffix + ".json");
    this._setNotice(includeSecrets ? "Экспорт с ключами скачан. Не передавайте этот файл другим людям." : "Экспорт настроек скачан. В нём нет ключей привязки.", includeSecrets ? "warning" : "success");
  }

  _downloadJson(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    this._root.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async _onImportChange(event) {
    const input = event.target;
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) {
      return;
    }

    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.profiles)) {
        throw new Error("Выберите экспорт PC Remote: в JSON должен быть массив profiles.");
      }
      if (!window.confirm("Импорт добавит новые профили и обновит профили с совпадающими идентификаторами. Продолжить?")) {
        return;
      }

      await this._api("POST", "pc_remote/import", data);
      await this._loadProfiles();
      this._setNotice(
        data.includes_secrets === true
          ? "Полный экспорт импортирован. Профили готовы к использованию."
          : "Настройки импортированы. Существующие профили сохранили ключи; новые профили нужно привязать заново.",
        "success"
      );
    } catch (error) {
      this._setNotice(error.message || "Не удалось импортировать файл.", "error");
    }
  }
}

if (!customElements.get("pc-remote-panel")) {
  customElements.define("pc-remote-panel", PcRemotePanel);
}
