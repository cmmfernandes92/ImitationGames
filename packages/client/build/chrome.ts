import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A headless Chrome of the bake tool's own, driven over the DevTools protocol, and one page in it. */

const PORT = 9362;
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const BINARY = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000));

async function version(): Promise<{ webSocketDebuggerUrl: string } | null> {
  try {
    return (await (await fetch(`${ENDPOINT}/json/version`)).json()) as { webSocketDebuggerUrl: string };
  } catch {
    return null;
  }
}

export interface Page {
  evaluate<T>(expression: string): Promise<T>;
  /** Waits until `expression` is true, up to `seconds`. */
  until(expression: string, seconds: number): Promise<boolean>;
  /** Errors the page threw or logged. */
  readonly complaints: readonly string[];
  /** The page as a PNG. */
  picture(): Promise<Buffer>;
  /** Closes Chrome. */
  quit(): Promise<void>;
}

export async function openPage(url: string): Promise<Page> {
  if (!(await version())) {
    const args = [`--headless=new`, `--remote-debugging-port=${PORT}`, `--user-data-dir=${join(tmpdir(), "ig-bake-chrome")}`, "--no-first-run", "--no-default-browser-check", "--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=metal", "--window-size=1280,720", "about:blank"];
    spawn(BINARY, args, { detached: true, stdio: "ignore" }).unref();
    for (let i = 0; i < 40 && !(await version()); i++) await sleep(0.25);
  }
  if (!(await version())) throw new Error("Chrome did not start (set CHROME to its path)");
  const target = (await (await fetch(`${ENDPOINT}/json/new?about:blank`, { method: "PUT" })).json()) as { webSocketDebuggerUrl: string };
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done) => socket.addEventListener("open", done, { once: true }));
  let next = 0;
  const waiting = new Map<number, (message: { result?: { result?: { value?: unknown }; exceptionDetails?: { exception?: { description?: string } } } }) => void>();
  const complaints: string[] = [];
  socket.addEventListener("message", (m) => {
    const d = JSON.parse(String(m.data)) as { id?: number; method?: string; params?: { exceptionDetails?: { text?: string; exception?: { description?: string } }; type?: string; args?: { value?: unknown; description?: string }[] } };
    if (d.id) {
      waiting.get(d.id)?.(d as never);
      waiting.delete(d.id);
    }
    if (d.method === "Runtime.exceptionThrown") complaints.push(d.params?.exceptionDetails?.exception?.description ?? d.params?.exceptionDetails?.text ?? "exception");
    if (d.method === "Runtime.consoleAPICalled" && (d.params?.type === "error" || d.params?.type === "warning")) complaints.push((d.params.args ?? []).map((a) => String(a.value ?? a.description ?? "")).join(" "));
  });
  const send = (method: string, params: object = {}) =>
    new Promise<Parameters<NonNullable<ReturnType<typeof waiting.get>>>[0]>((done) => {
      const id = ++next;
      waiting.set(id, done);
      socket.send(JSON.stringify({ id, method, params }));
    });
  await send("Runtime.enable");
  // (the address goes through the protocol: the HTTP endpoint that opens a tab drops what follows an `&`)
  await send("Page.navigate", { url });
  const evaluate = async <T>(expression: string): Promise<T> => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    const thrown = r.result?.exceptionDetails;
    if (thrown) throw new Error(thrown.exception?.description ?? "evaluation failed");
    return r.result?.result?.value as T;
  };
  return {
    evaluate,
    complaints,
    async until(expression, seconds) {
      for (let i = 0; i < seconds * 4; i++) {
        if (await evaluate<boolean>(expression).catch(() => false)) return true;
        await sleep(0.25);
      }
      return false;
    },
    async picture() {
      const r = (await send("Page.captureScreenshot", { format: "png" })) as { result?: { data?: string } };
      return Buffer.from(r.result?.data ?? "", "base64");
    },
    async quit() {
      const v = await version();
      if (!v) return;
      const browser = new WebSocket(v.webSocketDebuggerUrl);
      await new Promise((done) => browser.addEventListener("open", done, { once: true }));
      browser.send(JSON.stringify({ id: 1, method: "Browser.close" }));
      await sleep(0.5);
    },
  };
}
