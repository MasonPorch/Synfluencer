//
//  APIError.swift
//  SynfluencersIOS
//
//  Error type for every network call. Wraps URL errors, decoding
//  failures, and backend `{ "detail": "..." }` responses behind a
//  single enum so call sites pattern-match once.
//

import Foundation

enum APIError: LocalizedError {
    /// 400-level error, with the backend's `detail` message lifted out.
    case backend(statusCode: Int, detail: String)
    /// 401 — JWT missing / invalid / expired. Trigger sign-in.
    case unauthorized
    /// 429 — rate limited. `retryAfter` is seconds the server told us
    /// to wait (nil if not provided).
    case rateLimited(retryAfter: Int?)
    /// 5xx — server hiccup. Show a generic toast + log to Sentry.
    case server(statusCode: Int)
    /// URL session error — network is offline, timeout, DNS, etc.
    case transport(URLError)
    /// JSON decode failed — schema drift between backend + client.
    /// This is a developer error; report to Sentry with the path.
    case decoding(path: String, underlying: Error)
    /// Anything else.
    case unknown(Error?)

    var errorDescription: String? {
        switch self {
        case .backend(_, let detail):
            return detail
        case .unauthorized:
            return "Sign in to continue."
        case .rateLimited(let retryAfter):
            if let s = retryAfter, s > 0 {
                return "Too many requests. Try again in \(s)s."
            }
            return "Too many requests. Try again in a moment."
        case .server(let code):
            return "Server error (\(code)). Try again."
        case .transport(let urlErr):
            switch urlErr.code {
            case .notConnectedToInternet:
                return "You appear to be offline."
            case .timedOut:
                return "The request timed out."
            default:
                return urlErr.localizedDescription
            }
        case .decoding:
            return "Got an unexpected response from the server."
        case .unknown(let err):
            return err?.localizedDescription ?? "Something went wrong."
        }
    }

    /// Convenience: should the caller prompt sign-in on this error?
    var requiresSignIn: Bool {
        if case .unauthorized = self { return true }
        return false
    }
}
