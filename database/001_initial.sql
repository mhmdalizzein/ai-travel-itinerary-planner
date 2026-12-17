-- AI Travel Itinerary Planner / Mohammad Ali Zein / CSCI490
-- Same ten tables and constraints as the supplied Phase 4 ERD.
-- Run through backend/bin/setup.php, which selects a fresh configured database.
SET time_zone = '+00:00';

CREATE TABLE users (
    user_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(254) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    google_sub VARCHAR(64) NULL,
    reset_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    reset_expires_at DATETIME NULL,
    email_verified_at DATETIME NULL,
    verify_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    verify_expires_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_users_email UNIQUE (email),
    CONSTRAINT uq_users_google UNIQUE (google_sub),
    CONSTRAINT uq_users_reset UNIQUE (reset_token_hash),
    CONSTRAINT uq_users_verify UNIQUE (verify_token_hash)
) ENGINE=InnoDB;

CREATE TABLE destinations (
    destination_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    city_name VARCHAR(100) NOT NULL,
    country_code CHAR(2) NOT NULL,
    timezone_name VARCHAR(64) NOT NULL,
    location_metadata JSON NULL,
    CONSTRAINT uq_destination UNIQUE (city_name, country_code)
) ENGINE=InnoDB;

CREATE TABLE interests (
    interest_id SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    CONSTRAINT uq_interest_name UNIQUE (name)
) ENGINE=InnoDB;

CREATE TABLE cost_categories (
    category_id TINYINT UNSIGNED PRIMARY KEY,
    code VARCHAR(20) NOT NULL,
    name VARCHAR(40) NOT NULL,
    CONSTRAINT uq_category_code UNIQUE (code),
    CONSTRAINT ck_category_code CHECK (code IN ('activity','food','local_travel'))
) ENGINE=InnoDB;

CREATE TABLE trips (
    trip_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    destination_id INT UNSIGNED NOT NULL,
    title VARCHAR(120) NOT NULL,
    source VARCHAR(10) NOT NULL DEFAULT 'manual',
    planning_preferences JSON NULL,
    client_key VARCHAR(150) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    UNIQUE KEY uq_trip_client (user_id, client_key),
    share_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    UNIQUE KEY uq_trip_share (share_token_hash),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    budget_amount DECIMAL(10,2) NOT NULL,
    currency_code CHAR(3) NOT NULL,
    version_no INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    saved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_trip_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE RESTRICT,
    CONSTRAINT fk_trip_destination FOREIGN KEY (destination_id) REFERENCES destinations(destination_id) ON DELETE RESTRICT,
    CONSTRAINT ck_trip_dates CHECK (end_date >= start_date),
    CONSTRAINT ck_trip_budget CHECK (budget_amount >= 0),
    CONSTRAINT ck_trip_version CHECK (version_no > 0),
    INDEX ix_user_saved (user_id, saved_at)
) ENGINE=InnoDB;

CREATE TABLE trip_interests (
    trip_id INT UNSIGNED NOT NULL,
    interest_id SMALLINT UNSIGNED NOT NULL,
    PRIMARY KEY (trip_id, interest_id),
    CONSTRAINT fk_ti_trip FOREIGN KEY (trip_id) REFERENCES trips(trip_id) ON DELETE CASCADE,
    CONSTRAINT fk_ti_interest FOREIGN KEY (interest_id) REFERENCES interests(interest_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE itinerary_days (
    day_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    trip_id INT UNSIGNED NOT NULL,
    day_date DATE NOT NULL,
    day_title VARCHAR(120) NULL,
    CONSTRAINT uq_trip_day UNIQUE (trip_id, day_date),
    CONSTRAINT fk_day_trip FOREIGN KEY (trip_id) REFERENCES trips(trip_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE places (
    place_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    destination_id INT UNSIGNED NOT NULL,
    google_place_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL,
    name VARCHAR(150) NOT NULL,
    latitude DECIMAL(9,6) NULL,
    longitude DECIMAL(9,6) NULL,
    opening_hours_text TEXT NULL,
    details_checked_at DATETIME NULL,
    CONSTRAINT uq_google_place UNIQUE (google_place_id),
    CONSTRAINT fk_place_destination FOREIGN KEY (destination_id) REFERENCES destinations(destination_id) ON DELETE RESTRICT,
    CONSTRAINT ck_place_coordinates CHECK (
      (latitude IS NULL AND longitude IS NULL) OR
      (latitude IS NOT NULL AND longitude IS NOT NULL AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)
    )
) ENGINE=InnoDB;

CREATE TABLE activities (
    activity_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    day_id INT UNSIGNED NOT NULL,
    client_key VARCHAR(150) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    place_id INT UNSIGNED NULL,
    sequence_no SMALLINT UNSIGNED NOT NULL,
    title VARCHAR(150) NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    travel_minutes_before SMALLINT UNSIGNED NULL,
    origin VARCHAR(10) NOT NULL,
    notes TEXT NULL,
    CONSTRAINT uq_day_sequence UNIQUE (day_id, sequence_no),
    CONSTRAINT fk_activity_day FOREIGN KEY (day_id) REFERENCES itinerary_days(day_id) ON DELETE CASCADE,
    CONSTRAINT fk_activity_place FOREIGN KEY (place_id) REFERENCES places(place_id) ON DELETE RESTRICT,
    CONSTRAINT ck_activity_sequence CHECK (sequence_no > 0),
    CONSTRAINT ck_activity_times CHECK (start_time >= '00:00:00' AND end_time <= '23:59:59' AND end_time > start_time),
    CONSTRAINT ck_activity_origin CHECK (origin IN ('ai','user')),
    INDEX ix_day_start (day_id, start_time)
) ENGINE=InnoDB;

CREATE TABLE activity_costs (
    activity_id INT UNSIGNED NOT NULL,
    category_id TINYINT UNSIGNED NOT NULL,
    estimated_amount DECIMAL(10,2) NULL,
    estimate_source VARCHAR(100) NOT NULL,
    estimated_at DATETIME NOT NULL,
    PRIMARY KEY (activity_id, category_id),
    CONSTRAINT fk_cost_activity FOREIGN KEY (activity_id) REFERENCES activities(activity_id) ON DELETE CASCADE,
    CONSTRAINT fk_cost_category FOREIGN KEY (category_id) REFERENCES cost_categories(category_id) ON DELETE RESTRICT,
    CONSTRAINT ck_cost_amount CHECK (estimated_amount IS NULL OR estimated_amount >= 0)
) ENGINE=InnoDB;

-- Explicit traveller ratings of planned stops (feedback dataset; no model is trained from it yet).
CREATE TABLE stop_ratings (
    rating_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    trip_id INT UNSIGNED NOT NULL,
    activity_key VARCHAR(150) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    place_name VARCHAR(150) NOT NULL,
    latitude DECIMAL(9,6) NULL,
    longitude DECIMAL(9,6) NULL,
    source_url VARCHAR(300) NULL,
    city_name VARCHAR(120) NOT NULL,
    day_number SMALLINT UNSIGNED NOT NULL,
    stop_number SMALLINT UNSIGNED NOT NULL,
    duration_minutes SMALLINT UNSIGNED NOT NULL,
    rating TINYINT NOT NULL,
    reason VARCHAR(200) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_rating_stop UNIQUE (trip_id, activity_key),
    CONSTRAINT fk_rating_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
    CONSTRAINT fk_rating_trip FOREIGN KEY (trip_id) REFERENCES trips(trip_id) ON DELETE CASCADE,
    CONSTRAINT ck_rating_value CHECK (rating IN (-1, 1))
) ENGINE=InnoDB;

-- A cost row represents an applicable component of an activity's saved estimate.
-- 0.00 means known free; NULL means unknown. A local_travel row covers travel
-- BEFORE its activity. A custom final activity can represent a return journey.
-- All costs inherit the trip currency. Audit timestamps are UTC; itinerary
-- dates and activity times use destinations.timezone_name.
-- The PHP save service must validate ownership, complete dates, city matching,
-- required cost components, currency, time order, travel gaps and opening hours.
-- It saves the full trip in ONE transaction and rolls back on EVERY failure.
-- DDL does not enforce these cross-table or authentication rules.
