import { initInlineRename, startInlineRename } from './components/inlineRename';
import { beginImageOperation } from './components/imageFeedback';
import { isFastMode } from './performanceMode';
import './components/vb-select';
import './components/vb-context-menu';
import './components/vb-scrollup';
import './components/vb-bookmarks-panel';

import Gmodal from 'glory-modal';
import { getMessage, hasLanguageSettingChanged } from './i18n';
import { settings, LAST_OPENED_FOLDER_ID } from './settings';
import Bookmarks from './components/bookmarks';
import Localization from './plugins/localization';
import { Validator } from './plugins/validator';
import UI from './components/ui';
import Ripple from './components/ripple';
import confirmPopup from './plugins/confirmPopup';
import { initSnow } from './plugins/snow';
import {
  get,
  getSubTree,
  flattenArrayBookmarks,
  getFolders
} from './api/bookmark';
import {
  $createElement,
  $copyStr,
  $notifications,
  checkClipboardImage,
  faviconURL
} from './utils';
import ImageDB from './api/imageDB';
import {
  getThumbnailSizeOverride,
  shouldDownloadFavicon
} from './api/faviconPreferences';
import { getBookmarkTitleSizeOverride } from './api/bookmarkTextPreferences';
import { CONTEXT_MENU, LOCAL_PROTOCOLS } from './constants';
import { bookmarksToDelete } from './state';
import Toast from './components/toast';
import { createThumbnailFailure, validateThumbnailRequest } from './api/thumbnailErrors';
import { showThumbnailError as showThumbnailErrorNotice } from './thumbnailErrorNotice';
import { makeModalAccessible } from './accessibleModal';
import { containsPermissions } from './api/permissions';
import {
  getCurrentFolderId,
  navigateHome,
  navigateToFolder,
  restoreFolderFromHistory
} from './folderNavigation';
import initQuickDisplaySettings from './components/quickDisplaySettings';
import { updateMainPageScrollLock } from './mainPageScroll';
import { storage } from './api/storage';
import { SYNC_QUOTA_ERROR_KEY } from './syncQuota';
import { calculateCascadeTiming } from './pageCascade';
import {
  forceBackdropPaint,
  waitForOpacityTransition,
  waitForStablePaint
} from './pageReveal';
import {
  eventMatchesSelectionModifier,
  initKeyboardShortcuts,
  normalizeSelectionModifier
} from './keyboardShortcuts';
import { recordBookmarkUsage } from './bookmarkSorting';
import { createRefreshScheduler } from './bookmarkEvents';
import {
  canUseStoredThumbnail,
  getThumbnailSourceOverride,
  resolveThumbnailSource
} from './thumbnailSource';

const container = document.getElementById('bookmarks');
const modal = document.getElementById('modal');
const form = document.getElementById('formBookmark');
const modalHead = document.getElementById('modalHead');
const modalSelectFolders = document.getElementById('modalSelectFolders');
const titleField = document.getElementById('title');
const urlField = document.getElementById('url');
const urlWrap = document.getElementById('urlWrap');
const customScreen = document.getElementById('customScreen');
const thumbnailSource = document.getElementById('thumbnailSource');
const thumbnailUrl = document.getElementById('thumbnailUrl');
const faviconOptionsWrap = document.getElementById('faviconOptionsWrap');
const thumbnailSizeWrap = document.getElementById('thumbnailSizeWrap');
const faviconDownloadPreference = document.getElementById('faviconDownloadPreference');
const thumbnailImageSize = document.getElementById('thumbnailImageSize');
const bookmarkTitleSize = document.getElementById('bookmarkTitleSize');
const thumbnailUrlWrap = document.getElementById('thumbnailUrlWrap');
const thumbnailActions = document.getElementById('thumbnailActions');
const captureThumbnailButton = document.getElementById('captureThumbnail');
const uploadThumbnailButton = document.getElementById('uploadThumbnail');
const pasteThumbnailButton = document.getElementById('pasteThumbnail');
const deleteThumbnailButton = document.getElementById('deleteThumbnail');
const resetCustomImageButton = document.getElementById('resetCustomImage');
const ctxMenuEl = document.getElementById('context-menu');
const upload = document.getElementById('upload');
const asideControlsNode = document.getElementById('aside_controls');
const extensionIconNode = document.getElementById('extension_icon');
let multipleSelectedBookmarks = [];
let lastSelectedBookmark = null;
let selectionPanelRequest = 0;
let bookmarkSubmitPending = false;
let isGenerateThumbs = false;
let modalApi;
let modalReady = Promise.resolve();
let generateThumbsBtn = null;

function setThumbnailUpdateButtonActive(active) {
  if (!generateThumbsBtn) return;
  generateThumbsBtn.disabled = active;
  generateThumbsBtn.classList.toggle('is-active', active);
  generateThumbsBtn.setAttribute('aria-busy', String(active));
  generateThumbsBtn.setAttribute('aria-pressed', String(active));
}

let pendingThumbnailBlob = null;
let pendingThumbnailSource = null;
let quickSettingsApi = null;
let snowController = null;
let resolvePageRevealStarted;
const pageRevealStarted = new Promise(resolve => {
  resolvePageRevealStarted = resolve;
});

function updateExtensionIconVisibility(visible) {
  extensionIconNode.hidden = !visible;
  document.body.classList.toggle('has-extension-icon', visible);
}

function handleSettingsStorageChange(changes, areaName) {
  const incoming = changes.settings?.newValue;
  const syncChange = changes.sync_state;
  if (areaName === 'local' && syncChange?.newValue?.appliedRevision
    && syncChange.newValue.appliedRevision !== syncChange.oldValue?.appliedRevision
    && incoming && JSON.stringify(incoming) !== JSON.stringify(settings.$)) {
    window.location.reload();
    return;
  }
  if (areaName === 'local' && incoming && isFastMode(incoming) !== isFastMode(settings.$)) {
    window.location.reload();
    return;
  }
  if (areaName === 'local' && incoming
    && changes.settings.oldValue?.show_last_opened_folder !== incoming.show_last_opened_folder
    && typeof settings.effective.show_last_opened_folder === 'boolean'
    && incoming.show_last_opened_folder !== settings.effective.show_last_opened_folder) {
    window.location.reload();
    return;
  }
  if (hasLanguageSettingChanged(changes, areaName)) {
    window.location.reload();
    return;
  }
  if (areaName === 'local' && incoming) {
    document.body.classList.toggle('snow-behind-interface', incoming.snow_behind_interface === true);
  }
}

function updateThumbnailControls(folderId) {
  const enabled = !isFastMode(settings.$) && (settings.effective.show_last_opened_folder
    ? settings.effective.download_favicons_by_default
    : Bookmarks.isDefaultFolder(folderId));
  if (generateThumbsBtn) {
    generateThumbsBtn.hidden = !enabled;
  }
  return enabled;
}

function incrementBookmarkUsage(bookmark) {
  if (isFastMode(settings.$) || settings.effective.show_last_opened_folder) return;
  const count = recordBookmarkUsage(bookmark.id);
  const badge = bookmark.querySelector?.('.bookmark__usage-count');
  if (!badge) return;

  const label = getMessage('usage_count_label', String(count));
  badge.textContent = String(count);
  badge.title = label;
  badge.setAttribute('aria-label', label);
}

function formatStorageBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

async function showSyncQuotaError() {
  const result = await storage.local.get(SYNC_QUOTA_ERROR_KEY);
  const quotaError = result[SYNC_QUOTA_ERROR_KEY];
  if (!quotaError) return;

  Toast.show({
    message: getMessage('sync_quota_exceeded', [
      formatStorageBytes(quotaError.usedBytes),
      formatStorageBytes(quotaError.limitBytes)
    ]),
    position: 'top',
    modClass: 'toast--error',
    delay: 0
  });
}

async function init() {
  // Set lang attr
  // Replacement underscore on the dash because underscore is not a valid language subtag
  document.documentElement.setAttribute(
    'lang',
    getMessage('@@ui_locale').replace('_', '-')
  );

  window.addEventListener('resize', () => UI.calculateStyles());
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    window.requestAnimationFrame(() => UI.calculateStyles());
  });
  window.addEventListener('popstate', handlePopstate);
  window.addEventListener('beforeunload', handleBeforeUnload);
  window.addEventListener('pagehide', handlePagehide);
  window.addEventListener('storage', handleUpdateStorage);
  browser.storage.onChanged.addListener(handleSettingsStorageChange);
  document.addEventListener('changeFolder', hideControlMultiplyBookmarks);
  document.addEventListener('changeFolder', ({ detail }) => {
    updateThumbnailControls(detail.folderId);
  });

  /**
   * Settings
   */
  await settings.init();
  document.body.classList.toggle('snow-behind-interface', settings.$.snow_behind_interface);
  await window.vbThemeReady;
  await window.vbToggleTheme();
  updateExtensionIconVisibility(settings.effective.show_extension_icon);
  updateMainPageScrollLock(settings.effective.disable_main_page_scroll);
  await showSyncQuotaError();

  /**
   * UI
   */
  UI.calculateStyles();
  UI.setBG(pageRevealStarted)
    .catch(error => console.warn('Could not initialize StartGrid background', error));

  /**
   * Localization
   */
  Localization();

  /**
   * Ripple
   */
  Ripple.init('.md-ripple');

  await Bookmarks.init();

  modalApi = new Gmodal(modal, {
    stickySelectors: ['.sticky'],
    closeBackdrop: false
  });
  modalApi.element.addEventListener('gmodal:beforeopen', () => {
    modalReady = new Promise(resolve => {
      modalApi.element.addEventListener('gmodal:open', resolve, { once: true });
    });
  });
  modalApi.element.addEventListener('gmodal:open', () => {
    // UX focus when modal open
    if (form.getAttribute('data-action') === 'New') {
      form.elements.title.focus();
    } else {
      form.elements.title.select();
    }
  });
  makeModalAccessible(modal, {
    initialFocus: () => form.elements.title
  });
  const modalPermissionsApi = new Gmodal('#modal-host-permissions', {
    stickySelectors: ['.sticky'],
    closeBackdrop: false
  });
  makeModalAccessible(document.getElementById('modal-host-permissions'));

  const formBookmarkEl = document.getElementById('formBookmark');

  Validator(formBookmarkEl, {
    onSuccess: withThumbnailErrors(handleSubmitForm)
  });

  upload.addEventListener('change', withModalImageFeedback(handleUploadScreen, uploadThumbnailButton));
  thumbnailSource.addEventListener('change', handleThumbnailSourceChange);
  captureThumbnailButton.addEventListener('click',
    withModalImageFeedback(handleCaptureThumbnail, captureThumbnailButton));
  uploadThumbnailButton.addEventListener('click', handleModalUploadThumbnail);
  pasteThumbnailButton.addEventListener('click',
    withModalImageFeedback(handleModalPasteThumbnail, pasteThumbnailButton));
  deleteThumbnailButton.addEventListener('click', withThumbnailErrors(handleModalDeleteThumbnail));
  container.addEventListener('click', handleDelegateClick);
  container.addEventListener('mousedown', handleOpenMousemiddle);
  ctxMenuEl.addEventListener('vb:contextmenu:select', handleMenuSelection);
  initInlineRename({ isShortcutReserved: () => Object.values(settings.effective.keyboard_shortcuts).includes('F2') });
  ctxMenuEl.addEventListener('vb:contextmenu:open', handleMenuOpen);
  document.getElementById('resetCustomImage').addEventListener('click', withThumbnailErrors(handleResetThumb));
  modal.addEventListener('gmodal:close', handleCloseModal);

  quickSettingsApi = initQuickDisplaySettings({
    container: asideControlsNode,
    showTrigger: settings.effective.show_quick_settings_icon,
    onRerender: () => {
      updateThumbnailControls();
      return Bookmarks.refresh();
    },
    onFolderModeChange: async() => {
      ctxMenuEl.close();
      modalApi.close();
      await hideControlMultiplyBookmarks();
      if (settings.effective.show_last_opened_folder) {
        localStorage.setItem(LAST_OPENED_FOLDER_ID, getCurrentFolderId());
        await Bookmarks.applyFolderMode();
      } else {
        navigateHome(settings.defaultFolderId, true);
      }
      updateThumbnailControls();
    },
    onDefaultFolderChange: folderId => {
      Bookmarks.setDefaultFolder(folderId);
      navigateHome(folderId, true);
    },
    onExtensionIconVisibilityChange: updateExtensionIconVisibility,
    onHeaderVisibilityChange: visibility => Bookmarks.setHeaderVisibility(visibility)
  });

  if (settings.effective.show_settings_icon) {
    const settingsLabel = getMessage('options');
    asideControlsNode.append($createElement('a', {
      id: 'settings_icon',
      class: 'circ-btn settings-link md-ripple',
      'aria-label': settingsLabel,
      title: settingsLabel,
      href: 'options.html'
    }, {
      html: '<svg width="20" height="20"><use xlink:href="/img/symbol.svg#settings"/></svg>'
    }));
  }

  // scrollup button component
  document.getElementById('aside_controls').insertAdjacentElement(
    'afterend',
    $createElement('vb-scrollup', { class: 'sticky', 'scroll-selector': '.app' })
  );

  // If thumbnail generation button
  if (settings.effective.thumbnails_update_button) {
    const thumbnailsUpdateLabel = getMessage('thumbnails_update');
    generateThumbsBtn = $createElement('button', {
      class: 'circ-btn update-thumbnails',
      'aria-label': thumbnailsUpdateLabel,
      'aria-busy': 'false',
      'aria-pressed': 'false',
      title: thumbnailsUpdateLabel
    }, {
      html: `<svg width="20" height="20"><use xlink:href="/img/symbol.svg#capture_fill"/></svg>`
    });
    document.getElementById('aside_controls').appendChild(generateThumbsBtn);
    updateThumbnailControls();

    // Thumbnail generation tracking events
    // Switching the flag in the local storage to prevent multiple launches
    // Reset the flag when you close the window
    if (localStorage.getItem('update_thumbnails') === 'true') {
      // if the storage has a launch flag for generating thumbnails, disable button
      setThumbnailUpdateButtonActive(true);
    }
    container.addEventListener('thumbnails:updating', function() {
      isGenerateThumbs = true;
      setThumbnailUpdateButtonActive(true);
      localStorage.setItem('update_thumbnails', true);
    });
    container.addEventListener('thumbnails:updated', function() {
      isGenerateThumbs = false;
      setThumbnailUpdateButtonActive(false);
      localStorage.removeItem('update_thumbnails');
    });
    generateThumbsBtn.addEventListener('click', handleGenerateThumbs);
  }

  // Coalesce changes while hidden and refresh the current view when visible again.
  const scheduleBookmarkRefresh = createRefreshScheduler(
    async() => {
      await Bookmarks.ensureDefaultFolder();
      return Bookmarks.refreshCurrentView();
    },
    { isHidden: () => document.hidden }
  );
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    scheduleBookmarkRefresh.resume().catch(error => {
      console.warn('Could not refresh bookmarks after returning to StartGrid', error);
    });
  });
  const locallySortedBookmarkIds = new Set();
  let localSortTimeout = null;
  document.addEventListener('vb:bookmarks-sort-persist', ({ detail }) => {
    detail.ids.forEach(id => locallySortedBookmarkIds.add(String(id)));
    clearTimeout(localSortTimeout);
    localSortTimeout = setTimeout(() => locallySortedBookmarkIds.clear(), 5000);
  });
  browser.runtime.onMessage.addListener(function(request) {
    if (!request.bookmarksChanged) return;
    const { eventType, id } = request.bookmarksChanged;
    if (eventType === 'moved' && locallySortedBookmarkIds.delete(String(id))) {
      if (!locallySortedBookmarkIds.size) clearTimeout(localSortTimeout);
      return;
    }
    scheduleBookmarkRefresh().catch(error => {
      console.warn('Could not refresh bookmarks after a Chrome event', error);
    });
  });

  // import(/* webpackChunkName: "webcomponents/vb-actions-panel" */'./components/vb-bookmarks-panel');
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-permissions-info]')) return;
    modalPermissionsApi.open();
  });
  container.addEventListener('click', handleSelectBookmark);
  document.addEventListener('vb-bookmarks-panel:action', handleMultipleBookmarks);
  document.addEventListener('vb-bookmarks-panel:close', hideControlMultiplyBookmarks);
  document.addEventListener('vb:search', hideControlMultiplyBookmarks);
  document.addEventListener('vb:searchreset', hideControlMultiplyBookmarks);
  document.addEventListener('keydown', ({ code }) => {
    code === 'Escape' && hideControlMultiplyBookmarks();
  });

  snowController = initSnow(settings.effective.snow_mode);
  initKeyboardShortcuts(settings.effective.keyboard_shortcuts, handleKeyboardShortcutAction);
  UI.calculateStyles();
}

async function handleKeyboardShortcutAction(action) {
  const header = document.querySelector('vb-header');

  switch (action) {
    case 'focus_search':
      header?.focusSearch();
      break;
    case 'add_bookmark':
      await prepareModal();
      modalApi.open();
      break;
    case 'toggle_quick_settings':
      quickSettingsApi?.toggle();
      break;
    case 'open_settings':
      browser.runtime.openOptionsPage();
      break;
    case 'go_home':
      header?.goHome();
      break;
    case 'go_back':
      header?.goBack();
      break;
    case 'select_all_bookmarks':
      await selectAllBookmarks();
      break;
    case 'update_thumbnails':
      await startGenerateThumbs();
      break;
    default:
      break;
  }
}

async function selectAllBookmarks() {
  if (isGenerateThumbs) return;

  const bookmarks = Array.from(container.querySelectorAll('.bookmark')).filter(bookmark => !bookmark.hidden);
  if (!bookmarks.length) return;

  bookmarks.forEach(bookmark => bookmark.setAttribute('data-selected', ''));
  multipleSelectedBookmarks = bookmarks;
  lastSelectedBookmark = bookmarks.at(-1);
  await showControlMultiplyBookmarks();
}

function handleSelectBookmark(e) {
  if (isGenerateThumbs) return;
  const bookmark = e.target.closest('.bookmark');
  if (!bookmark) return true;

  const selectionModifier = normalizeSelectionModifier(
    settings.effective.keyboard_shortcuts.select_multiple_bookmarks
  );
  if (!eventMatchesSelectionModifier(e, selectionModifier)) return true;

  e.preventDefault();

  let rangeBookmarks;
  const isSelected = bookmark.hasAttribute('data-selected');

  const rangeModifierPressed = selectionModifier === 'Shift'
    ? e.ctrlKey || e.metaKey
    : e.shiftKey;
  if (rangeModifierPressed) {
    const bookmarkNodes = Array.from(container.querySelectorAll('.bookmark')).filter(node => !node.hidden);
    // find a range of bookmarks
    const startIndex = bookmarkNodes.findIndex(bookmarkNode => bookmarkNode === bookmark);
    const endIndex = bookmarkNodes.findIndex(bookmarkNode => bookmarkNode === (lastSelectedBookmark ?? bookmark));
    rangeBookmarks = bookmarkNodes.slice(Math.min(startIndex, endIndex), Math.max(startIndex, endIndex) + 1);
  } else {
    rangeBookmarks = [bookmark];
  }

  rangeBookmarks.forEach(rangeBookmark => {
    if (isSelected) {
      rangeBookmark.removeAttribute('data-selected');
      multipleSelectedBookmarks = multipleSelectedBookmarks.filter(bs => bs !== rangeBookmark);
    } else {
      rangeBookmark.setAttribute('data-selected', '');
      // add to the array a range of bookmarks that do not exist yet
      !multipleSelectedBookmarks.includes(rangeBookmark) && multipleSelectedBookmarks.push(rangeBookmark);
    }
  });

  if (multipleSelectedBookmarks.length) {
    lastSelectedBookmark = bookmark;
    showControlMultiplyBookmarks();
  } else {
    lastSelectedBookmark = null;
    hideControlMultiplyBookmarks();
  }
}

function dispatchSelectedBookmarks() {
  document.dispatchEvent(
    new CustomEvent('vb:bookmarks:select', {
      detail: multipleSelectedBookmarks
    })
  );
}

async function showControlMultiplyBookmarks() {
  dispatchSelectedBookmarks();

  const existing = document.getElementById('bookmarks-panel');
  if (existing && !existing.dataset.closing) {
    existing.selectedParentFolders = multipleSelectedBookmarks.map(bookmark => bookmark.parentId);
    return;
  }
  existing?.remove();
  const requestId = ++selectionPanelRequest;
  const folders = await getFolders();
  if (requestId !== selectionPanelRequest || !multipleSelectedBookmarks.length) return;

  const vbBookmarksPanel = $createElement('vb-bookmarks-panel', {
    id: 'bookmarks-panel',
    class: 'bookmarks-panel'
  });
  vbBookmarksPanel.selectedFolder = getCurrentFolderId() || settings.defaultFolderId;
  vbBookmarksPanel.selectedParentFolders = multipleSelectedBookmarks.map(bookmark => bookmark.parentId);
  vbBookmarksPanel.allowThumbnailUpdates = !isFastMode(settings.$) && Bookmarks.isDefaultFolder();
  vbBookmarksPanel.folders = folders;

  document.body.append(vbBookmarksPanel);
  vbBookmarksPanel.show();
}

async function hideControlMultiplyBookmarks() {
  selectionPanelRequest += 1;
  const vbBookmarksPanel = document.getElementById('bookmarks-panel');
  // we need reset reset lastSelectedBookmark
  lastSelectedBookmark = null;

  multipleSelectedBookmarks.forEach(bookmark => delete bookmark.dataset.selected);
  multipleSelectedBookmarks.length = 0;

  dispatchSelectedBookmarks();

  if (!vbBookmarksPanel || vbBookmarksPanel.dataset.closing) return;
  vbBookmarksPanel.dataset.closing = 'true';
  await vbBookmarksPanel.hide();
  vbBookmarksPanel.remove();
}

function handleMultipleBookmarks(evt) {
  const { action, destFolder } = evt.detail;

  if (!action) return;
  if (action === 'update_thumbnails' && !Bookmarks.isDefaultFolder()) {
    return;
  }

  switch (action) {
    case 'open_all':
    case 'open_all_window':
    case 'new_window_incognito': openSelectedBookmarks(multipleSelectedBookmarks, action); break;
    case 'remove': removeSelectedBookmarks(multipleSelectedBookmarks); break;
    case 'update_thumbnails': updateSelectedThumbnails(multipleSelectedBookmarks); break;
    case 'move_bookmarks': movedSelectedBookmarks(multipleSelectedBookmarks, destFolder); break;
    default: break;
  }
}

async function movedSelectedBookmarks(multipleSelectedBookmarks, destFolder) {
  await Bookmarks.moveSelectedBookmarks(multipleSelectedBookmarks, destFolder);
  hideControlMultiplyBookmarks();
}

async function updateSelectedThumbnails(multipleSelectedBookmarks) {
  if (!(await Bookmarks.checkHostPermissions())) {
    return;
  }

  await Bookmarks.updateSelectedThumbnails(multipleSelectedBookmarks);
  hideControlMultiplyBookmarks();
}

function handlePopstate(event) {
  // when navigating through the history
  // hide the context menu or the modal window if they are active
  ctxMenuEl.close();
  const popup = document.getElementById('popup');
  if (popup?.instance) {
    // Close in stack order, including Back during a popup's opening animation.
    popup.addEventListener('gmodal:close', () => modalApi.close(), { once: true });
    popup.addEventListener('gmodal:open', () => popup.instance?.close(), { once: true });
    popup.instance.close();
  } else {
    modalApi.close();
  }
  restoreFolderFromHistory(event.state);
}

function handleBeforeUnload(evt) {
  // if generate thumbs exist
  // if (bookmarksToDelete.size > 0) {
  browser.runtime.sendMessage({
    bookmarksToDelete
  });
  // }

  if (localStorage.getItem('update_thumbnails') !== null && isGenerateThumbs)
    return evt.returnValue = 'Are you shure?';
}

function handlePagehide() {
  snowController?.destroy();
  snowController = null;

  // remove flag from storage to unlock button generate
  if (isGenerateThumbs) {
    localStorage.removeItem('update_thumbnails');
  }

  // browser.runtime.sendMessage({
  //   bookmarksToDelete
  // });
}

function handleUpdateStorage(e) {
  // If several tabs are open, on the rest of them we will update the attribute at the button
  if (e.key === 'update_thumbnails' && generateThumbsBtn) {
    setThumbnailUpdateButtonActive(Boolean(e.newValue));
  }
}

async function handleGenerateThumbs() {
  await startGenerateThumbs(this);
}

async function startGenerateThumbs(trigger = null) {
  if (!updateThumbnailControls()) return;

  if (!(await Bookmarks.checkHostPermissions())) {
    return;
  }

  // method to start generating all bookmark thumbnails
  if (trigger?.hasAttribute('disabled') || localStorage.getItem('update_thumbnails') !== null) return;

  Bookmarks.autoUpdateThumb();
}

async function handleDelegateClick(evt) {
  if (evt.target.closest('[data-empty-search-reset]')) {
    document.querySelector('vb-header')?.resetNode?.click();
    document.querySelector('vb-header')?.inputNode?.focus();
    return;
  }
  const searchFolder = evt.target.closest('[data-search-folder-id]');

  if (searchFolder) {
    evt.preventDefault();
    navigateToFolder(searchFolder.dataset.searchFolderId, true);
  } else if (evt.target.closest('#bookmark-back')) {
    evt.preventDefault();
    navigateToFolder(container.dataset.parentFolder);
  } else if (evt.target.closest('#add')) {
    evt.preventDefault();
    await prepareModal();
    modalApi.open();
  } else if (evt.target.closest('.bookmark__action')) {
    evt.preventDefault();
    evt.stopPropagation();
    ctxMenuEl.trigger(evt);
  } else if (evt.target.closest('[data-folder-id]')) {
    evt.preventDefault();
    navigateToFolder(evt.target.closest('[data-folder-id]').dataset.folderId);
  } else if (evt.target.closest('.bookmark')) {
    const bookmark = evt.target.closest('.bookmark');
    const url = bookmark.href;
    if (eventMatchesSelectionModifier(evt, settings.effective.keyboard_shortcuts.select_multiple_bookmarks)) {
      evt.preventDefault();
      return;
    }

    if (bookmark.isFolder && !evt.shiftKey && !evt.ctrlKey && !evt.metaKey && !evt.altKey) {
      evt.preventDefault();
      navigateToFolder(bookmark.id);
      return;
    }

    if (!bookmark.isFolder) incrementBookmarkUsage(bookmark);

    if (checkLocalProtocol(url) && !evt.shiftKey) {
      evt.preventDefault();
      openLocalProtocol(url);
    }
  }
}

function handleOpenMousemiddle(evt) {
  if (evt.target.closest('.bookmark') && evt.button === 1) {
    const bookmark = evt.target.closest('.bookmark');
    const url = bookmark.href;

    if (!bookmark.isFolder) incrementBookmarkUsage(bookmark);

    if (checkLocalProtocol(url)) {
      evt.preventDefault();
      openLocalProtocol(url);
    }
  }
}

function checkLocalProtocol(url) {
  return LOCAL_PROTOCOLS.some(proto => url.startsWith(proto));
}

function openLocalProtocol(url) {
  const open = settings.effective.open_bookmarks_newtab ? browser.tabs.create : browser.tabs.update;

  open({
    url
  });
}

function handleMenuOpen(evt) {
  // when opening the context menu,
  // hide the quick action bar to avoid side effects
  hideControlMultiplyBookmarks();

  let items;
  if (evt.detail.isFolder) {
    items = CONTEXT_MENU.filter(item => !item.isBookmark);
  } else {
    items = CONTEXT_MENU.filter(item => !item.isFolder);
  }
  // render menu items
  ctxMenuEl.listItems = items;
}

async function handleMenuSelection(evt) {
  const target = evt.detail.trigger;
  const action = evt.detail.selection;

  switch (action) {
    case 'new_window':
    case 'new_window_incognito':
      if (!target.isFolder) incrementBookmarkUsage(target);
      openWindow(target.href, action);
      break;
    case 'open_all':
    case 'open_all_window':
      openAll(target.id, action);
      break;
    case 'new_tab':
      if (!target.isFolder) incrementBookmarkUsage(target);
      openTab(target.href);
      break;
    case 'rename':
      startInlineRename(target);
      break;
    case 'edit':
      await prepareModal(target);
      modalApi.open();
      break;
    case 'copy_link':
      $copyStr(target.href);
      Toast.show(getMessage('notice_link_copied'));
      break;
    case 'remove': {
      Bookmarks.removeBookmark(target, target.isFolder);
      break;
    }
  }
}

async function handleUploadScreen(evt) {
  evt.preventDefault();

  const input = evt.target;
  const file = input.files[0];
  const { id } = input.dataset;
  const bookmark = document.getElementById(`vb-${id}`);

  if (!file) return;

  input.value = '';
  const blob = new Blob([new Uint8Array(await file.arrayBuffer())], {
    type: file.type
  });

  if (id === 'New') {
    pendingThumbnailBlob = blob;
    pendingThumbnailSource = 'local';
    delete input.dataset.modal;
    showModalBlob(blob);
    handleThumbnailSourceChange();
    return true;
  }

  if (!bookmark) return;

  if (!await Bookmarks.uploadScreen(bookmark, blob)) {
    modalImageOperation?.error(getMessage('thumbnail_error_reason_storage'));
    return false;
  }
  if (input.dataset.modal === 'true') {
    delete input.dataset.modal;
    thumbnailSource.value = 'local';
    handleThumbnailSourceChange();
    await showModalThumbnail(id);
  }
  return true;
}

async function readClipboardImage() {
  try {
    const [clipboardItem] = await navigator.clipboard.read();
    const imageType = clipboardItem.types.find(type => type.startsWith('image/'));

    if (!imageType) {
      return null;
    }

    return await clipboardItem.getType(imageType);
  } catch (err) {
    return null;
  }
}

function showModalBlob(blob, id = null) {
  const imgElement = customScreen.querySelector('img');
  const image = URL.createObjectURL(blob);

  showModalImage(image, id);
  imgElement.onload = () => URL.revokeObjectURL(image);
}

function showModalImage(image, id = null) {
  const imgElement = customScreen.querySelector('img');
  customScreen.style.display = 'block';
  imgElement.onload = null;
  imgElement.src = image;
  if (id) {
    resetCustomImageButton.setAttribute('data-bookmark', id);
  } else {
    resetCustomImageButton.removeAttribute('data-bookmark');
  }
  deleteThumbnailButton.disabled = false;
}

async function showModalThumbnail(id, showStoredImage = true) {
  const imageData = await ImageDB.get(id);
  const source = resolveThumbnailSource(imageData, settings.effective.thumbnail_source);
  if (!canUseStoredThumbnail(imageData, source) || !showStoredImage) {
    const bookmark = document.getElementById(`vb-${id}`);
    if (bookmark?.url && source === 'favicon') {
      const size = Number(thumbnailImageSize.value) || settings.effective.favicon_size;
      showModalImage(faviconURL(bookmark.url, size));
    } else {
      customScreen.style.display = '';
    }
    deleteThumbnailButton.disabled = true;
    return;
  }

  showModalBlob(imageData.blob, id);
}

function getModalBookmark() {
  return document.getElementById(`vb-${form.getAttribute('data-action')}`);
}

async function handleCaptureThumbnail() {
  const selectedSource = thumbnailSource.value;
  const source = selectedSource === 'inherit'
    ? settings.effective.thumbnail_source
    : selectedSource;
  const sourceOverride = selectedSource !== 'inherit';
  const bookmark = getModalBookmark();
  const pageUrl = urlField.value.trim();
  const remoteUrl = thumbnailUrl.value.trim();
  const requestUrl = source === 'url' ? remoteUrl : pageUrl;
  const validation = validateThumbnailRequest(requestUrl, source);

  if (!bookmark) {
    if (!pageUrl || !urlField.checkValidity()) {
      urlField.reportValidity();
      return;
    }
    if (source === 'url' && (!remoteUrl || !thumbnailUrl.checkValidity())) {
      thumbnailUrl.reportValidity();
      return;
    }
    if (!validation.success) {
      showThumbnailError(validation, { operation: source, url: requestUrl });
      return;
    }

    const permission = await Bookmarks.checkHostPermissions();
    if (!permission) {
      modalImageOperation?.error(getMessage('notice_host_permissions'));
      return;
    }

    const blob = source === 'site'
      ? await Bookmarks.captureThumbnailBlob(pageUrl, permission)
      : await Bookmarks.fetchThumbnailBlob(
        source === 'favicon' ? pageUrl : remoteUrl,
        permission,
        {
          source,
          sourceUrl: source === 'favicon' ? pageUrl : remoteUrl
        }
      );
    if (blob) {
      pendingThumbnailBlob = blob;
      pendingThumbnailSource = source;
      showModalBlob(blob);
      handleThumbnailSourceChange();
      return true;
    }
    modalImageOperation?.error(getMessage('thumbnail_error_reason_unknown'));
    return;
  }

  if (['site', 'favicon'].includes(source) && (!pageUrl || !urlField.checkValidity())) {
    urlField.reportValidity();
    return;
  }
  if (source === 'url' && (!remoteUrl || !thumbnailUrl.checkValidity())) {
    thumbnailUrl.reportValidity();
    return;
  }
  if (!validation.success) {
    showThumbnailError(validation, { operation: source, url: requestUrl });
    return;
  }

  const progressToast = Toast.show({
    message: getMessage('notice_thumbnail_updating'),
    delay: 0
  });
  bookmark.hasOverlay = true;

  try {
    let response;
    if (source === 'site') {
      const permission = await Bookmarks.checkHostPermissions();
      if (!permission) {
        modalImageOperation?.error(getMessage('notice_host_permissions'));
        return;
      }
      const blob = await Bookmarks.captureThumbnailBlob(pageUrl, permission);
      if (blob) {
        const saved = await Bookmarks.uploadScreen(bookmark, blob, {
          source: 'site',
          sourceOverride,
          custom: false,
          showNotice: false
        });
        response = { success: saved === true };
      }
    } else if (source === 'url') {
      const permission = await Bookmarks.checkHostPermissions();
      if (!permission) {
        modalImageOperation?.error(getMessage('notice_host_permissions'));
        return;
      }
      response = await Bookmarks.setRemoteThumbnail(bookmark, remoteUrl, false);
    } else if (source === 'favicon') {
      const permission = await Bookmarks.checkHostPermissions();
      if (!permission) {
        modalImageOperation?.error(getMessage('notice_host_permissions'));
        return;
      }
      response = await Bookmarks.setFaviconThumbnailSource(
        bookmark,
        pageUrl,
        false,
        { sourceOverride }
      );
    }

    if (response && !response.warning && response.success !== false) {
      form.dataset.oldThumbnailSource = selectedSource;
      form.dataset.oldThumbnailUrl = remoteUrl;
      if (['site', 'favicon'].includes(source)) {
        form.dataset.oldUrl = pageUrl;
      }
      form.dataset.thumbnailHasImage = 'true';
      handleThumbnailSourceChange();
      await showModalThumbnail(bookmark.id);
      Toast.show(getMessage('notice_thumb_image_updated'));
      return true;
    } else {
      modalImageOperation?.error(getMessage('thumbnail_error_reason_unknown'));
      bookmark.classList.add('is-thumbnail-error');
      window.setTimeout(() => bookmark.classList.remove('is-thumbnail-error'), 1800);
      if (source !== 'site') {
        showThumbnailError(response, { operation: source, url: requestUrl });
      }
    }
  } finally {
    bookmark.hasOverlay = false;
    progressToast.close();
  }
}

function handleModalUploadThumbnail() {
  upload.dataset.id = form.getAttribute('data-action');
  upload.dataset.modal = 'true';
  upload.click();
}

async function handleModalPasteThumbnail() {
  if (!(await containsPermissions({ permissions: ['clipboardRead'] }))) return;

  const blob = await readClipboardImage();
  if (!blob) {
    modalImageOperation?.error(getMessage('thumbnail_error_reason_not_image'));
    return;
  }

  const bookmark = getModalBookmark();
  if (!bookmark) {
    pendingThumbnailBlob = blob;
    pendingThumbnailSource = 'local';
    showModalBlob(blob);
    handleThumbnailSourceChange();
    return true;
  }

  if (!await Bookmarks.uploadScreen(bookmark, blob)) {
    modalImageOperation?.error(getMessage('thumbnail_error_reason_storage'));
    return false;
  }
  thumbnailSource.value = 'local';
  handleThumbnailSourceChange();
  await showModalThumbnail(bookmark.id);
  return true;
}

function handleModalDeleteThumbnail(evt) {
  return handleResetThumb.call(evt.currentTarget, evt);
}

function handleCloseModal() {
  document.querySelector('#thumbnailActions > .image-feedback')?.replaceChildren();
  modal.classList.remove('has-edit', 'has-add');
  customScreen.style.display = '';
  delete form.dataset.oldUrl;
  delete form.dataset.oldThumbnailSource;
  delete form.dataset.oldThumbnailUrl;
  delete form.dataset.thumbnailHasImage;
  delete form.dataset.thumbnailEnabled;
  delete form.dataset.createdBookmarkId;
  pendingThumbnailBlob = null;
  pendingThumbnailSource = null;
  deleteThumbnailButton.disabled = true;
  form.reset();
}

function handleThumbnailSourceChange(event) {
  if (event?.type === 'change') {
    document.querySelector('#thumbnailActions > .image-feedback')?.replaceChildren();
  }
  const enabled = form.dataset.thumbnailEnabled === 'true';
  if (!enabled) {
    document.getElementById('thumbnailSourceWrap').hidden = true;
    thumbnailUrlWrap.hidden = true;
    thumbnailUrl.required = false;
    faviconOptionsWrap.hidden = true;
    thumbnailSizeWrap.hidden = true;
    thumbnailActions.hidden = true;
    customScreen.style.display = '';
    resetCustomImageButton.hidden = true;
    return;
  }

  resetCustomImageButton.hidden = false;
  const selectedSource = thumbnailSource.value;
  const source = selectedSource === 'inherit'
    ? settings.effective.thumbnail_source
    : selectedSource;
  const isNew = form.getAttribute('data-action') === 'New';
  const isUrl = source === 'url';
  const isLocal = source === 'local';
  const isRefreshable = ['site', 'url', 'favicon'].includes(source);

  thumbnailSizeWrap.hidden = false;
  faviconOptionsWrap.hidden = source !== 'favicon';
  thumbnailUrlWrap.hidden = !isUrl;
  thumbnailUrl.required = isUrl;
  captureThumbnailButton.hidden = !isRefreshable;
  captureThumbnailButton.textContent = getMessage(
    isNew && source === 'site' ? 'thumbnail_source_site' : 'contextmenu_capture'
  );
  uploadThumbnailButton.hidden = !isLocal;
  uploadThumbnailButton.textContent = getMessage(isLocal
    && (pendingThumbnailBlob || form.dataset.thumbnailHasImage === 'true') ? 'image_replace' : 'contextmenu_upload');
  pasteThumbnailButton.hidden = !isLocal;
  deleteThumbnailButton.hidden = false;
  resetCustomImageButton.hidden = false;
  thumbnailActions.hidden = false;

  if (isNew) {
    const hasMatchingPreview = pendingThumbnailBlob && pendingThumbnailSource === source;
    customScreen.style.display = hasMatchingPreview ? 'block' : '';
  }
}

async function removeSelectedBookmarks(multipleSelectedBookmarks) {
  // if (!settings.effective.without_confirmation) {
  //   const confirmAction = await confirmPopup(getMessage('confirm_delete_selected_bookmarks'));
  //   if (!confirmAction) return;
  // }
  // await Promise.all(
  //   multipleSelectedBookmarks.map(bookmark => {
  //     return Bookmarks.removeFromBrowser(bookmark, bookmark.isFolder);
  //   })
  // );

  const selectedBookmarks = [...multipleSelectedBookmarks];
  const confirm = await Bookmarks.removeMultipleBookmarks(selectedBookmarks);
  confirm && hideControlMultiplyBookmarks();
}

function openSelectedBookmarks(multipleSelectedBookmarks, action) {
  if (['open_all_window', 'new_window_incognito'].includes(action)) {
    const isIncognitoMode = action === 'new_window_incognito';
    browser.windows.create({
      focused: true,
      state: 'maximized',
      incognito: isIncognitoMode
    })
      .then(win => {
        multipleSelectedBookmarks.forEach(bookmark => {
          if (!bookmark.isFolder) incrementBookmarkUsage(bookmark);
          openTab(bookmark.url, { windowId: win.id });
        });
      })
      .catch(() => {
        isIncognitoMode && $notifications(getMessage('incognito_access_note'));
      });
  } else if (action === 'open_all') {
    multipleSelectedBookmarks.forEach(bookmark => {
      if (!bookmark.isFolder) incrementBookmarkUsage(bookmark);
      openTab(bookmark.url);
    });
  }
}

/**
 * Open all bookmarks from a folder
 * @param {string} id - folder id
 * @param {string} action - action to run
 */
function openAll(id, action) {
  getSubTree(id)
    .then(childrens => {
      if (!childrens.length) return;

      const bookmarks = flattenArrayBookmarks(childrens);

      if (action === 'open_all_window') {
        browser.windows.create({
          focused: true
        })
          .then(win => {
            bookmarks.forEach(bookmark => {
              incrementBookmarkUsage(bookmark);
              openTab(bookmark.url, { windowId: win.id });
            });
          });
      } else {
        bookmarks.forEach(bookmark => {
          incrementBookmarkUsage(bookmark);
          openTab(bookmark.url);
        });
      }
    });
}

/**
 * Open a bookmark in a new window
 * @param {string} url - bookmark URL
 * @param {string} action - action to run
 */
function openWindow(url, action) {
  const isIncognitoMode = action === 'new_window_incognito';

  browser.windows.create({
    url: url,
    state: 'maximized',
    incognito: isIncognitoMode
  })
    .catch(() => {
      isIncognitoMode && $notifications(getMessage('incognito_access_note'));
    });
}

/**
 * Open a bookmark in a new tab
 * @param {string} url - bookmark URL
 * @param {object} [options={}] - options for creating a tab
 * @param {boolean} [options.active]
 * @param {number} [options.index]
 * @param {number} [options.openerTabId]
 * @param {boolean} [options.pinned]
 * @param {string} [options.url]
 * @param {number} [options.windowId]
 */
function openTab(url, options = {}) {
  if (url.startsWith('#')) {
    url = `newtab.html${url}`;
  }

  const defaults = {
    url: url,
    active: false
  };
  try {
    browser.tabs.create({
      ...defaults,
      ...options
    });
  } catch (e) {}
}

function getModalFaviconPreferences() {
  const downloadPreference = faviconDownloadPreference.value;
  let downloadFavicon = null;
  if (downloadPreference === 'download') downloadFavicon = true;
  if (downloadPreference === 'chrome') downloadFavicon = false;

  return { downloadFavicon };
}

function getModalThumbnailSize() {
  return getThumbnailSizeOverride(thumbnailImageSize.value);
}

function usesDownloadedFavicon(preferences = getModalFaviconPreferences()) {
  return shouldDownloadFavicon(preferences, settings.effective.download_favicons_by_default);
}

let modalImageOperation = null;

function showThumbnailError(response, context) {
  modalImageOperation?.error(getMessage('thumbnail_error_reason_unknown'));
  return showThumbnailErrorNotice(response, context);
}

function withModalImageFeedback(handler, button) {
  return async function run(event) {
    if (handler === handleUploadScreen && event.target.dataset.modal !== 'true') {
      return withThumbnailErrors(handler).call(this, event);
    }
    const file = event?.target?.files?.[0];
    const retryEvent = file ? {
      preventDefault() { /* The original change event is already handled. */ },
      target: { files: [file], dataset: { ...event.target.dataset }, value: '' }
    } : null;
    const host = document.getElementById('thumbnailActions');
    const operation = beginImageOperation(host, button, () => retryEvent ? run.call(this, retryEvent) : button.click());
    if (!operation) return;
    modalImageOperation = operation;
    const fileName = file?.name || '';
    try {
      const success = await handler.call(this, event);
      if (success) operation.success(fileName);
    } catch {
      operation.error(getMessage('thumbnail_error_reason_unknown'));
    } finally {
      operation.finish();
      modalImageOperation = null;
      handleThumbnailSourceChange();
    }
  };
}

function withThumbnailErrors(handler) {
  return async function(...args) {
    try {
      return await handler.apply(this, args);
    } catch (error) {
      showThumbnailError(createThumbnailFailure('STORE_FAILED', { url: urlField.value }));
    }
  };
}

async function handleSubmitForm(evt) {
  evt.preventDefault();
  if (bookmarkSubmitPending) return;
  bookmarkSubmitPending = true;
  const saveButton = document.getElementById('saveBookmarkBtn');
  saveButton.disabled = true;
  try {
    return await saveBookmarkForm(evt);
  } finally {
    bookmarkSubmitPending = false;
    saveButton.disabled = false;
  }
}

async function saveBookmarkForm(evt) {
  const form = evt.target;
  evt.preventDefault();
  const id = form.dataset.createdBookmarkId || form.getAttribute('data-action');
  const title = form.title.value.trim();
  const url = form.url.value.trim();
  const destinationFolderId = id === 'New' || form.dataset.createdBookmarkId
    ? container.dataset.folder
    : modalSelectFolders.value;
  const thumbnailEnabled = !isFastMode(settings.$) && Bookmarks.isDefaultFolder(destinationFolderId);
  const thumbnailSourceSelection = form.thumbnailSource.value;
  const thumbnailSourceValue = thumbnailSourceSelection === 'inherit'
    ? settings.effective.thumbnail_source
    : thumbnailSourceSelection;
  const thumbnailSourceOverride = thumbnailSourceSelection !== 'inherit';
  const thumbnailUrlValue = form.thumbnailUrl.value.trim();
  const faviconPreferences = getModalFaviconPreferences();
  const downloadFavicon = usesDownloadedFavicon(faviconPreferences);
  const thumbnailSize = getModalThumbnailSize();
  const titleSize = getBookmarkTitleSizeOverride(form.bookmarkTitleSize.value);
  const siteValidation = validateThumbnailRequest(url, 'site');
  const remoteUrlValidation = validateThumbnailRequest(thumbnailUrlValue, 'url');
  const faviconValidation = validateThumbnailRequest(url, 'favicon');
  const shouldCaptureSite = thumbnailEnabled && thumbnailSourceValue === 'site' && (
    id === 'New'
      ? pendingThumbnailSource !== 'site'
      : form.dataset.oldThumbnailSource !== thumbnailSourceSelection
        || form.dataset.oldUrl !== url
        || form.dataset.thumbnailHasImage !== 'true'
  ) && siteValidation.success;
  const shouldFetchUrl = thumbnailEnabled && thumbnailSourceValue === 'url' && (
    id === 'New'
      ? pendingThumbnailSource !== 'url'
      : form.dataset.oldThumbnailSource !== 'url'
        || form.dataset.oldThumbnailUrl !== thumbnailUrlValue
        || form.dataset.thumbnailHasImage !== 'true'
  ) && remoteUrlValidation.success;
  const shouldFetchFavicon = thumbnailEnabled && thumbnailSourceValue === 'favicon' && downloadFavicon && (
    id === 'New'
      ? pendingThumbnailSource !== 'favicon'
      : form.dataset.oldThumbnailSource !== thumbnailSourceSelection
        || form.dataset.oldUrl !== url
        || form.dataset.thumbnailHasImage !== 'true'
  ) && faviconValidation.success;

  let bookmark;
  let thumbnailPermission = false;

  if (
    url
    && (shouldFetchUrl || shouldCaptureSite || shouldFetchFavicon)
  ) {
    thumbnailPermission = await Bookmarks.checkHostPermissions();
    if (!thumbnailPermission) return;
  }

  if (id !== 'New') {
    const newLocation = form.dataset.createdBookmarkId ? container.dataset.folder : modalSelectFolders.value;
    bookmark = await Bookmarks.updateBookmark(id, title, url, newLocation);
  } else {
    bookmark = await Bookmarks.createBookmark(title, url);
    form.dataset.createdBookmarkId = bookmark.id;
  }

  if (bookmark && !settings.effective.show_last_opened_folder) {
    await Bookmarks.setTextPreferences(bookmark, { titleSize });
  }

  if (bookmark && thumbnailEnabled) {
    await Bookmarks.setThumbnailSize(bookmark, thumbnailSize);
  }

  if (bookmark && !isFastMode(settings.$) && !settings.effective.show_last_opened_folder) {
    if (!thumbnailEnabled) {
      await Bookmarks.removeThumbnail(bookmark.id, bookmark.isFolder);
    } else if (thumbnailSourceSelection === 'inherit') {
      await Bookmarks.setInheritedThumbnailSource(bookmark);

      if (url && thumbnailSourceValue === 'site') {
        if (pendingThumbnailBlob && pendingThumbnailSource === 'site') {
          await Bookmarks.uploadScreen(bookmark, pendingThumbnailBlob, {
            source: 'site',
            sourceOverride: false,
            custom: false,
            showNotice: false
          });
        } else if (shouldCaptureSite && thumbnailPermission) {
          Bookmarks.createScreen(bookmark, thumbnailPermission, { sourceOverride: false });
        }
      } else if (url && thumbnailSourceValue === 'favicon') {
        const shouldResetFavicon = id !== 'New' && (
          form.dataset.oldThumbnailSource !== 'inherit'
          || form.dataset.oldUrl !== url
        );
        if (shouldResetFavicon) {
          await Bookmarks.clearCachedThumbnail(bookmark, 'favicon', false);
        }
        await Bookmarks.setFaviconPreferences(
          bookmark,
          faviconPreferences,
          { sourceOverride: false }
        );

        if (pendingThumbnailBlob && pendingThumbnailSource === 'favicon') {
          await Bookmarks.uploadScreen(bookmark, pendingThumbnailBlob, {
            source: 'favicon',
            sourceOverride: false,
            sourceUrl: url,
            showNotice: false
          });
        } else if (shouldFetchFavicon && thumbnailPermission) {
          Bookmarks.setFaviconThumbnailSource(
            bookmark,
            bookmark.url,
            true,
            { sourceOverride: false }
          );
        }
      }
    } else if (thumbnailSourceValue === 'local') {
      if (pendingThumbnailBlob && pendingThumbnailSource === 'local') {
        await Bookmarks.uploadScreen(bookmark, pendingThumbnailBlob);
      } else {
        await Bookmarks.setLocalThumbnailSource(bookmark.id);
      }
    } else if (url && thumbnailSourceValue === 'site' && thumbnailPermission) {
      if (shouldCaptureSite) {
        Bookmarks.createScreen(bookmark, thumbnailPermission);
      }
    } else if (
      url
      && thumbnailSourceValue === 'site'
      && pendingThumbnailBlob
      && pendingThumbnailSource === 'site'
    ) {
      await Bookmarks.uploadScreen(bookmark, pendingThumbnailBlob, {
        source: 'site',
        sourceOverride: thumbnailSourceOverride,
        custom: false,
        showNotice: false
      });
    } else if (url && thumbnailSourceValue === 'url') {
      if (pendingThumbnailBlob && pendingThumbnailSource === 'url') {
        await Bookmarks.uploadScreen(bookmark, pendingThumbnailBlob, {
          source: 'url',
          sourceOverride: thumbnailSourceOverride,
          sourceUrl: thumbnailUrlValue,
          showNotice: false
        });
      } else if (shouldFetchUrl && thumbnailPermission) {
        Bookmarks.setRemoteThumbnail(bookmark, thumbnailUrlValue);
      }
    } else if (url && thumbnailSourceValue === 'favicon') {
      const shouldResetFavicon = id !== 'New' && (
        form.dataset.oldThumbnailSource !== 'favicon'
        || form.dataset.oldUrl !== url
      );
      if (shouldResetFavicon) {
        await Bookmarks.clearCachedThumbnail(bookmark, 'favicon', thumbnailSourceOverride);
      }
      await Bookmarks.setFaviconPreferences(
        bookmark,
        faviconPreferences,
        { sourceOverride: thumbnailSourceOverride }
      );

      if (pendingThumbnailBlob && pendingThumbnailSource === 'favicon') {
        await Bookmarks.uploadScreen(bookmark, pendingThumbnailBlob, {
          source: 'favicon',
          sourceOverride: thumbnailSourceOverride,
          sourceUrl: url,
          showNotice: false
        });
      } else if (shouldFetchFavicon && thumbnailPermission) {
        Bookmarks.setFaviconThumbnailSource(bookmark);
      }
    }
  }

  if (bookmark) {
    // Glory Modal ignores close() during its opening transition. A fast save
    // must wait for opening to finish instead of losing the close request.
    await modalReady;
    modalApi.close();
  }
}

async function handleResetThumb(evt) {
  if (!settings.effective.without_confirmation) {
    const confirmAction = await confirmPopup(getMessage('confirm_delete_image'));
    if (!confirmAction) return;
  }

  evt.preventDefault();
  const id = this.getAttribute('data-bookmark') || form.getAttribute('data-action');

  if (id === 'New') {
    pendingThumbnailBlob = null;
    pendingThumbnailSource = null;
    customScreen.style.display = '';
    deleteThumbnailButton.disabled = true;
    return;
  }

  const bookmark = document.getElementById(`vb-${id}`);
  if (!bookmark) return;

  const selectedSource = thumbnailSource.value;
  const source = selectedSource === 'inherit'
    ? settings.effective.thumbnail_source
    : selectedSource;
  await Bookmarks.clearCachedThumbnail(bookmark, source, selectedSource !== 'inherit');
  form.dataset.thumbnailHasImage = 'false';
  customScreen.style.display = '';
  deleteThumbnailButton.disabled = true;
  handleThumbnailSourceChange();
}

async function prepareModal(target) {
  document.querySelector('#thumbnailActions > .image-feedback')?.replaceChildren();
  // Reset stale values and validation state before filling the edit form.
  // Resetting in gmodal:beforeopen cleared values populated by this async function.
  form.reset();

  if (target) {
    bookmarkTitleSize.closest('.group').hidden = settings.effective.show_last_opened_folder;
    modal.classList.add('has-edit');

    const bookmarkNode = await get(target.id).catch(err => console.warn(err));
    if (!bookmarkNode) return;

    const { id, url, parentId } = bookmarkNode[0];
    const title = bookmarkNode[0].title;
    const thumbnailEnabled = !isFastMode(settings.$) && Bookmarks.isDefaultFolder(parentId);
    const imageData = thumbnailEnabled ? await ImageDB.get(id) : null;
    form.setAttribute('data-action', id);
    form.dataset.thumbnailEnabled = String(thumbnailEnabled);

    // generate bookmark folder list
    modalSelectFolders.setAttribute('parent-folder-id', parentId);
    modalSelectFolders.setAttribute('bookmark-id', id);
    modalSelectFolders.folders = await getFolders();

    const pastePermission = await containsPermissions({ permissions: ['clipboardRead'] });
    pasteThumbnailButton.disabled = pastePermission
      ? !(await checkClipboardImage())
      : true;

    modalHead.textContent = getMessage('edit_bookmark');
    titleField.value = title;
    const textPreferences = Bookmarks.getTextPreferences(id);
    bookmarkTitleSize.value = textPreferences.titleSize ?? '';
    bookmarkTitleSize.placeholder = String(settings.effective.bookmark_title_size);

    if (url) {
      urlWrap.style.display = '';
      urlField.value = url;
      form.dataset.oldUrl = url;
      thumbnailSource.value = getThumbnailSourceOverride(imageData);
      const resolvedThumbnailSource = resolveThumbnailSource(
        imageData,
        settings.effective.thumbnail_source
      );
      form.dataset.oldThumbnailSource = thumbnailSource.value;
      form.dataset.oldThumbnailUrl = imageData?.source === 'url' ? imageData.sourceUrl : '';
      form.dataset.thumbnailHasImage = String(
        canUseStoredThumbnail(imageData, resolvedThumbnailSource)
      );
      thumbnailUrl.value = imageData?.source === 'url' ? imageData.sourceUrl : '';
      faviconDownloadPreference.value = imageData?.downloadFavicon === true
        ? 'download'
        : imageData?.downloadFavicon === false ? 'chrome' : 'inherit';
      const savedThumbnailSize = imageData?.thumbnailSize ?? imageData?.faviconSize;
      thumbnailImageSize.value = getThumbnailSizeOverride(savedThumbnailSize) || '';
      thumbnailImageSize.placeholder = String(settings.effective.favicon_size);
      document.getElementById('thumbnailSourceWrap').hidden = false;
      handleThumbnailSourceChange();
      if (thumbnailEnabled) {
        await showModalThumbnail(id);
      }
    } else {
      urlWrap.style.display = 'none';
      thumbnailSource.value = 'local';
      document.getElementById('thumbnailSourceWrap').hidden = true;
      thumbnailUrlWrap.hidden = true;
      handleThumbnailSourceChange();
    }
  } else {
    modal.classList.add('has-add');
    bookmarkTitleSize.closest('.group').hidden = settings.effective.show_last_opened_folder;
    modalHead.textContent = getMessage('add_bookmark');
    urlWrap.style.display = '';
    titleField.value = '';
    bookmarkTitleSize.value = '';
    bookmarkTitleSize.placeholder = String(settings.effective.bookmark_title_size);
    urlField.value = '';
    form.setAttribute('data-action', 'New');
    form.dataset.thumbnailEnabled = String(
      !isFastMode(settings.$) && Bookmarks.isDefaultFolder(container.dataset.folder)
    );
    thumbnailSource.value = 'inherit';
    thumbnailUrl.value = '';
    deleteThumbnailButton.disabled = true;
    document.getElementById('thumbnailSourceWrap').hidden = false;
    faviconDownloadPreference.value = 'inherit';
    thumbnailImageSize.value = '';
    thumbnailImageSize.placeholder = String(settings.effective.favicon_size);
    const pastePermission = await containsPermissions({ permissions: ['clipboardRead'] });
    pasteThumbnailButton.disabled = pastePermission
      ? !(await checkClipboardImage())
      : true;
    handleThumbnailSourceChange();
  }
}

function preparePageCascade() {
  if (!settings.effective.page_cascade_enabled) return 0;

  const duration = settings.effective.page_cascade_duration;
  const items = Array.from(document.querySelectorAll('#bookmarks > *'));
  const { itemDuration, delays, totalDuration } = calculateCascadeTiming(
    items,
    settings.effective.page_cascade_mode,
    duration
  );

  document.documentElement.style.setProperty('--page-cascade-item-duration', `${itemDuration}ms`);
  items.forEach((item, index) => {
    item.style.setProperty('--page-cascade-delay', `${delays[index]}ms`);
  });
  document.body.classList.add('page-cascade-prepared');
  return totalDuration;
}

async function revealPage() {
  const cascadeDuration = preparePageCascade();
  await waitForStablePaint({ forcePaint: forceBackdropPaint });

  const curtain = document.getElementById('page_reveal');
  const curtainHidden = waitForOpacityTransition(curtain);

  if (cascadeDuration) document.body.classList.add('page-entering');
  document.body.classList.remove('page-loading');
  document.body.classList.add('page-revealing');
  resolvePageRevealStarted();

  await curtainHidden;
  document.body.classList.remove('page-revealing');
  document.body.classList.add('page-ready');

  if (cascadeDuration) {
    window.setTimeout(
      () => document.body.classList.remove('page-entering', 'page-cascade-prepared'),
      cascadeDuration + 100
    );
  }
}

init()
  .catch(error => console.error('Could not initialize StartGrid', error))
  .finally(() => revealPage()
    .catch(error => console.error('Could not reveal StartGrid', error)));
