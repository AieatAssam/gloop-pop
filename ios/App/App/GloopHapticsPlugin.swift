import Capacitor
import CoreHaptics

/// Plays the game's vibration patterns with Core Haptics, because WKWebView has no navigator.vibrate.
@objc(GloopHapticsPlugin)
final class GloopHapticsPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "GloopHapticsPlugin"
    let jsName = "GloopHaptics"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnNone)
    ]

    static let isSupported = CHHapticEngine.capabilitiesForHardware().supportsHaptics

    private var engine: CHHapticEngine?

    /// `pattern` is navigator.vibrate's format: milliseconds on, off, on, …
    @objc func play(_ call: CAPPluginCall) {
        guard Self.isSupported else { return }
        let pattern = (call.getArray("pattern") ?? []).compactMap { ($0 as? NSNumber)?.doubleValue }
        guard !pattern.isEmpty else { return }
        DispatchQueue.main.async { [weak self] in self?.play(pattern) }
    }

    private func play(_ pattern: [Double]) {
        var events: [CHHapticEvent] = []
        var time: TimeInterval = 0
        for (index, milliseconds) in pattern.enumerated() {
            if index.isMultiple(of: 2) {
                // The game's pulses run from 5 ms (faint) to 20 ms (strong); map that length to tap strength.
                let intensity = Float(min(1, max(0.3, milliseconds / 20)))
                events.append(CHHapticEvent(eventType: .hapticTransient, parameters: [
                    CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
                    CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.45)
                ], relativeTime: time))
            }
            time += milliseconds / 1000
        }
        do {
            let engine = try readyEngine()
            try engine.start()
            try engine.makePlayer(with: CHHapticPattern(events: events, parameters: [])).start(atTime: CHHapticTimeImmediate)
        } catch {
            // Haptics are optional feedback: drop this one and build a new engine next time.
            engine = nil
        }
    }

    private func readyEngine() throws -> CHHapticEngine {
        if let engine { return engine }
        let created = try CHHapticEngine()
        // Stay out of the audio session so the player's own music keeps playing.
        created.playsHapticsOnly = true
        created.isAutoShutdownEnabled = true
        created.resetHandler = { [weak self] in DispatchQueue.main.async { self?.engine = nil } }
        engine = created
        return created
    }
}
