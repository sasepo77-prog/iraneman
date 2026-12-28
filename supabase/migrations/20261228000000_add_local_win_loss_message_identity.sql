-- Return an explicit per-device identity flag so each player sees their own outcome.
CREATE OR REPLACE FUNCTION public.get_competition_result(p_user_id uuid, p_match_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_status text;
  v_players jsonb;
  v_answers jsonb;
BEGIN
  IF p_user_id IS NULL OR p_match_id IS NULL THEN
    RAISE EXCEPTION USING MESSAGE='invalid_request', ERRCODE='22023';
  END IF;

  SELECT status INTO v_status
  FROM public.matches
  WHERE id = p_match_id;

  IF NOT FOUND OR NOT EXISTS (
    SELECT 1
    FROM public.match_players
    WHERE match_id = p_match_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION USING MESSAGE='match_not_found', ERRCODE='P0002';
  END IF;

  IF v_status <> 'completed' THEN
    RAISE EXCEPTION USING MESSAGE='match_not_completed', ERRCODE='P0001';
  END IF;

  SELECT jsonb_agg(
    jsonb_build_object(
      'seat', mp.seat,
      'display_name', p.display_name,
      'score', mp.score,
      'correct_count', mp.correct_count,
      'is_winner', mp.score = (
        SELECT max(score)
        FROM public.match_players
        WHERE match_id = p_match_id
      ),
      'is_me', mp.user_id = p_user_id
    )
    ORDER BY mp.score DESC, mp.seat ASC
  )
  INTO v_players
  FROM public.match_players mp
  JOIN public.profiles p ON p.id = mp.user_id
  WHERE mp.match_id = p_match_id;

  SELECT jsonb_agg(
    jsonb_build_object(
      'position', mq.position,
      'prompt', q.prompt,
      'correct_option', q.correct_option,
      'explanation', q.explanation
    )
    ORDER BY mq.position
  )
  INTO v_answers
  FROM public.match_questions mq
  JOIN public.competition_questions q ON q.id = mq.question_id
  WHERE mq.match_id = p_match_id;

  RETURN jsonb_build_object(
    'status', 'completed',
    'players', COALESCE(v_players, '[]'::jsonb),
    'review', COALESCE(v_answers, '[]'::jsonb)
  );
END;
$function$;
