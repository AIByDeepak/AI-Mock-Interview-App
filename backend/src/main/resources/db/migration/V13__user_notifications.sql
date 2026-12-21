CREATE TABLE app_notification (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    related_session_id UUID REFERENCES interview_session(id) ON DELETE CASCADE,
    notification_type VARCHAR(40) NOT NULL,
    title VARCHAR(120) NOT NULL,
    message VARCHAR(320) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    read_at TIMESTAMPTZ,
    CONSTRAINT app_notification_session_type_unique UNIQUE (related_session_id, notification_type)
);

CREATE INDEX app_notification_owner_created_idx ON app_notification(owner_id, created_at DESC);
CREATE INDEX app_notification_owner_unread_idx ON app_notification(owner_id, read_at) WHERE read_at IS NULL;

CREATE FUNCTION notify_completed_interview() RETURNS trigger AS $$
BEGIN
    IF NEW.status = 'COMPLETED' AND OLD.status IS DISTINCT FROM NEW.status THEN
        INSERT INTO app_notification(owner_id, related_session_id, notification_type, title, message)
        VALUES (
            NEW.owner_id,
            NEW.id,
            'INTERVIEW_COMPLETED',
            'Interview completed',
            left('Your ' || NEW.mode || ' interview for ' || NEW.target_role || ' is ready to review.', 320)
        )
        ON CONFLICT (related_session_id, notification_type) DO NOTHING;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER interview_session_completed_notification
AFTER UPDATE OF status ON interview_session
FOR EACH ROW EXECUTE FUNCTION notify_completed_interview();
