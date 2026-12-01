import { $imageLoaded } from '../../utils';
import { observeTileMask } from './tileMask';

const DEFAULTS = {
  total: 20,
  minSize: 7,
  maxSize: 24,
  image: 'snowflake.png',
  imageLoader: $imageLoaded
};

const randomMinMax = (min, max) => {
  let rand = min + Math.random() * (max + 1 - min);
  return Math.floor(rand);
};

class Snow {
  constructor(options) {
    this.options = {
      ...DEFAULTS,
      ...options
    };
    this.flakes    = [];
    this.angle     = 0;
    this.rotate    = 0;
    this.width     = 0;
    this.height    = 0;
    this.timeout   = null;
    this.raf = null;
    this.destroyed = false;
    this.tileMask = null;
    this.create();
  }
  dimensions() {
    // const dpr = window.devicePixelRatio || 1;
    this.width  = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width  = this.width;
    this.canvas.height = this.height;
  }
  resize = () => {
    if (this.timeout) clearTimeout(this.timeout);
    this.timeout = setTimeout(() => {
      if (this.destroyed) return;
      this.dimensions();
    }, 100);
  };
  create() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'snow-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.context = this.canvas.getContext('2d');
    document.body.appendChild(this.canvas);
    this.dimensions();

    for (let i = 0; i < this.options.total; i++) {
      this.flakes.push({
        x: Math.floor(Math.random() * this.width),
        y: this.options.maxSize * -1,
        s: randomMinMax(this.options.minSize, this.options.maxSize),
        d: Math.floor(Math.random() * this.options.total)
      });
    }

    window.addEventListener('resize', this.resize);

    this.options.imageLoader(this.options.image)
      .then((img) => {
        if (this.destroyed) return;
        this.image = img;
        this.raf = window.requestAnimationFrame(() => this.draw());
      })
      .catch(() => console.warn(`Canvas: image ${this.options.image} not found`));
  }
  draw() {
    if (this.destroyed) return;
    this.context.clearRect(0, 0, this.width, this.height);

    this.context.fillStyle = this.options.color;

    for (let i = 0; i < this.options.total; i++) {
      const f = this.flakes[i];
      const dx = f.x + f.s / 2;
      const dy = f.y + f.s / 2;
      this.context.save();
      this.context.translate(dx, dy);
      this.context.rotate((this.rotate * Math.PI) / 90);
      this.context.translate(-dx, -dy);
      this.context.drawImage(this.image, f.x, f.y, f.s, f.s);
      this.context.restore();
    }

    if (document.body.classList.contains('snow-behind-interface')) {
      if (!this.tileMask) {
        const grid = document.getElementById('bookmarks');
        if (grid) this.tileMask = observeTileMask(grid);
      }
      this.tileMask?.clear(this.context, this.width, this.height);
    } else if (this.tileMask) {
      this.tileMask.disconnect();
      this.tileMask = null;
    }

    this.update();
    this.raf = window.requestAnimationFrame(() => this.draw());
  }
  update() {
    this.angle += 0.01 * 0.75;
    this.rotate += 1;
    for (let i = 0; i < this.options.total; i++) {
      const f = this.flakes[i];
      f.y += (Math.cos(this.angle + f.d) + 1 + f.s / 2) * 0.2;
      f.x += (Math.sin(this.angle) * 2) * 0.25;

      if (f.x > this.width + 5 || f.x < -5 || f.y > this.height) {
        f.x = Math.floor(Math.random() * this.width);
        f.y = -10;
      }
    }
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    clearTimeout(this.timeout);
    if (this.raf !== null) window.cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    this.tileMask?.disconnect();
    this.canvas?.remove();
  }
}

export default Snow;
