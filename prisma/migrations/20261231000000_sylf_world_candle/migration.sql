-- Sylf World: the Keeper's candle. A lit candle and each payment for it are receipts of a new kind, so the receipt check and
-- world_pay_atomic are told about it. Additive: no table or column changes, and the function is otherwise as before. Its
-- grants are kept by CREATE OR REPLACE.
--
-- Rollback: DELETE FROM "WorldReceipt" WHERE kind = 'CANDLE'; then restore the check and function of 20261223000000_sylf_world_progress.

ALTER TABLE "WorldReceipt" DROP CONSTRAINT IF EXISTS "WorldReceipt_kind_check";
ALTER TABLE "WorldReceipt" ADD CONSTRAINT "WorldReceipt_kind_check" CHECK ("kind" IN ('PURCHASE', 'CHAPTER', 'QUEST', 'JOB', 'DEPOSIT', 'CANDLE'));

-- Moves Sylph, XP and materials for one purchase or payment, once per key. A negative p_sylph spends. The balance a person
-- sees is "User".sylph; "UserStats".currency is set to match it. Levels, rank, stipend and skill points follow
-- claim_achievement_reward_atomic, and the locks are taken in its order.
CREATE OR REPLACE FUNCTION public.world_pay_atomic(
    p_user_id INT,
    p_key TEXT,
    p_kind TEXT,
    p_sku TEXT,
    p_quantity INT,
    p_sylph INT,
    p_xp INT,
    p_earth INT,
    p_timber INT,
    p_stone INT,
    p_lumen INT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user RECORD;
    v_receipt_id INT;
    v_result JSONB;
    v_level INT;
    v_current_xp INT;
    v_threshold INT;
    v_lifetime_xp INT;
    v_rank TEXT;
    v_levels INT := 0;
    v_rank_up BOOLEAN := FALSE;
    v_stipend INT := 0;
    v_balance INT;
BEGIN
    IF p_user_id IS NULL OR COALESCE(p_key, '') = '' OR COALESCE(p_sku, '') = ''
        OR p_kind IS NULL OR p_kind NOT IN ('PURCHASE', 'CHAPTER', 'QUEST', 'JOB', 'DEPOSIT', 'CANDLE')
        OR COALESCE(p_quantity, 0) < 1 OR p_sylph IS NULL OR p_xp IS NULL OR p_xp < 0
        OR p_earth IS NULL OR p_timber IS NULL OR p_stone IS NULL OR p_lumen IS NULL
        OR LEAST(p_earth, p_timber, p_stone, p_lumen) < 0 THEN
        RAISE EXCEPTION 'Invalid world payment' USING ERRCODE = '22023';
    END IF;

    PERFORM pg_advisory_xact_lock(73641, p_user_id);
    SELECT * INTO v_user FROM "User" WHERE id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'User not found: %', p_user_id;
    END IF;

    INSERT INTO "UserStats" ("userId", "level", "xp", "rank", "currency", "skillPoints",
        "endurance", "tenacity", "velocity", "discipline", "synthesis", "updatedAt")
    VALUES (p_user_id, v_user.level, public.canonical_required_xp(v_user.level) + v_user."currentXP", 'RANK E', v_user.sylph, 0, 10, 10, 10, 10, 10, CURRENT_TIMESTAMP)
    ON CONFLICT ("userId") DO NOTHING;
    PERFORM 1 FROM "UserStats" WHERE "userId" = p_user_id FOR UPDATE;

    -- The receipt is the guard: a key already used changes nothing and gets the first answer again.
    INSERT INTO "WorldReceipt" ("userId", "key", "kind", "sku", "quantity", "sylph", "xp", "earth", "timber", "stone", "lumen")
    VALUES (p_user_id, p_key, p_kind, p_sku, p_quantity, p_sylph, p_xp, p_earth, p_timber, p_stone, p_lumen)
    ON CONFLICT ("userId", "key") DO NOTHING
    RETURNING "id" INTO v_receipt_id;
    IF v_receipt_id IS NULL THEN
        SELECT "result" INTO v_result FROM "WorldReceipt" WHERE "userId" = p_user_id AND "key" = p_key;
        RETURN v_result || jsonb_build_object('repeated', TRUE);
    END IF;

    IF p_sylph < 0 AND v_user.sylph + p_sylph < 0 THEN
        RAISE EXCEPTION 'Insufficient Sylph';
    END IF;

    v_level := v_user.level;
    v_current_xp := v_user."currentXP";
    v_threshold := v_user."xpToNextLevel";
    v_rank := v_user."hunterRank";

    -- Spending alone never touches XP or levels.
    IF p_xp > 0 THEN
        v_current_xp := v_current_xp + p_xp;
        v_threshold := public.canonical_xp_for_next_level(v_level);
        WHILE v_current_xp >= v_threshold LOOP
            v_current_xp := v_current_xp - v_threshold;
            v_level := v_level + 1;
            v_levels := v_levels + 1;
            v_threshold := public.canonical_xp_for_next_level(v_level);
        END LOOP;
        v_rank := public.canonical_rank_display(v_level);
        v_rank_up := (v_rank <> v_user."hunterRank");
        IF v_levels > 0 THEN
            v_stipend := v_level * 300;
        END IF;
    END IF;

    v_balance := v_user.sylph + p_sylph + v_stipend;

    UPDATE "User"
    SET "currentXP" = v_current_xp,
        "xpToNextLevel" = v_threshold,
        level = v_level,
        "hunterRank" = v_rank,
        sylph = v_balance
    WHERE id = p_user_id;

    UPDATE "UserStats"
    SET currency = v_balance, "updatedAt" = CURRENT_TIMESTAMP
    WHERE "userId" = p_user_id;

    IF p_xp > 0 THEN
        v_lifetime_xp := public.canonical_required_xp(v_user.level) + v_user."currentXP" + p_xp;
        UPDATE "UserStats"
        SET xp = v_lifetime_xp,
            level = v_level,
            rank = public.canonical_rank_db(v_level),
            "skillPoints" = "skillPoints" + v_levels * 2 + CASE WHEN v_rank_up THEN 5 ELSE 0 END
        WHERE "userId" = p_user_id;

        INSERT INTO "XpLedger" ("userId", amount, "balanceAfter", reason, source, metadata, "createdAt")
        VALUES (p_user_id, p_xp, v_lifetime_xp, 'WORLD_' || p_kind, 'QUEST', jsonb_build_object('sku', p_sku, 'key', p_key), NOW());
    END IF;

    IF p_sylph <> 0 THEN
        INSERT INTO "SylphLedger" ("userId", amount, delta, "balanceAfter", reason, source, metadata, "createdAt")
        VALUES (p_user_id, p_sylph, p_sylph, v_user.sylph + p_sylph, 'WORLD_' || p_kind || ': ' || p_sku,
                (CASE WHEN p_sylph < 0 THEN 'SHOP' ELSE 'QUEST' END)::"LedgerSource",
                jsonb_build_object('sku', p_sku, 'key', p_key, 'quantity', p_quantity), NOW());
    END IF;

    IF v_stipend > 0 THEN
        INSERT INTO "SylphLedger" ("userId", amount, delta, "balanceAfter", reason, source, metadata, "createdAt")
        VALUES (p_user_id, v_stipend, v_stipend, v_balance, 'WORLD_LEVEL_UP_STIPEND', 'LEVEL_UP', jsonb_build_object('key', p_key), NOW());
    END IF;

    v_result := jsonb_build_object('sku', p_sku, 'quantity', p_quantity, 'sylph', p_sylph, 'stipend', v_stipend, 'xp', p_xp,
        'earth', p_earth, 'timber', p_timber, 'stone', p_stone, 'lumen', p_lumen,
        'levelsGained', v_levels, 'didRankUp', v_rank_up, 'balance', v_balance);
    UPDATE "WorldReceipt" SET "result" = v_result WHERE "id" = v_receipt_id;
    RETURN v_result || jsonb_build_object('repeated', FALSE);
END;
$$;
