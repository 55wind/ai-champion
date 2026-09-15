import { useCallback, useEffect, useRef, useState } from "react";
import { getAssessment } from "../api/client";
import { ApiError } from "../api/errors";
import type { Assessment } from "../api/types";

const POLL_MS = 2000;

export function isInProgress(a: Pick<Assessment, "status"> | null | undefined): boolean {
  return a?.status === "queued" || a?.status === "running";
}

/** 검증 상세를 불러오고 queued/running 동안 2초마다 폴링한다. (id 가 바뀌면 key 로 재마운트할 것) */
export function useAssessment(id: string) {
  const [data, setData] = useState<Assessment | null>(null);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const a = await getAssessment(id);
        if (cancelled) return;
        setData(a);
        setError(null);
        if (isInProgress(a)) timer.current = setTimeout(() => void tick(), POLL_MS);
      } catch (e) {
        if (cancelled) return;
        const err = e instanceof Error ? e : new Error(String(e));
        setError(err);
        // 일시적 오류는 조금 늦춰 재시도, 404·권한 오류는 중단
        const status = err instanceof ApiError ? err.status : 0;
        if (status === 0 || status >= 500) timer.current = setTimeout(() => void tick(), POLL_MS * 3);
      }
    };
    void tick();
    return () => {
      cancelled = true;
      clearTimeout(timer.current);
    };
  }, [id, reloadToken]);

  const reload = useCallback(() => {
    clearTimeout(timer.current);
    setReloadToken((n) => n + 1);
  }, []);

  return { data, error, reload };
}
