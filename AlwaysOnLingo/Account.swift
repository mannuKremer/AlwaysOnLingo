import Foundation
import Observation
import AuthenticationServices
import Auth

/// The user's account, the same one as on the site: Supabase Auth signs in, and the service trusts its token.
/// The session (access and refresh tokens) is kept in the Keychain by the Supabase library, which also
/// refreshes it by itself, so signing in once is enough.
///
/// Signing in is optional: without an account the app rotates through the catalog, as always.
/// The production app signs in with Google (in a system window, with PKCE, back through the app's own
/// link scheme); Lingo Dev with a password to the local Supabase, whose test user has no Google.
@MainActor
@Observable
final class Account {
    static let shared = Account()

    enum Method: String {
        case google, password
    }

    /// Nil when this build has no Supabase address: Settings then shows no account section.
    let client: AuthClient?
    /// How this build signs in (Info.plist `LingoSignInMethod`): Google in production, a password in Lingo Dev.
    let method: Method = (Bundle.main.object(forInfoDictionaryKey: "LingoSignInMethod") as? String)
        .flatMap(Method.init(rawValue:)) ?? .google
    private(set) var email: String?

    var isConfigured: Bool { client != nil }
    var isSignedIn: Bool { email != nil }

    private init() {
        client = Self.makeClient()
        email = client?.currentUser?.email
    }

    func signIn(email: String, password: String) async throws {
        guard let client else { return }
        let session = try await client.signIn(email: email.trimmingCharacters(in: .whitespaces), password: password)
        self.email = session.user.email
    }

    /// Opens Google in a system window. Supabase sends the user back to this app's own scheme
    /// (`alwaysonlingo://auth-callback`), which must be in the project's Redirect URLs.
    func signInWithGoogle() async throws {
        guard let client else { return }
        do {
            let session = try await client.signInWithOAuth(provider: .google, redirectTo: Self.redirectURL)
            email = session.user.email
        } catch let error as ASWebAuthenticationSessionError where error.code == .canceledLogin {
            // Closing the Google window is a choice, not an error.
        }
    }

    private static var redirectURL: URL? {
        let scheme = Bundle.main.object(forInfoDictionaryKey: "LingoURLScheme") as? String ?? "alwaysonlingo"
        return URL(string: "\(scheme)://auth-callback")
    }

    /// Signs out of this phone only; the site stays signed in.
    func signOut() async {
        try? await client?.signOut(scope: .local)
        email = nil
    }

    /// A valid access token for the service, refreshed first when it has expired. Nil when signed out,
    /// or when the session can no longer be refreshed (then the user is signed out here too).
    func accessToken() async -> String? {
        guard let client, client.currentSession != nil else { return nil }
        do {
            return try await client.session.accessToken
        } catch {
            email = client.currentUser?.email
            return nil
        }
    }

    private static func makeClient() -> AuthClient? {
        guard
            let address = Bundle.main.object(forInfoDictionaryKey: "LingoSupabaseURL") as? String,
            let key = Bundle.main.object(forInfoDictionaryKey: "LingoSupabaseKey") as? String,
            !address.isEmpty, !key.isEmpty,
            let url = URL(string: address)
        else { return nil }
        return AuthClient(
            configuration: .init(
                url: url.appendingPathComponent("auth/v1"),
                headers: ["apikey": key],
                flowType: .pkce,
                localStorage: KeychainLocalStorage(),
                emitLocalSessionAsInitialSession: true
            )
        )
    }
}
