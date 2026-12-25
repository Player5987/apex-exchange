type Handler = (data: any) => void;

const handlers = new Map<string, Set<Handler>>();
let socket: WebSocket | null = null;

function send(message: object) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

/** Listen to a channel. Returns a function that stops listening. */
export function subscribe(channel: string, handler: Handler) {
  let set = handlers.get(channel);
  if (!set) {
    set = new Set();
    handlers.set(channel, set);
    send({ action: 'subscribe', channel });
  }
  set.add(handler);
  return () => {
    set!.delete(handler);
    if (set!.size === 0) {
      handlers.delete(channel);
      send({ action: 'unsubscribe', channel });
    }
  };
}

/** Opens the socket and reconnects if it drops. */
export function connect(onStatus: (connected: boolean, latencyMs?: number) => void) {
  let stopped = false;
  let ping: number | undefined;
  let retry: number | undefined;

  const open = () => {
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${protocol}://${location.host}/ws/stream`);
    socket = ws;
    ws.onopen = () => {
      onStatus(true);
      handlers.forEach((_, channel) => send({ action: 'subscribe', channel }));
      ping = window.setInterval(() => send({ action: 'ping', t: performance.now() }), 2000);
    };
    ws.onmessage = (event) => {
      const { channel, data } = JSON.parse(event.data);
      if (channel === 'pong') onStatus(true, performance.now() - data);
      else handlers.get(channel)?.forEach((h) => h(data));
    };
    ws.onclose = () => {
      window.clearInterval(ping);
      if (stopped) return;
      onStatus(false);
      retry = window.setTimeout(open, 1500);
    };
  };

  open();
  return () => {
    stopped = true;
    window.clearTimeout(retry);
    window.clearInterval(ping);
    socket?.close();
  };
}
