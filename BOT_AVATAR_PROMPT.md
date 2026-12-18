# Аватарка для бота @lootellabot

Актуальная аватарка: `public/assets/brand/lootella-avatar.png` (512×512, жёлтый фон, тёмный подарок, без текста).
Установлена через Bot API `setMyProfilePhoto`. Для ручной замены — BotFather `/setuserpic` → @lootellabot.

## Промпт (основной)

```
Create a square app icon (1:1, 1024x1024) for a Telegram mini-app called "Lootella" — gift cases and collectibles.

Subject: one minimal dark chocolate-brown gift box with a thin warm-gold ribbon, a small golden four-point star sparkling above it. Soft 3D depth, premium flat vector style, clean geometry.

Background: warm honey-yellow radial gradient from #ffe6a3 in the center to #f6cf69, #e3aa3b and #c98a24 at the edges, subtle inner glow behind the box.

Composition: perfectly centered, icon-friendly, the box fills ~60% of the frame, generous padding on all sides. No text, no letters, no words, no logo, no watermark, no border, no frame. Must stay readable when scaled down to 40x40 pixels.

Palette: honey yellow (#f6cf69), deep amber (#c98a24), dark chocolate (#3a2610), warm gold (#f7d67f), cream highlight (#fff4cf).

Render: premium minimal 3D, soft studio light, no neon, no cartoon outlines, no clutter.
```

## Negative prompt (если поле есть)

```
text, letters, words, logo, watermark, frame, border, neon, cartoon outline, clutter, many objects, busy background, low contrast, blurry, cropped, off-center
```

## Что попросить после генерации

1. Квадрат 512×512 (Telegram сам обрежет в круг).
2. Проверить, что подарок не обрезан и читается в маленьком размере.
3. Загрузить в BotFather: `/setuserpic` → @lootellabot.

## Палитра проекта

- жёлтый: `#f6cf69`
- тёмное золото: `#c98a24`
- шоколад: `#3a2610`
- золото: `#f7d67f`
- фон приложения: `#0b0b0f`
