import Capacitor
import Foundation
import WebKit

/// Keeps a second copy of the save outside the web view, because iOS may clear a web view's localStorage when space is low.
@objc(GloopBackupPlugin)
final class GloopBackupPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "GloopBackupPlugin"
    let jsName = "GloopBackup"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnNone)
    ]

    // Serial, so an older save can never land after a newer one.
    private static let queue = DispatchQueue(label: "net.aieat.gloop-pop.backup", qos: .utility)

    private static var file: URL? {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
            .appendingPathComponent("gloop-save.json")
    }

    @objc func write(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), let file = Self.file else { return }
        Self.queue.async {
            do {
                try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
                try Data(json.utf8).write(to: file, options: .atomic)
            } catch {
                CAPLog.print("Save backup failed: \(error.localizedDescription)")
            }
        }
    }

    /// Hands the last backup to the page before its scripts run, so loading a save stays synchronous.
    static var userScript: WKUserScript? {
        guard let file, let json = try? String(contentsOf: file, encoding: .utf8),
              let encoded = try? JSONEncoder().encode(json), let literal = String(data: encoded, encoding: .utf8) else { return nil }
        return WKUserScript(source: "window.gloopSaveBackup = \(literal);", injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }
}
