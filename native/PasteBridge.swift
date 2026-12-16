import AppKit
import ApplicationServices
import Foundation
import Darwin

let syntheticTag: Int64 = 0x4d4143494d47
let maximumBytes = 10 * 1024 * 1024

func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
    var result: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, name as CFString, &result) == .success else { return nil }
    return result
}

func text(_ element: AXUIElement, _ name: String) -> String {
    return attribute(element, name) as? String ?? ""
}

struct Target {
    let pid: pid_t
    let element: AXUIElement
    let window: AXUIElement
}

final class Bridge {
    let host: String
    let node: String
    let uploader: String
    let apps = Set(["com.microsoft.VSCode", "net.kovidgoyal.kitty", "com.orca.ide", "com.orca.app"])
    var busy = false
    var tap: CFMachPort?
    var timer: Timer?
    var lifecycleTimer: Timer?
    var lastSSH = ProcessInfo.processInfo.systemUptime
    let exitAfterNoSSHSeconds: Double

    init(host: String, node: String, uploader: String, exitAfterNoSSHSeconds: Double = 300) {
        self.host = host
        self.node = node
        self.uploader = uploader
        self.exitAfterNoSSHSeconds = exitAfterNoSSHSeconds
    }

    func target() -> Target? {
        guard let app = NSWorkspace.shared.frontmostApplication,
              let bundle = app.bundleIdentifier,
              apps.contains(bundle) || (app.localizedName == "Orca"),
              let value = attribute(AXUIElementCreateApplication(app.processIdentifier), kAXFocusedUIElementAttribute),
              CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
        let focus = unsafeBitCast(value, to: AXUIElement.self)
        var current: AXUIElement? = focus
        var labels: [String] = []
        var terminal = false
        var window: AXUIElement?
        if let value = attribute(focus, kAXWindowAttribute), CFGetTypeID(value) == AXUIElementGetTypeID() {
            window = unsafeBitCast(value, to: AXUIElement.self)
        }
        for _ in 0..<64 {
            guard let item = current else { break }
            let role = text(item, kAXRoleAttribute)
            labels += [text(item, kAXTitleAttribute), text(item, kAXDescriptionAttribute), text(item, kAXHelpAttribute)]
            if role == "AXTerminal" || labels.suffix(3).contains(where: {
                $0.lowercased().contains("terminal") || $0.contains("终端")
            }) { terminal = true }
            if role == "AXWindow" { window = item; break }
            if let parent = attribute(item, kAXParentAttribute), CFGetTypeID(parent) == AXUIElementGetTypeID() {
                current = unsafeBitCast(parent, to: AXUIElement.self)
            } else { current = nil }
        }
        if let window {
            labels += [text(window, kAXTitleAttribute), text(window, kAXDescriptionAttribute)]
        }
        let label = labels.joined(separator: " ").lowercased()
        // Fail closed: never guess the remote host from a saved default alone.
        guard terminal, label.contains("opencode"),
              label.range(of: "(?<![a-z0-9_.-])" + NSRegularExpression.escapedPattern(for: host.lowercased()) + "(?![a-z0-9_.-])", options: .regularExpression) != nil,
              let window else { return nil }
        return Target(pid: app.processIdentifier, element: focus, window: window)
    }

    func sameTarget(_ original: Target) -> Bool {
        guard let now = target() else { return false }
        return now.pid == original.pid && CFEqual(now.element, original.element) && CFEqual(now.window, original.window)
    }

    func handle(_ event: CGEvent) -> Unmanaged<CGEvent>? {
        if event.getIntegerValueField(.eventSourceUserData) == syntheticTag { return Unmanaged.passUnretained(event) }
        guard event.getIntegerValueField(.keyboardEventKeycode) == 9,
              event.flags.contains(.maskCommand),
              event.flags.intersection([.maskControl, .maskAlternate, .maskShift]).isEmpty,
              let destination = target() else { return Unmanaged.passUnretained(event) }
        if busy { return nil }
        let clipboard = NSPasteboard.general
        guard let image = NSImage(pasteboard: clipboard),
              let tiff = image.tiffRepresentation,
              let bitmap = NSBitmapImageRep(data: tiff),
              let png = bitmap.representation(using: .png, properties: [:]) else { return Unmanaged.passUnretained(event) }
        guard png.count <= maximumBytes else { fputs("Image exceeds 10 MiB; paste cancelled.\n", stderr); return nil }
        busy = true
        let change = clipboard.changeCount
        let folder = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("mac-images-" + UUID().uuidString)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
            let file = folder.appendingPathComponent("clipboard.png")
            try png.write(to: file, options: .atomic)
            try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
            var changedTarget = false
            timer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
                guard let self else { return }
                if !self.sameTarget(destination) { changedTarget = true }
            }
            DispatchQueue.global(qos: .userInitiated).async {
                let process = Process()
                process.executableURL = URL(fileURLWithPath: self.node)
                process.arguments = [self.uploader, self.host, "--file", file.path, "--path", "--no-copy"]
                let output = Pipe()
                process.standardOutput = output
                process.standardError = FileHandle.standardError
                var result: String?
                do {
                    try process.run()
                    let data = output.fileHandleForReading.readDataToEndOfFile()
                    process.waitUntilExit()
                    if process.terminationStatus == 0 { result = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) }
                } catch { fputs("Upload could not start.\n", stderr) }
                try? FileManager.default.removeItem(at: folder)
                let path = result
                DispatchQueue.main.async {
                    self.timer?.invalidate()
                    self.timer = nil
                    guard let path, path.hasPrefix("/"), path.hasSuffix(".png"),
                          !path.contains("\n"), !changedTarget,
                          self.sameTarget(destination), clipboard.changeCount == change else {
                        self.busy = false
                        fputs("Paste cancelled: upload failed, focus changed, or clipboard changed.\n", stderr)
                        return
                    }
                    let saved = clipboard.pasteboardItems?.map { item in
                        item.types.compactMap { type -> (NSPasteboard.PasteboardType, Data)? in
                            guard let data = item.data(forType: type) else { return nil }
                            return (type, data)
                        }
                    } ?? []
                    clipboard.clearContents()
                    // Quote paths so native OpenCode parsing handles spaces in remote home directories.
                    clipboard.setString("\"" + path.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"") + "\"", forType: .string)
                    let replacementCount = clipboard.changeCount
                    for down in [true, false] {
                        if let key = CGEvent(keyboardEventSource: nil, virtualKey: 9, keyDown: down) {
                            key.flags = .maskCommand
                            key.setIntegerValueField(.eventSourceUserData, value: syntheticTag)
                            key.post(tap: .cghidEventTap)
                        }
                    }
                    DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) {
                        if clipboard.changeCount == replacementCount {
                            clipboard.clearContents()
                            let items = saved.map { entries -> NSPasteboardItem in
                                let item = NSPasteboardItem()
                                for (type, data) in entries { item.setData(data, forType: type) }
                                return item
                            }
                            clipboard.writeObjects(items)
                        }
                        self.busy = false
                    }
                }
            }
        } catch {
            try? FileManager.default.removeItem(at: folder)
            busy = false
            fputs("Could not create private upload file.\n", stderr)
        }
        return nil
    }

    func start() {
        let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        guard AXIsProcessTrustedWithOptions(options) else {
            fputs("Enable Accessibility for Mac OpenCode Images in System Settings, then reopen the app.\n", stderr)
            exit(2)
        }
        let pointer = Unmanaged.passUnretained(self).toOpaque()
        tap = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .headInsertEventTap, options: .defaultTap,
                               eventsOfInterest: CGEventMask(1 << CGEventType.keyDown.rawValue), callback: { _, type, event, context in
            guard let context else { return Unmanaged.passUnretained(event) }
            let bridge = Unmanaged<Bridge>.fromOpaque(context).takeUnretainedValue()
            if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
                if let tap = bridge.tap { CGEvent.tapEnable(tap: tap, enable: true) }
                return Unmanaged.passUnretained(event)
            }
            return bridge.handle(event)
        }, userInfo: pointer)
        guard let tap else { fputs("Cannot install paste event tap; check Accessibility permission.\n", stderr); exit(2) }
        let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        CGEvent.tapEnable(tap: tap, enable: true)
        fputs("Paste bridge ready. Only confirmed OpenCode SSH terminals are eligible.\n", stderr)
        if exitAfterNoSSHSeconds > 0 {
            lifecycleTimer = Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { [weak self] _ in
                guard let self else { return }
                DispatchQueue.global(qos: .utility).async {
                    let process = Process()
                    process.executableURL = URL(fileURLWithPath: self.node)
                    process.arguments = [URL(fileURLWithPath: self.uploader).deletingLastPathComponent().appendingPathComponent("ssh-state.mjs").path, self.host]
                    process.standardOutput = FileHandle.nullDevice
                    process.standardError = FileHandle.nullDevice
                    do { try process.run(); process.waitUntilExit() }
                    catch { return }
                    let status = process.terminationStatus
                    DispatchQueue.main.async {
                        let now = ProcessInfo.processInfo.systemUptime
                        if status == 0 { self.lastSSH = now }
                        if status == 1 && !self.busy && now - self.lastSSH >= self.exitAfterNoSSHSeconds {
                            fputs("No configured SSH connections for idle timeout; bridge exiting.\n", stderr)
                            NSApplication.shared.terminate(nil)
                        }
                    }
                }
            }
        }
    }
}

let application = NSApplication.shared
application.setActivationPolicy(.accessory)
let configuration = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".config/mac-opencode-ssh-images/bridge.json")
guard let data = try? Data(contentsOf: configuration),
       let settings = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
       let host = settings["host"] as? String, let node = settings["node"] as? String, let uploader = settings["uploader"] as? String else {
    fputs("Missing bridge configuration; run the bridge installer first.\n", stderr)
    exit(1)
}
let bridge = Bridge(host: host, node: node, uploader: uploader, exitAfterNoSSHSeconds: settings["exitAfterNoSSHSeconds"] as? Double ?? 300)
if CommandLine.arguments.contains("--diagnose-vscode") {
    guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: "com.microsoft.VSCode").first else { exit(1) }
    let root = AXUIElementCreateApplication(app.processIdentifier)
    guard let value = attribute(root, kAXFocusedUIElementAttribute) else { exit(1) }
    let focus = unsafeBitCast(value, to: AXUIElement.self)
    var item: AXUIElement? = focus
    var labels: [String] = []
    var depth = 0
    for index in 0..<64 {
        guard let current = item else { break }
        labels += [text(current, kAXTitleAttribute), text(current, kAXDescriptionAttribute), text(current, kAXHelpAttribute)]
        if text(current, kAXRoleAttribute) == "AXWindow" { depth = index; break }
        item = attribute(current, kAXParentAttribute).map { unsafeBitCast($0, to: AXUIElement.self) }
    }
    let label = labels.joined(separator: " ").lowercased()
    let terminal = label.contains("terminal") || label.contains("终端")
    let opencode = label.contains("opencode")
    print("VS Code target: terminal=\(terminal) opencode=\(opencode) configuredHost=\(label.contains(host.lowercased())) windowDepth=\(depth)")
    print("No terminal contents logged. Ensure its tab name contains OpenCode and the window identifies the configured SSH alias.")
    exit(0)
}
let lockPath = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".config/mac-opencode-ssh-images/bridge.lock").path
let lockFD = open(lockPath, O_CREAT | O_RDWR | O_NOFOLLOW, 0o600)
guard lockFD >= 0 else { fputs("Cannot open private bridge lock.\n", stderr); exit(1) }
guard flock(lockFD, LOCK_EX | LOCK_NB) == 0 else { exit(0) }
bridge.start()
application.run()
