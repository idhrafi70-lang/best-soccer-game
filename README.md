# Striker Cup — 5-a-side Soccer

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/idhrafi70-lang/best-soccer-game/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/idhrafi70-lang/best-soccer-game/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A complete, original 5-a-side arcade soccer game that runs offline in a
desktop browser from its own files. No libraries, no network requests:
plain HTML + canvas + ES modules, with all sounds synthesised in WebAudio.

## Play

```sh
node serve.ts   # then open http://localhost:8080
# or just open game/index.html
```

**Azure FC** (you, blue) vs **Crimson FC** (red). Two-minute match, first
to the final whistle wins.

| Control | Action |
|---|---|
| WASD / arrows | Move (you control the home player nearest the ball) |
| SHIFT | Sprint (drains stamina) |
| SPACE / J | Pass — to the team-mate your aim favours |
| X / K / click | Shoot — aim with the mouse, shots rise off the ground |
| Right click | Shoot |
| P | Pause · M | Mute |
| 1 / 2 | Difficulty: Friendly / Pro (menu) |

Touch: drag to move, on-screen PASS / SHOOT / SPRINT buttons.

## What is in the game

- A marked pitch (stripes, boxes, arcs, corner arcs), two goals with nets,
  and stands full of a crowd that bounces and roars when the ball crosses
  the line.
- A real match: kick-off, goals with celebration + confetti, throw-ins,
  corners, goal kicks, goal posts that ping the ball away, shots that lift
  off the ground, and a full-time whistle with a result screen and stats
  (shots, passes, possession, saves, tackles).
- Team AI: pressing defenders, supporting runs, through-ball passes,
  goalkeepers who rush out, parry hard shots and distribute.
- Stamina: sprinting drains it, walking restores it — shape a move instead
  of chasing the ball.
- Scoreboard with live score and match clock, best-result memory.

## Files

```
game/
  index.html        the page
  src/config.js     tuning, teams, formation, palette
  src/random.js     seeded RNG + math helpers
  src/input.js      keyboard + mouse + touch
  src/audio.js      synthesised SFX + music (WebAudio, no files)
  src/particles.js  confetti, floating text, screen shake
  src/world.js      match state, ball physics, team AI, the laws
  src/render.js     all canvas drawing
  src/main.js       fixed-step loop, screens, autoplay
  src/shots.js      staged screenshot scenes + autopilot bot
main.ts             hands the entry in (builds /output/dossier.json)
vendor/             the kit's makefun-game.ts, unchanged
screenshots/        4 real renders of the game (menu, play, goal, full time)
```

## Screenshots

Staged scenes, deterministic per seed:

```
?shot=menu&seed=1   title screen
?shot=play&seed=1   mid-match action
?shot=goal&seed=1   goal celebration
?shot=end&seed=1    full-time result
```

Headless autoplay (plays a whole match hands-free, reports
`window.__autoplay`): `?autoplay=1&match=60`.

## License

MIT — see LICENSE.
