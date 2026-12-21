'use strict';

// Single-player rules reconstructed from the supplied TypeGame 8.1.0.3.
// The original checks for a millisecond delta > 18. The effective step is
// estimated from the four reversals in 62243496-1-192.mp4, independent of Hz.
const pursuit = (() => {
  const stepMs = 19.071;
  const f = Math.fround;
  const limits = [f(1.3), 2];
  const impulse = f(.4);
  const drag = f(.025);
  // Directions use the original sprite IDs. One track unit moves 2 px in X and 1 in Y.
  const directions = [0,2,0,2,0,2,3,2,3,1];
  const sizes = [4,4,2,6,3,4,4,4,5,18].map(n => n * 32);
  const starts = sizes.map((_,i) => sizes.slice(0,i).reduce((sum,n) => sum+n,0));
  const circumference = starts.at(-1) + sizes.at(-1);
  const frames = [[9,8,17,11],[11,8,8,8]];
  const corners = [[324,880]];
  for (let i = 0; i < sizes.length-1; i++) {
    const [x,y] = corners[i];
    corners.push([x + (directions[i]<2 ? -2 : 2)*sizes[i], y + (directions[i]%2 ? 1 : -1)*sizes[i]]);
  }

  // Only printable US keyboard characters are targets. Preserve line breaks
  // while editing, then turn them into spaces for the single-line game.
  function keyboardText(raw) {
    return raw.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/[^\x20-\x7e\n]/gu, '');
  }

  function practiceText(raw) {
    return keyboardText(raw).replace(/\n+/g, ' ').trim();
  }

  function create(role, tools, text) {
    text = practiceText(text);
    if (!text) throw new Error('练习内容不能为空');
    const racers = tools.map((tool, id) => ({
      id, tool, limit: limits[tool], segment: id, offset: 0,
      x: id ? 48 : 324, y: id ? 744 : 880,
      speed: 0, action: 0, frame: 0, ticks: 0
    }));
    return { role, text, racers, direction: 1, correct: 0, errors: 0, wrong: false,
      elapsed: 0, remainder: 0, turns: 0, winner: null };
  }

  function type(state, key) {
    if (state.winner !== null || !/^[\x20-\x7e]$/.test(key)) return;
    state.wrong = key !== state.text[state.correct];
    if (state.wrong) {
      state.errors++;
      return;
    }
    const player = state.racers[state.role];
    // The original checks the limit before adding the entire key impulse.
    if (player.speed <= player.limit) player.speed = f(player.speed + impulse);
    if (++state.correct === state.text.length) state.winner = 1;
  }

  function move(r, direction) {
    // Advance screen coordinates before changing the road segment, as in the recording.
    const dir = directions[r.segment];
    r.x = f(r.x + (dir < 2 ? -2 : 2) * direction * r.speed);
    r.y = f(r.y + (dir % 2 ? 1 : -1) * direction * r.speed);
    r.offset = f(r.offset + r.speed);
    if (r.offset > sizes[r.segment]) {
      r.offset = 0;
      r.segment = (r.segment + direction + sizes.length) % sizes.length;
      // Limit cumulative fractional overshoot during extended full-text races.
      const [cx,cy] = corners[(r.segment + (direction < 0 ? 1 : 0)) % sizes.length];
      const x = cx - r.id*20, y = cy - r.id*8;
      r.x = Math.max(x-14, Math.min(x+14, r.x));
      r.y = Math.max(y-10, Math.min(y+10, r.y));
    }
    r.speed = r.speed > impulse/2 ? f(r.speed - drag) : 0;
    const action = r.speed > r.limit/2 ? r.tool + 2 : r.speed > 0 ? 1 : 0;
    if (action !== r.action) {
      r.action = action;
      r.frame = r.ticks = 0;
    } else if (++r.ticks >= (action >= 2 ? 2 : 3)) {
      r.ticks = 0;
      r.frame = (r.frame + 1) % frames[r.id][action];
    }
  }

  function along(r, direction) {
    return Math.round(starts[r.segment] + (direction === 1 ? r.offset : sizes[r.segment] - r.offset));
  }

  function gap(state) {
    const [cop, thief] = state.racers;
    const delta = along(thief, state.direction) - along(cop, state.direction);
    return (circumference + state.direction * delta) % circumference;
  }

  // The original reverse chase uses the *start* of each road segment
  // minus distance travelled. On the long river road this triggers a
  // turn earlier than a shortest-distance test around the circuit would.
  function overtake(state) {
    const [cop, thief] = state.racers;
    if (state.direction === -1) {
      if (thief.segment < cop.segment) return 0;
      return Math.round(starts[thief.segment] - thief.offset)
        - Math.round(starts[cop.segment] - cop.offset);
    }
    if (thief.segment <= cop.segment) return along(cop,1) - along(thief,1);
    if (cop.segment === 0 && thief.segment === 9)
      return circumference + along(cop,1) - along(thief,1);
    return 0;
  }

  function advance(state, ms) {
    if (!state.correct || state.winner !== null) return;
    state.remainder += ms;
    while (state.remainder >= stepMs) {
      state.remainder -= stepMs;
      state.elapsed += stepMs;
      const cpu = state.racers[1-state.role];
      cpu.speed = f(cpu.limit / 1.5);
      for (const racer of state.racers) move(racer, state.direction);
      const distance = overtake(state);
      if (distance <= 0) continue;
      if (distance < 24) {
        state.winner = 0;
        break;
      }
      // The thief is about to lap the police. Reverse both in place.
      if (distance <= 160) {
        state.direction *= -1;
        for (const r of state.racers) r.offset = f(sizes[r.segment] - r.offset);
        state.turns++;
      }
    }
  }
  return { create, type, advance, gap, directions, stepMs, keyboardText, practiceText };
})();
