import { afterEach, describe, expect, it, jest } from '@jest/globals';

describe('options page structure', () => {
  afterEach(() => {
    delete global.browser;
    jest.resetModules();
  });

  it('organizes every option in one of six stable sections', async() => {
    global.browser = {
      i18n: { getMessage: key => key }
    };

    const { default: settingsList } = await import('../src/js/constants/settingsList');
    expect(settingsList.map(section => section.id)).toEqual([
      'appearance',
      'bookmarks',
      'search',
      'thumbnails',
      'controls',
      'data'
    ]);

    const settings = settingsList.flatMap(section => {
      return section.sections.flatMap(group => group.list);
    });
    const ids = settings.map(setting => setting.id);
    expect(ids).toHaveLength(82);
    expect(ids).toEqual(expect.arrayContaining([
      'bookmark_title_font', 'bookmark_title_bold', 'bookmark_title_italic'
    ]));
    expect(ids).toContain('sync_selection');
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('bookmark_title_size');
    expect(ids).toContain('bookmark_title_position');
    expect(ids).toContain('folder_marker_style');
    expect(ids).toContain('dial_horizontal_gap');
    expect(ids).toContain('dial_vertical_gap');
    expect(ids).toContain('dial_tile_size');
    expect(ids).toContain('thumbnail_source');
    expect(ids).not.toContain('dial_gap');
    expect(ids).not.toContain('page_entrance_effect');

    const sectionFor = id => settingsList.find(section => {
      return section.sections.some(group => group.list.some(setting => setting.id === id));
    })?.id;
    expect(sectionFor('navigation_sort_by')).toBe('search');
    expect(sectionFor('open_bookmarks_newtab')).toBe('bookmarks');
    expect(sectionFor('open_search_newtab')).toBe('search');
    expect(sectionFor('show_search')).toBe('appearance');
    expect(sectionFor('show_folder_picker')).toBe('appearance');
    expect(sectionFor('toolbar_background_blur')).toBe('appearance');
    expect(sectionFor('dial_background_blur')).toBe('appearance');
    expect(sectionFor('language')).toBe('appearance');
    expect(sectionFor('show_extension_icon')).toBe('appearance');
    expect(sectionFor('keyboard_shortcuts')).toBe('controls');
    expect(sectionFor('thumbnail_source')).toBe('thumbnails');
    expect(sectionFor('restore_sync')).toBe('data');

    const animations = settingsList[0].sections.find(group => group.key === 'settings_group_animations');
    const snowModeIndex = animations.list.findIndex(setting => setting.id === 'snow_mode');
    expect(animations.list.slice(snowModeIndex, snowModeIndex + 2)).toMatchObject([
      { id: 'snow_mode' }, { id: 'snow_behind_interface', type: 'switch' }
    ]);

    const controlsSection = settingsList.find(section => section.id === 'controls');
    expect(controlsSection.sections).toHaveLength(1);
    expect(controlsSection.sections[0].list.map(setting => setting.id))
      .toEqual(['keyboard_shortcuts']);
  });

  it('keeps reset actions in a dedicated danger group', async() => {
    global.browser = {
      i18n: { getMessage: key => key }
    };

    const { default: settingsList } = await import('../src/js/constants/settingsList');
    const dataSection = settingsList.find(section => section.id === 'data');
    const dangerGroup = dataSection.sections.find(group => group.danger);

    expect(dangerGroup.list.map(setting => setting.id)).toEqual([
      'restore_local',
      'restore_sync'
    ]);
  });
});
