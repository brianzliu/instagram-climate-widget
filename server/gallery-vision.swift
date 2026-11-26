import Foundation
import Vision

struct PhotoHints: Encodable {
    let labels: [String]
    let text: String
}

let input = FileHandle.standardInput.readDataToEndOfFile()
let encodedPhotos = try JSONDecoder().decode([String].self, from: input)
let hints = encodedPhotos.map { encoded -> PhotoHints? in
    guard let data = Data(base64Encoded: encoded) else { return nil }

    let classify = VNClassifyImageRequest()
    let recognize = VNRecognizeTextRequest()
    recognize.recognitionLevel = .fast
    let handler = VNImageRequestHandler(data: data)
    let classified = (try? handler.perform([classify])) != nil
    let recognized = (try? handler.perform([recognize])) != nil
    guard classified || recognized else { return nil }

    let labels = (classify.results ?? [])
        .filter { $0.confidence >= 0.65 }
        .prefix(5)
        .map { $0.identifier }
    let text = (recognize.results ?? [])
        .prefix(30)
        .compactMap { $0.topCandidates(1).first?.string }
        .joined(separator: " ")
    return PhotoHints(labels: labels, text: String(text.prefix(2000)))
}

FileHandle.standardOutput.write(try JSONEncoder().encode(hints))
