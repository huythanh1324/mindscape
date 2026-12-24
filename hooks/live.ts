// The background in motion, played on the graphics card over the drawn scene:
// rippling water, passing clouds, wind in the pines, smoke, mist, birds, stars
// and weather. The water answers the pointer and a click, and a message being
// sent brings a gust of wind through all of it.
// Lengths are in the lake's own units, 1671 by 940, with y down.
//
// sky.ts draws the sky and the water very slightly see-through, and the land
// solid: that is how this file tells them apart, down to each pine needle. Only
// what moves is painted, so the rest of the picture stays as sharp as it was.
import {
  abs, buffer, clamp, composer, dot, dt, exp, floor, fract, length, log, max, min, mix, mod, picture, pointers, scene, shader, shapes, sin, size, smoothstep, step, time, turn, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const now = values({
  // The clouds' color, which carries the light of the hour. All 0 for a picture of the person's own.
  red: [0, 1], green: [0, 1], blue: [0, 1],
  mist: [0, 1], lamps: [0, 1],
  // The weather, 1 rain, 2 snow, 3 fireflies, and the bits of signs.ts, which go up to
  // 1023: the app hands a value on in as many steps.
  cues: [0, 1023],
  // Goes from 0 to 1, or back, with each message sent. The app eases it there, so
  // a count that starts over would pass through every number on its way.
  sent: [0, 1],
  // How many helper agents are at work: a boat for each.
  boats: [0, 6],
})

const hash = (x: number, y: number): number => {
  const a = fract(x * 0.1031)
  const b = fract(y * 0.1137)
  const c = (a + b + 3.3) * (a * 7.1 + b * 5.7 + 1.9)

  return fract(c * 37.3 + a * b * 91.7)
}

const noise = (x: number, y: number): number => {
  const i = floor(x)
  const j = floor(y)
  const u = smoothstep(0, 1, x - i)
  const v = smoothstep(0, 1, y - j)

  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v)
}

const billow = (x: number, y: number): number =>
  noise(x, y) * 0.52 + noise(x * 2.1 + 7, y * 2.1) * 0.26 + noise(x * 4.3, y * 4.3 + 3) * 0.14 + noise(x * 8.7, y * 8.7) * 0.08

/** Lake units per point of the window, and where the window's middle is. */
const lakeX = (across: number): number => (across - size.x * 0.5) / max(size.x / 1671, size.y / 940) + 835.5
const lakeY = (up: number): number => 470 - (up - size.y * 0.5) / max(size.x / 1671, size.y / 940)

/** How long the gust of a sent message blows before it dies down, in seconds. */
const GUST_SECONDS = 6

/**
 * The gust of a sent message, in a single texel: how hard it blows, 0 to 1, how
 * much wind has gone by so far, and a clock. The clock is the seconds left and
 * one more, below zero or above by what `sent` last was: an empty buffer has 0.
 * Another message in the middle of a gust only keeps it up, without a jump.
 * The last lane is how many boats are out, which come and go one after another.
 */
const wind: Buffer = buffer({ size: [1, 1], float: 32 }, p => {
  const old = wind.at(p.cell)
  const passed = min(dt, 0.1)
  const sent = step(0.5, now.sent) * 2 - 1
  const left = old.z * sent < -0.5 ? GUST_SECONDS : max(0, abs(old.z) - 1 - passed)
  const goal = smoothstep(0, 2.5, left)
  const force = old.x + (goal - old.x) * (1 - exp(passed * (goal > old.x ? -3.5 : -1.6)))

  const toCome = now.boats - old.w
  const much = passed * (0.45 + 0.3 * abs(toCome))

  return vec4(force, old.y + force * passed, sent * (left + 1), old.w + clamp(toCome, -much, much))
})

/** Whether the bit worth `worth` is in a number. */
const bit = (all: number, worth: number): number => mod(floor(all / worth), 2)

/** The next age of something that lasts `lasts` seconds, begun by `isBegun`; 0, it isn't there. */
const older = (age: number, isBegun: number, passed: number, lasts: number): number =>
  age > 0 ? (age + passed > lasts ? 0 : age + passed) : isBegun * 0.001

/**
 * What goes on in the session, by texel: 0 the number last seen, the one last
 * taken in and one more, then how much work and focus there is; 1 the ages of a
 * finished answer's birds, a fish, a lantern, fireworks; 2 how much it storms, the
 * age of a typed ripple, the weather, and which flower is next; 3 to 5 a flower
 * each, where and how old, and the ripple's place; 6 a chance for each of 1.
 * The app eases a value to where it goes, so a number counts once it holds still.
 */
const signs: Buffer = buffer({ size: [7, 1], float: 32 }, p => {
  const here = floor(p.cell.x)
  const old = signs.at(p.cell)
  const head = signs.at(vec2(0, 0))
  const sky = signs.at(vec2(2, 0))
  const passed = min(dt, 0.1)
  const all = floor(now.cues + 0.5)
  const isSteady = abs(now.cues - head.x) < 0.02 && abs(now.cues - all) < 0.02
  const last = max(0, head.y - 1)
  const isNews = isSteady && head.y > 0.5 ? 1 : 0
  const done = isNews * abs(bit(all, 16) - bit(last, 16))
  const fish = isNews * abs(bit(all, 32) - bit(last, 32))
  const lantern = isNews * abs(bit(all, 64) - bit(last, 64))
  const fire = isNews * abs(bit(all, 256) - bit(last, 256))
  const typed = isNews * abs(bit(all, 512) - bit(last, 512))
  if (here < 0.5) {
    return vec4(now.cues, isSteady ? all + 1 : head.y, old.z + clamp(bit(last, 4) - old.z, -passed * 0.6, passed * 0.6), old.w + clamp(bit(last, 8) - old.w, -passed * 0.3, passed * 0.3))
  }
  if (here < 1.5) return vec4(older(old.x, done, passed, 7), older(old.y, fish, passed, 4), older(old.z, lantern, passed, 9), older(old.w, fire, passed, 7))
  let pressX = 0
  let pressY = 0
  let isPress = 0
  for (const finger of pointers) {
    if (finger.down > 0.5 && finger.age < 0.001 && finger.over < 0.5) {
      pressX = finger.at.x
      pressY = finger.at.y
      isPress = 1
    }
  }
  if (here < 2.5) {
    return vec4(old.x + clamp(bit(last, 128) - old.x, -passed * 0.5, passed * 0.5), older(old.y, typed, passed, 1.4), head.y > 0.5 ? mod(last, 4) : 0, mod(old.w + isPress, 3))
  }
  if (here < 5.5) {
    const chance = typed > 0.5 ? hash(floor(time * 9), 5) : old.w
    if (isPress > 0.5 && abs(sky.w - (here - 3)) < 0.5) return vec4(pressX, pressY, 0.001, chance)

    return vec4(old.x, old.y, older(old.z, 0, passed, 7), chance)
  }

  return vec4(done > 0.5 ? hash(floor(time * 9), 1) : old.x, fish > 0.5 ? hash(floor(time * 9), 2) : old.y, lantern > 0.5 ? hash(floor(time * 9), 3) : old.z, fire > 0.5 ? hash(floor(time * 9), 4) : old.w)
})

/**
 * The soft shapes, worked out coarsely: over the land a near cloud, a high one,
 * and mist or, at the cabin's end, smoke; over the water its swell, its
 * glints and how calm it is. The picture cuts them to a clean edge. The last lane is the gust, as
 * the picture reads this anyway and one more texture would cost it sharpness.
 */
const air = buffer({ scale: 0.2 }, p => {
  const x = lakeX(p.point.x)
  const y = lakeY(p.point.y)
  const gust = wind.at(vec2(0, 0))
  const blown = gust.y
  if (y > 672) {
    // The gust makes the water rougher more than faster: the app stops a scene that flashes.
    const near = max(0, y - 676) / 264
    const row = log(near + 0.07)

    return vec4(noise(x * 0.011 + time * 0.2 - blown * 0.7, row * 9 - time * 0.9), noise(x * 0.016 / (0.3 + near) + time * 0.3 - blown * 0.8, row * 40 - time * 0.7), signs.at(vec2(0, 0)).w, gust.x)
  }

  return vec4(
    billow(x * 0.0031 - time * 0.034 - blown * 0.42 + 40, y * 0.0125 + 9 - time * 0.002),
    billow(x * 0.0019 - time * 0.011 - blown * 0.13, y * 0.0105 + time * 0.0012),
    x < 1265
      ? billow(x * 0.0042 - time * 0.05 - blown * 0.6, y * 0.017 + time * 0.012)
      : billow(x * 0.022 - time * 0.12 - blown * 3, y * 0.022 + time * 0.62),
    gust.x,
  )
})

/** How long the ripple of a sent message runs, in seconds. */
const SENT_SECONDS = 5

/**
 * The water's surface, which carries rings outward: its height now and a step
 * ago, then a clock for the ripple of a sent message, and that ripple's height.
 * The clock is the seconds it has left and one more, below zero or above by what
 * `sent` last was: an empty buffer has 0. Rings are flat, as seen from the shore.
 */
const water: Buffer = buffer({ scale: 0.22, float: 16, repeat: 2 }, p => {
  const old = water.at(p.cell)
  const y = lakeY(p.point.y)
  const sent = step(0.5, now.sent) * 2 - 1
  const isNew = old.z * sent < -0.5
  const left = isNew ? SENT_SECONDS : max(0, abs(old.z) - 1 - (turn < 0.5 ? dt : 0))
  if (y < 668) return vec4(0, 0, sent * (left + 1), 0)
  const x = lakeX(p.point.x)
  const near = (y - 668) / 272
  const across = water.at(vec2(p.cell.x + 1, p.cell.y)).x + water.at(vec2(p.cell.x - 1, p.cell.y)).x - 2 * old.x
  const along = water.at(vec2(p.cell.x, p.cell.y + 1)).x + water.at(vec2(p.cell.x, p.cell.y - 1)).x - 2 * old.x
  let next = old.x * 0.996 + (old.x - old.y) * 0.982 + (across * 0.5 + along * 0.14) * (0.4 + 0.6 * near)
  if (turn < 0.5) {
    for (const finger of pointers) {
      const toX = lakeX(finger.at.x)
      const toY = lakeY(finger.at.y)
      const byX = lakeX(finger.was.x) - toX
      const byY = lakeY(finger.was.y) - toY
      const far = byX * byX + byY * byY
      // The nearest point of the way it came, so a quick stroke leaves no gaps.
      const part = clamp(((x - toX) * byX + (y - toY) * byY) / max(far, 1), 0, 1)
      const isNewPress = finger.down > 0.5 && finger.age < 0.001
      const wide = (13 + 15 * near) * (isNewPress ? 1.15 : 0.85)
      const offX = (x - toX - byX * part) / wide
      const offY = (y - toY - byY * part) / (wide * 0.55)
      const push = isNewPress ? 0.9 : finger.age > 0 && finger.gone < 0.001 ? min(far / 500, 1) * 0.07 : 0
      const off = offX * offX + offY * offY
      // As much water rises around the dip as leaves it, so a long stroke digs no trench.
      next -= push * (1 - off) * exp(-off)
    }
  }

  const since = SENT_SECONDS - left
  const fromX = x - lakeX((composer.x + composer.z) * 0.5 * size.x)
  const fromY = (y - max(760, lakeY(composer.w * size.y))) * 2.6
  const front = length(vec2(fromX, fromY)) - since * 330
  const wave = step(0.001, left) * smoothstep(0, 0.25, since) * smoothstep(0, 2.5, left) * exp(front * front * -0.00016) * sin(front * 0.034)

  return vec4(clamp(next, -1, 1), old.x, sent * (left + 1), wave)
})

/** `color` laid over what is painted so far, `much` of it. */
const over = (under: vec4, color: vec3, much: number): vec4 => vec4(under * (1 - much) + vec4(color, 1) * much)

const live = picture(p => {
  const unit = max(size.x / 1671, size.y / 940)
  const x = lakeX(p.point.x)
  const y = lakeY(p.point.y)
  // One lake unit across and down, as the picture under it is measured.
  const step1 = vec2(unit / size.x, -unit / size.y)
  const light = vec3(now.red, now.green, now.blue)
  let out = vec4(0)

  if (now.red + now.green + now.blue > 0.05) {
    const soft = air.sample(p.uv)
    const force = soft.w
    // Wind in the big pines at the right, which bend more the higher they are.
    const bend = smoothstep(1430, 1600, x) * smoothstep(620, 200, y)
    const gust = 0.65 + 0.35 * sin(time * 0.37)
    const swayX = bend * (gust * 8 * sin(time * 1.05 + y * 0.006) + 2.4 * sin(time * 2.6 + x * 0.03 + y * 0.021) - force * (42 + 16 * sin(time * 5.1 + y * 0.013)))
    const swayY = bend * (1.8 * sin(time * 2.1 + x * 0.04) - force * 12)
    const still = scene.sample(vec2(p.uv.x + swayX * step1.x, p.uv.y + swayY * step1.y))
    const land = smoothstep(0.984, 0.996, still.a)
    const color = vec3(still.rgb / max(still.a, 0.5))
    // An app may hand over a picture with no see-through parts. Then the sky above
    // the peaks and the water left of the dock still move, by a rough outline.
    const canTell = step(scene.sample(vec2(0.012, 0.985)).a, 0.99)
    const roughSky = smoothstep(345, 315, y) * smoothstep(1420, 1120, x)
    const roughWater = smoothstep(682, 692, y) * smoothstep(20, -20, x - 860 + (y - 690) * 1.15)
    const open = mix(max(roughSky, roughWater), 1 - land, canTell)
    const night = smoothstep(0.5, 0.32, now.red)
    out = vec4(vec4(color, 1) * smoothstep(0, 0.3, bend))

    if (y > 677) {
      const near = (y - 676) / 264
      const row = log(near + 0.07)
      const one = sin(row * 26 - time * 1.7 + x * 0.007)
      const two = sin(row * 47 + time * 2.2 - x * 0.013)
      const three = soft.x - 0.5
      // Rings from the pointer and from clicks, then the wide one of a sent message.
      const wave = water.sample(p.uv)
      const slopeX = wave.x - water.sample(vec2(p.uv.x + 5 / size.x, p.uv.y)).x
      // How fast it rises or falls stands in for the slope the other way.
      const slopeY = (wave.x - wave.y) * 1.3
      const wide = wave.w
      const rough = 1 + force * 0.7 - soft.z * 0.5
      const sideways = rough * (1.5 + 11 * near) * (one * 0.55 + two * 0.35 + three * 1.5) + slopeX * 70 + wide * 7
      const down = rough * (0.5 + 4.5 * near) * (two * 0.5 + three) + slopeY * 45 + wide * 5
      const moved = scene.sample(vec2(p.uv.x + sideways * step1.x, p.uv.y + down * step1.y))
      // A ripple never drags the shore along: there the water keeps its place.
      const rippled = mix(moved.rgb / max(moved.a, 0.5), color, canTell * smoothstep(0.984, 0.996, moved.a))
      const crest = smoothstep(0.2 - force * 0.2, 0.95, one * 0.5 + two * 0.3 + three) * (0.05 + 0.09 * near)
      const glint = smoothstep(0.76, 0.98, soft.y) * (0.17 - 0.1 * night) * (1 - 0.8 * soft.z)
      const ring = clamp((slopeX + slopeY) * 1.5 + wide * 0.13, -0.16, 0.3) * (1 + 0.8 * night)
      out = over(out, vec3(rippled * (1 + min(ring, 0) * 1.5) + light * (crest + glint + max(ring, 0))), open)
    } else {
      // Stars come and go; the moon, whose neighbors are as bright, does not.
      const beside = scene.sample(vec2(p.uv.x + 5 * step1.x, p.uv.y + 5 * step1.y))
      const seed = fract(floor(x / 12) * 0.387 + floor(y / 12) * 0.729)
      const star = night * smoothstep(0.1, 0.25, color.g - beside.g)
      out = over(out, vec3(beside.rgb / max(beside.a, 0.5)), open * star * (0.45 + 0.45 * sin(time * (1.2 + 2 * seed) + 60 * seed)))
      // A shooting star now and then.
      const turn = floor(time / 14)
      const flight = fract(time / 14) * 14
      const alongX = x - (500 + 900 * fract(turn * 0.618) - flight * 620)
      const alongY = y - (40 + 130 * fract(turn * 0.379) + flight * 280)
      const tail = clamp((alongX * 0.911 - alongY * 0.412) / 150, 0, 1)
      const streak = smoothstep(1.8, 0.3, abs(alongX * 0.412 + alongY * 0.911)) * (1 - tail) * step(0.001, tail)
      out = over(out, vec3(0.9, 0.95, 1), open * night * streak * smoothstep(1.1, 0.7, flight))
      // Clouds: a high, slow sheet, then a nearer and quicker one, lit from above.
      // The brighter the hour, the more of them.
      const clouds = 0.1 + 0.78 * now.red
      const edge = 0.7 - 0.13 * clouds
      const above = air.sample(vec2(p.uv.x + 14 * step1.x, p.uv.y - 16 * step1.y))
      const drift = smoothstep(420, 250, y) * open * clouds
      out = over(out, vec3(light * 0.94), smoothstep(edge, edge + 0.03, soft.y) * drift * 0.4)
      out = over(out, vec3(light * (0.86 + 0.16 * smoothstep(0, 0.045, soft.x - above.x))), smoothstep(edge, edge + 0.022, soft.x) * drift * 0.9)
      // By day, a few birds cross in a loose line.
      const flock = mod(time * 34 + 300, 2600) - 300 - x
      const bird = clamp(floor(flock / 36 + 0.5), 0, 4)
      const wing = abs(flock - bird * 36)
      const flap = 190 + 26 * sin(time * 0.16) + 17 * abs(bird - 2) + 5 * sin(time * 0.9 + bird * 2) + wing * (0.62 * sin(time * 5.2 + bird * 1.7) - 0.2)
      out = over(out, vec3(0.11, 0.16, 0.25), open * (1 - now.lamps) * smoothstep(12, 10, wing) * smoothstep(2.4, 0.8, abs(y - flap)) * 0.85)
      // Smoke from the chimney, bent by the same wind.
      const rise = 502 - y
      const middle = 1381 + rise * (0.34 + force * 1.9) + rise * 0.09 * sin(rise * 0.028 - time * 0.9)
      const away = (x - middle) / (7 + max(rise, 0) * 0.19)
      out = over(out, vec3(light * 0.55 + 0.3), exp(-(away * away)) * smoothstep(0.28, 0.72, soft.z) * smoothstep(0, 22, rise) * smoothstep(260, 60, rise) * 0.62)
      // Mist sliding along the far shore.
      const bank = exp((y - 612) * (y - 612) * (-0.00035 + 0.0007 * max(0, now.mist - 0.6))) * smoothstep(1180, 820, x)
      out = over(out, vec3(light * 0.86), bank * smoothstep(0.32, 0.75, soft.z) * now.mist * 0.85)
    }

    // Lamplight, unsteady as a flame's.
    const cabin = exp((x - 1330) * (x - 1330) * -0.00006 + (y - 640) * (y - 640) * -0.0002)
    const dock = exp((y - 752) * (y - 752) * -0.0009) * smoothstep(900, 960, x) * smoothstep(1330, 1280, x)
    const lamp = floor(x / 130)
    const flame = 0.5 + 0.28 * sin(time * 3.1 + lamp * 2) + 0.22 * sin(time * 7.3 + lamp) - force * 0.25
    const warm = 0.35 + smoothstep(0.12, 0.45, color.r - color.b)
    out = over(out, vec3(1, 0.68, 0.3), now.lamps * (cabin * 0.13 + dock * 0.2) * warm * flame)
  } else {
    // A picture of the person's own: a slow camera, never past its edges.
    out = vec4(scene.sample(vec2(0.5 + (p.uv.x - 0.5) * 0.92 + 0.038 * sin(time * 0.11), 0.5 + (p.uv.y - 0.5) * 0.92 + 0.038 * sin(time * 0.083 + 1))).rgb, 1)
  }

  return out
})

/** The first of the leaves a gust carries, and of the streaks of air, after the drops. */
const LEAVES = 240
const STREAKS = 316

/** A sailing boat for each helper agent at work. boats.ts draws the same ones where nothing moves. */
const boats = shapes({ count: 4, instances: 6, cover: 0.03, draw: 'strip' }, (vertex, index) => {
  const right = (vertex % 2) * 2 - 1
  const up = floor(vertex / 2) * 2 - 1
  const gust = wind.at(vec2(0, 0))
  const slot = mod(3 + index * 5, 6)
  const isOut = smoothstep(0, 1, gust.w - index)
  // Spread over the water left of the dock, as much of it as the window shows.
  const first = max(0, lakeX(0)) + 90
  const last = max(first, min(756, lakeX(size.x) - 40))
  const lakeSpotY = 704 + mod(slot * 5, 6) * 8
  const scale = 0.8 + (lakeSpotY - 704) / 90
  // It comes in from the left and leaves to the right of where it stays.
  const drift = 9 * sin(time * 0.16 + index * 2) - (1 - isOut) * 90 * (now.boats > index + 0.5 ? 1 : -1)
  const bob = 1.4 * sin(time * 1.3 + index * 1.9)
  const tall = 14 + 46 * up
  const lean = tall * (0.05 * sin(time * 0.9 + index) + gust.x * 0.2)
  const toX = mix(first, last, (slot + 0.5) / 6) + drift + (34 * right + lean) * scale
  const toY = lakeSpotY + bob - tall * scale
  const unit = max(size.x / 1671, size.y / 940)

  return {
    at: vec2((toX - 835.5) * unit / size.x * 2, (470 - toY) * unit / size.y * 2),
    a: vec4(right, up, isOut, 0),
    hide: isOut < 0.01 || now.red + now.green + now.blue < 0.05,
  }
}, spot => {
  // A small sailing boat, and under the waterline its broken image.
  const height = spot.a.y * 46 + 14
  const h = abs(height)
  const isUnder = step(height, 0)
  const x = spot.a.x * 34 + isUnder * 2.2 * sin(h * 0.55 + time * 2.1)
  const hull = clamp(min(min(20 + h * 0.7 - abs(x), 9 - h), h + 1) + 0.5, 0, 1)
  const main = clamp(min(min(x - 1.2, 24 - (h - 12) * 0.52 - x), h - 12) + 0.5, 0, 1)
  const jib = clamp(min(min(-2 - x, x + 18 - (h - 12) * 0.44), h - 12) + 0.5, 0, 1)
  const mast = clamp(min(min(0.9 - abs(x), 58 - h), h - 8) + 0.5, 0, 1)
  const sail = max(main, jib)
  const lit = 0.25 + 0.75 * vec3(now.red, now.green, now.blue)
  const wood = max(hull, mast)
  const lamp = now.lamps * exp(((x + 9) * (x + 9) + (h - 14) * (h - 14)) * -0.018)
  const body = max(wood, sail)
  const paint = mix(vec3(0.95, 0.91, 0.82) * (0.88 + 0.12 * main), vec3(0.5, 0.26, 0.17), wood) * lit + vec3(1, 0.62, 0.25) * lamp * 0.7
  const much = max(body, lamp * 0.8) * spot.a.z * (1 - 0.74 * isUnder) * smoothstep(32, 20, h * isUnder)

  return vec4(min(mix(vec3(1, 0.72, 0.36), paint, body), vec3(1)) * much, much)
})

/**
 * What the lake shows of the session, a quad for each: 14 fireflies that gather
 * while Claude works, a fish and its two splashes, two typed ripples, a lantern,
 * 7 birds and a shooting star for a finished answer, 3 flowers where the person
 * clicked, and 64 sparks. Over a picture of the person's own, without the water's.
 */
const events = shapes({ count: 4, instances: 95, cover: 0.07, draw: 'strip' }, (vertex, index) => {
  const right = (vertex % 2) * 2 - 1
  const up = floor(vertex / 2) * 2 - 1
  const head = signs.at(vec2(0, 0))
  const ages = signs.at(vec2(1, 0))
  const sky = signs.at(vec2(2, 0))
  const chances = signs.at(vec2(6, 0))
  const one = hash(index, 61)
  const two = hash(index, 67)
  const isLake = now.red + now.green + now.blue > 0.05
  const isNight = isLake && now.red < 0.42
  let middle = vec2(0, 0)
  let half = vec2(1, 1)
  // Which way its length points.
  let along = vec2(1, 0)
  let strength = 0
  let kind = 1
  if (index < 13.5) {
    middle = vec2(640 + 860 * one + 34 * sin(time * (0.4 + 0.4 * two) + one * 40), 545 + 190 * two + 22 * sin(time * (0.5 + 0.4 * one) + two * 50))
    half = vec2(24, 24)
    strength = head.z * (0.3 + 0.7 * max(0, sin(time * (1 + one) + two * 60)))
  } else if (index < 16.5) {
    // The fish leaps for 1.3 seconds, from one splash to the other.
    const from = 230 + 430 * chances.y
    const part = ages.y / 1.3
    const since = ages.y - (index > 15.5 ? 1.3 : 0)
    if (index < 14.5) {
      const rise = 400 * (1 - 2 * part)
      const long = length(vec2(130, rise))
      middle = vec2(from + 130 * part, 748 - 400 * part * (1 - part))
      along = vec2(130 / long, -rise / long)
      half = vec2(30, 15)
      strength = isLake && ages.y > 0 && part < 1 ? 1 : 0
      kind = 2
    } else {
      middle = vec2(from + (index > 15.5 ? 130 : 0), 750)
      half = vec2(20 + 80 * since, 6 + 20 * since)
      strength = isLake && ages.y > 0 && since > 0 ? 0.7 * smoothstep(1.7, 0.2, since) : 0
      kind = 3
    }
  } else if (index < 18.5) {
    const since = sky.y - (index - 17) * 0.22
    middle = vec2(
      lakeX(mix(composer.x, composer.z, 0.12 + 0.76 * signs.at(vec2(3, 0)).w) * size.x),
      max(712, lakeY(composer.w * size.y) - 26),
    )
    half = vec2(12 + 70 * since, 4 + 18 * since)
    strength = isLake && sky.y > 0 && since > 0 ? 0.55 * smoothstep(1.15, 0.1, since) : 0
    kind = 3
  } else if (index < 19.5) {
    middle = vec2(760 + 240 * chances.z + 26 * sin(ages.z * 0.9) + 14 * ages.z, 730 - 62 * ages.z)
    half = vec2(44, 52)
    strength = smoothstep(0, 0.8, ages.z) * smoothstep(9, 7, ages.z)
    kind = 4
  } else if (index < 26.5) {
    const place = index - 23
    middle = vec2(180 + 240 * chances.x + 185 * ages.x + place * 40, 600 - 78 * ages.x + abs(place) * 17 + 6 * sin(time * 2 + index))
    half = vec2(19, 15)
    strength = isNight ? 0 : smoothstep(0, 0.6, ages.x) * smoothstep(7, 5.5, ages.x)
    kind = 5 + one * 0.9
  } else if (index < 27.5) {
    middle = vec2(280 + 260 * chances.x + 560 * ages.x, 70 + 178 * ages.x)
    along = vec2(0.953, 0.303)
    half = vec2(130, 3.5)
    strength = isNight && ages.x > 0 ? smoothstep(0, 0.2, ages.x) * smoothstep(1.7, 1.1, ages.x) : 0
    kind = 6
  } else if (index < 30.5) {
    // A flower opens on land and water; from the sky a bird flies off.
    const flower = signs.at(vec2(index - 25, 0))
    const fromY = lakeY(flower.y)
    const isBird = fromY < 520
    middle = vec2(lakeX(flower.x) + (isBird ? 90 * flower.z : 0), fromY - (isBird ? 46 * flower.z : 0))
    const open = smoothstep(0, 0.9, flower.z)
    half = isBird ? vec2(22, 17) : vec2(27 * open, (isLake && fromY > 690 ? 15 : 27) * open)
    strength = (flower.z > 0 ? 1 : 0) * smoothstep(7, 6, flower.z)
    kind = isBird ? 5.5 : 7
  } else {
    // Four bursts, one after another, of sparks that slow down and sink.
    const burst = floor((index - 31) / 16)
    const since = ages.w - 0.2 - burst * 1.1
    const reach = (70 + 75 * one) * (1 - exp(max(0, since) * -2.4))
    const turned = mod(index - 31, 16) * 0.3927 + burst
    middle = vec2(330 + 300 * burst + 90 * chances.w + reach * sin(turned), 130 + 90 * hash(burst, 71) - reach * sin(turned + 1.571) + 20 * since * since)
    along = vec2(sin(turned), -sin(turned + 1.571))
    half = vec2(30 - 16 * smoothstep(0, 1.4, since), 7)
    strength = ages.w > 0 && since > 0 ? smoothstep(2.6, 1, since) : 0
    kind = 8 + burst * 0.25
  }
  const unit = max(size.x / 1671, size.y / 940)
  const across = half.x * right
  const high = half.y * up
  const toX = middle.x + across * along.x + high * along.y
  const toY = middle.y + across * along.y - high * along.x

  return {
    at: vec2((toX - 835.5) * unit / size.x * 2, (470 - toY) * unit / size.y * 2),
    a: vec4(right, up, strength, kind),
    hide: strength < 0.01,
  }
}, spot => {
  const x = spot.a.x
  const y = spot.a.y
  const far = x * x + y * y
  const kind = spot.a.w
  const much = spot.a.z
  if (kind < 1.5) {
    const glow = (exp(far * -45) + 0.4 * exp(far * -5) * smoothstep(1, 0.6, far)) * much

    return vec4(vec3(1, 0.86, 0.42) * glow, glow)
  }
  if (kind < 2.5) {
    const body = smoothstep(1, 0.85, (x - 0.18) * (x - 0.18) * 1.55 + y * y * 3.6)
    const tail = smoothstep(0, 0.08, (-0.42 - x) * 1.25 - abs(y)) * smoothstep(-1, -0.93, x)
    const fish = max(body, tail) * much
    const eye = smoothstep(0.012, 0.006, (x - 0.68) * (x - 0.68) + (y - 0.12) * (y - 0.12) * 0.25)

    return vec4(mix(vec3(0.98, 0.9, 0.8), vec3(0.93, 0.45, 0.2), smoothstep(-0.25, 0.2, y)) * (0.35 + 0.65 * now.red) * (1 - 0.85 * eye) * fish, fish)
  }
  if (kind < 3.5) {
    const edge = length(vec2(x, y)) - 0.8
    const ring = exp(edge * edge * -110) * much

    return vec4(vec3(0.9, 0.95, 1) * ring, ring)
  }
  if (kind < 4.5) {
    // A paper lantern: wider above, its flame below, in a glow of its own.
    const paper = smoothstep(0, 0.05, 0.36 + 0.08 * y - abs(x)) * smoothstep(0, 0.05, 0.5 - abs(y))
    const glow = max(paper, 0.45 * exp(far * -3.2) * smoothstep(1, 0.6, far)) * much

    return vec4(mix(vec3(1, 0.6, 0.22), vec3(1, 0.9, 0.6), smoothstep(0.35, -0.5, y) * paper) * glow, glow)
  }
  if (kind < 5.95) {
    const wing = abs(x)
    const beat = 0.75 * sin(time * 9 + (kind - 5) * 30)
    const off = y + 0.15 - wing * beat - 0.35 * sin(wing * 3)
    const bird = smoothstep(0.17, 0.06, abs(off) + wing * 0.05) * smoothstep(1, 0.9, wing) * much

    return vec4(vec3(0.12, 0.16, 0.24) * bird, bird)
  }
  if (kind < 6.5) {
    const streak = smoothstep(-1, 0.9, x) * smoothstep(1, 0.96, x) * smoothstep(1, 0.2, abs(y)) * much

    return vec4(vec3(0.92, 0.96, 1) * streak, streak)
  }
  if (kind < 7.5) {
    // Six petals: three long ones laid across each other.
    const a = far - x * x * 0.86
    const b = x * 0.5 + y * 0.866
    const c = x * 0.5 - y * 0.866
    const petals = smoothstep(0.14, 0.11, min(a, min(far - b * b * 0.86, far - c * c * 0.86)))
    const heart = smoothstep(0.07, 0.04, far)
    const flower = petals * much

    return vec4(mix(mix(vec3(0.93, 0.42, 0.62), vec3(1, 0.86, 0.92), far), vec3(1, 0.82, 0.3), heart) * flower, flower)
  }
  const spark = (exp(far * -7) + 0.4 * exp(far * -2) * smoothstep(1, 0.5, far)) * min(much, 0.9)
  const hue = kind - 8

  // Gold, then rose, then violet, then blue.
  return vec4(vec3(1 - 0.65 * hue, 0.75 - 2.5 * hue * (0.75 - hue), 0.3 + 0.95 * hue) * spark, spark)
})

/** Rain, snow or fireflies, and what the wind carries: a quad for each, in units of a window 900 high. */
const weather = shapes({ count: 4, instances: 332, cover: 0.25, draw: 'strip' }, (vertex, instance) => {
  const wide = size.x / size.y * 900
  const right = (vertex % 2) * 2 - 1
  const up = floor(vertex / 2) * 2 - 1
  const one = hash(instance, 3)
  const two = hash(instance, 11)
  const closeness = one * one
  const gust = wind.at(vec2(0, 0))
  // A failure brings a shower of its own, where nothing falls already.
  const sky = signs.at(vec2(2, 0))
  const falling = sky.z < 0.5 && sky.x > 0.01 ? 1 : sky.z
  const isRain = falling > 0.5 && falling < 1.5
  const isSnow = falling >= 1.5 && falling < 2.5
  // How long a drop or a flake takes from the top to the bottom, and which fall this is.
  const fall = time / (isRain ? 1.3 - 0.55 * closeness : 17 - 10 * closeness) + two * 7
  const place = hash(instance, mod(floor(fall), 97) + 20)
  const down = fract(fall) * 1060 - 80
  let middle = vec2(place * (wide + 120), down)
  let half = vec2(1.2 + closeness, 15 + 28 * closeness)
  let strength = (0.28 + 0.3 * closeness) * (sky.z < 0.5 ? sky.x : 1)
  // How far it is blown to the side for each unit it falls. What leaves on one side comes in on the other.
  const slant = gust.x * (isRain ? 0.6 : 0.9) - (isRain ? 0.12 : 0)
  if (isRain) middle = vec2(mod(middle.x + down * slant, wide + 120) - 60, down)
  if (isSnow) {
    middle = vec2(mod(middle.x + down * slant, wide + 120) - 60 + 22 * sin(time * 0.5 + one * 40), down)
    half = vec2(2.2 + 4 * closeness)
    strength = 0.55 + 0.35 * closeness
  }
  if (falling >= 2.5) {
    middle = vec2(
      hash(instance, 5) * wide + 46 * sin(time * (0.25 + one * 0.3) + two * 40),
      440 + 420 * hash(instance, 8) + 40 * sin(time * (0.2 + two * 0.25) + one * 90),
    )
    half = vec2(22 + 16 * two)
    strength = max(0, sin(time * (0.8 + one) + two * 60)) * (1 - gust.x * 0.8)
  }
  // Rain leans the way it falls.
  const lean = isRain ? half.y * -slant * up : 0
  let spot = vec2(middle.x + half.x * right + lean, middle.y - half.y * up)
  let kind = falling
  const isBlown = instance > LEAVES - 0.5
  if (isBlown) {
    // They go as fast as the wind does, so they slow down with it, and fade.
    const isStreak = instance > STREAKS - 0.5
    const way = wide + 700
    const gone = gust.y * (isStreak ? 1500 + 700 * one : 620 + 780 * closeness) + two * way
    const lap = mod(floor(gone / way), 97)
    const across = mod(gone, way) - 350
    const high = 900 * hash(instance, lap + 40)
    if (isStreak) {
      spot = vec2(across + (150 + 170 * one) * right, high - 9 * up)
      kind = 6
      strength = 0.34 * gust.x
    } else {
      const spin = gust.y * (5 + 6 * two) + one * 40
      const long = 8 + 15 * closeness
      // Seen now flat, now from its edge, as it tumbles.
      const flat = long * (0.16 + 0.4 * abs(sin(spin * 1.3 + two * 9)))
      const at = high + 46 * sin(gone * 0.009 + one * 30) + across * 0.07
      spot = vec2(across + long * right * sin(spin) - flat * up * sin(spin + 1.571), at + long * right * sin(spin + 1.571) + flat * up * sin(spin))
      kind = 4 + two
      strength = smoothstep(0.12, 0.5, gust.x)
    }
  }

  return {
    at: vec2(spot.x / wide * 2 - 1, 1 - spot.y / 450),
    a: vec4(right, up, strength, kind),
    hide: isBlown ? gust.x < 0.01 : falling < 0.5 || (falling >= 2.5 && instance > 44),
  }
}, spot => {
  if (spot.a.w > 3.5) {
    const ends = 1 - spot.a.x * spot.a.x
    if (spot.a.w > 5.5) {
      // A thin line of light that curls a little and has no ends to see.
      const curl = (spot.a.y - 0.45 * sin(spot.a.x * 2.6)) * 4
      const line = exp(-(curl * curl)) * ends * ends * spot.a.z

      return vec4(vec3(line), line)
    }
    // A leaf: pointed at both ends, darker along its middle, dim when the light is.
    const leaf = smoothstep(0, 0.3, ends - abs(spot.a.y)) * spot.a.z
    const lit = now.red + now.green + now.blue > 0.05 ? 0.3 + 0.75 * now.red : 1
    const hue = mix(vec3(0.86, 0.5, 0.16), vec3(0.5, 0.62, 0.22), smoothstep(0.35, 0.75, spot.a.w - 4))

    return vec4(hue * lit * (0.72 + 0.28 * smoothstep(0, 0.3, abs(spot.a.y))) * leaf, leaf)
  }
  const far = dot(spot.a.xy, spot.a.xy)
  const drop = (1 - abs(spot.a.x)) * smoothstep(1, -0.9, spot.a.y)
  const flake = smoothstep(1, 0.3, far)
  const glow = exp(far * -60) + 0.4 * exp(far * -5) * smoothstep(1, 0.6, far)
  const isFly = step(2.5, spot.a.w)
  const much = clamp(mix(mix(drop, flake, step(1.5, spot.a.w)), glow, isFly) * spot.a.z, 0, 1)

  return vec4(mix(vec3(0.86, 0.92, 1), vec3(1, 0.88, 0.45), isFly) * much, much)
})

export default shader({ fps: 30, passes: [wind, signs, air, water, live, boats, events, weather] })
