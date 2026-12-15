import type { FeedMessage, HostMessage } from "@ig/core/ports";

/**
 * The feed client: holds the WebSocket to the Game Server and hands on what arrives. It reconnects
 * by itself; on every connection the server sends the episode's backlog again, then what is new.
 */
export function connectFeed(
  viewer: string,
  onMessage: (message: FeedMessage) => void,
  onStatus: (status: "connecting" | "open" | "closed") => void,
): { close(): void; send(message: HostMessage): void } {
  let socket: WebSocket | undefined;
  let closed = false;
  let retry: number | undefined;

  function open(): void {
    const url = new URL("/ws", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("viewer", viewer);
    const ws = new WebSocket(url);
    socket = ws;
    onStatus("connecting");
    ws.onopen = () => onStatus("open");
    ws.onmessage = (message) => onMessage(JSON.parse(String(message.data)) as FeedMessage);
    ws.onclose = () => {
      if (socket !== ws || closed) return;
      onStatus("closed");
      retry = window.setTimeout(open, 1500);
    };
  }
  open();

  return {
    /** The host channel (ADR 28): a host's answer or command. Dropped while the socket is down; the server asks again on reconnect. */
    send(message) {
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    },
    close() {
      closed = true;
      if (retry !== undefined) window.clearTimeout(retry);
      socket?.close();
    },
  };
}
