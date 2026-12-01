const TILE_SELECTOR = '.bookmark, .bookmark-btn';

export function observeTileMask(grid) {
  const visibleTiles = new Set();
  const visibility = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting && target.parentElement === grid) visibleTiles.add(target);
      else visibleTiles.delete(target);
    }
  });
  const observeTile = tile => {
    if (tile.nodeType !== Node.ELEMENT_NODE || !tile.matches(TILE_SELECTOR)) return;
    // Cover a newly inserted tile while its first intersection is pending.
    visibleTiles.add(tile);
    visibility.observe(tile);
  };
  for (const tile of grid.children) observeTile(tile);

  const changes = new MutationObserver(records => {
    for (const { addedNodes, removedNodes } of records) {
      for (const tile of removedNodes) {
        if (tile.nodeType !== Node.ELEMENT_NODE) continue;
        visibility.unobserve(tile);
        visibleTiles.delete(tile);
      }
      for (const tile of addedNodes) observeTile(tile);
    }
  });
  changes.observe(grid, { childList: true });

  return {
    clear(context, viewportWidth, viewportHeight) {
      if (!visibleTiles.size) return;
      const radius = parseFloat(getComputedStyle(document.documentElement)
        .getPropertyValue('--bookmark-radius')) || 0;
      context.beginPath();
      for (const tile of visibleTiles) {
        if (tile.classList.contains('dragging')) continue;
        // A title placed outside the tile is separate from the tile surface.
        const surface = tile.dataset.titlePosition === 'outside'
          ? tile.querySelector(':scope > .bookmark__img') : tile;
        if (!surface) continue;
        const { left, top, right, bottom, width, height } = surface.getBoundingClientRect();
        if (!width || !height || right <= 0 || bottom <= 0 || left >= viewportWidth || top >= viewportHeight) {
          continue;
        }
        const scale = width / (surface.offsetWidth || width);
        context.roundRect(left, top, width, height, radius * scale);
      }
      context.save();
      context.fillStyle = '#000';
      context.globalCompositeOperation = 'destination-out';
      context.fill();
      context.restore();
    },
    disconnect() {
      changes.disconnect();
      visibility.disconnect();
    }
  };
}
