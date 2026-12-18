"""Small private in-memory job queue; public ownership is enforced by the PHP session."""

import hashlib
import json
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from pydantic import Field

from .ai import configured
from .day_frame import around_edit
from .edits import EditRequest, ai_edit_ready, propose_edit
from .generation import generate
from .models import PlanningRequest, StrictModel
from .planner import PlanningError
from .providers import ProviderError


class JobStart(StrictModel):
    request_key: str = Field(pattern=r"^[a-f0-9]{64}$")
    kind: str = Field(pattern=r"^(generate|edit)$")
    payload: dict


class JobError(ValueError):
    pass


class Cancelled(Exception):
    pass


class JobManager:
    def __init__(
        self, *, generate_fn=generate, edit_fn=around_edit(propose_edit), now=time.monotonic
    ):
        self.jobs = {}
        self.keys = {}
        self.lock = threading.RLock()
        self.pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="itinerary")
        self.generate_fn = generate_fn
        self.edit_fn = edit_fn
        self.now = now

    def _prune(self):
        for job_id, job in list(self.jobs.items()):
            if self.now() - job["updated"] > 600 and job["status"] not in ["queued", "running"]:
                self.keys.pop(job["key"], None)
                self.jobs.pop(job_id, None)

    def start(self, body):
        request = (PlanningRequest if body.kind == "generate" else EditRequest).model_validate(
            body.payload
        )
        if not (
            configured("AI_GENERATION_ENABLED") if body.kind == "generate" else ai_edit_ready()
        ):
            raise ProviderError(
                "Real AI is not configured yet. Run npm run setup:gemini and restart the app."
            )
        fingerprint = hashlib.sha256(
            (body.kind + json.dumps(body.payload, sort_keys=True, ensure_ascii=False)).encode()
        ).hexdigest()
        with self.lock:
            self._prune()
            previous = self.keys.get(body.request_key)
            if previous:
                if self.jobs[previous]["fingerprint"] != fingerprint:
                    raise JobError("This request ID belongs to different trip answers.")
                return {"job_id": previous}
            if (
                sum(j["status"] in ["queued", "running"] for j in self.jobs.values()) >= 8
                or len(self.jobs) >= 64
            ):
                raise ProviderError(
                    "The AI planner is busy. Try again shortly; your answers are preserved."
                )
            job_id = secrets.token_hex(24)
            self.jobs[job_id] = {
                "key": body.request_key,
                "fingerprint": fingerprint,
                "status": "queued",
                "stage": "Queued",
                "updated": self.now(),
                "started": self.now(),
                "cancel": threading.Event(),
                "stages": [],
            }
            self.keys[body.request_key] = job_id
            self.pool.submit(self._run, job_id, body.kind, request)
            return {"job_id": job_id}

    def _run(self, job_id, kind, request):
        # Each further city is planned in full, so a multi-city trip gets more time.
        more = len(getattr(getattr(request, "preferences", None), "cities", None) or [])
        limit = min(300 + 150 * more, 660)

        def checkpoint():
            with self.lock:
                job = self.jobs[job_id]
                if job["cancel"].is_set():
                    raise Cancelled()
                if self.now() - job["started"] > limit:
                    raise ProviderError(
                        "AI planning took too long. Your old trip and answers are unchanged."
                    )

        def progress(stage):
            checkpoint()
            with self.lock:
                job = self.jobs[job_id]
                job.update(status="running", stage=stage, updated=self.now())
                # Every step the server really started, in order, for the progress list.
                if not job["stages"] or job["stages"][-1] != stage:
                    job["stages"] = [*job["stages"], stage][-30:]

        try:
            progress("Understanding your request")
            result = (
                self.generate_fn(request, checkpoint=checkpoint, progress=progress)
                if kind == "generate"
                else self.edit_fn(request, checkpoint=checkpoint, progress=progress)
            )
            checkpoint()
            with self.lock:
                self.jobs[job_id].update(
                    status="succeeded", stage="Ready", result=result, updated=self.now()
                )
        except Cancelled:
            with self.lock:
                self.jobs[job_id].update(status="cancelled", stage="Cancelled", updated=self.now())
        except (ProviderError, PlanningError, ValueError) as error:
            with self.lock:
                self.jobs[job_id].update(
                    status="failed",
                    stage="Stopped",
                    error={"message": str(error)[:600]},
                    updated=self.now(),
                )
        except Exception:
            with self.lock:
                self.jobs[job_id].update(
                    status="failed",
                    stage="Stopped",
                    error={
                        "message": "The AI request could not finish safely. Your current itinerary is unchanged."
                    },
                    updated=self.now(),
                )

    def read(self, job_id):
        with self.lock:
            self._prune()
            job = self.jobs.get(job_id)
            if job is None:
                raise JobError(
                    "This AI request expired or the server restarted. Your answers are still available."
                )
            return {k: job[k] for k in ["status", "stage", "stages", "result", "error"] if k in job}

    def cancel(self, job_id):
        with self.lock:
            if job_id not in self.jobs:
                raise JobError("This AI request is no longer active.")
            self.jobs[job_id]["cancel"].set()
            return {"cancelled": True}

    def close(self):
        with self.lock:
            for job in self.jobs.values():
                job["cancel"].set()
        self.pool.shutdown(wait=False, cancel_futures=True)
