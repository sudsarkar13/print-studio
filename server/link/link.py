# The Linux version of main.swift: carries bytes between Print Studio's server and a paired
# printer over Bluetooth serial (RFCOMM).
#
# Usage: link.py <printer address> <unix socket>. Sends one line first: "ok" or "off <reason>".
# After "ok" everything is raw printer data in both directions, until either side closes.
import os
import socket
import sys
import threading
import time

CHANNEL = 1
TRIES = 3

address, socket_path = sys.argv[1:]
server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
server.connect(socket_path)


def open_printer():
    # The first call often only wakes the printer.
    for attempt in range(TRIES):
        printer = socket.socket(socket.AF_BLUETOOTH, socket.SOCK_STREAM, socket.BTPROTO_RFCOMM)
        printer.settimeout(10)
        try:
            printer.connect((address, CHANNEL))
            printer.settimeout(None)
            return printer
        except OSError as error:
            printer.close()
            reason = error
            if attempt < TRIES - 1:
                time.sleep(1)
    server.sendall(f"off {reason}\n".encode())
    sys.exit()


def carry(source, target):
    try:
        while data := source.recv(4096):
            target.sendall(data)
    except OSError:
        pass  # Either side hung up.


def from_printer():
    carry(printer, server)
    os._exit(0)


printer = open_printer()
server.sendall(b"ok\n")
threading.Thread(target=from_printer, daemon=True).start()
carry(server, printer)
printer.close()
