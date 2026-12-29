// огоньки на фоне, %
export const landscape = [
  [2, 2.9], [14.4, 2.35], [25.5, 4.2], [1.1, 54.5], [85.4, 9.9], [98.8, 18.6],
  [98.9, 67.8], [98.7, 82.7], [92.5, 91.6], [75.9, 97.8], [1.1, 92],
];
export const portrait = [
  [4.7, .6], [4.4, 10], [3.7, 19.3], [43.1, .6], [57.2, 4.3],
  [81.1, 13.5], [98.5, 7.2], [97.7, 74.2], [85.8, 91.9], [60.3, 91.8],
];
const tree = [
  [54, 17], [43.5, 22.9], [64, 34.6], [33.7, 37.4], [51.8, 42],
  [70.4, 53.7], [37, 57.5], [20.2, 63.3], [62.8, 68.7], [48, 73.4], [82.7, 74.2],
];

function lightUp(parent, points) {
  parent.replaceChildren(...points.map(([x, y], i) => {
    const light = document.createElement('i');
    light.className = 'lamp';
    light.style.left = x + '%';
    light.style.top = y + '%';
    light.style.animationDelay = -(i * 1.82 % 6) + 's';
    light.style.animationDuration = (1.8 + i * .8 % 2.9) + 's';
    return light;
  }));
}

export function decorate() {
  const plate = document.querySelector('.still-life');
  const narrow = matchMedia(document.querySelector('picture source').media);
  const relight = () => lightUp(plate.querySelector('.fairy-lights'), narrow.matches ? portrait : landscape);
  relight();
  narrow.addEventListener('change', relight);
  lightUp(document.querySelector('.sparkles'), tree);

  const parallax = matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)');
  function follow(event) {
    plate.style.setProperty('--x', (event.clientX / innerWidth - .5) * -13 + 'px');
    plate.style.setProperty('--y', (event.clientY / innerHeight - .5) * -10 + 'px');
  }
  function sync() {
    if (parallax.matches) {
      window.addEventListener('pointermove', follow, { passive: true });
    } else {
      window.removeEventListener('pointermove', follow);
      plate.style.removeProperty('--x');
      plate.style.removeProperty('--y');
    }
  }
  sync();
  parallax.addEventListener('change', sync);
}

const ease = 'cubic-bezier(.38,.03,.21,1)';
const drift = 'cubic-bezier(.22,.67,.22,1)';

export function inscribe(stage) {
  const cues = [];
  function cue(element, at, duration, frames, easing = 'cubic-bezier(.45,.05,.4,1)') {
    const animation = element.animate(frames, { delay: at * 1000, duration: duration * 1000, easing, fill: 'both' });
    animation.pause();
    cues.push(animation);
  }
  const written = element => {
    element.classList.add('written');
    return { maskPosition: ['100% 0', '0% 0'], webkitMaskPosition: ['100% 0', '0% 0'] };
  };
  const find = selector => stage.querySelector(selector);
  cue(find('.hint'), 0, .35, { opacity: [1, 0], letterSpacing: ['.052em', '.12em'] });
  cue(find('h1'), 5.0, 1.5, written(find('h1')));
  cue(find('h2'), 5.9, 1.0, written(find('h2')));
  cue(find('.rule'), 6.3, .7, { clipPath: ['inset(0 50% 0 50%)', 'inset(0 0% 0 0%)'] });
  stage.querySelectorAll('.wish p').forEach((p, i) => cue(p, 6.45 + i * .42, 1.1, written(p)));
  cue(find('.signed'), 7.4, .85, written(find('.signed')));
  cue(find('.replay'), 7.7, .55, { opacity: [0, 1], transform: ['translateY(8px)', 'none'] });
  return {
    seek(seconds) { cues.forEach(c => { c.currentTime = seconds * 1000; }); },
    clear() {
      cues.forEach(c => c.cancel());
      stage.querySelectorAll('.written').forEach(e => e.classList.remove('written'));
    },
  };
}

export function unfold(stage, burst) {
  const animations = [];
  const find = selector => stage.querySelector(selector);
  function cue(target, delay, duration, frames, easing = ease) {
    const element = typeof target === 'string' ? find(target) : target;
    const animation = element.animate(frames, { duration, delay, easing, fill: 'both' });
    animations.push(animation);
  }

  const envelope = find('.pocket').getBoundingClientRect();
  const letter = find('.letter').getBoundingClientRect();
  const fit = 'scale(' + .90 * envelope.width / letter.width + ',' + .84 * envelope.height / letter.height + ')';

  cue('.hint', 0, 320, { opacity: [1, 0], transform: ['none', 'translateY(7px)'] });
  cue('.seal', 0, 350, { transform: ['scale(1)', 'scale(.92)', 'scale(1.04)'] });
  for (const side of [-1, 1]) {
    cue(side < 0 ? '.left' : '.right', 185, 655, [
      { transform: 'translate(0,0)', opacity: 1 },
      { transform: 'translate(' + side * 6 + '%,-7%) rotate(' + side * 9 + 'deg)', opacity: 1, offset: .32 },
      { transform: 'translate(' + side * 26 + '%,92%) rotate(' + side * 33 + 'deg)', opacity: 0 }
    ], 'cubic-bezier(.35,.24,.57,.98)');
  }
  cue('.seal', 420, 350, { opacity: [1, 0] });

  // WebKit иногда показывает обе стороны при backface-visibility
  cue('.hinge', 480, 1140, { transform: ['rotateX(0)', 'rotateX(179deg)'] }, 'ease-in-out');
  cue('.lid', 1050, 1, { zIndex: [4, 1] }, 'linear');
  cue('.reverse', 1050, 1, { opacity: [0, 1] }, 'linear');
  for (const part of ['.lining', '.pocket', '.lid']) {
    cue(part, 360, 2290, [
      { transform: 'none', easing: ease },
      { transform: 'translateY(19%) scale(.96)', offset: .5, easing: 'cubic-bezier(.43,0,.72,.45)' },
      { transform: 'translateY(148%) scale(.96)' }
    ], 'linear');
    cue(part, 2210, 440, { opacity: [1, 0] });
  }

  const rise = Math.min(envelope.height * .36, innerHeight * .125);
  cue('.letter', 480, 2320, [
    { transform: fit, opacity: 0, easing: 'linear' },
    { transform: fit, opacity: 1, offset: .04, easing: ease },
    { transform: 'translateY(' + envelope.height * .15 + 'px) ' + fit, offset: .39, easing: ease },
    { transform: 'translateY(-' + rise + 'px) ' + fit, offset: .76, easing: drift },
    { transform: 'none', opacity: 1 }
  ], 'linear');
  cue('.letter', 2230, 1, { zIndex: [2, 4] }, 'linear');
  cue('.letter', 720, 900, { filter: ['brightness(.65)', 'brightness(1)'] });
  const glitter = window.setTimeout(burst, 1740);

  const sweep = ['0% 0%', '0% 100%'];
  cue('.tree', 2240, 1530, {
    maskPosition: sweep, webkitMaskPosition: sweep,
    transform: ['scale(.76)', 'scale(1)'], opacity: [0, 1, 1]
  }, 'cubic-bezier(.38,.08,.36,.99)');
  cue('.star', 3410, 900, { transform: ['scale(.2)', 'scale(1.7)', 'scale(1)'] });
  const sequence = stage.querySelectorAll('h1, h2, .rule, .wish p, .signed, .replay');
  sequence.forEach((element, index) => {
    cue(element, 3660 + index * 265, 740, { opacity: [0, 1], transform: ['translateY(10px)', 'none'] }, drift);
  });

  return {
    finished: Promise.all(animations.map(animation => animation.finished)),
    skip() {
      clearTimeout(glitter);
      animations.forEach(animation => animation.finish());
    },
    clear() {
      clearTimeout(glitter);
      animations.forEach(animation => animation.cancel());
    }
  };
}
