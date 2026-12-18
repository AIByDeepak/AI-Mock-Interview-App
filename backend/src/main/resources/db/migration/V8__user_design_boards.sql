CREATE TABLE user_design_board (
    owner_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    board_mode VARCHAR(3) NOT NULL CHECK (board_mode IN ('HLD', 'LLD')),
    board_json JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, board_mode)
);
