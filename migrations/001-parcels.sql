CREATE TABLE IF NOT EXISTS steadfast_parcels (
 order_id TEXT PRIMARY KEY,
 state TEXT NOT NULL DEFAULT 'ready',
 cod INTEGER,
 invoice TEXT,
 consignment_id TEXT UNIQUE,
 tracking_code TEXT UNIQUE,
 delivery_status TEXT,
 score TEXT,
 updated TEXT DEFAULT CURRENT_TIMESTAMP
);
