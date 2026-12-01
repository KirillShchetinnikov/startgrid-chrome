import { $createElement } from '../utils';
import { getMessage } from '../i18n';

function createSwitch(setting) {
  const input = $createElement('input', {
    id: setting.id,
    type: 'checkbox',
    name: setting.id,
    'aria-label': setting.title,
    class: 'switch__input js-change'
  });

  Object.assign(input.dataset, setting.data);

  const switchElement = $createElement('div',
    {
      class: 'switch'
    },
    input,
    $createElement('label', {
      class: 'switch__label',
      for: setting.id
    })
  );

  return switchElement.outerHTML;
}

function createSelect(setting) {
  const selectElement = $createElement(
    'select',
    {
      id: setting.id,
      name: setting.id,
      class: 'form-control js-change'
    },
    {
      html: setting.options
        .map(
          (option) => {
            return `<option value="${option.value}"${option.selected ? ' selected' : ''}>${option.title}</option>`;
          }
        )
        .join('')
    }
  );
  Object.assign(selectElement.dataset, setting.data);

  if (setting.id === 'background_image') {
    return selectElement.outerHTML + createBackgroundSetting(setting);
  }

  return selectElement.outerHTML;
}

function createTextarea(setting) {
  const textarea = $createElement('textarea', {
    class: 'is-editor form-control js-change',
    name: setting.id,
    id: setting.id,
    spellcheck: setting.spellcheck,
    placeholder: setting.placeholder
  });
  Object.assign(textarea.dataset, setting.data);

  return textarea.outerHTML;
}

function createRange(setting) {
  const range = $createElement('input', {
    type: setting.type,
    class: 'range__input js-range',
    id: setting.id,
    name: setting.id,
    min: setting.min,
    max: setting.max,
    step: setting.step
  });

  Object.assign(range.dataset, setting.data);

  const rangeElement = $createElement(
    'div',
    {
      class: 'range'
    },
    range,
    $createElement('span', {
      id: setting.data.selectorOutput.replace('#', '')
    })
  );

  return rangeElement.outerHTML;
}

function createColor(setting) {
  return /* html */`<div class="tile-color-setting">
    <input type="color" class="tile-color-setting__input js-change" id="${setting.id}"
      name="${setting.id}" aria-label="${setting.title}">
    <button type="button" class="btn btn--clear tile-color-setting__reset"
      data-reset-color="${setting.id}">${setting.resetText}</button>
  </div>`;
}

function createButton(setting) {
  return $createElement(
    'button',
    {
      class: 'btn md-ripple',
      id: setting.id
    },
    setting.text
  ).outerHTML;
}

function createVbSelect(setting) {
  return $createElement('vb-select-folders', {
    id: setting.id,
    class: 'js-change'
  }).outerHTML;
}

function createBackup(setting) {
  return /* html */`<div class="btn-group btn-group--full">
      <button type="button" class="btn md-ripple" id="${setting.import.id}">${getMessage(setting.import.id)}</button>
      <button class="btn md-ripple" id="${setting.export.id}">${getMessage(setting.export.id)}</button>
    </div>`;
}

function createSearchEngines(setting) {
  return $createElement('div', {
    id: setting.id,
    class: 'search-engine-editor'
  }).outerHTML;
}

function createKeyboardShortcuts(setting) {
  return $createElement('div', {
    id: setting.id,
    class: 'shortcut-editor'
  }).outerHTML;
}

function createBackgroundSetting() {
  return (/* html */
  `<div id="background_noimage" class="tbl__option js-background-settings js-change text-muted" hidden>${getMessage('background_noimage_text')}</div>
  <label id="background_color_setting" data-background-setting="background_color"
    class="tbl__option js-background-settings background-color-setting" hidden>
    <span>${getMessage('color')}</span>
    <input type="color" class="background-color-setting__input js-change" id="background_color"
      name="background_color" aria-label="${getMessage('color')}">
  </label>
  <div id="background_bing" class="tbl__option js-background-settings js-change text-muted" hidden>${getMessage('background_bing_text')}</div>
  <div id="background_local" class="tbl__option js-background-settings">
    <div class="c-upload">
      <form action="#0" method="post">
        <div class="c-upload__actions">
          <button type="button" id="bgFile" class="btn c-upload__open md-ripple">
            ${getMessage('btn_open')}
          </button>
          <button type="button" id="delete_local_background" class="btn btn--clear md-ripple" disabled>
            ${getMessage('contextmenu_remove')}
          </button>
        </div>
        <small class="c-upload__hint text-muted" data-locale-message="background_local_video_note">Локальным фоном может быть изображение или MP4-видео. Видео воспроизводится без звука и автоматически повторяется.</small>
      </form>
      <div class="c-upload__preview">
        <div class="c-upload__remove">
          <button class="md-ripple" type="button" data-ripple-center id="delete_upload"
            aria-label="${getMessage('remove_thumbnail')}">
            <svg width="20" height="20"><use xlink:href="/img/symbol.svg#close"></use></svg>
          </button>
        </div>
        <div id="preview_upload">
          <div class="c-upload__preview-image"></div>
        </div>
      </div>
    </div>
  </div>
  <section id="background_external" class="tbl__option js-background-settings background-external-setting" hidden>
    <label for="background_external_url">${getMessage('background_external')}</label>
    <input type="url" id="background_external_url" class="form-control" required autocomplete="url"
      spellcheck="false" aria-describedby="background_external_note">
    <small id="background_external_note" class="text-muted">${getMessage('background_external_note')}</small>
    <div class="background-external-setting__actions">
      <button type="button" id="set_background_external" class="btn md-ripple">${getMessage('btn_apply')}</button>
      <button type="button" id="delete_background_external" class="btn btn--clear md-ripple" disabled>${getMessage('contextmenu_remove')}</button>
    </div>
    <div id="preview_external" class="background-external-setting__preview" hidden>
      <img id="preview_external_image" alt="">
    </div>
  </section>`);
}

function create(setting) {
  let method;

  switch (setting.type) {
    case 'switch':
      method = createSwitch;
      break;
    case 'select':
      method = createSelect;
      break;
    case 'range':
      method = createRange;
      break;
    case 'color':
      method = createColor;
      break;
    case 'textarea':
      method = createTextarea;
      break;
    case 'button':
      method = createButton;
      break;
    case 'vb-select-folders':
      method = createVbSelect;
      break;
    case 'backup':
      method = createBackup;
      break;
    case 'search-engines':
      method = createSearchEngines;
      break;
    case 'keyboard-shortcuts':
      method = createKeyboardShortcuts;
      break;
    case 'sync-selection':
      method = setting => `<div id="${setting.id}" class="sync-selection"></div>`;
      break;
  }
  return method(setting);
}

function createRow(setting, row = false) {
  const classRow = row ? 'tbl__row' : 'tbl';
  const classSearchEngines = setting.type === 'search-engines' ? ' tbl--search-engines' : '';
  const classSync = setting.type === 'sync-selection' ? ' tbl--sync-selection' : '';
  const hidden = setting.hidden ? ' hidden' : '';
  const conditionHidden = setting.hidden ? 'true' : 'false';
  return /* html */ `<div id="setting_${setting.id}" class="${classRow}${classSearchEngines}${classSync}"
    data-condition-hidden="${conditionHidden}" data-search-hidden="false"${hidden}>
    <div class="tbl__setting">
      ${setting.title}
      ${
        setting.note
          ? `<small class="text-muted"${setting.noteId ? ` id="${setting.noteId}"` : ''}>${setting.note}</small>`
          : ``
      }
    </div>
    <div class="tbl__value">${create(setting)}</div>
  </div>`;
}

export function displaySettings(settings) {
  const sectionIcons = {
    appearance: 'palette', bookmarks: 'bookmarks', search: 'search',
    thumbnails: 'image_outline', controls: 'keyboard', data: 'database'
  };
  const navigation = [];
  const mobileNavigation = [];
  const panels = [];

  settings.forEach((setting, index) => {
    const navigationId = `settings-nav-${setting.id}`;
    const panelId = `settings-panel-${setting.id}`;
    navigation.push(`<button class="settings-nav__item" id="${navigationId}" type="button"
      role="tab" data-section-id="${setting.id}" aria-selected="false"
      aria-controls="${panelId}" tabindex="-1">
      <svg class="settings-nav__icon" width="16" height="16" aria-hidden="true" focusable="false">
        <use href="/img/symbol.svg#${sectionIcons[setting.id]}"></use>
      </svg>
      <span class="settings-nav__label">${setting.key}</span>
    </button>`);
    mobileNavigation.push(`<option value="${setting.id}">${setting.key}</option>`);

    const sectionCards = setting.sections.map((section, sectionIndex) => {
      const list = section.list.map(item => {
        if (item.group) {
          return `<div class="tbl settings-row-group">
              ${item.group.map(settingItem => createRow(settingItem, 'row')).join('')}
            </div>`;
        }
        return createRow(item);
      }).join('');

      const dangerClass = section.danger ? ' settings-card--danger' : '';
      return `<section class="settings-card${dangerClass}"
        data-card-id="${setting.id}-${sectionIndex}">
        <header class="settings-card__header">
          <h3 class="settings-card__title">${section.key}</h3>
          ${section.description
            ? `<p class="settings-card__description">${section.description}</p>`
            : ''}
        </header>
        <div class="settings-card__content">${list}</div>
      </section>`;
    }).join('');

    panels.push(`<section class="settings-panel" id="${panelId}" role="tabpanel"
      data-section-id="${setting.id}" aria-labelledby="${navigationId}"${index ? ' hidden' : ''}>
      <h2 class="settings-panel__title">${setting.key}</h2>
      ${sectionCards}
    </section>`);
  });

  return (/* html*/
  `<div class="settings-shell">
      <aside class="settings-sidebar">
        <header class="settings-sidebar__header">
          <h1 class="settings-sidebar__title">StartGrid</h1>
        </header>
        <nav class="settings-nav" role="tablist" aria-orientation="vertical">
          ${navigation.join('')}
        </nav>
        <label class="settings-mobile-nav">
          <span class="settings-mobile-nav__label">${getMessage('settings_mobile_section')}</span>
          <select class="form-control" id="settings_section_select">
            ${mobileNavigation.join('')}
          </select>
        </label>
        <div class="settings-sidebar__bottom"></div>
      </aside>
      <main class="settings-main">
        <header class="settings-toolbar">
          <label class="settings-search">
            <svg class="settings-search__icon" width="18" height="18" viewBox="0 0 24 24"
              fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>
            </svg>
            <input class="form-control settings-search__input" id="settings_search" type="search"
              aria-label="${getMessage('settings_search_label')}"
              placeholder="${getMessage('settings_search_placeholder')}" autocomplete="off">
          </label>
          <p class="settings-autosave">${getMessage('settings_autosave')}</p>
        </header>
        <div class="settings-viewport">
          <div class="settings-panels">
            ${panels.join('')}
            <p class="settings-empty" id="settings_empty" hidden>
              ${getMessage('settings_no_results')}
            </p>
          </div>
        </div>
      </main>
    </div>
  `);
}
