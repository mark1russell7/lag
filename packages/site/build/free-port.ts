// The same address as in packages/lag-integration-tests/free-port.ts.
/**
 * The address where the browser API servers start their search for a port. Vite
 * listens on `port`. When the port is in use, Vite tries the next port, until
 * one is free. Thus no other program can take the port between a search and a
 * listen. The browsers open the address that the server got.
 *
 * Do not add `strictPort`: with it, Vite does not try the next port.
 *
 * - The host is 127.0.0.1, so the address in the browser is not `localhost`.
 *   On Windows, another program can listen on the same port at ::1, and
 *   `localhost` can be one or the other.
 * - The port is not in the range of Vitest (63315 and up). Other runs of
 *   Vitest use that range with `localhost`, and their browsers must not find
 *   these servers. The port is also below the ports that an operating system
 *   gives for the port 0. Windows can reserve a range of those higher ports,
 *   and a listen in such a range fails with EACCES.
 */
export const BROWSER_API = { host : "127.0.0.1", port : 28_400 } as const;
