import SwiftUI
import WebKit

/// A small isolated renderer: no lesson, account or hardware bridges are loaded.
struct JourneyRobotPreview: UIViewRepresentable {
    let model: String
    let locked: Bool
    let onState: (String) -> Void

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let root = Bundle.main.resourceURL!.appendingPathComponent("web")
        config.setURLSchemeHandler(BundleSchemeHandler(root: root), forURLScheme: "robolab")
        config.userContentController.add(context.coordinator, name: "journeyPreview")
        let view = WKWebView(frame: .zero, configuration: config)
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.isScrollEnabled = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.navigationDelegate = context.coordinator
        view.accessibilityIdentifier = "journey.robot-preview"
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        context.coordinator.onState = onState
        let key = "\(model):\(locked)"
        guard context.coordinator.key != key else { return }
        context.coordinator.key = key
        var url = URLComponents(string: "robolab://app/robot-preview.html")!
        url.queryItems = [URLQueryItem(name: "model", value: model), URLQueryItem(name: "locked", value: locked ? "1" : "0")]
        context.coordinator.expectedURL = url.url
        view.load(URLRequest(url: url.url!))
    }

    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) {
        view.stopLoading()
        view.configuration.userContentController.removeScriptMessageHandler(forName: "journeyPreview")
        view.navigationDelegate = nil
        view.loadHTMLString("", baseURL: nil)
    }

    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        var key = ""
        var expectedURL: URL?
        var onState: ((String) -> Void)?
        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.frameInfo.request.url == expectedURL,
                  let state = message.body as? String else { return }
            onState?(state)
        }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            guard (error as NSError).code != NSURLErrorCancelled else { return }
            onState?("error")
        }
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { onState?("error") }
    }
}
