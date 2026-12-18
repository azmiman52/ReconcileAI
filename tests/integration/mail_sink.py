"""Local acceptance probe. No storage, relaying or external connections."""
import socketserver


class Sink(socketserver.StreamRequestHandler):
    def handle(self):
        self.connection.settimeout(5)
        self.wfile.write(b"220 localhost\r\n")
        valid = False
        while line := self.rfile.readline(4096):
            response = b"250 OK"
            if line.startswith(b"RCPT"):
                valid = b"demo@reconcile.invalid" in line
                if not valid:
                    response = b"550 denied"
            if line.startswith(b"DATA"):
                if not valid:
                    return
                self.wfile.write(b"354 Send message\r\n")
                while True:
                    data = self.rfile.readline(4096)
                    if not data:
                        return
                    if data == b".\r\n":
                        break
                print("Synthetic notification received", flush=True)
            if line.startswith(b"QUIT"):
                self.wfile.write(b"221 Bye\r\n")
                return
            self.wfile.write(response+b"\r\n")


if __name__ == "__main__":
    with socketserver.TCPServer(("127.0.0.1", 18769), Sink) as server:
        server.serve_forever()
