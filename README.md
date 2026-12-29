# Новогодняя открытка

Конверт с сургучной печатью, внутри письмо с ёлкой.

## Запуск

Нужен любой локальный сервер, например:

```sh
python -m http.server 5173
```

Открыть http://localhost:5173

## Текст

Поздравление, подпись и имя на конверте меняются в `config.js`.

## Файлы

- `theatre.js` — сцена и таймлайн
- `shaders.js`, `gl.js` — WebGL
- `motion.js` — появление текста и версия без WebGL
- `atmosphere.js` — снег
- `lights.js` — координаты огоньков и шаров

Шрифты Cormorant Garamond, Great Vibes и Noto Sans Symbols 2, лицензии лежат в `fonts/`.
