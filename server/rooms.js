import { randomInt } from 'node:crypto';
import { Nearby, network } from './nearby.js';
import { WebSocketServer } from 'ws';
import { allocate, broadcast, canJoin, createRoom, deadline, depart, receive } from './arena/room.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function attachRooms(server, { allowOtherUpgrades = false, now = Date.now, env = process.env } = {}) {
  const rooms = new Map();
  const searches = new Map();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  server.on('upgrade', (request, socket, head) => {
    const nearby = request.url === '/nearby';
    if (!nearby && request.url.split('?')[0] !== '/rooms') {
      if (!allowOtherUpgrades) socket.destroy();
      return;
    }
    if (request.headers.origin) {
      const origin = request.headers.origin;
      const originHost = URL.canParse(origin) && new URL(origin).host;
      if (originHost !== request.headers.host) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        return;
      }
    }
    sockets.handleUpgrade(request, socket, head, client => {
      if (!nearby) return sockets.emit('connection', client);
      client.on('error', () => client.terminate());
      const key = network(request.socket.remoteAddress);
      if (!searches.has(key)) searches.set(key, new Nearby());
      searches.get(key).add(client, () => searches.delete(key));
    });
  });
  server.on('close', () => {
    for (const room of rooms.values()) clearTimeout(room.timer);
    for (const client of sockets.clients) client.terminate();
    sockets.close();
  });

  function publish(room, update, at) {
    broadcast(room.data, room.clients, update, at, env);
    const due = deadline(room.data);
    if (due === room.due) return;
    clearTimeout(room.timer);
    room.due = due;
    if (due === null) return;
    room.timer = setTimeout(() => {
      if (room.due !== due || !room.clients.some(Boolean)) return;
      room.due = null;
      const time = now();
      publish(room, receive(room.data, null, null, time, env), time);
    }, Math.max(0, due - now()));
  }

  sockets.on('connection', (socket) => {
    let room;
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      if (!room) return;
      const seat = room.clients.indexOf(socket);
      if (room.data.game) room.clients[seat] = null;
      else room.clients.splice(seat, 1);
      if (!room.clients.some(Boolean)) {
        clearTimeout(room.timer);
        rooms.delete(room.data.race.code);
        return;
      }
      const at = now();
      publish(room, depart(room.data, seat, at), at);
    });
    socket.on('message', (data, isBinary) => {
      if (isBinary) return;
      let message;
      try { message = JSON.parse(data); } catch { return; }
      if (!message || typeof message !== 'object') return;
      if (!room) {
        if (message.type === 'create') {
          let code;
          do {
            code = Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
          } while (rooms.has(code));
          room = { data: createRoom(code), clients: [], due: null };
          rooms.set(code, room);
        } else if (message.type === 'join') {
          const found = rooms.get(message.code);
          if (!canJoin(found?.data)) {
            socket.send(JSON.stringify({ type: 'unavailable' }));
            return;
          }
          room = found;
        } else return;
        room.clients.push(socket);
        publish(room, allocate(room.data, message, env), now());
      } else {
        const at = now();
        publish(room, receive(room.data, room.clients.indexOf(socket), message, at, env), at);
      }
    });
  });
}
