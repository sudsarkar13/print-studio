import Vision
import AppKit
// Reads lettering from plates, enlarged three times so small italics can be recognised.
for path in CommandLine.arguments.dropFirst() {
  guard let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }
  let (w, h) = (cg.width * 3, cg.height * 3)
  let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0)!
  ctx.setFillColor(gray: 1, alpha: 1); ctx.fill(CGRect(x: 0, y: 0, width: w, height: h)); ctx.interpolationQuality = .high
  ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
  let r = VNRecognizeTextRequest(); r.recognitionLevel = .accurate; r.usesLanguageCorrection = true; r.recognitionLanguages = ["en-US"]; r.minimumTextHeight = 0
  try? VNImageRequestHandler(cgImage: ctx.makeImage()!).perform([r])
  print("##", (path as NSString).lastPathComponent, cg.width, cg.height)
  for o in r.results ?? [] { let b = o.boundingBox, t = o.topCandidates(1)[0]; print(String(format: "%.2f %.0f,%.0f %.0fx%.0f", t.confidence, b.minX * CGFloat(cg.width), (1 - b.maxY) * CGFloat(cg.height), b.width * CGFloat(cg.width), b.height * CGFloat(cg.height)), t.string) }
}
