import Capacitor
import UIKit

/// Share sheet and external browser. Same JS contract as the Android GloopSharePlugin.java.
@objc(GloopSharePlugin)
final class GloopSharePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "GloopSharePlugin"
    let jsName = "GloopShare"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "shareImage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openUrl", returnType: CAPPluginReturnPromise)
    ]

    @objc func shareImage(_ call: CAPPluginCall) {
        guard let base64 = call.getString("base64"), let data = Data(base64Encoded: base64), !data.isEmpty else {
            call.reject("base64 is required")
            return
        }
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent("share", isDirectory: true)
        let file = directory.appendingPathComponent(Self.sanitize(call.getString("filename")))
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try data.write(to: file, options: .atomic)
        } catch {
            call.reject(error.localizedDescription)
            return
        }
        var items: [Any] = [file]
        if let text = call.getString("text"), !text.isEmpty { items.append(text) }
        present(items, for: call)
    }

    @objc func shareText(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else {
            call.reject("text is required")
            return
        }
        present([text], for: call)
    }

    @objc func openUrl(_ call: CAPPluginCall) {
        guard let value = call.getString("url"), let url = URL(string: value),
              let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http" else {
            call.reject("only http and https URLs can be opened")
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url) { opened in
                if opened { call.resolve() } else { call.reject("could not open the URL") }
            }
        }
    }

    private func present(_ items: [Any], for call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let controller = self?.bridge?.viewController, controller.presentedViewController == nil else {
                call.reject("the share sheet is not available")
                return
            }
            let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
            // iPad shows the sheet as a popover and crashes without an anchor.
            if let popover = sheet.popoverPresentationController {
                popover.sourceView = controller.view
                popover.sourceRect = CGRect(x: controller.view.bounds.midX, y: controller.view.bounds.midY, width: 0, height: 0)
                popover.permittedArrowDirections = []
            }
            controller.present(sheet, animated: true) { call.resolve() }
        }
    }

    // Keep only [A-Za-z0-9._-] so the name stays inside the share folder.
    private static func sanitize(_ filename: String?) -> String {
        guard let filename, !filename.isEmpty else { return "gloop-pop.png" }
        return filename.replacingOccurrences(of: "[^A-Za-z0-9._-]", with: "_", options: .regularExpression)
    }
}
