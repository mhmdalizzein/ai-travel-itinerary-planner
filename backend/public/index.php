<?php
declare(strict_types=1);

ini_set('display_errors', '0');
header_remove('X-Powered-By');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, private');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('X-Frame-Options: DENY');

try {
    require dirname(__DIR__) . '/src/bootstrap.php';
    require dirname(__DIR__) . '/src/http.php';
    require dirname(__DIR__) . '/src/session.php';
    require dirname(__DIR__) . '/src/rate_limit.php';
    require dirname(__DIR__) . '/src/auth.php';
    require dirname(__DIR__) . '/src/catalog.php';
    require dirname(__DIR__) . '/src/trip_details.php';
    require dirname(__DIR__) . '/src/plans.php';
    require dirname(__DIR__) . '/src/planning.php';
    require dirname(__DIR__) . '/src/destinations.php';
    require dirname(__DIR__) . '/src/google_auth.php';
    require dirname(__DIR__) . '/src/sharing.php';
    require dirname(__DIR__) . '/src/ratings.php';
    require dirname(__DIR__) . '/src/mail.php';
    require dirname(__DIR__) . '/src/password_reset.php';
    require dirname(__DIR__) . '/src/email_verify.php';
    require dirname(__DIR__) . '/src/ai_jobs.php';
    require dirname(__DIR__) . '/src/profile.php';
    $path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
    $routes = [
        '/api/destinations/resolve' => 'POST', '/api/stays/resolve' => 'POST', '/api/weather' => 'GET', '/api/packing' => 'POST', '/api/hotels/pick' => 'POST', '/api/hotels/browse' => 'POST', '/api/nearby' => 'POST', '/api/getting-there' => 'POST', '/api/journey' => 'POST', '/api/airports' => 'GET', '/api/airports/near' => 'GET', '/api/shared' => 'GET', '/api/trips/share' => 'POST', '/api/ratings' => 'GET', '/api/ratings/set' => 'POST', '/api/trips/unshare' => 'POST',
        '/api/planning/jobs' => 'POST', '/api/planning/job' => 'GET', '/api/planning/cancel' => 'POST',
        '/api/flights/status' => 'GET', '/api/flights/search' => 'POST',
        '/api/planning/edit-status' => 'GET', '/api/planning/edit' => 'POST',
        '/api/planning/discover' => 'POST', '/api/planning/status' => 'GET', '/api/planning/preview' => 'POST',
        '/api/health' => 'GET', '/api/session' => 'GET', '/api/places' => 'GET',
        '/api/auth/register' => 'POST', '/api/auth/login' => 'POST', '/api/auth/google' => 'POST',
        '/api/auth/logout' => 'POST', '/api/auth/forgot' => 'POST', '/api/auth/reset' => 'POST', '/api/auth/verify-email' => 'POST', '/api/auth/resend-verification' => 'POST', '/api/account' => 'GET',
        '/api/account/avatar' => 'GET', '/api/account/avatar/save' => 'POST', '/api/account/avatar/remove' => 'POST', '/api/account/name' => 'POST', '/api/account/password' => 'POST', '/api/account/delete' => 'POST', '/api/workspace' => 'GET',
        '/api/catalog' => 'GET', '/api/trip-details/validate' => 'POST',
        '/api/trips' => 'GET', '/api/trips/save' => 'POST', '/api/trips/remove' => 'POST',
    ];
    if (!isset($routes[$path])) {
        throw new HttpError(404, 'This page could not be found.');
    }
    if ($_SERVER['REQUEST_METHOD'] !== $routes[$path]) {
        header('Allow: ' . $routes[$path]);
        throw new HttpError(405, 'This method is not available.');
    }
    if ($path === '/api/health') {
        $pdo = database();
        $pdo->query('SELECT user_id FROM users LIMIT 0');
        respond(['status' => 'ok', 'database' => 'connected']);
    }
    start_session();
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        check_csrf();
    }
    // Guests can obtain a CSRF token even while MySQL is temporarily unavailable.
    if ($path === '/api/session' && !isset($_SESSION['user_id'])) {
        respond(['user' => null, 'csrf_token' => $_SESSION['csrf_token'], 'google_client_id' => google_client_id(), 'password_reset' => mail_available()]);
    }
    if ($path === '/api/auth/logout') {
        logout();
        respond(['message' => 'You have signed out.']);
    }
    if (in_array($path, ['/api/account', '/api/account/avatar', '/api/account/avatar/save', '/api/account/avatar/remove', '/api/account/name', '/api/account/password', '/api/account/delete', '/api/workspace', '/api/trips', '/api/trips/save', '/api/trips/remove', '/api/trips/share', '/api/trips/unshare'], true) && !isset($_SESSION['user_id'])) {
        throw new HttpError(401, 'Please sign in to continue.');
    }
    $pdo = database();
    switch ($path) {
        case '/api/planning/jobs':
            respond(start_ai_job($pdo,json_body(2000000,32)),202);
        case '/api/planning/job':
            respond(read_ai_job($pdo,(string)($_GET['id'] ?? '')));
        case '/api/planning/cancel':
            respond(cancel_ai_job(json_body()));
        case '/api/destinations/resolve':
            respond(resolve_destination($pdo, json_body()));
        case '/api/shared':
            respond(shared_trip($pdo));
        case '/api/trips/share':
            respond(share_trip($pdo, (int)require_user($pdo)['user_id'], json_body()));
        case '/api/ratings':
            respond(trip_ratings($pdo, (int)require_user($pdo)['user_id']));
        case '/api/ratings/set':
            respond(set_stop_rating($pdo, (int)require_user($pdo)['user_id'], json_body()));
        case '/api/trips/unshare':
            respond(unshare_trip($pdo, (int)require_user($pdo)['user_id'], json_body()));
        case '/api/airports':
            respond(airport_search());
        case '/api/airports/near':
            respond(airports_near_destination($pdo));
        case '/api/getting-there':
            respond(trip_getting_there($pdo, json_body(2000000, 32)));
        case '/api/journey':
            respond(trip_journey($pdo, json_body(2000000, 32)));
        case '/api/nearby':
            respond(nearby_places(json_body(2000, 8)));
        case '/api/hotels/pick':
            respond(trip_hotel_picks($pdo, json_body(2000000, 32)));
        case '/api/hotels/browse':
            respond(trip_hotel_browse($pdo, json_body(2000000, 32)));
        case '/api/packing':
            respond(trip_packing_list($pdo, json_body(2000000, 32)));
        case '/api/weather':
            respond(trip_weather($pdo));
        case '/api/stays/resolve':
            respond(resolve_stay_place($pdo, json_body()));
        case '/api/flights/status':
            respond(planning_service('/v1/flights/status'));
        case '/api/flights/search':
            respond(search_flight_offers($pdo, json_body()));
        case '/api/planning/edit-status':
            respond(planning_service('/v1/edit-status'));
        case '/api/planning/edit':
            respond(propose_itinerary_edit($pdo, json_body(2000000, 32)));
        case '/api/planning/status':
            respond(planning_service('/v1/status'));
        case '/api/planning/discover':
            respond(preview_itinerary($pdo,json_body(32768),true));
        case '/api/planning/preview':
            respond(preview_itinerary($pdo, json_body(32768)));
        case '/api/session':
            respond(['user' => current_user($pdo), 'csrf_token' => $_SESSION['csrf_token'], 'google_client_id' => google_client_id(), 'password_reset' => mail_available()]);
        case '/api/auth/verify-email':
            respond(verify_email($pdo, json_body()));
        case '/api/auth/resend-verification':
            respond(resend_verification($pdo));
        case '/api/auth/forgot':
            respond(request_password_reset($pdo, json_body()));
        case '/api/auth/reset':
            if (current_user($pdo)) throw new HttpError(409, 'You are already signed in. Sign out before resetting a password.');
            respond(complete_password_reset($pdo, json_body()));
        case '/api/auth/google':
            if (current_user($pdo)) throw new HttpError(409, 'You are already signed in. Sign out before switching accounts.');
            google_sign_in($pdo, json_body());
            respond(['user' => current_user($pdo), 'csrf_token' => $_SESSION['csrf_token']]);
        case '/api/auth/register':
        case '/api/auth/login':
            if (current_user($pdo)) {
                throw new HttpError(409, 'You are already signed in. Sign out before switching accounts.');
            }
            $body = json_body();
            $user = $path === '/api/auth/register' ? register_user($pdo, $body) : login_user($pdo, $body);
            if ($path === '/api/auth/register') welcome_verification($pdo, $user);
            respond(['user' => current_user($pdo), 'csrf_token' => $_SESSION['csrf_token']], $path === '/api/auth/register' ? 201 : 200);
        case '/api/account':
            respond(['user' => require_user($pdo)]);
        case '/api/account/avatar':
            send_avatar($pdo);
        case '/api/account/avatar/save':
            respond(save_avatar($pdo, json_body(600000)));
        case '/api/account/avatar/remove':
            respond(remove_avatar($pdo));
        case '/api/account/name':
            respond(rename_user($pdo, json_body()));
        case '/api/account/password':
            respond(change_password($pdo, json_body()));
        case '/api/account/delete':
            respond(delete_account($pdo, json_body()));
        case '/api/places':
            $destination = filter_var($_GET['destination_id'] ?? null, FILTER_VALIDATE_INT);
            $places = json_decode(file_get_contents(dirname(__DIR__, 2) . '/database/curated-places.json'), true, 32, JSON_THROW_ON_ERROR);
            foreach ($places as $city) if ($city['destinationId'] === $destination) respond(['city'=>$city,'method'=>'curated','live_opening_hours'=>false]);
            throw new HttpError(404, 'Choose a supported destination.');
        case '/api/catalog':
            respond(trip_catalog($pdo));
        case '/api/trip-details/validate':
            respond(['trip_details' => validate_trip_details($pdo, json_body())]);
        case '/api/trips':
            $owner = require_user($pdo)['user_id'];
            respond(isset($_GET['id']) ? ['trip' => read_plan($pdo, $owner, plan_key($_GET['id']))] : ['trips' => list_plans($pdo, $owner)]);
        case '/api/trips/save':
            respond(['trip' => save_plan($pdo, require_user($pdo)['user_id'], json_body(2000000, 32))]);
        case '/api/trips/remove':
            delete_plan($pdo, require_user($pdo)['user_id'], json_body());
            respond(['message' => 'Trip deleted.']);
        case '/api/workspace':
            $user = require_user($pdo);
            $query = $pdo->prepare('SELECT COUNT(*) FROM trips WHERE user_id = ?');
            $query->execute([$user['user_id']]);
            respond(['user' => $user, 'saved_trip_count' => (int) $query->fetchColumn()]);
    }
} catch (HttpError $e) {
    respond(['error' => ['message' => $e->getMessage(), 'fields' => (object) $e->fields]], $e->status);
} catch (Throwable $e) {
    error_log('Itinerary API: ' . $e->getMessage());
    http_response_code(503);
    echo json_encode(['error' => ['message' => 'We could not connect just now. Please try again shortly.', 'fields' => (object) []]]);
}
