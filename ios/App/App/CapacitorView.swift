import Capacitor
import SwiftUI
import WebKit

final class GloopViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(GloopSharePlugin())
        bridge?.registerPluginInstance(GloopHapticsPlugin())
        bridge?.registerPluginInstance(GloopBackupPlugin())
        if let backup = GloopBackupPlugin.userScript { webView?.configuration.userContentController.addUserScript(backup) }
        // Runs before the page's own scripts, so Settings knows whether to show the vibration switch.
        webView?.configuration.userContentController.addUserScript(WKUserScript(
            source: "window.gloopHapticsSupported = \(GloopHapticsPlugin.isSupported);",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
    }
}

struct CapacitorView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> GloopViewController { GloopViewController() }

    func updateUIViewController(_ controller: GloopViewController, context: Context) {}
}
