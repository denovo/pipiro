import { allocate, broadcast, canJoin, createRoom, deadline, depart, receive } from './room.js';

const KEY = 'arena:v1';

// The Worker delegates here so the storage/hibernation path can also be driven
// with a deterministic clock and socket doubles in node --test.
export class DurableRoom {
  constructor(ctx, env, now = Date.now) {
    this.ctx = ctx;
    this.env = env;
    this.now = now;
    this.clients = [];
  }

  async restore() {
    let legacy;
    for (const socket of this.ctx.getWebSockets()) {
      const { seat, room } = socket.deserializeAttachment();
      this.clients[seat] = socket;
      legacy ??= room;
    }
    const data = await this.ctx.storage.get(KEY);
    if (!this.clients.some(Boolean)) {
      if (data) await this.clear();
      return;
    }
    this.data = data ?? createRoom(legacy.code, legacy);
    const at = this.now();
    const update = receive(this.data, null, null, at, this.env);
    await this.publish(update, at, true);
  }

  clear() {
    this.data = null;
    this.clients = [];
    return Promise.all([this.ctx.storage.delete(KEY), this.ctx.storage.deleteAlarm()]);
  }

  accepts(joining) {
    return joining ? canJoin(this.data) : !this.data;
  }

  connect(socket, code) {
    this.data ??= createRoom(code);
    this.ctx.acceptWebSocket(socket);
    this.clients.push(socket);
    return this.publish(allocate(this.data, null, this.env), this.now());
  }

  // Queue all writes synchronously in the same implicit storage transaction.
  // Durable Object output gates hold socket messages until the writes commit.
  publish(update, at, force = false) {
    const { storage } = this.ctx;
    const due = deadline(this.data);
    const writes = [];
    if (force || update.race || update.lobby || update.state) {
      writes.push(storage.put(KEY, this.data));
      if (update.race || force) {
        this.clients.forEach((socket, seat) => socket?.serializeAttachment({ seat }));
      }
    }
    if (force || this.due !== due) {
      this.due = due;
      writes.push(due === null ? storage.deleteAlarm() : storage.setAlarm(due));
    }
    broadcast(this.data, this.clients, update, at, this.env);
    return Promise.all(writes);
  }

  message(socket, data) {
    const seat = this.clients.indexOf(socket);
    if (seat < 0 || typeof data !== 'string' || data.length > 1024 || new TextEncoder().encode(data).length > 1024) return;
    let command;
    try { command = JSON.parse(data); } catch { return; }
    const at = this.now();
    return this.publish(receive(this.data, seat, command, at, this.env), at);
  }

  alarm() {
    if (!this.data) return;
    const at = this.now();
    // A retried or obsolete alarm must preserve a newer round's wake.
    this.due = undefined;
    return this.publish(receive(this.data, null, null, at, this.env), at);
  }

  close(socket) {
    const seat = this.clients.indexOf(socket);
    if (seat < 0) return;
    if (this.data.game) this.clients[seat] = null;
    else this.clients.splice(seat, 1);
    if (!this.clients.some(Boolean)) return this.clear();
    const at = this.now();
    return this.publish(depart(this.data, seat, at), at);
  }
}
