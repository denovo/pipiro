import { rivals } from './strategy.js';
import { modes } from '../arena/registry.js';
import './menu.css';

const get = id => document.getElementById(id);
const characters = {
  pico: {
    color: '#82f2cb', face: 'M9 16q3-5 6 0m6 0q3-5 6 0M14 21q4 5 8 0',
    race: 'Takes it slow. Misses a few.',
    paint: 'Drifts to nearby tiles.',
  },
  zig: {
    color: '#ffca76', face: 'M9 13l5 3-5 2m14-5v4M14 22q5 2 9-2',
    race: 'Chases bonus blends.',
    paint: 'Finds gaps and steals tiles.',
  },
  nova: {
    color: '#dcacff', face: 'M8 12l6 4m14-4-6 4M12 17v1m12-1v1M15 23h6',
    race: 'Plans fast combos.',
    paint: 'Predicts your next move.',
  },
};

export function setupComputerMenu({ cancelPairing, start }) {
  const form = get('computer-options');
  const friends = get('choose-friend');
  const computer = get('choose-computer');
  const rows = [];
  if (!modes.paint) form.elements.game[1].parentElement.hidden = true;
  for (const [id, { name, difficulty }] of Object.entries(rivals)) {
    const { color, face } = characters[id];
    const row = document.createElement('label');
    row.style.setProperty('--rival', color);
    row.innerHTML = `
      <svg width="38" height="38" viewBox="0 0 36 36" aria-hidden="true">
        <rect x="2" y="6" width="32" height="29" rx="9" fill="currentColor" opacity=".45"/>
        <rect x="2" y="2" width="32" height="29" rx="9" fill="currentColor"/>
        <path d="${face}" fill="none" stroke="#231631" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <span><strong>${name} <small>${difficulty}</small></strong><span></span></span>
      <input type="radio" name="rival" value="${id}">`;
    row.querySelector('input').checked = id === 'zig';
    rows.push([row.querySelector('span span'), characters[id]]);
    get('computer-rivals').append(row);
  }

  function refresh() {
    const mode = form.elements.game.value;
    for (const [label, copy] of rows) label.textContent = copy[mode];
    const name = rivals[form.elements.rival.value].name;
    get('start-computer').textContent = `Start ${mode === 'race' ? 'Race' : 'Paint'} against ${name}`;
  }
  function select(local) {
    cancelPairing();
    computer.setAttribute('aria-pressed', String(local));
    friends.setAttribute('aria-pressed', String(!local));
    form.hidden = !local;
    get('friend-options').hidden = local;
  }
  friends.onclick = () => select(false);
  computer.onclick = () => select(true);
  form.onchange = refresh;
  form.onsubmit = event => {
    event.preventDefault();
    start(form.elements.game.value, rivals[form.elements.rival.value]);
  };
  refresh();
}
