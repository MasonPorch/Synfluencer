//
//  APIClient.swift
//  SynfluencersIOS
//
//  Thin URLSession-based REST client. No third-party deps in v1.
//
//  Pattern:
//      let user: UserDetail = try await api.get("/api/auth/me")
//      let listings: [Listing] = try await api.get("/api/listings", query: [
//          "category": "shoutout",
//          "limit": "20",
//      ])
//      let inquiry: Inquiry = try await api.post(
//          "/api/listings/7/inquire",
//          body: InquireBody(message: "...", contactHint: nil)
//      )
//
//  Auth: when `AuthStore.token` is set, every request gets an
//  Authorization: Bearer header. On 401 the store is cleared so
//  the next view-model check flips to "signed out".
//

import Foundation

@MainActor
final class APIClient {

    // MARK: - Configuration

    /// Production. Override at init time for local dev.
    static let prodBaseURL = URL(string: "https://synfluencers.com")!

    /// Simulator can reach the Mac's localhost directly.
    /// For device testing on the same Wi-Fi, swap to your Mac's
    /// LAN IP (e.g. `http://192.168.1.42:8000`).
    static let devBaseURL = URL(string: "http://localhost:8000")!

    let baseURL: URL
    private let session: URLSession
    private let auth: AuthStore
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder

    // MARK: - Init

    init(auth: AuthStore, baseURL: URL = APIClient.prodBaseURL) {
        self.auth    = auth
        self.baseURL = baseURL

        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 60
        // Tag the User-Agent so the backend can opt mobile clients
        // into new response shapes on minor version bumps (see
        // API.md → Versioning).
        let bundleVer = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "dev"
        config.httpAdditionalHeaders = [
            "User-Agent": "Synfluencers-iOS/\(bundleVer)",
            "Accept":     "application/json",
        ]
        self.session = URLSession(configuration: config)

        self.decoder = JSONDecoder()
        // Backend uses snake_case mostly; Swift uses camelCase. The
        // models' CodingKeys explicitly bridge per-field — we
        // intentionally do NOT use .convertFromSnakeCase because some
        // backend fields (`user_id`, `id`) collide after auto-convert.
        self.encoder = JSONEncoder()
    }

    // MARK: - Verbs

    func get<R: Decodable>(_ path: String, query: [String: String] = [:]) async throws -> R {
        try await send(method: "GET", path: path, query: query, body: Optional<EmptyBody>.none)
    }

    func post<B: Encodable, R: Decodable>(_ path: String, body: B) async throws -> R {
        try await send(method: "POST", path: path, query: [:], body: body)
    }

    /// POST without parsing the response (logout, ack-only endpoints).
    /// Named distinctly from `post` so call sites without a typed
    /// `let r = ...` don't trigger overload-resolution ambiguity.
    func postVoid<B: Encodable>(_ path: String, body: B) async throws {
        let _: EmptyResponse = try await send(method: "POST", path: path, query: [:], body: body)
    }

    func patch<B: Encodable, R: Decodable>(_ path: String, body: B) async throws -> R {
        try await send(method: "PATCH", path: path, query: [:], body: body)
    }

    func delete(_ path: String) async throws {
        let _: EmptyResponse = try await send(method: "DELETE", path: path, query: [:], body: Optional<EmptyBody>.none)
    }

    /// Multipart upload — used for /api/upload (image / video file).
    /// Returns the parsed `R` (typically `UploadResponse`).
    func upload<R: Decodable>(
        _ path: String,
        fileFieldName: String,
        fileName: String,
        mimeType: String,
        data: Data
    ) async throws -> R {
        let boundary = "Boundary-\(UUID().uuidString)"
        var req = try makeRequest(method: "POST", path: path, query: [:])
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")

        var body = Data()
        body.append("--\(boundary)\r\n".data(using: .utf8)!)
        body.append("Content-Disposition: form-data; name=\"\(fileFieldName)\"; filename=\"\(fileName)\"\r\n".data(using: .utf8)!)
        body.append("Content-Type: \(mimeType)\r\n\r\n".data(using: .utf8)!)
        body.append(data)
        body.append("\r\n--\(boundary)--\r\n".data(using: .utf8)!)
        req.httpBody = body

        return try await execute(request: req)
    }

    // MARK: - Core dispatch

    private func send<B: Encodable, R: Decodable>(
        method: String,
        path: String,
        query: [String: String],
        body: B?
    ) async throws -> R {
        var req = try makeRequest(method: method, path: path, query: query)
        if let body, !(body is EmptyBody) {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try encoder.encode(body)
        }
        return try await execute(request: req)
    }

    private func makeRequest(method: String, path: String, query: [String: String]) throws -> URLRequest {
        var components = URLComponents(
            url: baseURL.appendingPathComponent(path),
            resolvingAgainstBaseURL: false
        )
        if !query.isEmpty {
            components?.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) }
        }
        guard let url = components?.url else {
            throw APIError.unknown(nil)
        }
        var req = URLRequest(url: url)
        req.httpMethod = method
        if let token = auth.token {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        return req
    }

    private func execute<R: Decodable>(request: URLRequest) async throws -> R {
        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: request)
        } catch let urlErr as URLError {
            throw APIError.transport(urlErr)
        } catch {
            throw APIError.unknown(error)
        }

        guard let http = response as? HTTPURLResponse else {
            throw APIError.unknown(nil)
        }

        switch http.statusCode {
        case 200..<300:
            // 204 No Content → caller must use EmptyResponse for R.
            if data.isEmpty, R.self == EmptyResponse.self {
                return EmptyResponse() as! R
            }
            do {
                return try decoder.decode(R.self, from: data)
            } catch {
                throw APIError.decoding(
                    path: request.url?.path ?? "?",
                    underlying: error
                )
            }
        case 401:
            auth.clear()
            throw APIError.unauthorized
        case 429:
            let retryAfter = http.value(forHTTPHeaderField: "Retry-After").flatMap { Int($0) }
            throw APIError.rateLimited(retryAfter: retryAfter)
        case 400..<500:
            let detail = extractDetail(from: data) ?? "Request failed"
            throw APIError.backend(statusCode: http.statusCode, detail: detail)
        case 500..<600:
            throw APIError.server(statusCode: http.statusCode)
        default:
            throw APIError.unknown(nil)
        }
    }

    /// Best-effort extraction of `{ "detail": "..." }` from a 4xx body.
    private func extractDetail(from data: Data) -> String? {
        struct DetailEnvelope: Decodable { let detail: String? }
        if let env = try? JSONDecoder().decode(DetailEnvelope.self, from: data),
           let d = env.detail, !d.isEmpty {
            return d
        }
        // DRF sometimes returns a dict of field → [errors]; fall back
        // to the raw string so the user sees *something* useful.
        if let raw = String(data: data, encoding: .utf8), !raw.isEmpty {
            return raw
        }
        return nil
    }
}

// MARK: - Sentinel types

/// Marker for "no request body" so the generic `send` can elide the
/// body encode step.
struct EmptyBody: Encodable {}

/// Marker for "no response body expected" (204 No Content).
struct EmptyResponse: Decodable {
    init() {}
    init(from decoder: Decoder) throws {}
}
