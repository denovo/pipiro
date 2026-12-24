import { DurableObject } from 'cloudflare:workers';
import { Nearby, network } from './nearby.js';
import { DurableRoom } from './arena/durable.js';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!['/rooms', '/nearby'].includes(url.pathname)) return env.ASSETS.fetch(request);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response(null, { status: 426 });
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return new Response(null, { status: 403 });
    if (url.pathname === '/nearby') {
      const address = request.headers.get('CF-Connecting-IP');
      if (!address) return new Response(null, { status: 503 });
      return env.NEARBY.getByName(network(address)).fetch(request);
    }
    const join = url.searchParams.get('code');
    if (join !== null && !/^[A-HJ-NP-Z2-9]{6}$/.test(join)) return new Response(null, { status: 400 });
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = join ?? Array.from(crypto.getRandomValues(new Uint8Array(6)), n => alphabet[n % 32]).join('');
      const room = env.ROOMS.getByName(code);
      const response = await room.fetch(request, { headers: { Upgrade: 'websocket', 'X-Room': code } });
      if (response.status !== 409 || join !== null) return response;
    }
    return new Response(null, { status: 503 });
  },
};

export class SearchGroup extends DurableObject {
  search = new Nearby();

  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    this.search.add(server);
    return new Response(null, { status: 101, webSocket: client });
  }
}

export class RaceRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = new DurableRoom(ctx, env);
    ctx.blockConcurrencyWhile(() => this.room.restore());
  }

  async fetch(request) {
    const joining = new URL(request.url).searchParams.has('code');
    if (!joining && !this.room.accepts(false)) return new Response(null, { status: 409 });
    const [client, server] = Object.values(new WebSocketPair());
    if (joining && !this.room.accepts(true)) {
      server.accept();
      server.send(JSON.stringify({ type: 'unavailable' }));
      server.close(1000);
    } else {
      await this.room.connect(server, request.headers.get('X-Room'));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket, data) { return this.room.message(socket, data); }
  alarm() { return this.room.alarm(); }
  webSocketClose(socket) { return this.room.close(socket); }
  webSocketError(socket) { return this.room.close(socket); }
}
