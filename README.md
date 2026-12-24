# Mindscape

Put your own wallpaper, or a living mountain lake, behind Claude. A card above the message box adds a focus timer, tasks, sounds and a YouTube playlist.

- `/mindscape` opens the card. Type it again to shrink the card to just the timer.
- `/mindscape-wallpaper` opens the card on the Background tab.

## Install

**In the Claude desktop app:** click **+** next to the message box, then **Plugins**, then **Add marketplace**. Enter `huythanh1324/mindscape`, then press **Add plugin**.

**In Claude Code in a terminal**, type this at the prompt. Answer `y` to add the marketplace, then choose where to install it:

```
/plugin install mindscape --marketplace huythanh1324/mindscape
```

**From a shell:**

```
claude plugin install mindscape --marketplace huythanh1324/mindscape
```

## Use your own wallpaper

Any picture works: a place, a room, a person, a pet, an object, a drawing or a pattern.

Adding a picture works in the Claude desktop app on Windows. On other systems you get the mountain lake. Use a PNG or JPG. BMP, GIF and TIFF work too, and WebP, HEIC and AVIF if Windows can open them.

### Let Claude guide you

1. Give Claude the picture in one of these ways:
   - Attach it to a message and write **Use this as my wallpaper**.
   - Type `/mindscape-wallpaper` and press **Choose image…**.
   - Tell Claude where the file is. It asks before it opens the file.
2. Wait a few seconds while Mindscape redraws the picture as shapes of color, as close to the original as Claude's background allows. Your file isn't changed.
3. Claude looks at the picture and suggests three looks that suit it, one of them calm.
4. Pick one. Claude applies it, tells you what happens when, and can play an effect so that you see it.
5. Ask for any change in your own words, such as "keep it as it is at night" or "nothing when I send a message".

To change a picture you added before, ask Claude for new looks for it.

### What makes up a look

**How it moves.** Every picture can have the slow camera: the view drifts, in soft moving light. If the picture shows open sky or water, those can move too.

**How it changes over the day.** Each picture has one of these:

| Choice | What you see |
| --- | --- |
| **Day and night** | The light of each hour, dark at night. For open-air scenes in daylight |
| **Soft** | A little warmer in the evening and a little dimmer at night. Suits any picture |
| **Always the same** | The picture keeps its own colors |

**How it shows the weather.** If you turn on **Weather** in the Settings tab, each picture shows it in one of these ways:

| Choice | What you see |
| --- | --- |
| **Falling** | Rain or snow comes down over the picture. For open-air scenes |
| **Soft light** | The picture turns a little dimmer and cooler in rain, or paler in snow. Suits any picture |
| **Hidden** | No weather on this picture |

**What happens in it.** You choose what you see when you send a message, when Claude finishes an answer, changes a file or searches the web, and when you finish a focus round:

- **Glow:** a soft ring of light widens over the picture
- **Wind:** a gust that carries sparks, leaves, petals or snow
- **Birds:** a few birds fly off, or a shooting star when it's dark
- **Shooting star:** at any hour
- **Lantern:** a paper lantern rises
- **Fireworks:** four bursts
- **Nothing**

Small warm lights while Claude works, and a short shower when something fails, can be on or off.

The mountain lake has a look of its own, which can't be changed.

### Set it up yourself

After **Choose image…** you can also press **Apply** in the card without the chat. The picture then has the slow camera and simple light effects. If the card shows **Moves**, you can let the sky or the water move as well; the tinted parts of the preview are the ones that will. Everything else about a look is changed in the chat.

### Which pictures work best

- Wide pictures fit best, 1920 × 1080 or larger. The edges are cropped to fill the window.
- Clear shapes and smooth colors redraw best. Very busy pictures, faces and small text lose some fine detail.
- Added a picture before version 0.25? Add it again to get the sharper redrawing.

### Change it later

- **Background tab:** click a picture to use it, or press **Remove** to delete Mindscape's copy. You can keep up to 12 pictures.
- **Settings tab:**
  - **Moves** changes how the picture in use moves. It shows only where there is more than the slow camera.
  - **Motion** turns all movement on or off.
  - **Follow the time of day** turns changes over the day on or off for every wallpaper.
  - **Weather** is for every wallpaper: rain, snow, floating lights, or the weather where you are.
  - **Weather on this picture** changes how the picture in use shows it.
  - **Dark overlay** makes text easier to read over a bright picture.

### If something looks wrong

- **Claude doesn't suggest anything:** write "help me choose a look for my wallpaper".
- **An effect doesn't show:** check that **Motion** is on in the Settings tab.
- **Nothing moves:** check that **Motion** is on. Windows can also hold it still, under Settings > Accessibility > Visual effects > Animation effects.
- **The wrong part moves:** tell Claude what should stay still, or choose **Slow camera** under **Moves**.
- **It's too dark at night:** ask Claude to keep the picture the same all day.

## What it keeps, and what it sends

Your pictures, tasks and settings are kept on your computer, in the `.claude/mindscape` folder.

**Your picture and Claude:** so that Claude can suggest looks, it gets a small copy of a picture you add, like an image you attach to a message. This happens as soon as you add it, from the card too, and counts toward your Claude usage. Mindscape sends your picture nowhere else.

Mindscape itself goes online only for these:

- **Match local weather:** GeoJS finds your approximate place from your internet address, then Open-Meteo gives the weather there.
- **YouTube playlist:** YouTube gives the title of a video you add, and plays it.
