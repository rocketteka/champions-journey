import AuthenticationServices
import CryptoKit
import FirebaseAuth
import Foundation
import UIKit

/**
 Вход через Apple и Google, нативно.

 Раньше это был мост в веб: страница входа жила в WKWebView и меняла токен на
 сессию сама. Теперь на iOS вход, профили и прогресс держит нативная часть,
 и посредник не нужен — Firebase здесь свой.

 Нативным вход был бы и в любом случае. Google с 2021 года закрывает OAuth во
 встроенных вебвью и отвечает `disallowed_useragent`; подменять user-agent
 нельзя — это ровно то, что там проверяют, и за это же прилетает от ревью.
 Поэтому Google идёт через `ASWebAuthenticationSession` (настоящий Safari, свои
 куки и связка ключей), Apple — через системный лист с Face ID.
 */
enum SocialAuth {
    /// Клиент из GoogleService-Info, тип iOS: секрета нет, только PKCE.
    private static var googleClientId: String {
        guard let url = Bundle.main.url(forResource: "GoogleService-Info", withExtension: "plist"),
              let plist = NSDictionary(contentsOf: url),
              let id = plist["CLIENT_ID"] as? String else {
            fatalError("нет CLIENT_ID в GoogleService-Info.plist")
        }
        return id
    }

    /// Он же задом наперёд — Google требует именно такую схему возврата.
    private static var googleRedirectScheme: String {
        guard let url = Bundle.main.url(forResource: "GoogleService-Info", withExtension: "plist"),
              let plist = NSDictionary(contentsOf: url),
              let id = plist["REVERSED_CLIENT_ID"] as? String else {
            fatalError("нет REVERSED_CLIENT_ID в GoogleService-Info.plist")
        }
        return id
    }

    // Сессии держим полями: местная переменная умрёт раньше, чем человек
    // введёт пароль, и окно закроется само.
    private static var webSession: ASWebAuthenticationSession?
    private static var appleDelegate: AppleDelegate?

    // MARK: - Google

    static func google() async throws -> AuthCredential {
        let verifier = randomUrlSafe(64)
        let redirect = "\(googleRedirectScheme):/oauth2redirect"

        var url = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        url.queryItems = [
            .init(name: "client_id", value: googleClientId),
            .init(name: "redirect_uri", value: redirect),
            .init(name: "response_type", value: "code"),
            .init(name: "scope", value: "openid email profile"),
            .init(name: "code_challenge", value: sha256Base64Url(verifier)),
            .init(name: "code_challenge_method", value: "S256"),
        ]

        let code: String = try await withCheckedThrowingContinuation { done in
            let session = ASWebAuthenticationSession(
                url: url.url!, callbackURLScheme: googleRedirectScheme
            ) { callback, error in
                webSession = nil
                if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                    done.resume(throwing: AuthTrouble.cancelled); return
                }
                if let error { done.resume(throwing: error); return }
                guard let callback,
                      let code = URLComponents(url: callback, resolvingAgainstBaseURL: false)?
                          .queryItems?.first(where: { $0.name == "code" })?.value else {
                    done.resume(throwing: AuthTrouble.message("Google не вернул код")); return
                }
                done.resume(returning: code)
            }
            session.presentationContextProvider = Anchor.shared
            webSession = session
            if !session.start() {
                done.resume(throwing: AuthTrouble.message("не удалось открыть окно входа"))
            }
        }

        let idToken = try await exchange(code: code, verifier: verifier, redirect: redirect)
        return GoogleAuthProvider.credential(withIDToken: idToken, accessToken: "")
    }

    /// Меняем код на `id_token`. Клиент публичный, секрета нет — только verifier.
    private static func exchange(code: String, verifier: String, redirect: String) async throws -> String {
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        var form = URLComponents()
        form.queryItems = [
            .init(name: "client_id", value: googleClientId),
            .init(name: "code", value: code),
            .init(name: "code_verifier", value: verifier),
            .init(name: "grant_type", value: "authorization_code"),
            .init(name: "redirect_uri", value: redirect),
        ]
        request.httpBody = form.percentEncodedQuery?.data(using: .utf8)

        let (data, _) = try await URLSession.shared.data(for: request)
        let json = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        guard let idToken = json?["id_token"] as? String else {
            let reason = (json?["error_description"] as? String) ?? (json?["error"] as? String) ?? "ответ без id_token"
            throw AuthTrouble.message("Google: \(reason)")
        }
        return idToken
    }

    // MARK: - Apple

    static func apple() async throws -> AuthCredential {
        let raw = randomUrlSafe(32)
        let request = ASAuthorizationAppleIDProvider().createRequest()
        request.requestedScopes = [.fullName, .email]
        // Apple подписывает хэш, Firebase сверяет его с исходной строкой.
        request.nonce = sha256Hex(raw)

        return try await withCheckedThrowingContinuation { done in
            let delegate = AppleDelegate { result in
                appleDelegate = nil
                switch result {
                case .success(let token):
                    done.resume(returning: OAuthProvider.appleCredential(
                        withIDToken: token, rawNonce: raw, fullName: nil))
                case .failure(let error):
                    done.resume(throwing: error)
                }
            }
            appleDelegate = delegate
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = delegate
            controller.presentationContextProvider = Anchor.shared
            controller.performRequests()
        }
    }

    // MARK: - Мелочи

    private static func randomUrlSafe(_ bytes: Int) -> String {
        var buffer = [UInt8](repeating: 0, count: bytes)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes, &buffer)
        return Data(buffer).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private static func sha256Base64Url(_ input: String) -> String {
        Data(SHA256.hash(data: Data(input.utf8))).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private static func sha256Hex(_ input: String) -> String {
        SHA256.hash(data: Data(input.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}

enum AuthTrouble: LocalizedError {
    case message(String)
    /// Человек передумал и закрыл окно. Это не ошибка, ругаться не на что.
    case cancelled

    var errorDescription: String? {
        switch self {
        case .message(let text): return text
        case .cancelled: return nil
        }
    }
}

/// Куда показывать системные окна.
private final class Anchor: NSObject, ASWebAuthenticationPresentationContextProviding,
                            ASAuthorizationControllerPresentationContextProviding {
    static let shared = Anchor()

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { window() }
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor { window() }

    private func window() -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.keyWindow }
            .first ?? ASPresentationAnchor()
    }
}

private final class AppleDelegate: NSObject, ASAuthorizationControllerDelegate {
    private let done: (Result<String, Error>) -> Void

    init(done: @escaping (Result<String, Error>) -> Void) {
        self.done = done
        super.init()
    }

    func authorizationController(controller: ASAuthorizationController,
                                 didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let data = credential.identityToken,
              let token = String(data: data, encoding: .utf8) else {
            done(.failure(AuthTrouble.message("Apple не вернул токен"))); return
        }
        done(.success(token))
    }

    func authorizationController(controller: ASAuthorizationController,
                                 didCompleteWithError error: Error) {
        if let error = error as? ASAuthorizationError, error.code == .canceled {
            done(.failure(AuthTrouble.cancelled)); return
        }
        done(.failure(error))
    }
}
