// A network of made-up names that leads to servers of the test itself.
import net from 'node:net';

// `servers` is {'name:port': local port}. Every name has an address reserved for documentation, so the gate's
// own checks stay in place; the connection then ends at the local server instead. Where there is no server the
// connection fails, at a place no computer has rather than at a port that might be in use.
export function network(servers, addresses = {}) {
  const asked = [], connected = [];
  return {
    asked, connected,
    resolve: async (name) => {
      asked.push(name);
      return addresses[name] || [{ address: '192.0.2.10', family: 4 }];
    },
    connect: ({ host, port, lookup }) => {
      connected.push({ host, port, lookup });
      const server = servers[host + ':' + port];
      return server ? net.connect(server, '127.0.0.1') : net.connect('/dev/null/nobody');
    },
  };
}
