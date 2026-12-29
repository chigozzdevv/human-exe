import Metal
import AppKit
import WebKit

let timeout = DispatchSource.makeTimerSource(queue: .main)
let options = ProcessInfo.processInfo.arguments
let captures = options.contains("--frames")
let molecules = options.contains("--molecules")
let phone = options.contains("--phone")
let male = options.contains("--male")
let folder = FileManager.default.temporaryDirectory.appendingPathComponent("human-\(UUID().uuidString)")
if captures {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    print("Playback frames", folder.path)
}

final class Frame: NSObject, WKScriptMessageHandlerWithReply {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void) {
        guard let page = message.webView, let name = message.body as? String,
            name.range(of: "^[a-z0-9-]+$", options: .regularExpression) != nil else {
            return replyHandler(nil, "Invalid frame")
        }
        page.takeSnapshot(with: nil) { image, error in
            guard let data = image?.tiffRepresentation, let bitmap = NSBitmapImageRep(data: data),
                let png = bitmap.representation(using: .png, properties: [:]) else {
                return replyHandler(nil,error?.localizedDescription ?? "Empty WebKit frame")
            }
            do {
                try png.write(to: folder.appendingPathComponent(name + ".png"))
                replyHandler(name, nil)
            } catch {
                replyHandler(nil, error.localizedDescription)
            }
        }
    }
}

final class Probe: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        timeout.schedule(deadline: .now() + 140)
        let output = message.body as? String ?? "invalid result"
        print(output)
        fflush(stdout)
        if output.hasPrefix("failure") { exit(1) }
        if output == "complete" { exit(0) }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        print(error)
        exit(1)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { exit(1) }
}

print("Metal device", MTLCreateSystemDefaultDevice()?.name ?? "unavailable")
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let probe = Probe()
let config = WKWebViewConfiguration()
config.websiteDataStore = .nonPersistent()
if #available(macOS 14.0, *) { config.preferences.inactiveSchedulingPolicy = .none }
config.userContentController.add(probe, name: "probe")
if captures {
    config.userContentController.addScriptMessageHandler(Frame(), contentWorld: .page, name: "frame")
}
guard options.count > 1, let url = URL(string: options[1]), url.host == "127.0.0.1", url.scheme == "http" else {
    fatalError("Run npm run test:browser from the client directory")
}
let script = String(decoding: FileHandle.standardInput.readDataToEndOfFile(), as: UTF8.self)
let flags = "window.referenceMale=\(male);window.checkMolecules=\(molecules);"
config.userContentController.addUserScript(WKUserScript(source: flags + script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
let frame = NSRect(x: 0, y: 0, width: phone ? 390 : 1140, height: phone ? 800 : 760)
let window = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
let page = WKWebView(frame: frame, configuration: config)
page.navigationDelegate = probe
window.contentView = page
window.title = "Human.exe playback check"
window.center()
window.makeKeyAndOrderFront(nil)
timeout.setEventHandler {
    print("failure: no browser test progress for 140 seconds")
    exit(1)
}
timeout.schedule(deadline: .now() + 140)
timeout.resume()
page.load(URLRequest(url: url))
app.run()
