//! Every route of the HTTP service, behind the guard, with spareline-old's trailing-slash
//! tolerance.

use axum::extract::Request;
use axum::http::uri::PathAndQuery;
use axum::http::{HeaderValue, Uri, header};
use axum::response::Response;
use axum::{Router, middleware};
use tower_http::compression::CompressionLayer;
use tower_http::compression::predicate::SizeAbove;

use crate::app_state::AppState;
use crate::http::{
    auth_routes, event_stream, guard, key_routes, message_routes, monitor_routes, number_routes,
    phone_routes, screen_routes, sim_routes, static_routes, status_routes,
};

/// The smallest answer worth packing: a smaller one fits in one packet either way.
const PACK_FROM_BYTES: u16 = 1024;

/// The routes whose answers go out packed with Brotli or gzip, as the caller accepts. Left out:
///
/// - the event stream and the screens, which must arrive as they happen;
/// - texts, the numbers that quote their last one, and attachments, since anyone can text a line,
///   and how well a guess packs beside a login code would show in the answer's size;
/// - sign-in and API keys, whose answers are small and hold secrets;
/// - built assets, which the build packed.
fn packed_routes() -> Router<AppState> {
    Router::new()
        .merge(status_routes::routes())
        .merge(phone_routes::routes())
        .merge(sim_routes::routes())
        .merge(monitor_routes::routes())
        .merge(static_routes::docs())
        .layer(CompressionLayer::new().compress_when(SizeAbove::new(PACK_FROM_BYTES)))
}

/// The service's routes. A path with trailing slashes is routed as the path without them, as
/// spareline-old's router ignored them, and every `/api/` request passes the guard first. A
/// method a path has no route for is a 404, as an unknown path is, never a 405. No route sends
/// CORS headers.
pub fn router(state: AppState) -> Router {
    let routes = Router::new()
        .merge(auth_routes::routes())
        .merge(key_routes::routes())
        .merge(number_routes::routes())
        .merge(message_routes::routes())
        .merge(event_stream::routes())
        .merge(screen_routes::routes())
        .merge(static_routes::assets())
        .merge(packed_routes())
        .fallback(static_routes::fallback)
        .method_not_allowed_fallback(static_routes::fallback)
        .layer(middleware::from_fn_with_state(state.clone(), guard::guard))
        .layer(middleware::map_response(never_stored))
        .with_state(state);
    Router::new()
        .fallback_service(routes)
        .layer(middleware::map_request(trim_trailing_slashes))
}

/// Keeps JSON off the browser's disk: every answer that names no rule of its own, errors and the
/// guard's refusals included. The event stream, attachments, assets and the page name theirs.
async fn never_stored(mut response: Response) -> Response {
    let headers = response.headers_mut();
    let is_json = headers
        .get(header::CONTENT_TYPE)
        .is_some_and(|value| value == "application/json");
    if is_json && !headers.contains_key(header::CACHE_CONTROL) {
        headers.insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("private, no-store"),
        );
    }
    response
}

/// The request with the trailing slashes of its path removed, except for the root and for
/// asset paths, where `/assets/` names the directory rather than the UI page.
async fn trim_trailing_slashes(mut request: Request) -> Request {
    let path = request.uri().path();
    if path.len() <= 1 || !path.ends_with('/') || path.starts_with("/assets/") {
        return request;
    }
    let trimmed = path.trim_end_matches('/');
    let trimmed = if trimmed.is_empty() { "/" } else { trimmed };
    let path_and_query = match request.uri().query() {
        Some(query) => format!("{trimmed}?{query}"),
        None => trimmed.to_owned(),
    };
    let mut parts = request.uri().clone().into_parts();
    if let Ok(rewritten) = PathAndQuery::try_from(path_and_query) {
        parts.path_and_query = Some(rewritten);
        if let Ok(uri) = Uri::from_parts(parts) {
            *request.uri_mut() = uri;
        }
    }
    request
}
