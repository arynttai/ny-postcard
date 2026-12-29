import { greeting } from './config.js';
import { createAtmosphere } from './atmosphere.js';
import { decorate, inscribe, unfold } from './motion.js';
import { createTheatre, LENGTH } from './theatre.js';

const root = document.documentElement;
const stage = document.querySelector('.stage');
const open = stage.querySelector('.open');
const letter = stage.querySelector('.letter');
const replay = stage.querySelector('.replay');
const heading = letter.querySelector('h1');
const inscription = stage.querySelector('.inscription');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const snow = createAtmosphere(document.querySelector('.snow'));
let theatre;
let sequence;

// неразрывный пробел после коротких слов
const bindShortWords = text => text.replace(/(?<![а-яё-])([а-яё]{1,2}) /gi, '$1\u00a0');

function personalize() {
  const recipient = greeting.recipient.trim();
  inscription.textContent = recipient;
  const title = recipient ? recipient + ' · Новогоднее письмо' : 'Новогоднее письмо';
  document.title = title;
  open.setAttribute('aria-label', title + '. Нажми, чтобы открыть');
  heading.textContent = greeting.heading;
  letter.querySelector('h2').textContent = bindShortWords(greeting.subtitle);
  const wish = letter.querySelector('.wish');
  greeting.message.forEach(text => {
    const paragraph = document.createElement('p');
    paragraph.textContent = bindShortWords(text);
    wish.append(paragraph);
  });
  letter.querySelector('.signed').textContent = greeting.sender;
  if (!recipient) return;

  function fitName() {
    inscription.style.transform = '';
    const width = stage.querySelector('.front').clientWidth;
    if (width && inscription.offsetWidth > width * .446) {
      inscription.style.transform = 'scale(' + width * .446 / inscription.offsetWidth + ')';
    }
  }
  new ResizeObserver(fitName).observe(inscription);
  document.fonts.ready.then(fitName);
}

// без WebGL 2 остаётся версия на CSS
const staging = (async () => {
  root.classList.add('loading');
  const canvas = document.querySelector('.theatre');
  try {
    const made = createTheatre(canvas, stage, greeting.recipient.trim());
    const late = new Promise((_, reject) => setTimeout(reject, 9000, new Error('The scene took too long to load')));
    theatre = await Promise.race([made, late]);
    canvas.addEventListener('webglcontextlost', () => {
      sequence?.clear();
      theatre.destroy();
      theatre = undefined;
      root.classList.remove('gl');
    });
    root.classList.add('gl');
    theatre.begin(reduced.matches);
    if (stage.dataset.scene === 'open') theatre.jump(LENGTH);
  } catch (error) {
    console.info('Showing the layered card instead.', error.message);
  }
  root.classList.remove('loading');
})();

async function readLetter() {
  if (stage.dataset.scene !== 'sealed') return;
  stage.dataset.scene = 'opening';
  open.disabled = true;
  if (!theatre && !reduced.matches) await staging;
  letter.hidden = replay.hidden = false;
  replay.disabled = true;
  if (theatre && !reduced.matches) {
    const ink = inscribe(stage);
    sequence = { skip: () => theatre?.skip(), clear: ink.clear };
    ink.seek(0);
    snow.stir(.5);
    await theatre.play(1, ink.seek);
  } else if (theatre) {
    theatre.jump(LENGTH);
  } else if (!reduced.matches && typeof stage.animate === 'function') {
    sequence = unfold(stage, () => snow.burst());
    await sequence.finished;
  }

  stage.dataset.scene = 'open';
  sequence?.clear();
  sequence = undefined;
  letter.inert = false;
  replay.disabled = false;
  heading.focus({ preventScroll: true });
}

function seal() {
  stage.dataset.scene = 'sealed';
  letter.hidden = letter.inert = replay.hidden = true;
  open.disabled = false;
  window.scrollTo(0, 0);
  theatre?.jump(0);
  open.focus({ preventScroll: true });
}

async function restart() {
  if (stage.dataset.scene !== 'open') return;
  if (theatre && !reduced.matches) {
    stage.dataset.scene = 'closing';
    letter.inert = replay.disabled = true;
    const ink = inscribe(stage);
    sequence = { skip: () => theatre?.skip(), clear: ink.clear };
    ink.seek(LENGTH);
    snow.stir(-.4);
    await theatre.play(-3.1, ink.seek);
    sequence?.clear();
    sequence = undefined;
  } else if (!theatre) {
    stage.classList.add('restored');
  }
  seal();
}

function setupMusic() {
  const music = document.querySelector('audio');
  const control = document.querySelector('.music');
  const status = document.querySelector('.status');
  function updateMusic() {
    control.setAttribute('aria-pressed', String(!music.paused));
    control.title = music.paused ? 'Включить музыку' : 'Приостановить музыку';
    control.setAttribute('aria-label', control.title);
  }
  music.addEventListener('play', updateMusic);
  music.addEventListener('pause', updateMusic);
  control.addEventListener('click', async () => {
    status.textContent = '';
    if (!music.paused) {
      music.pause();
      return;
    }
    try {
      await music.play();
    } catch (error) {
      if (error.name !== 'AbortError') status.textContent = 'Музыка недоступна';
      updateMusic();
    }
  });
}

personalize();
letter.querySelector('img').decode().catch(() => {});
decorate();
setupMusic();
snow.setPaused(reduced.matches);
reduced.addEventListener('change', () => {
  snow.setPaused(reduced.matches);
  if (reduced.matches) sequence?.skip();
  theatre?.setStill(reduced.matches);
});
open.addEventListener('click', readLetter);
open.addEventListener('pointerenter', event => theatre?.feel({ hovering: event.pointerType !== 'touch' }));
open.addEventListener('pointerleave', () => theatre?.feel({ hovering: false, pressing: false }));
open.addEventListener('pointerdown', () => theatre?.feel({ pressing: true }));
window.addEventListener('pointerup', () => theatre?.feel({ pressing: false }));
open.addEventListener('focus', () => theatre?.feel({ hovering: open.matches(':focus-visible') }));
open.addEventListener('blur', () => theatre?.feel({ hovering: false }));
replay.addEventListener('click', restart);
stage.addEventListener('click', event => {
  if (!open.contains(event.target) && !replay.contains(event.target)) sequence?.skip();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') sequence?.skip();
});
