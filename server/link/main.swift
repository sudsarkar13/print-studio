import AppKit
import IOBluetooth

// Carries bytes between Print Studio's server and a paired printer over Bluetooth serial (RFCOMM).
// macOS also offers a /dev/cu port for the printer, but once the link has dropped that port never
// comes back until the printer is paired again. It has to be an app of its own because macOS only
// lets an app that explains itself use Bluetooth.
//
// Usage: link <printer name> <unix socket>. Sends one line first: "ok", "off <code>" or "unpaired".
// After "ok" everything is raw printer data in both directions, until either side closes.
let arguments = CommandLine.arguments
guard arguments.count == 3 else { exit(2) }
let (name, socketPath) = (arguments[1], arguments[2])

let server = socket(AF_UNIX, SOCK_STREAM, 0)
var address = sockaddr_un()
address.sun_family = sa_family_t(AF_UNIX)
withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: Array(socketPath.utf8.prefix($0.count - 1))) }
let connected = withUnsafePointer(to: &address) {
  $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(server, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
}
guard connected == 0 else { exit(3) }
signal(SIGPIPE, SIG_IGN)

func send(_ bytes: UnsafeRawPointer, _ count: Int) {
  var sent = 0
  while sent < count {
    let n = write(server, bytes + sent, count - sent)
    if n <= 0 { exit(0) }
    sent += n
  }
}
func report(_ line: String) { let b = Array((line + "\n").utf8); send(b, b.count) }
func code(_ r: IOReturn) -> String { String(UInt32(bitPattern: r), radix: 16) }

final class Link: NSObject, IOBluetoothRFCOMMChannelDelegate {
  var device: IOBluetoothDevice!
  var channel: IOBluetoothRFCOMMChannel?
  var fromServer: DispatchSourceRead?
  var buffer: UnsafeMutableRawPointer!
  var size = 0
  var tries = 0

  func open() {
    tries += 1
    var id: BluetoothRFCOMMChannelID = 1
    device.getServiceRecord(for: IOBluetoothSDPUUID(uuid16: 0x1101))?.getRFCOMMChannelID(&id)
    let started = device.openRFCOMMChannelAsync(&channel, withChannelID: id, delegate: self)
    if started != kIOReturnSuccess { failed(started) }
  }
  func failed(_ status: IOReturn) {
    // The first call often only wakes the printer.
    if tries < 3 { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.open() } }
    else { report("off \(code(status))"); exit(0) }
  }
  func rfcommChannelOpenComplete(_ c: IOBluetoothRFCOMMChannel!, status: IOReturn) {
    guard status == kIOReturnSuccess else { return failed(status) }
    channel = c
    size = Int(c.getMTU())
    buffer = .allocate(byteCount: size, alignment: 1)
    report("ok")
    fromServer = DispatchSource.makeReadSource(fileDescriptor: server, queue: .main)
    fromServer!.setEventHandler { [self] in
      let n = read(server, buffer, size)
      if n <= 0 { return close() }
      // One write at a time: read more only once the printer has taken this.
      fromServer!.suspend()
      if channel!.writeAsync(buffer, length: UInt16(n), refcon: nil) != kIOReturnSuccess { exit(0) }
    }
    fromServer!.resume()
  }
  func rfcommChannelWriteComplete(_ c: IOBluetoothRFCOMMChannel!, refcon: UnsafeMutableRawPointer!, status: IOReturn) {
    if status != kIOReturnSuccess { exit(0) }
    fromServer?.resume()
  }
  func rfcommChannelData(_ c: IOBluetoothRFCOMMChannel!, data: UnsafeMutableRawPointer!, length: Int) { send(data, length) }
  func rfcommChannelClosed(_ c: IOBluetoothRFCOMMChannel!) { exit(0) }
  func close() {
    fromServer?.cancel()
    channel?.close()
    // Hang up properly, so the printer is free for the next connection or the phone app.
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.device.closeConnection(); exit(0) }
  }
}

let link = Link()
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
DispatchQueue.main.async {
  let paired = (IOBluetoothDevice.pairedDevices() ?? []).compactMap { $0 as? IOBluetoothDevice }
  guard let device = paired.first(where: { $0.name == name }) else { report("unpaired"); exit(0) }
  link.device = device
  link.open()
}
app.run()
