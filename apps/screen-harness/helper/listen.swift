// listen: is the game speaking?
//
// Captures one app's audio only (ScreenCaptureKit, the same permission as screen recording) and
// runs Apple's built-in sound classifier (SoundAnalysis) on it. Prints one JSON line per result,
// about four a second, each covering the last second of sound:
//
//   {"t": 12.25, "speech": 0.91, "top": "speech", "level": -23.4}
//
// speech: the highest confidence among the voice classes; top: the most likely class;
// level: loudness in dBFS. The first line is {"ready": true}. Errors go to stderr, exit code 1.
//
//   listen <pid>

import AVFoundation
import CoreMedia
import Foundation
import ScreenCaptureKit
import SoundAnalysis

func emit(_ value: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: value, options: []) else { return }
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write("\n".data(using: .utf8)!)
}

func fail(_ message: String) -> Never {
  FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
  exit(1)
}

/// The classifier's voice classes. Anything with these words counts as someone speaking.
func isVoice(_ id: String) -> Bool {
  id.contains("speech") || id.contains("whisper") || id.contains("narration") || id.contains("conversation") || id == "shout" || id == "yell"
}

/// Copies a captured sample buffer into a PCM buffer the analyzer can keep.
func copyPCM(_ sb: CMSampleBuffer) -> AVAudioPCMBuffer? {
  guard let desc = CMSampleBufferGetFormatDescription(sb),
        let asbdPointer = CMAudioFormatDescriptionGetStreamBasicDescription(desc) else { return nil }
  var asbd = asbdPointer.pointee
  guard let format = AVAudioFormat(streamDescription: &asbd) else { return nil }
  let frames = AVAudioFrameCount(CMSampleBufferGetNumSamples(sb))
  guard frames > 0, let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return nil }
  out.frameLength = frames
  let status = CMSampleBufferCopyPCMDataIntoAudioBufferList(sb, at: 0, frameCount: Int32(frames), into: out.mutableAudioBufferList)
  return status == noErr ? out : nil
}

func loudness(_ buffer: AVAudioPCMBuffer) -> Double {
  guard let data = buffer.floatChannelData, buffer.frameLength > 0 else { return -120 }
  let n = Int(buffer.frameLength)
  var sum: Float = 0
  for i in 0..<n { sum += data[0][i] * data[0][i] }
  let rms = sqrt(sum / Float(n))
  return rms > 0 ? Double(20 * log10(rms)) : -120
}

/// Asks for windows of about a second, if the classifier allows it, so the answer follows the voice closely.
func shortWindow(_ request: SNClassifySoundRequest) {
  let wanted = CMTime(seconds: 1.0, preferredTimescale: 48000)
  switch request.windowDurationConstraint {
  case .enumeratedDurations(let options):
    var best: CMTime?
    var bestGap = Double.infinity
    for option in options {
      let gap = abs(option.seconds - 1.0)
      if gap < bestGap { best = option; bestGap = gap }
    }
    if let best { request.windowDuration = best }
  case .durationRange(let range):
    request.windowDuration = CMTimeClampToRange(wanted, range: range)
  @unknown default:
    break
  }
  request.overlapFactor = 0.75
}

final class Listener: NSObject, SCStreamOutput, SCStreamDelegate, SNResultsObserving {
  let queue = DispatchQueue(label: "listen.audio")
  let started = Date()
  var analyzer: SNAudioStreamAnalyzer?
  var position: AVAudioFramePosition = 0
  var level: Double = -120
  var stream: SCStream?

  func stream(_ stream: SCStream, didOutputSampleBuffer sb: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .audio, sb.isValid, let buffer = copyPCM(sb) else { return }
    if analyzer == nil {
      let a = SNAudioStreamAnalyzer(format: buffer.format)
      do {
        let request = try SNClassifySoundRequest(classifierIdentifier: .version1)
        shortWindow(request)
        try a.add(request, withObserver: self)
      } catch {
        fail("could not start the sound classifier: \(error)")
      }
      analyzer = a
    }
    level = loudness(buffer)
    analyzer?.analyze(buffer, atAudioFramePosition: position)
    position += AVAudioFramePosition(buffer.frameLength)
  }

  func request(_ request: SNRequest, didProduce result: SNResult) {
    guard let r = result as? SNClassificationResult else { return }
    var speech = 0.0
    for c in r.classifications where isVoice(c.identifier) { speech = max(speech, c.confidence) }
    let t = (Date().timeIntervalSince(started) * 100).rounded() / 100
    emit(["t": t, "speech": (speech * 100).rounded() / 100, "top": r.classifications.first?.identifier ?? "", "level": (level * 10).rounded() / 10])
  }

  func request(_ request: SNRequest, didFailWithError error: Error) { fail("sound classification failed: \(error)") }
  func stream(_ stream: SCStream, didStopWithError error: Error) { fail("audio capture stopped: \(error)") }
}

guard CommandLine.arguments.count > 1, let pid = Int32(CommandLine.arguments[1]) else { fail("usage: listen <pid>") }

let listener = Listener()
Task {
  do {
    let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
    guard let app = content.applications.first(where: { $0.processID == pid }) else { fail("no running app with pid \(pid)") }
    // The display the game is on; audio is filtered to the app either way.
    let gameFrame = content.windows.first(where: { $0.owningApplication?.processID == pid })?.frame
    let display = content.displays.first(where: { gameFrame.map($0.frame.intersects) ?? false }) ?? content.displays.first
    guard let display else { fail("no display") }

    let filter = SCContentFilter(display: display, including: [app], exceptingWindows: [])
    let config = SCStreamConfiguration()
    config.capturesAudio = true
    config.excludesCurrentProcessAudio = true
    config.sampleRate = 48000
    config.channelCount = 1
    // Video can't be switched off, so keep it tiny and rare; its frames are dropped.
    config.width = 2
    config.height = 2
    config.minimumFrameInterval = CMTime(value: 1, timescale: 1)

    let stream = SCStream(filter: filter, configuration: config, delegate: listener)
    try stream.addStreamOutput(listener, type: .audio, sampleHandlerQueue: listener.queue)
    try stream.addStreamOutput(listener, type: .screen, sampleHandlerQueue: listener.queue)
    try await stream.startCapture()
    listener.stream = stream
    emit(["ready": true])
  } catch {
    fail("could not capture the app's audio: \(error)")
  }
}
RunLoop.main.run()
