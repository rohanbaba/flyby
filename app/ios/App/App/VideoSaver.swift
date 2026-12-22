import Capacitor
import Photos

// Adds a finished video to Photos. Asks only to add, never to look.
@objc(VideoSaver)
public class VideoSaver: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VideoSaver"
    public let jsName = "VideoSaver"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise)
    ]

    @objc func save(_ call: CAPPluginCall) {
        guard let path = call.getString("path"), let url = URL(string: path), url.isFileURL else {
            call.reject("The video file is missing.")
            return
        }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else {
                call.reject("Flyby may not add to Photos. Allow it in Settings, under Flyby, then try again.")
                return
            }
            PHPhotoLibrary.shared().performChanges({
                PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: url)
            }, completionHandler: { done, error in
                if done {
                    call.resolve()
                } else {
                    call.reject("Could not save the video. Is the phone out of space?", nil, error)
                }
            })
        }
    }
}
