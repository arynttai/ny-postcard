const random = (min, max) => min + Math.random() * (max - min);
const wrap = (value, span) => ((value % span) + span) % span;

function sprite(color, focus, star = false) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 64;
  const brush = tile.getContext('2d');
  brush.translate(32, 32);
  const glow = brush.createRadialGradient(0, 0, 0, 0, 0, 32);
  glow.addColorStop(0, `rgb(${color})`);
  glow.addColorStop(focus, `rgba(${color}, .82)`);
  glow.addColorStop(focus + .2, `rgba(${color}, .18)`);
  glow.addColorStop(1, `rgba(${color}, 0)`);
  brush.fillStyle = glow;
  brush.fillRect(-32, -32, 64, 64);
  if (star) {
    brush.fillStyle = '#fff7da';
    brush.beginPath();
    brush.moveTo(32, 0);
    for (let i = 0; i < 4; i++) {
      brush.quadraticCurveTo(2, 2, 0, 32);
      brush.rotate(Math.PI / 2);
    }
    brush.fill();
  }
  return tile;
}

export function createAtmosphere(canvas) {
  const ctx = canvas.getContext('2d');
  const snow = sprite('255, 249, 240', .38);
  const mist = sprite('255, 243, 220', .14);
  const gold = sprite('255, 201, 103', .22);
  const amber = sprite('211, 136, 36', .26);
  const glint = sprite('255, 205, 110', .06, true);
  const flakes = [];
  let width, height, frame, last;
  let time = 0;
  let wind = 0, carried = 0, push = 0, lean = 0, aim = 0;
  let dust = [];
  let paused = false;
  let destroyed = false;

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    const ratio = Math.min(window.devicePixelRatio, 2, Math.sqrt(2600000 / (width * height)));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);

    const count = Math.min(90, Math.round(16 + width * height / 17000));
    while (flakes.length < count) {
      const depth = Math.random();
      const warm = Math.random() < .26;
      const blurred = !warm && depth > .82;
      flakes.push({
        x: Math.random(), y: Math.random(), phase: random(0, 12), depth: blurred ? 1.9 : .35 + depth,
        speed: warm ? random(-12, -4) : 9 + 22 * depth,
        tile: warm ? gold : blurred ? mist : snow,
        size: blurred ? random(16, 44) : 2 + depth * 5,
        opacity: blurred ? .15 : warm ? .95 : .65,
        sparkle: warm && Math.random() < .25,
      });
    }
    flakes.length = count;
    paint();
  }

  function dab(tile, x, y, size, opacity) {
    ctx.globalAlpha = opacity;
    ctx.drawImage(tile, x - size / 2, y - size / 2, size, size);
  }

  function paint() {
    ctx.clearRect(0, 0, width, height);
    for (const flake of flakes) {
      const wave = time * .6 + flake.phase;
      const drift = 13 * Math.sin(wave) + 6 * Math.sin(wave * .46);
      const near = flake.depth;
      const x = wrap(flake.x * width + drift + (carried - lean * 26) * near + 24, width + 48) - 24;
      const y = wrap(flake.y * height + time * flake.speed * (.6 + near * .5) + Math.abs(wind) * near * .05, height + 48) - 24;
      const dx = (x - width / 2) / Math.min(width * .46, 410);
      const dy = (y - height * .46) / Math.min(height * .32, 290);
      const light = Math.min(1, .1 + dx * dx + dy * dy);
      const pulse = .7 + .3 * Math.sin(wave * 2.4);
      dab(flake.tile, x, y, flake.size, light * pulse * flake.opacity);
      if (flake.sparkle && pulse > .935) {
        const shine = (pulse - .935) / .065;
        dab(glint, x, y, shine * 14, light * shine * .85);
      }
    }

    let active = false;
    for (const mote of dust) {
      const t = (time - mote.start) / mote.duration;
      if (t >= 1) continue;
      active = true;
      if (t <= 0) continue;
      const rise = 1 - (1 - t) ** 2;
      const x = width * .5 + Math.min(width * .38, 375) * mote.offset * (1 + rise * .54);
      const y = height * (.42 - .12 * Math.abs(mote.offset)) - rise * mote.lift;
      dab(mote.tile, x + Math.sin(t * 5) * mote.sway, y, mote.size, Math.sin(t * Math.PI) * .92);
    }
    if (!active) dust.length = 0;
  }

  function burst() {
    if (paused || destroyed) return;
    dust = Array.from({ length: width < 600 ? 20 : 34 }, (_, i) => {
      const offset = random(-1, 1);
      return {
        offset, start: time + .4 * Math.abs(offset) + random(0, .15),
        duration: random(1.1, 2.2), lift: height * random(.08, .26), sway: random(-14, 14),
        tile: i % 11 === 0 ? glint : i % 5 === 0 ? snow : i % 2 === 0 ? amber : gold,
        size: i % 11 === 0 ? 16 : random(3, 9),
      };
    });
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const elapsed = now - last;
    if (elapsed < (dust.length ? 15 : 30)) return;
    const step = Math.min(elapsed, 70) / 1000;
    time += step;
    push *= Math.exp(-step * 1.1);
    wind += (push * 260 + Math.sin(time * .21) * 7 - wind) * Math.min(1, step * 2.2);
    carried += wind * step;
    lean += (aim - lean) * Math.min(1, step * 3);
    last = now;
    paint();
  }

  function sync() {
    cancelAnimationFrame(frame);
    if (paused || document.hidden || destroyed) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  window.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || paused) return;
    aim = event.clientX / innerWidth * 2 - 1;
    push = Math.max(-1, Math.min(1, push + event.movementX * .0016));
  }, { passive: true });
  const observer = new ResizeObserver(() => requestAnimationFrame(resize));
  observer.observe(canvas);
  document.addEventListener('visibilitychange', sync);
  resize();
  sync();

  return {
    burst,
    stir(force) { push = force; },
    setPaused(value) {
      paused = value;
      if (paused && dust.length) {
        dust = [];
        paint();
      }
      sync();
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      ctx.clearRect(0, 0, width, height);
    },
  };
}
