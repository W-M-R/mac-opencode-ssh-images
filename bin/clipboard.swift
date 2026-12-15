import AppKit
import Foundation

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

guard let image = NSImage(pasteboard: NSPasteboard.general),
      let tiff = image.tiffRepresentation,
      let bitmap = NSBitmapImageRep(data: tiff),
      let png = bitmap.representation(using: .png, properties: [:]) else {
    fail("No image in the Mac clipboard. Use Ctrl+Shift+Cmd+4 to copy a screenshot.")
}
guard png.count <= 10 * 1024 * 1024 else { fail("Clipboard image exceeds 10 MiB.") }
FileHandle.standardOutput.write(png)
