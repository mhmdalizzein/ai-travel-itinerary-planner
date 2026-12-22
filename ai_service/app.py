import os
from contextlib import asynccontextmanager
from secrets import compare_digest

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .ai import configured
from .airports import AirportSearch, AirportsNear, airports_near, search_airports
from .day_frame import around_edit, reframe, set_journey, unframe
from .discovery import build_discovery_preview
from .edits import EditRequest, ai_edit_ready, propose_edit
from .flights import FlightSearch
from .flights import search as search_flights
from .geography import AmbiguousPlace, CityQuery, StayQuery, resolve_city, resolve_stay
from .getting_there import GettingThere, getting_there
from .hotels import HotelBrowse, HotelRequest, add_hotel, browse_hotels, hotel_picks
from .jobs import JobError, JobManager, JobStart
from .models import Journey, PlanningRequest, StrictModel
from .nearby import NearbyRequest, nearby
from .packing import PackingRequest, packing_list
from .planner import PlanningError, build_catalog_preview
from .price_chat import PriceAsk
from .price_chat import answer as answer_prices
from .providers import ProviderError
from .stay_edit import StayChange, change_stay
from .weather import WeatherQuery, trip_weather


class JourneyChange(StrictModel):
    plan: dict
    journey: Journey


def create_app(service_token: str):
    if len(service_token) < 32:
        raise ValueError("A private service token of at least 32 characters is required")
    manager = JobManager()

    @asynccontextmanager
    async def lifespan(app):
        yield
        manager.close()

    app = FastAPI(
        lifespan=lifespan,
        title="Itinerary planning service",
        version="0.1.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )

    def authorize(x_service_token: str = Header(default="")):
        if not compare_digest(x_service_token.encode(), service_token.encode()):
            raise HTTPException(401, "This service is accessed through the application API.")

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, error: RequestValidationError):
        # Do not echo submitted payloads, credentials or internal exception details. The app's own
        # rules (dates, airports) explain themselves: those messages are written for travellers.
        own = [
            str(e.get("msg", "")).removeprefix("Value error, ")
            for e in error.errors()
            if e.get("type") == "value_error"
        ]
        message = own[0][:200] if own else "Check the trip details and planning preferences."
        return JSONResponse({"error": {"message": message}}, status_code=422)

    @app.get("/health")
    def health():
        return {"status": "ok", "service": "itinerary-planner"}

    @app.post("/v1/destinations/resolve", dependencies=[Depends(authorize)])
    def destination(body: CityQuery):
        try:
            return {"destination": resolve_city(body.query)}
        except AmbiguousPlace as error:
            return JSONResponse(
                {"error": {"message": str(error), "choices": error.choices}}, status_code=422
            )
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)
        except ValueError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=422)

    @app.post("/v1/stays/resolve", dependencies=[Depends(authorize)])
    def stay(body: StayQuery):
        try:
            from .planner import destination_center

            city = body.destination.model_dump()
            center = destination_center(city)
            if center is None:
                raise ValueError("Choose your destination first.")
            return {"stay": resolve_stay(body.query, {**city, **center})}
        except AmbiguousPlace as error:
            return JSONResponse(
                {"error": {"message": str(error), "choices": error.choices}}, status_code=422
            )
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)
        except ValueError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=422)

    @app.post("/v1/weather", dependencies=[Depends(authorize)])
    def weather(body: WeatherQuery):
        from .planner import destination_center

        center = destination_center(body.model_dump())
        try:
            if center is None:
                raise ValueError("Choose your destination first.")
            return trip_weather(
                center["latitude"],
                center["longitude"],
                body.timezone_name,
                body.start_date,
                body.end_date,
            )
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)
        except ValueError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=422)

    @app.post("/v1/prices/ask", dependencies=[Depends(authorize)])
    def prices_ask(body: PriceAsk):
        try:
            return answer_prices(body)
        except AmbiguousPlace as error:
            return {
                "kind": "answer",
                "message": "Which one do you mean? " + "; ".join(error.choices),
            }
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)
        except ValueError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=422)

    @app.post("/v1/stay/change", dependencies=[Depends(authorize)])
    def stay_change(body: StayChange):
        try:
            return around_edit(change_stay)(body)
        except AmbiguousPlace as error:
            return {
                "kind": "clarification",
                "mode": "guided",
                "message": "Which one do you mean? " + "; ".join(error.choices),
            }
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)
        except ValueError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=422)

    @app.post("/v1/packing", dependencies=[Depends(authorize)])
    def packing(body: PackingRequest):
        try:
            EditRequest.model_validate(
                {"plan": unframe(body.plan), "day_number": 1, "message": "pack"}
            )
        except ValueError:
            return JSONResponse(
                {"error": {"message": "This trip couldn't be read. Reload it and try again."}},
                status_code=422,
            )
        return packing_list(body)

    @app.post("/v1/getting-there", dependencies=[Depends(authorize)])
    def getting_there_route(body: GettingThere):
        try:
            return getting_there(body)
        except AmbiguousPlace as error:
            return JSONResponse(
                {"error": {"message": str(error), "choices": error.choices[:5]}}, status_code=422
            )
        except ValueError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=422)
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)

    @app.post("/v1/journey", dependencies=[Depends(authorize)])
    def journey(body: JourneyChange):
        try:
            EditRequest.model_validate(
                {"plan": unframe(body.plan), "day_number": 1, "message": "journey"}
            )
        except ValueError:
            return JSONResponse(
                {"error": {"message": "This trip couldn't be read. Reload it and try again."}},
                status_code=422,
            )
        try:
            plan, removed = set_journey(body.plan, body.journey.model_dump())
        except ValueError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=422)
        return {"plan": plan, "removed": removed}

    @app.post("/v1/nearby", dependencies=[Depends(authorize)])
    def near_me(body: NearbyRequest):
        import httpx

        from .geography import USER_AGENT

        try:
            with httpx.Client(headers={"User-Agent": USER_AGENT}) as client:
                return nearby(body, client)
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)

    @app.post("/v1/hotels/pick", dependencies=[Depends(authorize)])
    def hotels_pick(body: HotelRequest):
        try:
            EditRequest.model_validate(
                {"plan": unframe(body.plan), "day_number": 1, "message": "stay"}
            )
        except ValueError:
            return JSONResponse(
                {"error": {"message": "This trip couldn't be read. Reload it and try again."}},
                status_code=422,
            )
        try:
            return hotel_picks(body)
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)
        except ValueError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=422)

    @app.post("/v1/hotels/browse", dependencies=[Depends(authorize)])
    def hotels_browse(body: HotelBrowse):
        try:
            EditRequest.model_validate(
                {"plan": unframe(body.plan), "day_number": 1, "message": "stay"}
            )
        except ValueError:
            return JSONResponse(
                {"error": {"message": "This trip couldn't be read. Reload it and try again."}},
                status_code=422,
            )
        try:
            return browse_hotels(body)
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)
        except ValueError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=422)

    @app.post("/v1/airports/search", dependencies=[Depends(authorize)])
    def airport_search(body: AirportSearch):
        return {"airports": search_airports(body.query), "source": "OurAirports"}

    @app.post("/v1/airports/near", dependencies=[Depends(authorize)])
    def airport_near(body: AirportsNear):
        from .planner import destination_center

        center = destination_center(body.model_dump())
        if center is None:
            return JSONResponse(
                {"error": {"message": "Choose your destination first."}}, status_code=422
            )
        return {
            "airports": airports_near(center["latitude"], center["longitude"]),
            "source": "OurAirports",
        }

    @app.get("/v1/status", dependencies=[Depends(authorize)])
    def status():
        return {
            "catalog_preview": True,
            "provider": os.getenv("AI_PROVIDER", "gemini"),
            "free_only": os.getenv("AI_FREE_ONLY", "1") != "0",
            "live_generation": configured("AI_GENERATION_ENABLED"),
            "training": False,
        }

    @app.get("/v1/edit-status", dependencies=[Depends(authorize)])
    def edit_status():
        return {
            "mode": "ai" if ai_edit_ready() else "guided",
            "provider": os.getenv("AI_PROVIDER", "gemini"),
            "free_only": os.getenv("AI_FREE_ONLY", "1") != "0",
            "supported_actions": [
                "start_day",
                "remove_stop",
                "rename_day",
                "rename_trip",
                "set_budget",
                "add_stop",
                "replace_stop",
                "less_walking",
            ],
        }

    @app.post("/v1/edit", dependencies=[Depends(authorize)])
    def edit(body: EditRequest):
        try:
            return around_edit(propose_edit)(body)
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)
        except ValueError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=422)

    @app.get("/v1/flights/status", dependencies=[Depends(authorize)])
    def flight_status():
        from .flights import source

        found = source()
        return {"available": found is not None, "source": found or "", "environment": "production"}

    @app.post("/v1/flights/search", dependencies=[Depends(authorize)])
    def flights(body: FlightSearch):
        try:
            return search_flights(body)
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)

    @app.post("/v1/jobs", dependencies=[Depends(authorize)])
    def start_job(body: JobStart):
        try:
            return manager.start(body)
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)
        except ValueError:
            return JSONResponse(
                {"error": {"message": "Check the AI request and trip details."}}, status_code=422
            )

    @app.get("/v1/jobs/{job_id}", dependencies=[Depends(authorize)])
    def read_job(job_id: str):
        try:
            return manager.read(job_id)
        except JobError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=404)

    @app.post("/v1/jobs/{job_id}/cancel", dependencies=[Depends(authorize)])
    def cancel_job(job_id: str):
        try:
            return manager.cancel(job_id)
        except JobError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=404)

    @app.post("/v1/discover", dependencies=[Depends(authorize)])
    def discover(body: PlanningRequest):
        try:
            return {"plan": build_discovery_preview(body)}
        except ProviderError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=503)
        except PlanningError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=422)

    @app.post("/v1/preview", dependencies=[Depends(authorize)])
    def preview(body: PlanningRequest):
        try:
            return {"plan": reframe(add_hotel(build_catalog_preview(body)))}
        except PlanningError as error:
            return JSONResponse({"error": {"message": str(error)}}, status_code=422)

    return app
