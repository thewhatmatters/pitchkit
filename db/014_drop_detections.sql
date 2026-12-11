-- detections — dropped (V1-PLAN-2026-12 §2: no computer vision on the roadmap).
-- It was always empty; nothing reads it. 003 still creates it on a fresh
-- apply, and this file removes it, so `db:apply` stays re-runnable.

DROP TABLE IF EXISTS detections;
