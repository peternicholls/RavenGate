import AppKit
import CoreImage
import Vision

// Local rendering and decode check. Only the public website address is encoded.
let args = CommandLine.arguments
guard args.count == 3, let url = URL(string: args[1]), url.scheme == "https",
      let host = url.host, host.hasSuffix(".ts.net"), url.path == "/ravengate",
      url.query == nil, url.fragment == nil, url.user == nil, url.password == nil else { exit(2) }
let qr = CIFilter(name: "CIQRCodeGenerator")!
qr.setValue(Data(args[1].utf8), forKey: "inputMessage")
qr.setValue("Q", forKey: "inputCorrectionLevel")
let code = qr.outputImage!
let bounds = code.extent.insetBy(dx: -5, dy: -5)
let padded = code.composited(over: CIImage(color: .white)).cropped(to: bounds)
let scaled = padded.transformed(by: .init(scaleX: 12, y: 12))
let context = CIContext(options: [.useSoftwareRenderer: true])
guard let image = context.createCGImage(scaled, from: scaled.extent) else { exit(3) }
let read = VNDetectBarcodesRequest()
read.symbologies = [.qr]
try VNImageRequestHandler(cgImage: image).perform([read])
guard read.results?.first?.payloadStringValue == args[1] else { exit(4) }
let target = URL(fileURLWithPath: args[2])
let bitmap = NSBitmapImageRep(cgImage: image)
try bitmap.representation(using: .png, properties: [:])!.write(to: target, options: .atomic)
print("Website QR code generated and decoded locally.")
