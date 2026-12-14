'use strict';

function createFlow({ cards, attempt_cap }) {
  const recorded = [];
  const counts = { known: 0, hard: 0, unknown: 0 };
  let queue = JSON.parse(JSON.stringify(cards));
  let index = 0;
  let pass = 1;
  let revealed = false;

  function done() {
    return index >= queue.length;
  }

  function current() {
    if (done()) return null;
    return {
      ...JSON.parse(JSON.stringify(queue[index])),
      pass,
      revealed,
      position: index + 1,
      total: queue.length,
    };
  }

  function reveal() {
    if (!done()) revealed = true;
  }

  function rate(rating) {
    if (!revealed || !['known', 'hard', 'unknown'].includes(rating)) return;
    const { card_id, direction } = queue[index];
    recorded.push({ card_id, direction, rating, pass });
    if (pass === 1) counts[rating]++;
    index++;
    revealed = false;

    if (pass === 1 && done()) {
      const remaining = Math.max(0, attempt_cap - recorded.length);
      queue = queue.filter((_, position) => recorded[position].rating !== 'known').slice(0, remaining);
      index = 0;
      pass = 2;
    }
  }

  return {
    current,
    reveal,
    rate,
    done,
    events: () => recorded.map((event) => ({ ...event })),
    summary: () => ({ ...counts }),
  };
}
