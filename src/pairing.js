import qrcode from 'qrcode-generator';
import { listen, playTune } from './tune.js';

const byId = id => document.getElementById(id);
const Audio = window.AudioContext ?? window.webkitAudioContext;

export function setupPairing(connect, status) {
  const lobby = byId('lobby');
  const panel = byId('nearby-panel');
  const entry = byId('lobby-entry');
  const players = byId('nearby-players');
  const listenButton = byId('listen-tune');
  const playButton = byId('play-tune');
  const hint = byId('listen-hint');
  const initialHint = hint.textContent;
  let search, host, audio, stream, sampling, timeout;

  function stopAudio() {
    clearInterval(sampling);
    clearTimeout(timeout);
    stream?.getTracks().forEach(track => track.stop());
    audio?.close().catch(() => {});
    audio = stream = null;
    listenButton.classList.remove('listening');
    listenButton.textContent = 'Listen for a tune';
    hint.textContent = initialHint;
    playButton.classList.remove('playing');
    playButton.textContent = 'Play 8-bit jingle';
  }

  function stopSearch() {
    search?.close();
    search = null;
    host = false;
    panel.hidden = true;
    entry.hidden = !byId('lobby-room').hidden || !byId('computer-match').hidden;
  }

  function cancel() {
    stopSearch();
    stopAudio();
  }

  function showPlayers(socket, message) {
    byId('nearby-name').textContent = `You’re ${message.name}`;
    players.replaceChildren();
    if (!message.players.length) {
      const empty = document.createElement('p');
      empty.textContent = 'Looking for players… If your friend doesn’t appear, create a room and share its QR code.';
      players.append(empty);
    }
    for (const player of message.players) {
      const selected = message.selected === player.id;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = player.invited ? 'primary-button' : 'secondary-button';
      const action = document.createElement('span');
      action.textContent = selected ? 'Waiting · Cancel' : player.invited ? 'Accept challenge' : 'Challenge';
      button.append(player.name, action);
      button.onclick = () => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'select', id: selected ? null : player.id }));
      };
      players.append(button);
    }
  }

  byId('find-nearby').onclick = () => {
    cancel();
    status('');
    panel.hidden = false;
    entry.hidden = true;
    byId('nearby-name').textContent = 'Connecting…';
    players.replaceChildren();
    const url = new URL('/nearby', location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = search = new WebSocket(url);
    socket.onmessage = ({ data }) => {
      if (socket !== search) return;
      const message = JSON.parse(data);
      if (message.type === 'list') showPlayers(socket, message);
      if (message.type === 'waiting' || message.type === 'create') {
        players.replaceChildren('Matched! Opening your race room…');
        if (message.type === 'create') {
          host = true;
          connect({ type: 'create' }, true);
        }
      }
      if (message.type === 'join') connect({ type: 'join', code: message.code });
      if (message.type === 'sent') stopSearch();
    };
    socket.onclose = event => {
      if (socket !== search) return;
      stopSearch();
      status(event.code === 4000 ? 'Search ended after a minute. Search again or share a room link.'
        : 'Nearby play stopped. Try again or share a room link.', true);
    };
  };
  byId('stop-nearby').onclick = cancel;

  if (!Audio || !navigator.mediaDevices?.getUserMedia) {
    listenButton.hidden = hint.hidden = true;
  }
  if (!Audio) playButton.hidden = byId('play-hint').hidden = true;

  listenButton.onclick = async () => {
    if (audio) return stopAudio();
    status('');
    listenButton.classList.add('listening');
    listenButton.textContent = 'Stop listening';
    hint.textContent = 'Waiting for microphone access…';
    let context;
    try {
      context = audio = new Audio();
      await context.resume();
      if (audio !== context) return;
      const input = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
      if (audio !== context) return input.getTracks().forEach(track => track.stop());
      stream = input;
      if (context.state !== 'running') await context.resume();
      if (audio !== context) return;
      hint.textContent = 'Listening for 20 seconds… Play the room tune on the other phone now.';
      sampling = listen(context, stream, code => {
        stopAudio();
        byId('room-code').value = code;
        connect({ type: 'join', code });
      });
      timeout = setTimeout(() => {
        stopAudio();
        status('No tune detected. Turn up the other phone’s volume and try again, or scan its QR code.');
      }, 20000);
    } catch {
      if (context && audio !== context) return;
      stopAudio();
      status('The microphone isn’t available. Allow microphone access or scan the room’s QR code.', true);
    }
  };

  playButton.onclick = async () => {
    if (audio) return stopAudio();
    status('');
    let context;
    try {
      context = audio = new Audio();
      await context.resume();
      if (audio !== context) return;
      playButton.classList.add('playing');
      playButton.textContent = 'Playing… Stop';
      const duration = playTune(context, playButton.dataset.code);
      timeout = setTimeout(stopAudio, duration);
    } catch {
      if (context && context !== audio) return;
      stopAudio();
      status('The tune couldn’t play. Share the QR code or link instead.', true);
    }
  };

  lobby.addEventListener('close', cancel);
  window.addEventListener('pagehide', cancel);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });

  function roomReady(room, invite) {
    if (host && search?.readyState === WebSocket.OPEN) {
      host = false;
      panel.hidden = true;
      search.send(JSON.stringify({ code: room.code }));
    }
    if (room.players.length !== 1 || room.phase !== 'waiting') {
      // Pairing can complete just before the last note resolves.
      if (room.phase === 'waiting' && playButton.classList.contains('playing')) return stopSearch();
      return cancel();
    }
    if (playButton.dataset.code === room.code) return;
    playButton.dataset.code = room.code;
    const qr = qrcode(0, 'M');
    qr.addData(invite);
    qr.make();
    byId('room-qr').src = qr.createDataURL(5, 20);
  }
  return { cancel, roomReady };
}
