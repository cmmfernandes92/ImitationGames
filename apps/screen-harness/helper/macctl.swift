// macctl: the harness's hands and eyes on macOS.
// One command per run, JSON on stdout, errors on stderr with exit code 1.
//
//   permissions                  what macOS currently allows this process
//   ask-permissions              show macOS's prompts for Accessibility and Screen Recording
//   windows                      on-screen windows: id, pid, owner, name, layer, bounds (points)
//   front                        the app in front: pid, name, bundle
//   mouse                        where the pointer is (global points, top-left origin)
//   click <x> <y> [count]        left click at global points (count 2 = double click)
//   key <keycode> [holdMs]       press and release one key (macOS virtual key code)
//   ocr <image>                  text lines in an image, boxes as fractions (top-left origin)

import AppKit
import ApplicationServices
import CoreGraphics
import Foundation
import Vision

func out(_ value: Any) {
  let data = try! JSONSerialization.data(withJSONObject: value, options: [])
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write("\n".data(using: .utf8)!)
}

func fail(_ message: String) -> Never {
  FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
  exit(1)
}

func number(_ index: Int, _ name: String) -> Double {
  let args = CommandLine.arguments
  guard args.count > index, let value = Double(args[index]) else { fail("missing or bad \(name)") }
  return value
}

let source = CGEventSource(stateID: .hidSystemState)

func post(_ event: CGEvent?) {
  guard let event else { fail("could not create event") }
  event.post(tap: .cghidEventTap)
}

func pause(_ ms: Int) { usleep(useconds_t(ms * 1000)) }

let args = CommandLine.arguments
guard args.count >= 2 else { fail("usage: macctl <command> ...") }

switch args[1] {
case "permissions":
  out(["accessibility": AXIsProcessTrusted(), "screen": CGPreflightScreenCaptureAccess()])

case "ask-permissions":
  let prompt = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
  let accessibility = AXIsProcessTrustedWithOptions(prompt)
  let screen = CGRequestScreenCaptureAccess()
  out(["accessibility": accessibility, "screen": screen])

case "windows":
  let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
  var rows: [[String: Any]] = []
  for w in list {
    guard let bounds = w[kCGWindowBounds as String] as? NSDictionary,
          let rect = CGRect(dictionaryRepresentation: bounds) else { continue }
    rows.append([
      "id": w[kCGWindowNumber as String] as? Int ?? 0,
      "pid": w[kCGWindowOwnerPID as String] as? Int ?? 0,
      "owner": w[kCGWindowOwnerName as String] as? String ?? "",
      "name": w[kCGWindowName as String] as? String ?? "",
      "layer": w[kCGWindowLayer as String] as? Int ?? 0,
      "x": rect.origin.x, "y": rect.origin.y, "w": rect.size.width, "h": rect.size.height,
    ])
  }
  out(rows)

case "front":
  let app = NSWorkspace.shared.frontmostApplication
  out(["pid": Int(app?.processIdentifier ?? 0), "name": app?.localizedName ?? "", "bundle": app?.bundleIdentifier ?? ""])

case "mouse":
  let p = CGEvent(source: nil)?.location ?? .zero
  out(["x": p.x, "y": p.y])

case "click":
  let point = CGPoint(x: number(2, "x"), y: number(3, "y"))
  let count = args.count > 4 ? max(1, Int(args[4]) ?? 1) : 1
  // Move first and give the game a few frames to see the pointer arrive, as a hand would.
  post(CGEvent(mouseEventSource: source, mouseType: .mouseMoved, mouseCursorPosition: point, mouseButton: .left))
  pause(90)
  for i in 1...count {
    let down = CGEvent(mouseEventSource: source, mouseType: .leftMouseDown, mouseCursorPosition: point, mouseButton: .left)
    down?.setIntegerValueField(.mouseEventClickState, value: Int64(i))
    post(down)
    pause(70)
    let up = CGEvent(mouseEventSource: source, mouseType: .leftMouseUp, mouseCursorPosition: point, mouseButton: .left)
    up?.setIntegerValueField(.mouseEventClickState, value: Int64(i))
    post(up)
    pause(70)
  }
  out(["ok": true, "x": point.x, "y": point.y])

case "key":
  let code = CGKeyCode(number(2, "keycode"))
  let hold = args.count > 3 ? Int(args[3]) ?? 90 : 90
  post(CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: true))
  pause(hold)
  post(CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: false))
  out(["ok": true, "key": Int(code)])

case "ocr":
  guard args.count > 2 else { fail("ocr <image>") }
  guard let image = NSImage(contentsOf: URL(fileURLWithPath: args[2])),
        let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { fail("cannot read image") }
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = true
  do { try VNImageRequestHandler(cgImage: cg).perform([request]) } catch { fail("ocr failed: \(error)") }
  let rows: [[String: Any]] = (request.results ?? []).compactMap { obs in
    guard let best = obs.topCandidates(1).first else { return nil }
    let b = obs.boundingBox
    return ["text": best.string, "x": b.minX, "y": 1 - b.maxY, "w": b.width, "h": b.height, "confidence": best.confidence]
  }
  out(rows)

default:
  fail("unknown command \(args[1])")
}
