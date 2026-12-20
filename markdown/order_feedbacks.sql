-- Order rating & feedback (POST /orders/feedback, GET /orders/feedback/{order_id})
-- PostgreSQL. ddl-auto is none on local/live, so run this manually on each DB.
CREATE TABLE IF NOT EXISTS order_feedbacks (
    id              BIGSERIAL PRIMARY KEY,
    order_id        VARCHAR(64)  NOT NULL,
    user_id         BIGINT       NOT NULL,
    company_id      BIGINT       NOT NULL,
    rating          SMALLINT     NOT NULL CHECK (rating BETWEEN 1 AND 5),
    delivery_rating SMALLINT     NULL     CHECK (delivery_rating BETWEEN 1 AND 5),
    sentiment       VARCHAR(200) NULL,
    tags            TEXT         NULL,   -- JSON array, stored as text
    comment         TEXT         NULL,
    item_feedback   TEXT         NULL,   -- JSON array, stored as text
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT now(),
    updated_at      TIMESTAMP WITH TIME ZONE DEFAULT now(),
    CONSTRAINT uk_order_feedback_user UNIQUE (order_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_order_feedbacks_order ON order_feedbacks (order_id, company_id);
CREATE INDEX IF NOT EXISTS idx_order_feedbacks_user  ON order_feedbacks (user_id);
